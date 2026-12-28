use std::collections::HashSet;

use semver::Version;
use sha2::{Digest, Sha256};

use crate::error::{AppError, AppResult};

use super::{
    package::validate_relative_path,
    sandbox::{current_platform, platform_executable_is_absolute, valid_host_pattern},
    settings::{default_settings, validate_settings},
    types::{MAX_PLUGIN_PACKAGE_BYTES, PLUGIN_API_VERSION, PluginBundle, PluginCatalogEntry},
};

const PLUGIN_CATEGORIES: &[&str] = &[
    "code",
    "productivity",
    "knowledge-management",
    "editor-writing",
    "diagrams-visualization",
    "collaboration",
    "accessibility",
    "security-privacy",
    "other",
];
// Versions published before the plugins moved to denote-io stay trusted, so
// previously installed plugins keep validating.
const RELEASE_ARTIFACT_PREFIX: &str = "https://github.com/mbianchidev/denote/releases/download/";
const RAW_ARTIFACT_PREFIX: &str = "https://raw.githubusercontent.com/mbianchidev/denote/";
const DENOTE_REPOSITORIES: &[&str] = &[
    "https://github.com/mbianchidev/denote",
    "https://github.com/denote-io/denote",
];
const PLUGIN_REPOSITORY_PREFIX: &str = "https://github.com/denote-io/denote-";

pub(crate) fn validate_catalog(catalog: &[PluginCatalogEntry]) -> AppResult<()> {
    let mut ids = HashSet::new();
    for entry in catalog {
        let id = &entry.manifest.id;
        if !ids.insert(id) {
            return Err(AppError::Plugin(format!(
                "Duplicate plugin ID in catalog: {id}"
            )));
        }
        validate_catalog_entry(entry)?;
        if !entry.provenance.trusted
            || entry.provenance.publisher_id != "denote"
            || entry.provenance.source_commit.len() != 40
            || !entry
                .provenance
                .source_commit
                .bytes()
                .all(|byte| byte.is_ascii_hexdigit())
            || !trusted_artifact_url(entry)
            || entry.manifest.publisher.name != "Denote"
            || !trusted_repository(entry)
        {
            return Err(AppError::Plugin(format!(
                "Invalid trusted provenance for plugin {id}"
            )));
        }
    }
    Ok(())
}

#[cfg(debug_assertions)]
pub(crate) fn validate_development_catalog_entry(entry: &PluginCatalogEntry) -> AppResult<()> {
    validate_catalog_entry(entry)?;
    if entry.provenance.trusted
        || entry.provenance.publisher_id != "development"
        || entry.artifact.url
            != format!(
                "denote-development://archive/{}-{}.tgz",
                entry.manifest.id, entry.manifest.version
            )
    {
        return Err(AppError::Plugin(format!(
            "Invalid development provenance for plugin {}",
            entry.manifest.id
        )));
    }
    Ok(())
}

