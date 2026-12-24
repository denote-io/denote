use std::{sync::Mutex, time::Duration};

#[cfg(any(test, target_os = "macos"))]
use std::path::{Component, Path, PathBuf};
#[cfg(target_os = "macos")]
use std::process::Command;

use reqwest::{Url, redirect::Policy};
use semver::Version;
use serde::{Deserialize, Serialize};
#[cfg(target_os = "macos")]
use tauri::Manager;
use tauri::{AppHandle, Runtime, ipc::Channel, utils::platform::bundle_type};
use tauri_plugin_updater::{Update, UpdaterExt};
#[cfg(target_os = "macos")]
use walkdir::WalkDir;

use crate::error::{AppError, AppResult};

const CONFIG_SOURCE: &str = include_str!("../updater.json");
const RELEASE_ASSET_SOURCE: &str = include_str!("../../release-assets.json");
const MAX_UPDATE_BYTES: usize = 512 * 1024 * 1024;
const MAX_REDIRECTS: usize = 5;
// The repository is moving to denote-io/denote. Accept both paths so this build
// keeps updating before and after the GitHub transfer.
const OFFICIAL_REPOSITORIES: [&str; 2] = ["mbianchidev/denote", "denote-io/denote"];
#[cfg(any(test, target_os = "macos"))]
const RECOVERY_DIRECTORY_PREFIX: &str = "denote-update-recovery-";
const DEVELOPMENT_IDENTIFIER: &str = "dev.mbianchi.denote.development";
const UPDATE_MANIFEST_NAME: &str = "latest.json";
// GitHub lists every asset of a release with its uploader, about 75 KiB per
// release at 42 assets, so read a short page under a generous byte cap.
const RELEASE_LIST_PAGE_SIZE: usize = 10;
const MAX_RELEASE_LIST_BYTES: usize = 16 * 1024 * 1024;

/// The stable channel reads the latest full release. The opt-in beta channel
/// also considers prereleases, then reads that release's signed manifest.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum UpdateChannel {
    Stable,
    Beta,
}

#[derive(Debug, Deserialize)]
struct GithubRelease {
    tag_name: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    assets: Vec<GithubReleaseAsset>,
}

#[derive(Debug, Deserialize)]
struct GithubReleaseAsset {
    name: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdaterConfiguration {
    schema_version: u32,
    enabled: bool,
    channel: String,
    endpoint: String,
    public_key: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ReleaseAssetContract {
    schema_version: u32,
    repository: String,
    updater_targets: Vec<UpdaterTarget>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
struct UpdaterTarget {
    target: String,
    release_file_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RuntimeInfo {
    pub operating_system: String,
    pub architecture: String,
    pub bundle_type: String,
    pub update_channel: String,
    pub updater_configured: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AvailableUpdate {
    pub version: String,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "event", content = "data", rename_all = "camelCase")]
pub enum UpdateProgress {
    Started { content_length: Option<u64> },
    Progress { downloaded: u64 },
    Finished,
}

struct PreparedUpdate {
    update: Update,
    bytes: Vec<u8>,
}

#[derive(Default)]
pub struct UpdateManager {
    prepared: Mutex<Option<PreparedUpdate>>,
}

#[tauri::command]
pub fn get_runtime_info<R: Runtime>(app: AppHandle<R>) -> AppResult<RuntimeInfo> {
    let config = configuration()?;
    Ok(RuntimeInfo {
        operating_system: std::env::consts::OS.to_string(),
        architecture: std::env::consts::ARCH.to_string(),
        bundle_type: current_bundle_type(),
        update_channel: if app.config().identifier == DEVELOPMENT_IDENTIFIER {
            "development".to_string()
        } else {
            config.channel.clone()
        },
        updater_configured: app.config().identifier != DEVELOPMENT_IDENTIFIER
            && configuration_is_enabled(&config),
    })
}

#[tauri::command]
pub async fn check_for_update<R: Runtime>(
    app: AppHandle<R>,
    channel: UpdateChannel,
) -> AppResult<Option<AvailableUpdate>> {
    let update = checked_update(&app, channel).await?;
    Ok(update.map(|update| AvailableUpdate {
        version: update.version,
        notes: update.body,
    }))
}

#[tauri::command]
pub async fn download_update<R: Runtime>(
    app: AppHandle<R>,
    manager: tauri::State<'_, UpdateManager>,
    channel: UpdateChannel,
    expected_version: String,
    progress: Channel<UpdateProgress>,
) -> AppResult<AvailableUpdate> {
    discard_prepared(&manager)?;
    let update = checked_update(&app, channel)
        .await?
        .ok_or_else(|| AppError::Update("No newer Denote release is available".to_string()))?;
    if update.version != expected_version {
        return Err(AppError::Update(format!(
            "The available update changed from {expected_version} to {}. Check again before downloading.",
            update.version
        )));
    }
    let available = AvailableUpdate {
        version: update.version.clone(),
        notes: update.body.clone(),
    };
    let mut downloaded = 0_u64;
    let mut started = false;
    let bytes = update
        .download(
            |chunk_length, content_length| {
                if !started {
                    started = true;
                    let _ = progress.send(UpdateProgress::Started { content_length });
                }
                downloaded = downloaded.saturating_add(chunk_length as u64);
                let _ = progress.send(UpdateProgress::Progress { downloaded });
            },
            || {
                let _ = progress.send(UpdateProgress::Finished);
            },
        )
        .await
        .map_err(updater_error)?;
    if bytes.len() > MAX_UPDATE_BYTES {
        return Err(AppError::Update(format!(
            "The verified update exceeds the {} MiB safety limit",
            MAX_UPDATE_BYTES / 1024 / 1024
        )));
    }
    let mut prepared = manager
        .prepared
        .lock()
        .map_err(|_| AppError::Update("The prepared update lock is poisoned".to_string()))?;
    *prepared = Some(PreparedUpdate { update, bytes });
    Ok(available)
}

#[tauri::command]
pub fn discard_prepared_update(manager: tauri::State<'_, UpdateManager>) -> AppResult<()> {
    discard_prepared(&manager)
}

#[tauri::command]
pub fn install_prepared_update<R: Runtime>(
    app: AppHandle<R>,
    manager: tauri::State<'_, UpdateManager>,
    expected_version: String,
) -> AppResult<()> {
    let prepared = {
        let mut slot = manager
            .prepared
            .lock()
            .map_err(|_| AppError::Update("The prepared update lock is poisoned".to_string()))?;
        slot.take().ok_or_else(|| {
            AppError::Update("Download the update before installing it".to_string())
        })?
    };
    if prepared.update.version != expected_version {
        return Err(AppError::Update(
            "The prepared update no longer matches the reviewed version".to_string(),
        ));
    }
    #[cfg(target_os = "macos")]
    let recovery = prepare_macos_recovery(&app)?;
    if let Err(error) = prepared.update.install(&prepared.bytes) {
        restore_prepared(&manager, prepared)?;
        return Err(updater_error(error));
    }

    #[cfg(target_os = "macos")]
    if let Err(error) = remove_installed_app_quarantine(&app) {
        let rollback = restore_macos_recovery(&recovery);
        return match rollback {
            Ok(()) => Err(error),
            Err(rollback_error) => Err(AppError::Update(format!(
                "{error}. The previous Denote installation could not be restored: {rollback_error}"
            ))),
        };
    }

    // `restart` never returns, so nothing left in scope is dropped.
    #[cfg(target_os = "macos")]
    drop(recovery);
    app.restart();
}

async fn checked_update<R: Runtime>(
    app: &AppHandle<R>,
    channel: UpdateChannel,
) -> AppResult<Option<Update>> {
    let config = configuration()?;
    if app.config().identifier == DEVELOPMENT_IDENTIFIER {
        return Err(AppError::Update(
            "Updates are unavailable in Denote Development".to_string(),
        ));
    }
    if !configuration_is_enabled(&config) {
        return Err(AppError::Update(
            "The stable update channel is not configured with a trusted public key".to_string(),
        ));
    }
    let public_key = config
        .public_key
        .as_deref()
        .expect("enabled updater configuration has a public key");
    let stable_endpoint = Url::parse(&config.endpoint)
        .map_err(|error| AppError::Update(format!("Invalid update endpoint: {error}")))?;
    validate_endpoint(&stable_endpoint)?;
    let endpoint = match channel {
        UpdateChannel::Stable => stable_endpoint,
        UpdateChannel::Beta => beta_endpoint(&stable_endpoint).await?,
    };
    let updater = app
        .updater_builder()
        .pubkey(public_key)
        .endpoints(vec![endpoint.clone()])
        .map_err(update_error)?
        .timeout(Duration::from_secs(30))
        .configure_client(|builder| builder.redirect(github_redirect_policy()))
        .build()
        .map_err(update_error)?;
    let update = match updater.check().await {
        Ok(update) => update,
        // The plugin reports any non-success HTTP status as ReleaseNotFound and
        // drops the status, so request the manifest again to explain the failure.
        Err(tauri_plugin_updater::Error::ReleaseNotFound) => {
            return Err(AppError::Update(
                manifest_unavailable_reason(&endpoint).await,
            ));
        }
        Err(error) => return Err(updater_error(error)),
    };
    if let Some(update) = &update {
        validate_update_download(update)?;
    }
    Ok(update)
}

/// Selects the newest published official release, including prereleases. The
/// GitHub listing only chooses which signed manifest to read; the manifest
/// signature, version comparison, and download URL are verified as for stable.
async fn beta_endpoint(stable_endpoint: &Url) -> AppResult<Url> {
    let repository = official_repository(stable_endpoint)?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .redirect(github_api_redirect_policy())
        .user_agent(format!("Denote/{}", env!("CARGO_PKG_VERSION")))
        .build()
        .map_err(update_error)?;
    let mut response = client
        .get(format!(
            "https://api.github.com/repos/{repository}/releases?per_page={RELEASE_LIST_PAGE_SIZE}"
        ))
        .header("Accept", "application/vnd.github+json")
        .header("X-GitHub-Api-Version", "2022-11-28")
        .send()
        .await
        .map_err(|error| {
            AppError::Update(format!("Unable to list Denote beta releases: {error}"))
        })?;
    if !response.status().is_success() {
        return Err(AppError::Update(format!(
            "GitHub returned HTTP {} while listing Denote beta releases",
            response.status().as_u16()
        )));
    }
    let mut body = Vec::new();
    while let Some(chunk) = response.chunk().await.map_err(|error| {
        AppError::Update(format!("Unable to read Denote beta releases: {error}"))
    })? {
        if body.len() + chunk.len() > MAX_RELEASE_LIST_BYTES {
            return Err(AppError::Update(
                "The Denote beta release list exceeded its size limit".to_string(),
            ));
        }
        body.extend_from_slice(&chunk);
    }
    let releases = parse_release_list(&body)?;
    match newest_release_tag(&releases) {
        Some(tag) => tagged_endpoint(repository, &tag),
        None => Ok(stable_endpoint.clone()),
    }
}

fn parse_release_list(body: &[u8]) -> AppResult<Vec<GithubRelease>> {
    serde_json::from_slice(body)
        .map_err(|error| AppError::Update(format!("Invalid Denote beta release list: {error}")))
}

fn newest_release_tag(releases: &[GithubRelease]) -> Option<String> {
    releases
        .iter()
        .filter(|release| {
            !release.draft
                && release
                    .assets
                    .iter()
                    .any(|asset| asset.name == UPDATE_MANIFEST_NAME)
        })
        .filter_map(|release| {
            let version = Version::parse(release.tag_name.strip_prefix('v')?).ok()?;
            Some((version, release.tag_name.clone()))
        })
        .max_by(|left, right| left.0.cmp(&right.0))
        .map(|(_, tag)| tag)
}

fn tagged_endpoint(repository: &str, tag: &str) -> AppResult<Url> {
    let endpoint = Url::parse(&format!(
        "https://github.com/{repository}/releases/download/{tag}/{UPDATE_MANIFEST_NAME}"
    ))
    .map_err(|error| AppError::Update(format!("Invalid beta update endpoint: {error}")))?;
    validate_tagged_endpoint(&endpoint)?;
    Ok(endpoint)
}

fn official_repository(endpoint: &Url) -> AppResult<&'static str> {
    OFFICIAL_REPOSITORIES
        .into_iter()
        .find(|repository| {
            endpoint.path() == format!("/{repository}/releases/latest/download/latest.json")
        })
        .ok_or_else(|| {
            AppError::Update(
                "The update endpoint must be the official Denote GitHub Release endpoint"
                    .to_string(),
            )
        })
}

fn validate_tagged_endpoint(url: &Url) -> AppResult<()> {
    let tagged_version = url
        .path_segments()
        .and_then(|segments| segments.rev().nth(1))
        .and_then(|tag| tag.strip_prefix('v'))
        .and_then(|version| Version::parse(version).ok());
    let valid = url.scheme() == "https"
        && url.host_str() == Some("github.com")
        && url.query().is_none()
        && url.fragment().is_none()
        && tagged_version.is_some_and(|version| {
            is_official_release_path(
                url.path(),
                &format!("releases/download/v{version}/{UPDATE_MANIFEST_NAME}"),
            )
        });
    if !valid {
        return Err(AppError::Update(
            "The beta update endpoint must be an official Denote GitHub Release manifest"
                .to_string(),
        ));
    }
    Ok(())
}

fn configuration() -> AppResult<UpdaterConfiguration> {
    let config: UpdaterConfiguration = serde_json::from_str(CONFIG_SOURCE)
        .map_err(|error| AppError::Update(format!("Invalid updater configuration: {error}")))?;
    if config.schema_version != 1 || config.channel != "stable" {
        return Err(AppError::Update(
            "Unsupported updater configuration".to_string(),
        ));
    }
    validate_endpoint(
        &Url::parse(&config.endpoint)
            .map_err(|error| AppError::Update(format!("Invalid update endpoint: {error}")))?,
    )?;
    Ok(config)
}

fn configuration_is_enabled(config: &UpdaterConfiguration) -> bool {
    config.enabled
        && config
            .public_key
            .as_deref()
            .is_some_and(|value| !value.trim().is_empty())
}

fn release_contract() -> AppResult<ReleaseAssetContract> {
    parse_release_contract(RELEASE_ASSET_SOURCE)
}

fn parse_release_contract(source: &str) -> AppResult<ReleaseAssetContract> {
    let contract: ReleaseAssetContract = serde_json::from_str(source)
        .map_err(|error| AppError::Update(format!("Invalid release asset contract: {error}")))?;
    if contract.schema_version != 1
        || !OFFICIAL_REPOSITORIES.contains(&contract.repository.as_str())
    {
        return Err(AppError::Update(
            "Unsupported release asset contract".to_string(),
        ));
    }
    Ok(contract)
}

fn is_official_release_path(path: &str, release_path: &str) -> bool {
    OFFICIAL_REPOSITORIES
        .iter()
        .any(|repository| path == format!("/{repository}/{release_path}"))
}

fn validate_endpoint(url: &Url) -> AppResult<()> {
    if url.scheme() != "https"
        || url.host_str() != Some("github.com")
        || !is_official_release_path(url.path(), "releases/latest/download/latest.json")
    {
        return Err(AppError::Update(
            "The update endpoint must be the official Denote GitHub Release endpoint".to_string(),
        ));
    }
    Ok(())
}

fn validate_update_download(update: &Update) -> AppResult<()> {
    let contract = release_contract()?;
    let target = current_updater_target().ok_or_else(|| {
        AppError::Update("This Denote package type does not support in-app updates".to_string())
    })?;
    let expected = contract
        .updater_targets
        .iter()
        .find(|entry| entry.target == target)
        .ok_or_else(|| {
            AppError::Update(format!(
                "No signed updater artifact is defined for {target}"
            ))
        })?;
    let expected_name = render_release_name(&expected.release_file_name, &update.version)?;
    validate_download_url(&update.download_url, &update.version, &expected_name)
}

fn validate_download_url(url: &Url, version: &str, expected_name: &str) -> AppResult<()> {
    if url.scheme() != "https"
        || url.host_str() != Some("github.com")
        || !is_official_release_path(
            url.path(),
            &format!("releases/download/v{version}/{expected_name}"),
        )
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(AppError::Update(
            "The update metadata selected an unofficial or unexpected artifact".to_string(),
        ));
    }
    Ok(())
}

fn current_updater_target() -> Option<String> {
    let target = tauri_plugin_updater::target()?;
    Some(format!("{target}-{}", current_bundle_type()))
}

fn current_bundle_type() -> String {
    bundle_type()
        .map(|bundle| format!("{bundle:?}").to_ascii_lowercase())
        .unwrap_or_else(|| "unknown".to_string())
}

fn render_release_name(template: &str, version: &str) -> AppResult<String> {
    if !template.contains("{version}")
        || template.contains('/')
        || template.contains('\\')
        || !version
            .chars()
            .all(|character| character.is_ascii_alphanumeric() || ".-+".contains(character))
    {
        return Err(AppError::Update(
            "Invalid updater artifact filename".to_string(),
        ));
    }
    Ok(template.replace("{version}", version))
}

fn github_redirect_policy() -> Policy {
    Policy::custom(|attempt| {
        if attempt.previous().len() >= MAX_REDIRECTS {
            return attempt.error("too many GitHub release redirects");
        }
        match attempt.url().host_str() {
            Some(
                "github.com"
                | "objects.githubusercontent.com"
                | "release-assets.githubusercontent.com"
                | "github-releases.githubusercontent.com",
            ) if attempt.url().scheme() == "https" => attempt.follow(),
            _ => attempt.error("update redirect left the GitHub release host allowlist"),
        }
    })
}

fn github_api_redirect_policy() -> Policy {
    Policy::custom(|attempt| {
        if attempt.previous().len() >= MAX_REDIRECTS {
            return attempt.error("too many GitHub API redirects");
        }
        if attempt.url().scheme() == "https" && attempt.url().host_str() == Some("api.github.com") {
            attempt.follow()
        } else {
            attempt.error("release list redirect left api.github.com")
        }
    })
}

fn discard_prepared(manager: &UpdateManager) -> AppResult<()> {
    let mut prepared = manager
        .prepared
        .lock()
        .map_err(|_| AppError::Update("The prepared update lock is poisoned".to_string()))?;
    prepared.take();
    Ok(())
}

fn restore_prepared(manager: &UpdateManager, prepared: PreparedUpdate) -> AppResult<()> {
    let mut slot = manager
        .prepared
        .lock()
        .map_err(|_| AppError::Update("The prepared update lock is poisoned".to_string()))?;
    *slot = Some(prepared);
    Ok(())
}

fn update_error(error: impl std::fmt::Display) -> AppError {
    AppError::Update(error.to_string())
}

fn updater_error(error: tauri_plugin_updater::Error) -> AppError {
    use tauri_plugin_updater::Error;
    let message = match error {
        Error::Reqwest(error) => request_failure_reason(&error),
        Error::Network(detail) => format!("The update download failed: {detail}"),
        Error::Serialization(error) => {
            format!("The update manifest on GitHub is not valid: {error}")
        }
        Error::TargetNotFound(_) | Error::TargetsNotFound(_) => {
            "The latest release has no update for this platform yet. Try again later.".to_string()
        }
        Error::Minisign(_)
        | Error::Base64(_)
        | Error::SignatureUtf8(_)
        | Error::SignedVersionMismatch { .. }
        | Error::MissingSignedVersion => {
            format!("The update failed signature verification and was not installed: {error}")
        }
        error => error.to_string(),
    };
    AppError::Update(message)
}

fn request_failure_reason(error: &reqwest::Error) -> String {
    if error.is_timeout() {
        "The update check timed out. Check your internet connection and try again.".to_string()
    } else if error.is_connect() {
        format!(
            "Denote could not reach GitHub to check for updates. Check your internet connection, proxy, or firewall, then try again. ({error})"
        )
    } else if error.is_redirect() {
        format!("GitHub redirected the update request to an untrusted location: {error}")
    } else if let Some(status) = error.status() {
        let status = status.as_u16();
        format!(
            "GitHub returned HTTP {status} for the update request. {}",
            status_reason(status)
        )
    } else {
        format!("The update request failed: {error}")
    }
}

async fn manifest_unavailable_reason(endpoint: &Url) -> String {
    let client = match reqwest::Client::builder()
        .timeout(Duration::from_secs(30))
        .redirect(github_redirect_policy())
        .user_agent(format!("Denote/{}", env!("CARGO_PKG_VERSION")))
        .build()
    {
        Ok(client) => client,
        Err(error) => return format!("The update request failed: {error}"),
    };
    match client.get(endpoint.clone()).send().await {
        Ok(response) if response.status().is_success() => {
            "GitHub did not return the update manifest. It may be briefly unavailable; try again."
                .to_string()
        }
        Ok(response) => manifest_status_reason(response.status().as_u16()),
        Err(error) => request_failure_reason(&error),
    }
}

fn manifest_status_reason(status: u16) -> String {
    format!(
        "GitHub returned HTTP {status} for the update manifest. {}",
        status_reason(status)
    )
}

fn status_reason(status: u16) -> &'static str {
    match status {
        404 => "The release may still be publishing. Try again in a few minutes.",
        403 | 429 => "GitHub's request limit was reached. Try again later.",
        407 => "Your proxy requires authentication. Configure the system proxy, then try again.",
        500..=599 => "GitHub is temporarily unavailable. Try again in a few minutes.",
        _ => "Try again later. If it keeps failing, download the latest release from GitHub.",
    }
}

#[cfg(target_os = "macos")]
fn remove_installed_app_quarantine<R: Runtime>(app: &AppHandle<R>) -> AppResult<()> {
    let executable = std::env::current_exe()
        .map_err(|error| AppError::Update(format!("Unable to locate Denote: {error}")))?;
    let bundle = app_bundle_from_executable(&executable, &app.package_info().name)?;
    for entry in WalkDir::new(&bundle).follow_links(false) {
        let entry = entry.map_err(|error| {
            AppError::Update(format!("Unable to inspect updated Denote: {error}"))
        })?;
        if entry.file_type().is_symlink() {
            continue;
        }
        if xattr::get(entry.path(), "com.apple.quarantine")
            .map_err(|error| {
                AppError::Update(format!(
                    "Unable to inspect Denote quarantine metadata: {error}"
                ))
            })?
            .is_some()
        {
            xattr::remove(entry.path(), "com.apple.quarantine").map_err(|error| {
                AppError::Update(format!(
                    "Unable to remove quarantine from the verified Denote update: {error}"
                ))
            })?;
        }
    }
    Ok(())
}

#[cfg(target_os = "macos")]
struct MacUpdateRecovery {
    _directory: tempfile::TempDir,
    backup_bundle: PathBuf,
    installed_bundle: PathBuf,
}

#[cfg(target_os = "macos")]
fn prepare_macos_recovery<R: Runtime>(app: &AppHandle<R>) -> AppResult<MacUpdateRecovery> {
    let executable = std::env::current_exe()
        .map_err(|error| AppError::Update(format!("Unable to locate Denote: {error}")))?;
    let installed_bundle = app_bundle_from_executable(&executable, &app.package_info().name)?;
    let cache = app.path().app_cache_dir().map_err(|error| {
        AppError::Update(format!("Unable to locate update recovery storage: {error}"))
    })?;
    std::fs::create_dir_all(&cache).map_err(|error| {
        AppError::Update(format!(
            "Unable to prepare update recovery storage: {error}"
        ))
    })?;
    let directory = tempfile::Builder::new()
        .prefix(RECOVERY_DIRECTORY_PREFIX)
        .tempdir_in(cache)
        .map_err(|error| {
            AppError::Update(format!("Unable to create update recovery storage: {error}"))
        })?;
    let backup_bundle = directory.path().join("Denote.app");
    run_ditto(
        &installed_bundle,
        &backup_bundle,
        "back up the current Denote app",
    )?;
    Ok(MacUpdateRecovery {
        _directory: directory,
        backup_bundle,
        installed_bundle,
    })
}

/// Removes the app copies left in the cache by an interrupted update, and by every
/// update installed with Denote 1.1.13 or earlier.
#[cfg(any(test, target_os = "macos"))]
pub fn prune_stale_recovery(cache: &Path) -> std::io::Result<()> {
    let entries = match std::fs::read_dir(cache) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(()),
        Err(error) => return Err(error),
    };
    let mut failure = None;
    for entry in entries {
        let entry = entry?;
        let is_recovery = entry
            .file_name()
            .to_str()
            .is_some_and(|name| name.starts_with(RECOVERY_DIRECTORY_PREFIX));
        if is_recovery
            && entry.file_type()?.is_dir()
            && let Err(error) = std::fs::remove_dir_all(entry.path())
        {
            failure = Some(error);
        }
    }
    failure.map_or(Ok(()), Err)
}