fn validate_catalog_entry(entry: &PluginCatalogEntry) -> AppResult<()> {
    let id = &entry.manifest.id;
    if !valid_plugin_id(id) {
        return Err(AppError::Plugin(format!(
            "Invalid plugin ID in catalog: {id}"
        )));
    }
    if !PLUGIN_CATEGORIES.contains(&entry.manifest.category.as_str()) {
        return Err(AppError::Plugin(format!(
            "Invalid plugin category for {id}: {}",
            entry.manifest.category
        )));
    }
    if Version::parse(&entry.manifest.version).is_err()
        || entry.manifest.version.contains(['/', '\\'])
    {
        return Err(AppError::Plugin(format!(
            "Invalid plugin version in catalog for {id}: {}",
            entry.manifest.version
        )));
    }
    if entry.artifact.sha256.len() != 64
        || !entry
            .artifact
            .sha256
            .bytes()
            .all(|byte| byte.is_ascii_hexdigit())
        || entry.artifact.size_bytes == 0
        || entry.artifact.size_bytes > MAX_PLUGIN_PACKAGE_BYTES as u64
    {
        return Err(AppError::Plugin(format!(
            "Invalid artifact metadata for plugin {id}"
        )));
    }
    validate_relative_path(&entry.manifest.entrypoint)?;
    let has_diagram_permission = entry
        .manifest
        .permissions
        .iter()
        .any(|permission| permission.capability == "diagram-renderer");
    match (&entry.manifest.diagram_renderer, has_diagram_permission) {
        (Some(renderer), true) => {
            validate_relative_path(&renderer.entrypoint)?;
            if !renderer.entrypoint.starts_with("dist/")
                || renderer.entrypoint == entry.manifest.entrypoint
            {
                return Err(AppError::Plugin(format!(
                    "Invalid diagram renderer entrypoint for {id}"
                )));
            }
        }
        (None, true) => {
            return Err(AppError::Plugin(format!(
                "Plugin {id} requests diagram-renderer without an entrypoint"
            )));
        }
        (Some(_), false) => {
            return Err(AppError::Plugin(format!(
                "Plugin {id} declares a diagram renderer without permission"
            )));
        }
        (None, false) => {}
    }
    let has_reminder_permission = entry
        .manifest
        .permissions
        .iter()
        .any(|permission| permission.capability == "reminders");
    let has_notification_permission = entry
        .manifest
        .permissions
        .iter()
        .any(|permission| permission.capability == "notifications");
    if has_reminder_permission && !has_notification_permission {
        return Err(AppError::Plugin(format!(
            "Plugin {id} requests reminders without notifications"
        )));
    }
    let has_clocks = entry
        .manifest
        .permissions
        .iter()
        .any(|permission| permission.capability == "clocks");
    if has_clocks && !has_notification_permission {
        return Err(AppError::Plugin(format!(
            "Plugin {id} requests clocks without notifications"
        )));
    }
    if has_clocks
        && entry.manifest.permissions.iter().any(|permission| {
            matches!(
                permission.capability.as_str(),
                "structured-viewer"
                    | "kanban-board"
                    | "task-list"
                    | "text-sorter"
                    | "text-styling"
                    | "note-comments"
                    | "presentation"
                    | "note-graph"
                    | "calendar"
                    | "diagram-renderer"
                    | "code-intelligence"
                    | "tooling"
                    | "terminal"
            )
        })
    {
        return Err(AppError::Plugin(format!(
            "Plugin {id} combines clocks with content-based capabilities"
        )));
    }
    if entry.manifest.permissions.iter().any(|permission| {
        matches!(
            permission.capability.as_str(),
            "speech" | "credential-store" | "sync" | "assistant"
        )
    }) && entry.manifest.permissions.len() != 1
    {
        return Err(AppError::Plugin(
            "Sensitive tools require one isolated speech, credential-store, sync, or assistant permission"
                .into(),
        ));
    }
    validate_relative_path(&entry.manifest.documentation)?;
    validate_relative_path(&entry.manifest.icon)?;
    for legal in &entry.manifest.legal {
        validate_relative_path(legal)?;
    }
    for permission in &entry.manifest.permissions {
        match permission.capability.as_str() {
            "commands"
            | "sidebar"
            | "status"
            | "editor-decoration"
            | "emoji-picker"
            | "structured-viewer"
            | "kanban-board"
            | "task-list"
            | "text-sorter"
            | "text-styling"
            | "note-comments"
            | "presentation"
            | "speech"
            | "credential-store"
            | "sync"
            | "assistant"
            | "note-graph"
            | "calendar"
            | "reminders"
            | "time-tracking"
            | "clocks"
            | "diagram-renderer"
            | "note-events"
            | "project-context"
            | "code-intelligence"
            | "tooling"
            | "terminal"
            | "source-control"
            | "automatic-local-commit"
            | "automatic-git-push"
            | "git"
            | "workspace-read"
            | "workspace-write"
            | "clipboard-read"
            | "clipboard-write"
            | "notifications"
            | "secure-storage" => {
                if !permission.hosts.is_empty() || !permission.executables.is_empty() {
                    return Err(AppError::Plugin(format!(
                        "Unexpected permission constraints for {id}: {}",
                        permission.capability
                    )));
                }
            }
            "network" => {
                if permission.hosts.is_empty()
                    || permission
                        .hosts
                        .iter()
                        .any(|host| !valid_host_pattern(host))
                {
                    return Err(AppError::Plugin(format!(
                        "Invalid network host permission for {id}"
                    )));
                }
            }
            "process" => {
                if permission.executables.is_empty()
                    || permission
                        .executables
                        .iter()
                        .any(|(platform, executables)| {
                            !matches!(platform.as_str(), "macos" | "linux" | "windows")
                                || executables.is_empty()
                                || executables.iter().any(|executable| {
                                    !platform_executable_is_absolute(platform, executable)
                                })
                        })
                {
                    return Err(AppError::Plugin(format!(
                        "Invalid process executable permission for {id}"
                    )));
                }
            }
            capability => {
                return Err(AppError::Plugin(format!(
                    "Unsupported plugin capability for {id}: {capability}"
                )));
            }
        }
    }
    validate_settings(&entry.manifest, default_settings(&entry.manifest)).map(|_| ())
}