#[cfg(target_os = "macos")]
fn restore_macos_recovery(recovery: &MacUpdateRecovery) -> AppResult<()> {
    if recovery.installed_bundle.exists() {
        std::fs::remove_dir_all(&recovery.installed_bundle).map_err(|error| {
            AppError::Update(format!(
                "Unable to remove the failed Denote replacement: {error}"
            ))
        })?;
    }
    run_ditto(
        &recovery.backup_bundle,
        &recovery.installed_bundle,
        "restore the previous Denote app",
    )
}

#[cfg(target_os = "macos")]
fn run_ditto(source: &Path, destination: &Path, action: &str) -> AppResult<()> {
    let status = Command::new("/usr/bin/ditto")
        .arg("--rsrc")
        .arg("--extattr")
        .arg("--acl")
        .arg(source)
        .arg(destination)
        .status()
        .map_err(|error| AppError::Update(format!("Unable to {action}: {error}")))?;
    if !status.success() {
        return Err(AppError::Update(format!(
            "Unable to {action}; ditto exited with {status}"
        )));
    }
    Ok(())
}

#[cfg(any(test, target_os = "macos"))]
fn app_bundle_from_executable(executable: &Path, product_name: &str) -> AppResult<PathBuf> {
    if product_name != "Denote" {
        return Err(AppError::Update(
            "Only the production Denote app bundle can be finalized".to_string(),
        ));
    }
    let components = executable.components().collect::<Vec<_>>();
    let contents = components
        .windows(2)
        .position(|pair| {
            pair[0] == Component::Normal("Denote.app".as_ref())
                && pair[1] == Component::Normal("Contents".as_ref())
        })
        .ok_or_else(|| {
            AppError::Update("The running executable is not inside Denote.app".to_string())
        })?;
    let mut bundle = PathBuf::new();
    for component in components.into_iter().take(contents + 1) {
        bundle.push(component.as_os_str());
    }
    Ok(bundle)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn configured_updater_has_a_trusted_public_key() {
        let config = configuration().expect("configuration");
        assert!(configuration_is_enabled(&config));
        assert!(config.public_key.is_some_and(|key| !key.trim().is_empty()));
    }

    #[test]
    fn manifest_status_failures_name_the_status_and_recovery() {
        for (status, expected) in [
            (404, "may still be publishing"),
            (403, "request limit"),
            (429, "request limit"),
            (407, "proxy requires authentication"),
            (503, "temporarily unavailable"),
            (418, "download the latest release"),
        ] {
            let message = manifest_status_reason(status);
            assert!(
                message.starts_with(&format!(
                    "GitHub returned HTTP {status} for the update manifest."
                )),
                "{message}"
            );
            assert!(message.contains(expected), "{message}");
        }
    }

    #[test]
    fn updater_errors_explain_the_failure_without_markup() {
        use tauri_plugin_updater::Error;
        let message = |error| match updater_error(error) {
            AppError::Update(message) => message,
            other => panic!("unexpected error {other:?}"),
        };
        assert_eq!(
            message(Error::Network("connection reset".to_string())),
            "The update download failed: connection reset"
        );
        assert!(
            message(Error::TargetNotFound("synthetic-target".to_string()))
                .contains("no update for this platform")
        );
        assert!(
            message(Error::MissingSignedVersion)
                .starts_with("The update failed signature verification and was not installed:")
        );
        let invalid = serde_json::from_str::<serde_json::Value>("{").unwrap_err();
        assert!(
            message(Error::Serialization(invalid))
                .starts_with("The update manifest on GitHub is not valid:")
        );
    }

    #[test]
    fn beta_channel_selects_the_newest_published_release_with_a_manifest() {
        let release = |tag: &str, draft: bool, manifest: bool| GithubRelease {
            tag_name: tag.to_string(),
            draft,
            assets: if manifest {
                vec![GithubReleaseAsset {
                    name: UPDATE_MANIFEST_NAME.to_string(),
                }]
            } else {
                vec![GithubReleaseAsset {
                    name: "Denote_9.0.0_aarch64.dmg".to_string(),
                }]
            },
        };
        let releases = [
            release("v0.14.3", false, true),
            release("v1.0.0-rc.1", false, true),
            release("v1.0.0-rc.2", false, true),
            release("v1.0.0-rc.3", true, true),
            release("v2.0.0", false, false),
            release("nightly", false, true),
            release("v1.0", false, true),
        ];
        assert_eq!(
            newest_release_tag(&releases).as_deref(),
            Some("v1.0.0-rc.2")
        );

        let with_final = [
            release("v1.0.0-rc.2", false, true),
            release("v1.0.0", false, true),
        ];
        assert_eq!(newest_release_tag(&with_final).as_deref(), Some("v1.0.0"));
        assert_eq!(newest_release_tag(&[]), None);
    }

    #[test]
    fn beta_release_list_page_fits_its_size_limit_with_many_assets() {
        // Shaped like the GitHub API, with three times the assets of v1.1.6.
        let uploader = serde_json::json!({
            "login": "synthetic-bot", "id": 1, "node_id": "x".repeat(20),
            "avatar_url": format!("https://example.test/{}", "a".repeat(40)),
            "url": "https://example.test/users/synthetic-bot", "type": "Bot",
            "html_url": "https://example.test/synthetic-bot", "site_admin": false,
            "followers_url": "https://example.test/followers", "repos_url": "https://example.test/repos",
            "events_url": "https://example.test/events", "gists_url": "https://example.test/gists",
        });
        let release = |index: usize| {
            let assets: Vec<_> = (0..126)
                .map(|asset| serde_json::json!({
                    "name": if asset == 0 { UPDATE_MANIFEST_NAME.to_string() } else { format!("Denote_{asset}.dmg") },
                    "url": format!("https://example.test/assets/{index}/{asset}"),
                    "browser_download_url": format!("https://example.test/download/{index}/{asset}/{}", "d".repeat(60)),
                    "label": "", "state": "uploaded", "content_type": "application/octet-stream",
                    "size": 123_456_789, "digest": format!("sha256:{}", "f".repeat(64)),
                    "download_count": 1, "created_at": "2026-12-17T00:00:00Z",
                    "updated_at": "2026-12-17T00:00:00Z", "uploader": uploader,
                }))
                .collect();
            serde_json::json!({
                "tag_name": format!("v1.{index}.0"), "draft": false, "prerelease": index == 0,
                "body": "Synthetic release notes. ".repeat(400), "author": uploader, "assets": assets,
            })
        };
        let page: Vec<_> = (0..RELEASE_LIST_PAGE_SIZE).map(release).collect();
        let body = serde_json::to_vec(&page).expect("release list");
        assert!(body.len() <= MAX_RELEASE_LIST_BYTES, "{} bytes", body.len());
        let releases = parse_release_list(&body).expect("parsed release list");
        assert_eq!(
            newest_release_tag(&releases).as_deref(),
            Some(format!("v1.{}.0", RELEASE_LIST_PAGE_SIZE - 1).as_str())
        );
        assert!(parse_release_list(b"{}").is_err());
    }

    #[test]
    fn beta_endpoints_are_exact_official_release_manifests() {
        for repository in OFFICIAL_REPOSITORIES {
            let stable = Url::parse(&format!(
                "https://github.com/{repository}/releases/latest/download/latest.json"
            ))
            .expect("url");
            assert_eq!(official_repository(&stable).expect("official"), repository);
            assert_eq!(
                tagged_endpoint(repository, "v1.0.0-rc.1")
                    .expect("tagged endpoint")
                    .as_str(),
                format!(
                    "https://github.com/{repository}/releases/download/v1.0.0-rc.1/latest.json"
                )
            );
        }
        for rejected in [
            "https://github.com/denote-io/denote/releases/download/v1.0.0-rc.1/other.json",
            "https://github.com/denote-io/denote/releases/download/1.0.0-rc.1/latest.json",
            "https://github.com/denote-io/denote/releases/download/vnext/latest.json",
            "https://github.com/synthetic-owner/denote/releases/download/v1.0.0/latest.json",
            "https://example.test/denote-io/denote/releases/download/v1.0.0/latest.json",
            "http://github.com/denote-io/denote/releases/download/v1.0.0/latest.json",
            "https://github.com/denote-io/denote/releases/download/v1.0.0/latest.json?x=1",
        ] {
            assert!(
                validate_tagged_endpoint(&Url::parse(rejected).expect("url")).is_err(),
                "{rejected}"
            );
        }
        assert!(tagged_endpoint("synthetic-owner/denote", "v1.0.0").is_err());
    }

    #[test]
    fn update_channels_accept_only_stable_and_beta() {
        assert_eq!(
            serde_json::from_str::<UpdateChannel>("\"stable\"").expect("stable"),
            UpdateChannel::Stable
        );
        assert_eq!(
            serde_json::from_str::<UpdateChannel>("\"beta\"").expect("beta"),
            UpdateChannel::Beta
        );
        assert!(serde_json::from_str::<UpdateChannel>("\"nightly\"").is_err());
    }

    #[test]
    fn official_endpoint_is_exact_for_both_repository_owners() {
        for repository in ["mbianchidev/denote", "denote-io/denote"] {
            validate_endpoint(
                &Url::parse(&format!(
                    "https://github.com/{repository}/releases/latest/download/latest.json"
                ))
                .expect("url"),
            )
            .expect("official endpoint");
        }
        for rejected in [
            "https://example.test/latest.json",
            "http://github.com/denote-io/denote/releases/latest/download/latest.json",
            "https://github.com/synthetic-owner/denote/releases/latest/download/latest.json",
            "https://github.com/denote-io/denote-fork/releases/latest/download/latest.json",
            "https://github.com/denote-io/denote/releases/latest/download/other.json",
        ] {
            assert!(
                validate_endpoint(&Url::parse(rejected).expect("url")).is_err(),
                "{rejected}"
            );
        }
    }

    #[test]
    fn release_contract_accepts_only_official_repositories() {
        let contract = |repository: &str| {
            format!(r#"{{"schemaVersion":1,"repository":"{repository}","updaterTargets":[]}}"#)
        };
        assert!(parse_release_contract(&contract("mbianchidev/denote")).is_ok());
        assert!(parse_release_contract(&contract("denote-io/denote")).is_ok());
        assert!(parse_release_contract(&contract("synthetic-owner/denote")).is_err());
        release_contract().expect("embedded release contract");
    }

    #[test]
    fn update_downloads_must_be_exact_official_release_assets() {
        let name = "Denote_1.2.3_aarch64.app.tar.gz";
        for repository in ["mbianchidev/denote", "denote-io/denote"] {
            let url = Url::parse(&format!(
                "https://github.com/{repository}/releases/download/v1.2.3/{name}"
            ))
            .expect("url");
            validate_download_url(&url, "1.2.3", name).expect("official download");
        }
        for rejected in [
            format!("https://github.com/synthetic-owner/denote/releases/download/v1.2.3/{name}"),
            format!("https://example.test/denote-io/denote/releases/download/v1.2.3/{name}"),
            format!("https://github.com/denote-io/denote/releases/download/v1.2.4/{name}"),
            format!("https://github.com/denote-io/denote/releases/download/v1.2.3/{name}?x=1"),
            format!("https://github.com/denote-io/denote/releases/download/v1.2.3/{name}#x"),
            "https://github.com/denote-io/denote/releases/download/v1.2.3/Other.tar.gz".to_string(),
        ] {
            assert!(
                validate_download_url(&Url::parse(&rejected).expect("url"), "1.2.3", name).is_err(),
                "{rejected}"
            );
        }
    }

    #[test]
    fn macos_bundle_path_is_derived_without_caller_input() {
        let path = app_bundle_from_executable(
            Path::new("/Applications/Denote.app/Contents/MacOS/denote"),
            "Denote",
        )
        .expect("bundle");
        assert_eq!(path, PathBuf::from("/Applications/Denote.app"));
        assert!(
            app_bundle_from_executable(
                Path::new("/Applications/Other.app/Contents/MacOS/denote"),
                "Denote",
            )
            .is_err()
        );
    }

    #[test]
    fn stale_recovery_copies_are_pruned_without_touching_other_cache_entries() {
        let root = tempfile::tempdir().expect("root");
        let cache = root.path().join("cache");
        prune_stale_recovery(&cache).expect("missing cache");

        let stale = cache.join("denote-update-recovery-sample/Denote.app/Contents");
        let other = cache.join("plugin-downloads");
        let marker = cache.join("denote-update-recovery-file");
        std::fs::create_dir_all(&stale).expect("stale copy");
        std::fs::create_dir_all(&other).expect("other entry");
        std::fs::write(stale.join("Info.plist"), "sample").expect("stale file");
        std::fs::write(&marker, "sample").expect("plain file");

        prune_stale_recovery(&cache).expect("prune");
        assert!(!cache.join("denote-update-recovery-sample").exists());
        assert!(other.is_dir());
        assert!(marker.is_file());
    }

    #[test]
    fn release_names_reject_paths() {
        assert_eq!(
            render_release_name("Denote_{version}_x64.dmg", "1.2.3").expect("name"),
            "Denote_1.2.3_x64.dmg"
        );
        assert!(render_release_name("../{version}", "1.2.3").is_err());
    }
}