/// Each trusted plugin publishes from its own repository, such as
/// `denote.kanban` from `https://github.com/denote-io/denote-kanban`.
fn plugin_repository(id: &str) -> Option<String> {
    let name = id.strip_prefix("denote.")?;
    (!name.is_empty()
        && !name.starts_with('-')
        && !name.ends_with('-')
        && name
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-'))
    .then(|| format!("{PLUGIN_REPOSITORY_PREFIX}{name}"))
}

fn trusted_repository(entry: &PluginCatalogEntry) -> bool {
    DENOTE_REPOSITORIES.contains(&entry.manifest.repository.as_str())
        || plugin_repository(&entry.manifest.id)
            .is_some_and(|repository| entry.manifest.repository == repository)
}

fn trusted_artifact_url(entry: &PluginCatalogEntry) -> bool {
    let artifact_name = format!("{}-{}.tgz", entry.manifest.id, entry.manifest.version);
    if plugin_repository(&entry.manifest.id).is_some_and(|repository| {
        entry.artifact.url
            == format!(
                "{repository}/releases/download/v{}/{artifact_name}",
                entry.manifest.version
            )
    }) {
        return true;
    }
    let raw_url = format!(
        "{RAW_ARTIFACT_PREFIX}{}/plugin-artifacts/{artifact_name}",
        entry.provenance.source_commit
    );
    if entry.artifact.url == raw_url {
        return true;
    }
    let Some(release_path) = entry.artifact.url.strip_prefix(RELEASE_ARTIFACT_PREFIX) else {
        return false;
    };
    let Some((tag, name)) = release_path.split_once('/') else {
        return false;
    };
    name == artifact_name
        && !name.contains('/')
        && tag
            .strip_prefix('v')
            .is_some_and(|version| Version::parse(version).is_ok())
}

pub(crate) fn validate_bundles(
    bundles: &[PluginBundle],
    catalog: &[PluginCatalogEntry],
) -> AppResult<()> {
    let catalog_ids = catalog
        .iter()
        .map(|entry| entry.manifest.id.as_str())
        .collect::<HashSet<_>>();
    let mut bundle_ids = HashSet::new();
    let mut bundle_names = HashSet::new();
    for bundle in bundles {
        if !valid_stable_id(&bundle.id) || !bundle_ids.insert(bundle.id.as_str()) {
            return Err(AppError::Plugin(format!(
                "Invalid or duplicate plugin bundle ID: {}",
                bundle.id
            )));
        }
        let bundle_name = normalized_name(&bundle.name).ok_or_else(|| {
            AppError::Plugin(format!("Plugin bundle {} has an empty name", bundle.id))
        })?;
        if !bundle_names.insert(bundle_name) {
            return Err(AppError::Plugin(format!(
                "Duplicate plugin bundle name: {}",
                bundle.name
            )));
        }
        let mut categories = HashSet::new();
        for category in &bundle.categories {
            if !PLUGIN_CATEGORIES.contains(&category.as_str())
                || !categories.insert(category.as_str())
            {
                return Err(AppError::Plugin(format!(
                    "Invalid or duplicate category {category} in plugin bundle {}",
                    bundle.id
                )));
            }
        }
        if bundle.roles.is_empty() {
            return Err(AppError::Plugin(format!(
                "Plugin bundle {} must define at least one role",
                bundle.id
            )));
        }
        let mut role_ids = HashSet::new();
        let mut role_names = HashSet::new();
        for role in &bundle.roles {
            if !valid_stable_id(&role.id) || !role_ids.insert(role.id.as_str()) {
                return Err(AppError::Plugin(format!(
                    "Invalid or duplicate role ID {} in plugin bundle {}",
                    role.id, bundle.id
                )));
            }
            let normalized_role_name = normalized_name(&role.name).ok_or_else(|| {
                AppError::Plugin(format!(
                    "Role {} in plugin bundle {} has an empty name",
                    role.id, bundle.id
                ))
            })?;
            if !role_names.insert(normalized_role_name) {
                return Err(AppError::Plugin(format!(
                    "Duplicate role name {} in plugin bundle {}",
                    role.name, bundle.id
                )));
            }
            let mut candidates = HashSet::new();
            for candidate in &role.candidate_plugin_ids {
                if !candidates.insert(candidate.as_str()) {
                    return Err(AppError::Plugin(format!(
                        "Duplicate candidate {candidate} in plugin bundle {} role {}",
                        bundle.id, role.id
                    )));
                }
                if !catalog_ids.contains(candidate.as_str()) {
                    return Err(AppError::Plugin(format!(
                        "Unknown catalog plugin {candidate} in plugin bundle {} role {}",
                        bundle.id, role.id
                    )));
                }
            }
        }
    }
    Ok(())
}

pub(crate) fn catalog_fingerprint(catalog: &PluginCatalogEntry) -> AppResult<String> {
    let value = serde_json::to_vec(&(
        &catalog.manifest,
        &catalog.artifact,
        &catalog.provenance,
        &catalog.revoked,
    ))
    .map_err(|error| {
        AppError::Plugin(format!(
            "Unable to encode catalog fingerprint for {}: {error}",
            catalog.manifest.id
        ))
    })?;
    Ok(hex::encode(Sha256::digest(value)))
}

pub(crate) fn compatibility_error(catalog: &PluginCatalogEntry) -> Option<String> {
    compatibility_error_for_host(catalog, env!("CARGO_PKG_VERSION"))
}

pub(super) fn compatibility_error_for_host(
    catalog: &PluginCatalogEntry,
    host_version: &str,
) -> Option<String> {
    let manifest = &catalog.manifest;
    if let Some(revocation) = &catalog.revoked {
        return Some(format!(
            "Plugin {} version {} was revoked: {}",
            manifest.id, manifest.version, revocation.reason
        ));
    }
    if catalog.manifest.permissions.iter().any(|permission| {
        permission.capability == "process"
            && !permission.executables.contains_key(current_platform())
    }) {
        return Some(format!(
            "Plugin {} does not support process execution on {}.",
            manifest.id,
            current_platform()
        ));
    }
    if manifest.compatibility.api_version != PLUGIN_API_VERSION {
        return Some(format!(
            "Plugin {} requires API version {}, but Denote provides {}.",
            manifest.id, manifest.compatibility.api_version, PLUGIN_API_VERSION
        ));
    }
    let host = match Version::parse(host_version) {
        Ok(version) => version,
        Err(error) => {
            return Some(format!("Denote has an invalid host version: {error}."));
        }
    };
    let minimum = match Version::parse(&manifest.compatibility.minimum_denote_version) {
        Ok(version) => version,
        Err(error) => {
            return Some(format!(
                "Plugin {} has an invalid minimum Denote version: {error}.",
                manifest.id
            ));
        }
    };
    if host < minimum {
        return Some(format!(
            "Plugin {} requires Denote {} or newer.",
            manifest.id, manifest.compatibility.minimum_denote_version
        ));
    }
    if let Some(maximum_value) = manifest.compatibility.maximum_denote_version.as_deref() {
        let maximum = match Version::parse(maximum_value) {
            Ok(version) => version,
            Err(error) => {
                return Some(format!(
                    "Plugin {} has an invalid maximum Denote version: {error}.",
                    manifest.id
                ));
            }
        };
        if host >= maximum {
            return Some(format!(
                "Plugin {} requires a Denote version below {}.",
                manifest.id, maximum_value
            ));
        }
    }
    None
}

pub(crate) fn valid_plugin_id(value: &str) -> bool {
    value.contains('.')
        && value.bytes().all(|byte| {
            byte.is_ascii_lowercase() || byte.is_ascii_digit() || matches!(byte, b'.' | b'-')
        })
        && !value.starts_with(['.', '-'])
        && !value.ends_with(['.', '-'])
        && !value.contains("..")
        && !value.contains("--")
}

fn valid_stable_id(value: &str) -> bool {
    !value.is_empty()
        && value
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
        && !value.starts_with('-')
        && !value.ends_with('-')
        && !value.contains("--")
}

fn normalized_name(value: &str) -> Option<String> {
    let value = value.trim();
    (!value.is_empty()).then(|| value.to_lowercase())
}
