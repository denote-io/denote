use std::{
    collections::HashMap,
    fs,
    path::{Path, PathBuf},
    sync::{Arc, Mutex},
};

use base64::{Engine, engine::general_purpose::STANDARD};
use clipboard_rs::{Clipboard, ClipboardContext};
use fs2::FileExt as Fs2FileExt;
use tauri::{AppHandle, Emitter, Manager, Runtime, State};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_opener::OpenerExt;
use uuid::Uuid;
use zeroize::Zeroizing;

use crate::{
    app_links::{self, AppLinkResolution, ImportedAppLink},
    crypto::{self, EncryptionPhase},
    db::{self, AppState},
    default_vault,
    dialogs::{self, SelectionKind, SelectionOptions},
    error::{AppError, AppResult},
    models::{
        DocumentBatch, EncryptionSetupResult, FileEncoding, FileLineEnding, GitNotePreview,
        GitignoreStatusUpdate, HistoryRevision, KnownVault, KnownVaultFileBatch, LinkRewriteBatch,
        MarkdownViewMode, MoveEntryResult, NoteDocument, PdfDocument, ProjectConfiguration,
        RecoveryCodesResult, SaveOutcome, TabSessionState, TagColor, WelcomePagePreference,
        WorkspaceSnapshot,
    },
    plugins::git::{
        GitTransportPolicy,
        restore::{GitRestoreSource, containing_repository},
    },
    vault,
};

#[cfg(test)]
mod editor_performance_tests;

#[derive(Clone)]
pub struct FileClipboard(Arc<Mutex<Result<ClipboardContext, String>>>);

#[derive(Clone)]
pub struct LinkRewriteLeases(Arc<Mutex<HashMap<String, fs::File>>>);

impl LinkRewriteLeases {
    pub fn new() -> Self {
        Self(Arc::new(Mutex::new(HashMap::new())))
    }

    fn hold(&self, file: fs::File) -> AppResult<String> {
        let token = Uuid::new_v4().to_string();
        self.0
            .lock()
            .map_err(|_| AppError::State("Link rewrite lock is poisoned".to_string()))?
            .insert(token.clone(), file);
        Ok(token)
    }

    fn release(&self, token: &str) -> AppResult<()> {
        let lease = self
            .0
            .lock()
            .map_err(|_| AppError::State("Link rewrite lock is poisoned".to_string()))?
            .remove(token)
            .ok_or_else(|| AppError::State("Link rewrite lock is not active".to_string()))?;
        Fs2FileExt::unlock(&lease)?;
        Ok(())
    }
}

impl FileClipboard {
    pub fn new() -> Self {
        Self(Arc::new(Mutex::new(
            ClipboardContext::new().map_err(|error| error.to_string()),
        )))
    }

    fn copy_file<F>(&self, stage: F) -> AppResult<()>
    where
        F: FnOnce() -> AppResult<PathBuf>,
    {
        let clipboard = self
            .0
            .lock()
            .map_err(|_| AppError::Clipboard("File clipboard lock is poisoned".to_string()))?;
        let clipboard = clipboard
            .as_ref()
            .map_err(|error| AppError::Clipboard(error.clone()))?;
        let staged = stage()?;
        if let Err(error) = clipboard.set_files(vec![staged.to_string_lossy().into_owned()]) {
            let _ = vault::remove_staged_clipboard_file(&staged);
            return Err(AppError::Clipboard(error.to_string()));
        }
        if let (Some(parent), Some(cache_root)) =
            (staged.parent(), staged.parent().and_then(Path::parent))
            && let Err(error) = vault::remove_other_clipboard_files(cache_root, parent)
        {
            eprintln!("Unable to clean prior clipboard attachment files: {error}");
        }
        Ok(())
    }
}

pub(crate) fn active_key(
    state: &AppState,
    root: &std::path::Path,
) -> AppResult<Option<Zeroizing<[u8; 32]>>> {
    let Some(manifest) = crypto::load_manifest(root)? else {
        return Ok(None);
    };
    if manifest.phase != EncryptionPhase::Encrypted {
        return Err(AppError::Crypto(
            "Vault encryption maintenance is incomplete. Lock and unlock the vault to resume."
                .to_string(),
        ));
    }
    Ok(Some(state.vault_key()?))
}

pub(crate) fn populate_encryption_status(
    state: &State<'_, AppState>,
    snapshot: &mut WorkspaceSnapshot,
) -> AppResult<()> {
    snapshot.encryption =
        vault::encryption_status(&snapshot.vault_path, state.vault_is_unlocked()?)?;
    if !snapshot.encryption.enabled || snapshot.encryption.unlocked {
        let key = active_key(state, Path::new(&snapshot.vault_path))?;
        if vault::speech::recover(&state.db_path, &snapshot.vault_path, key.as_deref(), None)
            .is_err()
        {
            eprintln!(
                "Voice-note recovery needs attention. Open Speech to review unfinished audio; ordinary notes remain available."
            );
        }
    }
    if snapshot.encryption.enabled {
        let key = if snapshot.encryption.unlocked {
            active_key(state, Path::new(&snapshot.vault_path))?
        } else {
            None
        };
        vault::recompute_snapshot_ignored_paths(snapshot, key.as_deref());
    }
    Ok(())
}

pub(crate) fn seal_active_vault_before_switch(state: &State<'_, AppState>) -> AppResult<()> {
    let Some(root) = state.active_vault_optional()? else {
        return Ok(());
    };
    let Some(manifest) = crypto::load_manifest(&root)? else {
        return Ok(());
    };
    if manifest.phase == EncryptionPhase::Encrypted && state.vault_is_unlocked()? {
        let key = state.vault_key()?;
        vault::seal_vault_contents(&state.db_path, &root.to_string_lossy(), &key)?;
    }
    Ok(())
}

fn with_expected_project_configuration_vault<T>(
    state: &AppState,
    expected_vault_path: &str,
    operation: impl FnOnce(&Path) -> AppResult<T>,
) -> AppResult<T> {
    let _vault_access = state.write_vault_access()?;
    let root = state.active_vault()?;
    if root != Path::new(expected_vault_path) {
        return Err(AppError::State(format!(
            "Project configuration request belongs to vault \"{}\", but the active vault is \"{}\"",
            expected_vault_path,
            root.display()
        )));
    }
    operation(&root)
}

fn with_expected_vault_read<T>(
    state: &AppState,
    expected_vault_path: &Path,
    operation: impl FnOnce(&Path) -> AppResult<T>,
) -> AppResult<T> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    if root != expected_vault_path {
        return Err(AppError::State(format!(
            "Request belongs to vault \"{}\", but the active vault is \"{}\"",
            expected_vault_path.display(),
            root.display()
        )));
    }
    operation(&root)
}

#[tauri::command]
pub async fn get_last_vault<R: Runtime>(app: AppHandle<R>) -> AppResult<Option<WorkspaceSnapshot>> {
    run_blocking(move || {
        let state = app.state::<AppState>();
        let _vault_access = state.transition_vault_access()?;
        let Some(path) = vault::get_last_vault(&state.db_path)? else {
            return Ok(None);
        };
        let mut snapshot = vault::open_cached_vault(&state.db_path, &path)?;
        state.set_active_vault(snapshot.vault_path.clone().into())?;
        populate_encryption_status(&state, &mut snapshot)?;
        Ok(Some(snapshot))
    })
    .await
}

#[tauri::command]
pub fn list_known_vaults(state: State<'_, AppState>) -> AppResult<Vec<KnownVault>> {
    let _vault_access = state.read_vault_access()?;
    let connection = db::open(&state.db_path)?;
    let current = state.active_vault_optional()?;
    let mut vaults = db::list_known_vaults(&connection)?
        .into_iter()
        .map(|vault| {
            let path = std::path::Path::new(&vault.path);
            let available = path.is_dir();
            let current = current.as_deref() == Some(path);
            KnownVault {
                id: vault.id,
                name: vault.name,
                path: crate::paths::path_for_display(path),
                last_opened_at: vault.last_opened_at,
                available,
                current,
                default: vault.default,
            }
        })
        .collect::<Vec<_>>();
    vaults.sort_by_key(|vault| !vault.current);
    Ok(vaults)
}

#[tauri::command]
pub async fn list_known_vault_files<R: Runtime>(
    app: AppHandle<R>,
) -> AppResult<KnownVaultFileBatch> {
    run_blocking(move || {
        let state = app.state::<AppState>();
        let _vault_access = state.read_vault_access()?;
        let db_path = state.db_path.clone();
        let current = state.active_vault_optional()?;
        drop(_vault_access);
        vault::list_known_vault_files(&db_path, current.as_deref())
    })
    .await
}

#[tauri::command]
pub fn resolve_app_link(state: State<'_, AppState>, uri: String) -> AppResult<AppLinkResolution> {
    let _vault_access = state.read_vault_access()?;
    app_links::resolve(&state.db_path, &uri)
}

#[tauri::command]
pub async fn import_app_link_vault(
    app: AppHandle,
    state: State<'_, AppState>,
    plugins: State<'_, crate::plugins::PluginManager>,
    uri: String,
) -> AppResult<Option<ImportedAppLink>> {
    let target = app_links::linked_file(&uri)?;
    let containing_folder = target.parent().ok_or_else(|| {
        AppError::InvalidPath("The linked file has no containing folder".to_string())
    })?;
    let options = SelectionOptions::new("Choose the vault folder containing the linked file")
        .with_directory(containing_folder);
    let Some(selected) = dialogs::select(&app, SelectionKind::Folder, options).await? else {
        return Ok(None);
    };
    let (root, path) = app_links::vault_file_target(&selected, &target)?;
    let _tools = plugins.quiesce_native_tools()?;
    let _vault_access = state.transition_vault_access()?;
    seal_active_vault_before_switch(&state)?;
    let mut snapshot = vault::open_vault(&state.db_path, &root.to_string_lossy())?;
    state.set_active_vault(snapshot.vault_path.clone().into())?;
    populate_encryption_status(&state, &mut snapshot)?;
    Ok(Some(ImportedAppLink { snapshot, path }))
}

#[tauri::command]
pub fn open_known_vault(
    state: State<'_, AppState>,
    plugins: State<'_, crate::plugins::PluginManager>,
    vault_id: i64,
) -> AppResult<WorkspaceSnapshot> {
    let _tools = plugins.quiesce_native_tools()?;
    let _vault_access = state.transition_vault_access()?;
    let connection = db::open(&state.db_path)?;
    let path = db::known_vault_path(&connection, vault_id)?
        .ok_or_else(|| AppError::NotFound(format!("Vault {vault_id}")))?;
    let metadata = fs::symlink_metadata(&path).map_err(|error| {
        AppError::NotFound(format!("Vault folder is unavailable: {path} ({error})"))
    })?;
    if metadata_is_link(&metadata) || !metadata.is_dir() {
        return Err(AppError::NotFound(format!(
            "Vault folder is unavailable or unsafe: {path}"
        )));
    }
    seal_active_vault_before_switch(&state)?;
    let mut snapshot = vault::open_cached_vault(&state.db_path, &path)?;
    state.set_active_vault(snapshot.vault_path.clone().into())?;
    populate_encryption_status(&state, &mut snapshot)?;
    Ok(snapshot)
}

#[tauri::command]
pub fn delete_known_vault(
    app: AppHandle,
    state: State<'_, AppState>,
    vault_id: i64,
    trash_files: bool,
) -> AppResult<()> {
    let _vault_access = state.write_vault_access()?;
    let mut connection = db::open(&state.db_path)?;
    let vault = db::known_vault(&connection, vault_id)?
        .ok_or_else(|| AppError::NotFound(format!("Vault {vault_id}")))?;
    if vault.default {
        return Err(AppError::InvalidData(
            "The built-in Denote Welcome vault cannot be removed".to_string(),
        ));
    }
    let path = Path::new(&vault.path);
    if state.active_vault_optional()?.as_deref() == Some(path) {
        return Err(AppError::InvalidData(
            "Switch to another vault before removing this one".to_string(),
        ));
    }
    if path.is_dir() {
        let drafts = db::note_drafts(&connection, vault_id)?.len();
        if drafts > 0 {
            return Err(AppError::InvalidData(format!(
                "This vault has {drafts} unsaved draft{}. Open the vault and save or discard {} before removing it.",
                if drafts == 1 { "" } else { "s" },
                if drafts == 1 { "it" } else { "them" }
            )));
        }
    }
    if trash_files {
        let path = safe_vault_trash_path(&app, path)?;
        trash::delete(&path).map_err(|error| AppError::Trash(error.to_string()))?;
    }
    let scope = db::plugin_scope_id(&connection, vault_id)?;
    db::delete_known_vault(&mut connection, vault_id, &vault.path)?;
    crate::sensitive::assistant::forget_vault(&state.db_path, &scope)
}

fn safe_vault_trash_path(app: &AppHandle, stored_path: &Path) -> AppResult<PathBuf> {
    let home = app
        .path()
        .home_dir()
        .map_err(|error| AppError::State(format!("Unable to resolve home folder: {error}")))?;
    let app_data = app.path().app_data_dir().map_err(|error| {
        AppError::State(format!(
            "Unable to resolve application-data folder: {error}"
        ))
    })?;
    validate_vault_trash_path(stored_path, &home, &app_data)
}

fn validate_vault_trash_path(
    stored_path: &Path,
    home_path: &Path,
    app_data_path: &Path,
) -> AppResult<PathBuf> {
    let metadata = fs::symlink_metadata(stored_path)?;
    if metadata_is_link(&metadata) || !metadata.is_dir() {
        return Err(AppError::InvalidPath(format!(
            "Vault folder is not a regular directory: {}",
            stored_path.display()
        )));
    }
    let path = fs::canonicalize(stored_path)?;
    if path != stored_path || path.parent().is_none() || path.components().count() < 4 {
        return Err(AppError::InvalidPath(format!(
            "Vault folder cannot be moved to Trash: {}",
            stored_path.display()
        )));
    }
    let home = fs::canonicalize(home_path)?;
    let app_data = fs::canonicalize(app_data_path)?;
    if path == home || app_data.starts_with(&path) {
        return Err(AppError::InvalidPath(format!(
            "Refusing to move a system or application-data folder to Trash: {}",
            path.display()
        )));
    }
    Ok(path)
}

fn metadata_is_link(metadata: &fs::Metadata) -> bool {
    if metadata.file_type().is_symlink() {
        return true;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x400;
        return metadata.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0;
    }
    #[cfg(not(windows))]
    false
}

#[tauri::command]
pub async fn choose_vault(
    app: AppHandle,
    state: State<'_, AppState>,
    plugins: State<'_, crate::plugins::PluginManager>,
) -> AppResult<Option<WorkspaceSnapshot>> {
    let options = SelectionOptions::new("Choose a Denote vault");
    let Some(path) = dialogs::select(&app, SelectionKind::Folder, options).await? else {
        return Ok(None);
    };
    let _tools = plugins.quiesce_native_tools()?;
    let _vault_access = state.transition_vault_access()?;
    seal_active_vault_before_switch(&state)?;
    let mut snapshot = vault::open_vault(&state.db_path, &path.to_string_lossy())?;
    state.set_active_vault(snapshot.vault_path.clone().into())?;
    populate_encryption_status(&state, &mut snapshot)?;
    Ok(Some(snapshot))
}

#[tauri::command]
pub async fn refresh_vault(state: State<'_, AppState>) -> AppResult<WorkspaceSnapshot> {
    let (db_path, root, unlocked, key) = {
        let _vault_access = state.read_vault_access()?;
        let root = state.active_vault()?;
        let unlocked = state.vault_is_unlocked()?;
        let key = if unlocked {
            active_key(&state, &root)?
        } else {
            None
        };
        (state.db_path.clone(), root, unlocked, key)
    };
    run_blocking(move || {
        let mut snapshot = vault::refresh_vault(&db_path, &root.to_string_lossy())?;
        snapshot.encryption = vault::encryption_status(&snapshot.vault_path, unlocked)?;
        vault::recompute_snapshot_ignored_paths(&mut snapshot, key.as_deref());
        Ok(snapshot)
    })
    .await
}

fn refreshed_snapshot(state: &State<'_, AppState>) -> AppResult<WorkspaceSnapshot> {
    let root = state.active_vault()?;
    let mut snapshot = vault::refresh_vault(&state.db_path, &root.to_string_lossy())?;
    populate_encryption_status(state, &mut snapshot)?;
    Ok(snapshot)
}

fn finish_pending_encryption(
    state: &State<'_, AppState>,
    root: &std::path::Path,
    manifest: &mut crypto::EncryptionManifest,
    key: &[u8; 32],
) -> AppResult<()> {
    match manifest.phase {
        EncryptionPhase::Encrypting => {
            vault::encrypt_vault_contents(&state.db_path, &root.to_string_lossy(), key)?;
            crate::sensitive::assistant::seal_vault(state, root, key)?;
            manifest.phase = EncryptionPhase::Encrypted;
            crypto::save_manifest(root, manifest)?;
        }
        EncryptionPhase::Decrypting => {
            vault::decrypt_vault_contents(&state.db_path, &root.to_string_lossy(), key)?;
            crate::sensitive::assistant::unseal_vault(state, root, key);
            crypto::remove_manifest(root)?;
            state.clear_vault_key()?;
        }
        EncryptionPhase::Encrypted => {
            let skipped =
                vault::sweep_vault_encryption(&state.db_path, &root.to_string_lossy(), key)?;
            if skipped > 0 {
                eprintln!(
                    "Vault unlocked, but {skipped} file(s) could not be checked for encryption"
                );
            }
        }
    }
    Ok(())
}

#[tauri::command]
pub fn enable_vault_encryption(
    state: State<'_, AppState>,
    plugins: State<'_, crate::plugins::PluginManager>,
    password: String,
) -> AppResult<EncryptionSetupResult> {
    let _tools = plugins.quiesce_native_tools()?;
    let _vault_access = state.write_vault_access()?;
    let root = state.active_vault()?;
    let control_lock = vault::acquire_vault_control_lock(&root)?;
    if crypto::manifest_exists(&root) {
        return Err(AppError::Crypto(
            "Vault encryption is already enabled".to_string(),
        ));
    }
    let password = Zeroizing::new(password);
    let (mut manifest, vault_key, recovery_codes) = crypto::create_manifest(&password)?;
    crypto::save_manifest(&root, &manifest)?;
    drop(control_lock);
    let key = vault_key.copy_bytes();
    state.set_vault_key(vault_key)?;
    finish_pending_encryption(&state, &root, &mut manifest, &key)?;
    Ok(EncryptionSetupResult {
        snapshot: refreshed_snapshot(&state)?,
        recovery_codes,
    })
}

#[tauri::command]
pub fn unlock_vault_with_password(
    state: State<'_, AppState>,
    password: String,
) -> AppResult<WorkspaceSnapshot> {
    let _vault_access = state.write_vault_access()?;
    let root = state.active_vault()?;
    let control_lock = vault::acquire_vault_control_lock(&root)?;
    let mut manifest = crypto::load_manifest(&root)?
        .ok_or_else(|| AppError::Crypto("Vault encryption is not enabled".to_string()))?;
    let password = Zeroizing::new(password);
    let vault_key = crypto::unlock_with_password(&manifest, &password)?;
    drop(control_lock);
    let key = vault_key.copy_bytes();
    state.set_vault_key(vault_key)?;
    finish_pending_encryption(&state, &root, &mut manifest, &key)?;
    if let Err(error) =
        default_vault::add_missing_examples_after_unlock(&state.db_path, &root, &key)
    {
        eprintln!("Unable to add default-vault examples after unlock: {error}");
    }
    if let Err(error) =
        default_vault::add_missing_plugin_examples_after_unlock(&state.db_path, &root, &key)
    {
        eprintln!("Unable to add default-vault plugin examples after unlock: {error}");
    }
    refreshed_snapshot(&state)
}

#[tauri::command]
pub fn unlock_vault_with_recovery_code(
    state: State<'_, AppState>,
    recovery_code: String,
) -> AppResult<WorkspaceSnapshot> {
    let _vault_access = state.write_vault_access()?;
    let root = state.active_vault()?;
    let control_lock = vault::acquire_vault_control_lock(&root)?;
    let mut manifest = crypto::load_manifest(&root)?
        .ok_or_else(|| AppError::Crypto("Vault encryption is not enabled".to_string()))?;
    let recovery_code = Zeroizing::new(recovery_code);
    let vault_key = crypto::unlock_with_recovery_code(&mut manifest, &recovery_code)?;
    crypto::save_manifest(&root, &manifest)?;
    drop(control_lock);
    let key = vault_key.copy_bytes();
    state.set_vault_key(vault_key)?;
    finish_pending_encryption(&state, &root, &mut manifest, &key)?;
    if let Err(error) =
        default_vault::add_missing_examples_after_unlock(&state.db_path, &root, &key)
    {
        eprintln!("Unable to add default-vault examples after unlock: {error}");
    }
    if let Err(error) =
        default_vault::add_missing_plugin_examples_after_unlock(&state.db_path, &root, &key)
    {
        eprintln!("Unable to add default-vault plugin examples after unlock: {error}");
    }
    refreshed_snapshot(&state)
}

#[tauri::command]
pub fn lock_vault(
    state: State<'_, AppState>,
    plugins: State<'_, crate::plugins::PluginManager>,
) -> AppResult<WorkspaceSnapshot> {
    let _tools = plugins.quiesce_native_tools()?;
    let _vault_access = state.transition_vault_access()?;
    let root = state.active_vault()?;
    if let Some(manifest) = crypto::load_manifest(&root)?
        && manifest.phase == EncryptionPhase::Encrypted
    {
        let key = state.vault_key()?;
        vault::seal_vault_contents(&state.db_path, &root.to_string_lossy(), &key)?;
    }
    state.clear_vault_key()?;
    refreshed_snapshot(&state)
}

#[tauri::command]
pub fn change_vault_password(state: State<'_, AppState>, password: String) -> AppResult<()> {
    let _vault_access = state.write_vault_access()?;
    let root = state.active_vault()?;
    let _control_lock = vault::acquire_vault_control_lock(&root)?;
    let mut manifest = crypto::load_manifest(&root)?
        .ok_or_else(|| AppError::Crypto("Vault encryption is not enabled".to_string()))?;
    let key = active_key(&state, &root)?;
    let key = key.as_ref().ok_or_else(|| {
        AppError::Crypto("Unlock the vault before changing its password".to_string())
    })?;
    let password = Zeroizing::new(password);
    crypto::change_password(&mut manifest, key, &password)?;
    crypto::save_manifest(&root, &manifest)
}

#[tauri::command]
pub fn regenerate_vault_recovery_codes(
    state: State<'_, AppState>,
) -> AppResult<RecoveryCodesResult> {
    let _vault_access = state.write_vault_access()?;
    let root = state.active_vault()?;
    let _control_lock = vault::acquire_vault_control_lock(&root)?;
    let mut manifest = crypto::load_manifest(&root)?
        .ok_or_else(|| AppError::Crypto("Vault encryption is not enabled".to_string()))?;
    let key = active_key(&state, &root)?;
    let key = key.as_ref().ok_or_else(|| {
        AppError::Crypto("Unlock the vault before generating recovery codes".to_string())
    })?;
    let recovery_codes = crypto::regenerate_recovery_codes(&mut manifest, key)?;
    crypto::save_manifest(&root, &manifest)?;
    Ok(RecoveryCodesResult {
        remaining_recovery_codes: manifest.recovery.len(),
        recovery_codes,
    })
}

#[tauri::command]
pub fn disable_vault_encryption(state: State<'_, AppState>) -> AppResult<WorkspaceSnapshot> {
    let _vault_access = state.write_vault_access()?;
    let root = state.active_vault()?;
    let control_lock = vault::acquire_vault_control_lock(&root)?;
    let mut manifest = crypto::load_manifest(&root)?
        .ok_or_else(|| AppError::Crypto("Vault encryption is not enabled".to_string()))?;
    let key = active_key(&state, &root)?
        .ok_or_else(|| AppError::Crypto("Unlock the vault before decrypting it".to_string()))?;
    manifest.phase = EncryptionPhase::Decrypting;
    crypto::save_manifest(&root, &manifest)?;
    drop(control_lock);
    vault::decrypt_vault_contents(&state.db_path, &root.to_string_lossy(), &key)?;
    crate::sensitive::assistant::unseal_vault(&state, &root, &key);
    crypto::remove_manifest(&root)?;
    state.clear_vault_key()?;
    refreshed_snapshot(&state)
}

#[tauri::command]
pub fn copy_file_path(app: AppHandle, state: State<'_, AppState>, path: String) -> AppResult<()> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    let absolute_path = vault::absolute_entry_path(&root.to_string_lossy(), &path)?;
    app.clipboard()
        .write_text(absolute_path)
        .map_err(|error| AppError::Clipboard(error.to_string()))
}

#[tauri::command]
pub fn resolve_file_path(state: State<'_, AppState>, path: String) -> AppResult<String> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    vault::absolute_entry_path(&root.to_string_lossy(), &path)
}

#[tauri::command]
pub async fn read_clipboard_text(app: AppHandle) -> AppResult<String> {
    run_blocking(move || {
        let text = app
            .clipboard()
            .read_text()
            .map_err(|error| AppError::Clipboard(error.to_string()))?;
        if text.len() > 40 * 1024 * 1024 {
            return Err(AppError::InvalidData(
                "Clipboard text is larger than the paste limit".to_string(),
            ));
        }
        Ok(text)
    })
    .await
}

#[tauri::command]
pub fn copy_file_content(app: AppHandle, content: String) -> AppResult<()> {
    if content.len() > 40 * 1024 * 1024 {
        return Err(AppError::InvalidData(
            "File content is larger than the clipboard limit".to_string(),
        ));
    }

    app.clipboard()
        .write_text(content)
        .map_err(|error| AppError::Clipboard(error.to_string()))
}

#[tauri::command]
pub fn open_external_uri(app: AppHandle, uri: String) -> AppResult<()> {
    let normalized = normalize_external_uri(&uri)?;
    app.opener()
        .open_url(normalized, None::<String>)
        .map_err(|error| AppError::State(format!("Unable to open external link: {error}")))
}

fn normalize_external_uri(uri: &str) -> AppResult<String> {
    let uri = uri.trim();
    if uri.chars().any(char::is_control) {
        return Err(AppError::InvalidData(
            "External links cannot contain control characters".to_string(),
        ));
    }
    let (scheme, target) = uri
        .split_once(':')
        .ok_or_else(|| AppError::InvalidData("External link is missing a protocol".to_string()))?;
    if scheme.is_empty()
        || !scheme.chars().enumerate().all(|(index, character)| {
            if index == 0 {
                character.is_ascii_alphabetic()
            } else {
                character.is_ascii_alphanumeric() || matches!(character, '+' | '-' | '.')
            }
        })
    {
        return Err(AppError::InvalidData(
            "External link has an invalid protocol".to_string(),
        ));
    }
    let scheme = scheme.to_ascii_lowercase();
    if matches!(
        scheme.as_str(),
        "javascript" | "data" | "vbscript" | "blob" | "about" | "file"
    ) {
        return Err(AppError::InvalidData(format!(
            "External protocol is not allowed: {scheme}"
        )));
    }
    let valid_target = match scheme.as_str() {
        "http" | "https" => target.starts_with("//") && target.len() > 2,
        "mailto" | "tel" => !target.is_empty(),
        _ => target.starts_with("//") && target.len() > 2,
    };
    if !valid_target {
        return Err(AppError::InvalidData(format!(
            "External link is invalid for protocol {scheme}"
        )));
    }
    Ok(format!("{scheme}:{target}"))
}

#[tauri::command]
pub async fn copy_file_for_attachment(
    app: AppHandle,
    state: State<'_, AppState>,
    file_clipboard: State<'_, FileClipboard>,
    path: String,
    content: String,
    encoding: FileEncoding,
    line_ending: FileLineEnding,
) -> AppResult<()> {
    let root = {
        let _vault_access = state.read_vault_access()?;
        state.active_vault()?
    };
    let app_cache_dir = app
        .path()
        .app_cache_dir()
        .map_err(|error| AppError::State(format!("Unable to resolve app cache: {error}")))?;
    let file_clipboard = file_clipboard.inner().clone();
    run_blocking(move || {
        file_clipboard.copy_file(|| {
            vault::stage_clipboard_file(
                &root.to_string_lossy(),
                &path,
                &content,
                encoding,
                line_ending,
                &app_cache_dir,
            )
        })
    })
    .await
}

#[tauri::command]
pub async fn read_note<R: Runtime>(
    app: AppHandle<R>,
    path: String,
    // False when Denote reloads an already open note by itself.
    record_open: Option<bool>,
) -> AppResult<NoteDocument> {
    run_vault_read(app, move |state, root| {
        let key = active_key(state, root)?;
        let read = if record_open.unwrap_or(true) {
            vault::read_note
        } else {
            vault::read_note_without_recording
        };
        read(
            &state.db_path,
            &root.to_string_lossy(),
            &path,
            key.as_deref(),
        )
    })
    .await
}

#[tauri::command]
pub async fn read_note_comments<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
) -> AppResult<vault::NoteCommentsSnapshot> {
    let manager = app.state::<crate::plugins::PluginManager>().inner().clone();
    run_vault_read(app, move |state, root| {
        manager.enabled_permission(&plugin_id, "note-comments")?;
        if root != Path::new(&workspace_scope) {
            return Err(AppError::State(
                "Comments request expired after a vault switch".into(),
            ));
        }
        let key = active_key(state, root)?;
        vault::read_note_comments(&root.to_string_lossy(), key.as_deref())
    })
    .await
}

#[tauri::command]
pub async fn save_note_comments<R: Runtime>(
    app: AppHandle<R>,
    plugin_id: String,
    workspace_scope: String,
    note_path: String,
    expected_note_hash: String,
    expected_hash: String,
    document: vault::NoteCommentsDocument,
) -> AppResult<vault::NoteCommentsSnapshot> {
    let manager = app.state::<crate::plugins::PluginManager>().inner().clone();
    run_vault_read(app, move |state, root| {
        manager.enabled_permission(&plugin_id, "note-comments")?;
        if root != Path::new(&workspace_scope) {
            return Err(AppError::State(
                "Comments action expired after a vault switch".into(),
            ));
        }
        let key = active_key(state, root)?;
        vault::save_note_comments(
            &root.to_string_lossy(),
            &note_path,
            &expected_note_hash,
            &expected_hash,
            document,
            key.as_deref(),
        )
    })
    .await
}

#[tauri::command]
pub async fn read_pdf<R: Runtime>(app: AppHandle<R>, path: String) -> AppResult<PdfDocument> {
    run_vault_read(app, move |state, root| {
        let key = active_key(state, root)?;
        vault::read_pdf(
            &state.db_path,
            &root.to_string_lossy(),
            &path,
            key.as_deref(),
        )
    })
    .await
}

/// Starts reporting outside changes to the open vault, replacing any earlier
/// vault. Nothing is reported while the app is locked.
#[tauri::command]
pub async fn watch_vault<R: Runtime>(app: AppHandle<R>) -> AppResult<()> {
    let root = app.state::<AppState>().active_vault()?;
    run_blocking(move || {
        let emitter = app.clone();
        app.state::<crate::vault_watcher::VaultWatcher>()
            .watch(&root, move |change| {
                if emitter.state::<AppState>().app_lock.is_locked() {
                    return;
                }
                if let Err(error) = emitter.emit(crate::vault_watcher::VAULT_CHANGED_EVENT, change)
                {
                    eprintln!("Unable to report an outside vault change: {error}");
                }
            })
    })
    .await
}

#[tauri::command]
pub async fn inspect_vault_paths<R: Runtime>(
    app: AppHandle<R>,
    paths: Vec<String>,
    hashed_paths: Vec<String>,
) -> AppResult<Vec<vault::external::DiskPathStatus>> {
    run_vault_read(app, move |state, root| {
        let key = active_key(state, root)?;
        vault::external::inspect_paths(
            &root.to_string_lossy(),
            &paths,
            &hashed_paths,
            key.as_deref(),
        )
    })
    .await
}

/// Drafts must stay reachable when the vault folder is gone, so the key comes
/// from the unlocked session instead of the manifest inside that folder.
fn draft_key(state: &AppState) -> AppResult<Option<Zeroizing<[u8; 32]>>> {
    if state.vault_is_unlocked()? {
        state.vault_key().map(Some)
    } else {
        Ok(None)
    }
}

#[tauri::command]
pub async fn save_note_draft<R: Runtime>(
    app: AppHandle<R>,
    path: String,
    content: String,
    encoding: FileEncoding,
    line_ending: FileLineEnding,
    base_hash: Option<String>,
) -> AppResult<()> {
    run_vault_read(app, move |state, root| {
        vault::external::save_draft(
            &state.db_path,
            &root.to_string_lossy(),
            &path,
            &content,
            encoding,
            line_ending,
            base_hash.as_deref(),
            draft_key(state)?.as_deref(),
        )
    })
    .await
}

#[tauri::command]
pub async fn list_note_drafts<R: Runtime>(
    app: AppHandle<R>,
) -> AppResult<Vec<vault::external::NoteDraft>> {
    run_vault_read(app, move |state, root| {
        vault::external::list_drafts(
            &state.db_path,
            &root.to_string_lossy(),
            draft_key(state)?.as_deref(),
        )
    })
    .await
}

#[tauri::command]
pub async fn discard_note_draft<R: Runtime>(app: AppHandle<R>, path: String) -> AppResult<()> {
    run_vault_read(app, move |state, root| {
        vault::external::discard_draft(&state.db_path, &root.to_string_lossy(), &path)
    })
    .await
}

#[tauri::command]
pub async fn recreate_note<R: Runtime>(
    app: AppHandle<R>,
    path: String,
    content: String,
    encoding: FileEncoding,
    line_ending: FileLineEnding,
) -> AppResult<vault::external::RecreatedNote> {
    run_vault_read(app, move |state, root| {
        let key = active_key(state, root)?;
        vault::external::recreate_note(
            &state.db_path,
            &root.to_string_lossy(),
            &path,
            &content,
            encoding,
            line_ending,
            key.as_deref(),
        )
    })
    .await
}

#[tauri::command]
pub async fn save_note_draft_copy<R: Runtime>(
    app: AppHandle<R>,
    path: String,
    content: String,
    encoding: FileEncoding,
    line_ending: FileLineEnding,
) -> AppResult<String> {
    run_vault_read(app, move |state, root| {
        let key = active_key(state, root)?;
        vault::external::save_draft_copy(
            &root.to_string_lossy(),
            &path,
            &content,
            encoding,
            line_ending,
            key.as_deref(),
        )
    })
    .await
}

/// Looks one note up in Git and returns it for review. Nothing is written to
/// the vault, and the remote is contacted only when the user asked for it.
#[tauri::command]
pub async fn preview_note_from_git(
    app: AppHandle,
    path: String,
    source: GitRestoreSource,
) -> AppResult<Option<GitNotePreview>> {
    let (root, key) = {
        let state = app.state::<AppState>();
        let _vault_access = state.read_vault_access()?;
        let root = state.active_vault()?;
        let key = active_key(&state, &root)?;
        (root, key)
    };
    let manager = app.state::<crate::plugins::PluginManager>().inner().clone();
    run_blocking(move || {
        let repository = containing_repository(&root, &path).ok_or_else(|| {
            AppError::NotFound("This note is not inside a Git repository".to_string())
        })?;
        let in_repository = root
            .join(&path)
            .strip_prefix(&repository)
            .map_err(|_| AppError::InvalidPath(path.clone()))?
            .to_string_lossy()
            .replace('\\', "/");
        manager
            .find_note_in_git(
                &repository,
                &in_repository,
                source,
                GitTransportPolicy::RemoteOnly,
            )?
            .map(|version| vault::external::git_note_preview(version, key.as_deref()))
            .transpose()
    })
    .await
}

#[tauri::command]
pub async fn save_note<R: Runtime>(
    app: AppHandle<R>,
    path: String,
    content: String,
    encoding: FileEncoding,
    line_ending: FileLineEnding,
    reason: Option<String>,
    expected_hash: Option<String>,
) -> AppResult<SaveOutcome> {
    run_vault_read(app, move |state, root| {
        let key = active_key(state, root)?;
        vault::save_note(
            &state.db_path,
            &root.to_string_lossy(),
            &path,
            &content,
            encoding,
            line_ending,
            reason.as_deref().unwrap_or("autosave"),
            expected_hash.as_deref(),
            key.as_deref(),
        )
    })
    .await
}

#[tauri::command]
pub fn create_entry(
    state: State<'_, AppState>,
    parent_path: String,
    name: String,
    directory: bool,
) -> AppResult<crate::models::FileNode> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    let key = active_key(&state, &root)?;
    vault::create_entry(
        &state.db_path,
        &root.to_string_lossy(),
        &parent_path,
        &name,
        directory,
        key.as_deref(),
    )
}

#[tauri::command]
pub fn duplicate_file(
    state: State<'_, AppState>,
    path: String,
) -> AppResult<crate::models::FileNode> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    let key = active_key(&state, &root)?;
    vault::duplicate_file(
        &state.db_path,
        &root.to_string_lossy(),
        &path,
        key.as_deref(),
    )
}

#[tauri::command]
pub fn rename_entry(
    state: State<'_, AppState>,
    leases: State<'_, LinkRewriteLeases>,
    path: String,
    new_name: String,
) -> AppResult<MoveEntryResult> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    let lease = vault::acquire_link_rewrite_lock(&root)?;
    let path = vault::rename_entry(&state.db_path, &root.to_string_lossy(), &path, &new_name)?;
    Ok(MoveEntryResult {
        path,
        rewrite_token: leases.hold(lease)?,
    })
}

#[tauri::command]
pub fn move_entry(
    state: State<'_, AppState>,
    leases: State<'_, LinkRewriteLeases>,
    path: String,
    target_parent_path: String,
) -> AppResult<MoveEntryResult> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    let lease = vault::acquire_link_rewrite_lock(&root)?;
    let path = vault::move_entry(
        &state.db_path,
        &root.to_string_lossy(),
        &path,
        &target_parent_path,
    )?;
    Ok(MoveEntryResult {
        path,
        rewrite_token: leases.hold(lease)?,
    })
}

#[tauri::command]
pub fn finish_link_rewrite(
    leases: State<'_, LinkRewriteLeases>,
    rewrite_token: String,
) -> AppResult<()> {
    leases.release(&rewrite_token)
}

#[tauri::command]
pub fn trash_entry(
    state: State<'_, AppState>,
    path: String,
) -> AppResult<crate::models::TrashItem> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    vault::trash_entry(&state.db_path, &root.to_string_lossy(), &path)
}

#[tauri::command]
pub fn restore_trash_item(
    state: State<'_, AppState>,
    item_id: i64,
) -> AppResult<crate::models::FileNode> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    vault::restore_trash_item(&state.db_path, &root.to_string_lossy(), item_id)
}

#[tauri::command]
pub fn empty_trash(state: State<'_, AppState>) -> AppResult<usize> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    vault::empty_trash(&state.db_path, &root.to_string_lossy())
}

#[tauri::command]
pub fn prepare_exit(state: State<'_, AppState>) -> AppResult<()> {
    let _vault_access = state.write_vault_access()?;
    seal_active_vault_for_exit(&state)
}

fn seal_active_vault_for_exit(state: &AppState) -> AppResult<()> {
    if let Some(root) = state.active_vault_optional()?
        && let Some(manifest) = crypto::load_manifest(&root)?
        && manifest.phase == EncryptionPhase::Encrypted
        && state.vault_is_unlocked()?
    {
        let key = state.vault_key()?;
        vault::seal_vault_contents(&state.db_path, &root.to_string_lossy(), &key)?;
    }
    Ok(())
}

#[tauri::command]
pub fn complete_exit(app: AppHandle, state: State<'_, AppState>) -> AppResult<()> {
    if state.app_lock.is_locked() {
        state.allow_exit();
        app.exit(0);
        return Ok(());
    }
    let _vault_access = state.write_vault_access()?;
    seal_active_vault_for_exit(&state)?;
    state.allow_exit();
    app.exit(0);
    Ok(())
}

#[tauri::command]
pub fn set_bookmark(state: State<'_, AppState>, path: String, bookmarked: bool) -> AppResult<()> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    vault::set_bookmark(&state.db_path, &root.to_string_lossy(), &path, bookmarked)
}

#[tauri::command]
pub async fn record_edit<R: Runtime>(
    app: AppHandle<R>,
    path: String,
) -> AppResult<crate::models::NoteStats> {
    run_vault_read(app, move |state, root| {
        vault::record_edit(&state.db_path, &root.to_string_lossy(), &path)
    })
    .await
}

#[tauri::command]
pub fn set_entry_order(state: State<'_, AppState>, paths: Vec<String>) -> AppResult<()> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    vault::set_entry_order(&state.db_path, &root.to_string_lossy(), &paths)
}

#[tauri::command]
pub fn set_entry_pinned(state: State<'_, AppState>, path: String, pinned: bool) -> AppResult<()> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    vault::set_entry_pinned(&state.db_path, &root.to_string_lossy(), &path, pinned)
}

#[tauri::command]
pub fn set_tag_color(
    state: State<'_, AppState>,
    tag: String,
    color: String,
) -> AppResult<TagColor> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    vault::set_tag_color(&state.db_path, &root.to_string_lossy(), &tag, &color)
}

#[tauri::command]
pub fn set_vault_markdown_view_mode(
    state: State<'_, AppState>,
    mode: MarkdownViewMode,
) -> AppResult<()> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    vault::set_vault_markdown_view_mode(&state.db_path, &root.to_string_lossy(), mode)
}

#[tauri::command]
pub fn set_restore_tabs(state: State<'_, AppState>, enabled: bool) -> AppResult<()> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    vault::set_restore_tabs(&state.db_path, &root.to_string_lossy(), enabled)
}

#[tauri::command]
pub fn set_welcome_page_path(
    state: State<'_, AppState>,
    path: Option<String>,
) -> AppResult<WelcomePagePreference> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    vault::set_welcome_page_path(&state.db_path, &root.to_string_lossy(), path.as_deref())
}

#[tauri::command]
pub fn mark_project_root(
    state: State<'_, AppState>,
    expected_vault_path: String,
    path: String,
) -> AppResult<ProjectConfiguration> {
    with_expected_project_configuration_vault(&state, &expected_vault_path, |root| {
        vault::mark_project_root(&state.db_path, &root.to_string_lossy(), &path)
    })
}

#[tauri::command]
pub fn unmark_project_root(
    state: State<'_, AppState>,
    expected_vault_path: String,
    project_root_id: String,
) -> AppResult<ProjectConfiguration> {
    with_expected_project_configuration_vault(&state, &expected_vault_path, |root| {
        vault::unmark_project_root(&state.db_path, &root.to_string_lossy(), &project_root_id)
    })
}

#[tauri::command]
pub fn mark_project_workspace(
    state: State<'_, AppState>,
    expected_vault_path: String,
    path: String,
) -> AppResult<ProjectConfiguration> {
    with_expected_project_configuration_vault(&state, &expected_vault_path, |root| {
        vault::mark_project_workspace(&state.db_path, &root.to_string_lossy(), &path)
    })
}

#[tauri::command]
pub fn unmark_project_workspace(
    state: State<'_, AppState>,
    expected_vault_path: String,
    project_workspace_id: String,
) -> AppResult<ProjectConfiguration> {
    with_expected_project_configuration_vault(&state, &expected_vault_path, |root| {
        vault::unmark_project_workspace(
            &state.db_path,
            &root.to_string_lossy(),
            &project_workspace_id,
        )
    })
}

#[tauri::command]
pub fn dismiss_git_project_suggestion(
    state: State<'_, AppState>,
    expected_vault_path: String,
) -> AppResult<ProjectConfiguration> {
    with_expected_project_configuration_vault(&state, &expected_vault_path, |root| {
        vault::dismiss_git_project_suggestion(&state.db_path, &root.to_string_lossy())
    })
}

#[tauri::command]
pub fn refresh_project_configuration(
    state: State<'_, AppState>,
    expected_vault_path: String,
) -> AppResult<ProjectConfiguration> {
    with_expected_project_configuration_vault(&state, &expected_vault_path, |root| {
        vault::refresh_project_configuration(&state.db_path, &root.to_string_lossy())
    })
}

#[tauri::command]
pub fn refresh_gitignore_status(
    state: State<'_, AppState>,
    expected_vault_path: String,
    scope_paths: Vec<String>,
) -> AppResult<GitignoreStatusUpdate> {
    with_expected_vault_read(&state, Path::new(&expected_vault_path), |root| {
        let key = if state.vault_is_unlocked()? {
            active_key(&state, root)?
        } else {
            None
        };
        vault::refresh_gitignore_status(
            &state.db_path,
            &root.to_string_lossy(),
            scope_paths,
            key.as_deref(),
        )
    })
}

#[tauri::command]
pub fn save_tab_session(state: State<'_, AppState>, session: TabSessionState) -> AppResult<()> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    vault::save_tab_session(&state.db_path, &root.to_string_lossy(), &session)
}

#[tauri::command]
pub fn list_history(state: State<'_, AppState>, path: String) -> AppResult<Vec<HistoryRevision>> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    let key = active_key(&state, &root)?;
    vault::list_history(
        &state.db_path,
        &root.to_string_lossy(),
        &path,
        key.as_deref(),
    )
}

#[tauri::command]
pub fn restore_revision(
    state: State<'_, AppState>,
    path: String,
    revision_id: i64,
) -> AppResult<NoteDocument> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    let key = active_key(&state, &root)?;
    vault::restore_revision(
        &state.db_path,
        &root.to_string_lossy(),
        &path,
        revision_id,
        key.as_deref(),
    )
}

#[tauri::command]
pub async fn list_search_documents<R: Runtime>(
    app: AppHandle<R>,
    paths: Option<Vec<String>>,
    max_bytes: Option<usize>,
    include_hidden: Option<bool>,
) -> AppResult<DocumentBatch> {
    let include_hidden = include_hidden.unwrap_or(false);
    run_vault_scan(app, move |database, root, key| {
        if let Some(paths) = paths {
            vault::list_search_documents_at_paths(
                database,
                &root.to_string_lossy(),
                &paths,
                max_bytes.unwrap_or(64 * 1024 * 1024),
                include_hidden,
                key,
            )
        } else {
            vault::list_search_documents(database, &root.to_string_lossy(), include_hidden, key)
        }
    })
    .await
}

#[tauri::command]
pub async fn list_editable_documents<R: Runtime>(app: AppHandle<R>) -> AppResult<DocumentBatch> {
    run_vault_scan(app, move |database, root, key| {
        vault::list_editable_documents(database, &root.to_string_lossy(), key)
    })
    .await
}

#[tauri::command]
pub async fn list_link_rewrite_documents<R: Runtime>(
    app: AppHandle<R>,
) -> AppResult<LinkRewriteBatch> {
    run_vault_scan(app, move |database, root, key| {
        vault::list_link_rewrite_documents(database, &root.to_string_lossy(), key)
    })
    .await
}

async fn run_vault_scan<R, T, F>(app: AppHandle<R>, operation: F) -> AppResult<T>
where
    R: Runtime,
    T: Send + 'static,
    F: FnOnce(&Path, &Path, Option<&[u8; 32]>) -> AppResult<T> + Send + 'static,
{
    let expected_vault = app.state::<AppState>().active_vault()?;
    run_blocking(move || {
        let state = app.state::<AppState>();
        let (database, root, key) = with_expected_vault_read(&state, &expected_vault, |root| {
            Ok((
                state.db_path.clone(),
                root.to_path_buf(),
                active_key(&state, root)?,
            ))
        })?;
        operation(&database, &root, key.as_deref())
    })
    .await
}

async fn run_blocking<T, F>(operation: F) -> AppResult<T>
where
    T: Send + 'static,
    F: FnOnce() -> AppResult<T> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(operation)
        .await
        .map_err(|error| AppError::State(format!("Background task failed: {error}")))?
}

pub(crate) async fn run_vault_read<R, T, F>(app: AppHandle<R>, operation: F) -> AppResult<T>
where
    R: Runtime,
    T: Send + 'static,
    F: FnOnce(&AppState, &Path) -> AppResult<T> + Send + 'static,
{
    let expected_vault = app.state::<AppState>().active_vault()?;
    run_blocking(move || {
        let state = app.state::<AppState>();
        // Acquire and retain the access guard on the worker, never the UI thread.
        with_expected_vault_read(&state, &expected_vault, |root| operation(&state, root))
    })
    .await
}

#[tauri::command]
pub async fn read_image_data_url<R: Runtime>(
    app: AppHandle<R>,
    note_path: Option<String>,
    image_source: String,
) -> AppResult<String> {
    run_vault_read(app, move |state, root| {
        let key = active_key(state, root)?;
        vault::read_image_data_url(
            &state.db_path,
            &root.to_string_lossy(),
            note_path.as_deref(),
            &image_source,
            key.as_deref(),
        )
    })
    .await
}

/// Files dropped on the window from the operating system. The host records
/// the paths from the native drop event so the renderer only chooses the
/// destination folder and can never name an arbitrary source path.
#[derive(Default)]
pub struct DroppedFiles(Mutex<Option<(std::time::Instant, Vec<PathBuf>)>>);

const DROPPED_FILES_LIFETIME: std::time::Duration = std::time::Duration::from_secs(30);

impl DroppedFiles {
    pub fn record(&self, paths: Vec<PathBuf>) {
        match self.0.lock() {
            Ok(mut slot) => *slot = Some((std::time::Instant::now(), paths)),
            Err(_) => eprintln!("Unable to record dropped files: the drop lock is poisoned"),
        }
    }

    fn take(&self) -> AppResult<Vec<PathBuf>> {
        let mut slot = self
            .0
            .lock()
            .map_err(|_| AppError::State("The dropped files lock is poisoned".to_string()))?;
        match slot.take() {
            Some((recorded, paths)) if recorded.elapsed() <= DROPPED_FILES_LIFETIME => Ok(paths),
            _ => Err(AppError::State(
                "The dropped files are no longer available. Drop them again.".to_string(),
            )),
        }
    }
}

/// Clipboard image formats saved byte for byte, in preference order.
#[cfg(target_os = "macos")]
const CLIPBOARD_IMAGE_FORMATS: &[(&str, &str)] = &[
    ("public.png", "png"),
    ("public.jpeg", "jpg"),
    ("com.compuserve.gif", "gif"),
    ("public.tiff", "tiff"),
];
#[cfg(target_os = "windows")]
const CLIPBOARD_IMAGE_FORMATS: &[(&str, &str)] = &[("PNG", "png"), ("JFIF", "jpg"), ("GIF", "gif")];
#[cfg(not(any(target_os = "macos", target_os = "windows")))]
const CLIPBOARD_IMAGE_FORMATS: &[(&str, &str)] = &[
    ("image/png", "png"),
    ("image/jpeg", "jpg"),
    ("image/gif", "gif"),
    ("image/webp", "webp"),
];

fn import_into_folder(
    state: &AppState,
    parent_path: &str,
    read: impl FnOnce(&Path, Option<&[u8; 32]>) -> AppResult<Vec<vault::ImportedFile>>,
) -> AppResult<Vec<crate::models::FileNode>> {
    let _vault_access = state.read_vault_access()?;
    let root = state.active_vault()?;
    let key = active_key(state, &root)?;
    let files = read(&root, key.as_deref())?;
    vault::import_files(
        &state.db_path,
        &root.to_string_lossy(),
        parent_path,
        &files,
        key.as_deref(),
    )
}

/// Pastes the files copied in Finder, Explorer, or a Linux file manager into a
/// vault folder. Without copied files, an image on the clipboard is saved in
/// its original format as `image_name` plus that format's extension.
#[tauri::command]
pub async fn paste_files_into_folder<R: Runtime>(
    app: AppHandle<R>,
    file_clipboard: State<'_, FileClipboard>,
    parent_path: String,
    image_name: String,
) -> AppResult<Vec<crate::models::FileNode>> {
    let file_clipboard = file_clipboard.inner().clone();
    run_blocking(move || {
        let state = app.state::<AppState>();
        import_into_folder(&state, &parent_path, |root, key| {
            let clipboard = file_clipboard
                .0
                .lock()
                .map_err(|_| AppError::Clipboard("File clipboard lock is poisoned".to_string()))?;
            let clipboard = clipboard
                .as_ref()
                .map_err(|error| AppError::Clipboard(error.clone()))?;
            let sources: Vec<PathBuf> = clipboard
                .get_files()
                .unwrap_or_default()
                .into_iter()
                .map(|file| clipboard_file_path(&file))
                .collect();
            if !sources.is_empty() {
                return vault::read_files_for_import(&root.to_string_lossy(), &sources, key);
            }
            for (format, extension) in CLIPBOARD_IMAGE_FORMATS {
                if let Ok(data) = clipboard.get_buffer(format)
                    && !data.is_empty()
                {
                    return Ok(vec![vault::ImportedFile {
                        name: format!("{image_name}.{extension}"),
                        data,
                    }]);
                }
            }
            Err(AppError::Clipboard(
                "The clipboard has no files or images to paste. Copy files or an image first."
                    .to_string(),
            ))
        })
    })
    .await
}

/// Clipboard file lists hold plain paths on macOS and Windows and
/// percent-encoded `file://` URLs on Linux.
fn clipboard_file_path(file: &str) -> PathBuf {
    reqwest::Url::parse(file)
        .ok()
        .filter(|url| url.scheme() == "file")
        .and_then(|url| url.to_file_path().ok())
        .unwrap_or_else(|| PathBuf::from(file))
}

/// Copies one file chosen in the native picker into a vault folder.
#[tauri::command]
pub async fn add_file_to_folder(
    app: AppHandle,
    parent_path: String,
) -> AppResult<Vec<crate::models::FileNode>> {
    let Some(source) = dialogs::select(
        &app,
        SelectionKind::File,
        SelectionOptions::new("Add a file to this folder"),
    )
    .await?
    else {
        return Ok(Vec::new());
    };
    run_blocking(move || {
        let state = app.state::<AppState>();
        import_into_folder(&state, &parent_path, |root, key| {
            vault::read_files_for_import(&root.to_string_lossy(), &[source], key)
        })
    })
    .await
}

/// Copies the files from the latest operating-system drop into a vault folder.
#[tauri::command]
pub async fn import_dropped_files<R: Runtime>(
    app: AppHandle<R>,
    dropped: State<'_, DroppedFiles>,
    parent_path: String,
) -> AppResult<Vec<crate::models::FileNode>> {
    let sources = dropped.take()?;
    run_blocking(move || {
        let state = app.state::<AppState>();
        import_into_folder(&state, &parent_path, |root, key| {
            vault::read_files_for_import(&root.to_string_lossy(), &sources, key)
        })
    })
    .await
}

fn decode_attachment(data_base64: String) -> AppResult<Vec<u8>> {
    const MAX_ATTACHMENT_BYTES: usize = 25 * 1024 * 1024;
    const MAX_BASE64_BYTES: usize = MAX_ATTACHMENT_BYTES.div_ceil(3) * 4;
    if data_base64.len() > MAX_BASE64_BYTES {
        return Err(AppError::InvalidData(
            "Attachment is larger than the 25 MB limit".to_string(),
        ));
    }
    let data = STANDARD
        .decode(data_base64)
        .map_err(|error| AppError::InvalidData(format!("Invalid attachment data: {error}")))?;
    if data.len() > MAX_ATTACHMENT_BYTES {
        return Err(AppError::InvalidData(
            "Attachment is larger than the 25 MB limit".to_string(),
        ));
    }
    Ok(data)
}

#[tauri::command]
pub fn save_attachment(
    state: State<'_, AppState>,
    note_path: String,
    file_name: String,
    data_base64: String,
) -> AppResult<String> {
    let _vault_access = state.read_vault_access()?;
    let data = decode_attachment(data_base64)?;
    let root = state.active_vault()?;
    let key = active_key(&state, &root)?;
    vault::save_attachment(
        &root.to_string_lossy(),
        &note_path,
        &file_name,
        &data,
        key.as_deref(),
    )
}

/// Removes an image that undo took out of its note. Returns false when the
/// file changed or another note uses it, so it was kept.
#[tauri::command(async)]
pub fn discard_attachment(
    state: State<'_, AppState>,
    note_path: String,
    source: String,
    data_base64: String,
) -> AppResult<bool> {
    let _vault_access = state.read_vault_access()?;
    let data = decode_attachment(data_base64)?;
    let root = state.active_vault()?;
    let key = active_key(&state, &root)?;
    vault::discard_attachment(
        &root.to_string_lossy(),
        &note_path,
        &source,
        &data,
        key.as_deref(),
    )
}

/// Puts back an image removed by `discard_attachment`.
#[tauri::command(async)]
pub fn restore_attachment(
    state: State<'_, AppState>,
    note_path: String,
    source: String,
    data_base64: String,
) -> AppResult<()> {
    let _vault_access = state.read_vault_access()?;
    let data = decode_attachment(data_base64)?;
    let root = state.active_vault()?;
    let key = active_key(&state, &root)?;
    vault::restore_attachment(
        &root.to_string_lossy(),
        &note_path,
        &source,
        &data,
        key.as_deref(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn normalizes_and_validates_external_uri_protocols() {
        assert_eq!(
            normalize_external_uri("Https://Google.com/Path").expect("https URI"),
            "https://Google.com/Path"
        );
        assert_eq!(
            normalize_external_uri("my-app://open/item").expect("custom URI"),
            "my-app://open/item"
        );
        assert!(normalize_external_uri("notes/file.md").is_err());
        assert!(normalize_external_uri("javascript:alert(1)").is_err());
        assert!(normalize_external_uri("file:///tmp/note.md").is_err());
        assert!(normalize_external_uri("my-app:open").is_err());
    }

    #[test]
    fn vault_trash_validation_rejects_broad_or_application_paths() {
        let directory = tempdir().expect("temp directory");
        let home = directory.path().join("home");
        let app_data = directory.path().join("application-data");
        let vault = home.join("vault");
        fs::create_dir_all(&vault).expect("vault");
        fs::create_dir_all(&app_data).expect("application data");
        let home = fs::canonicalize(home).expect("canonical home");
        let app_data = fs::canonicalize(app_data).expect("canonical application data");
        let vault = fs::canonicalize(vault).expect("canonical vault");

        assert_eq!(
            validate_vault_trash_path(&vault, &home, &app_data).expect("safe vault"),
            vault
        );
        assert!(validate_vault_trash_path(&home, &home, &app_data).is_err());
        assert!(validate_vault_trash_path(directory.path(), &home, &app_data).is_err());
    }

    #[test]
    fn project_configuration_guard_rejects_an_old_vault_before_mutation() {
        let directory = tempdir().expect("temp directory");
        let active = directory.path().join("active-vault");
        let old = directory.path().join("old-vault");
        fs::create_dir_all(&active).expect("active vault");
        fs::create_dir_all(&old).expect("old vault");
        let state = AppState::new(
            directory.path().join("denote.sqlite3"),
            Some(active.clone()),
        );
        let mut mutated = false;

        let error =
            with_expected_project_configuration_vault(&state, old.to_str().unwrap(), |_| {
                mutated = true;
                Ok(())
            })
            .expect_err("old vault request must be rejected");

        assert!(!mutated);
        assert!(error.to_string().contains("belongs to vault"));
        assert!(error.to_string().contains(active.to_str().unwrap()));
    }

    #[test]
    fn project_configuration_read_guard_rejects_an_old_vault() {
        let directory = tempdir().expect("temp directory");
        let active = directory.path().join("active-vault");
        let old = directory.path().join("old-vault");
        fs::create_dir_all(&active).expect("active vault");
        fs::create_dir_all(&old).expect("old vault");
        let state = AppState::new(
            directory.path().join("denote.sqlite3"),
            Some(active.clone()),
        );
        let mut read = false;

        let error = with_expected_vault_read(&state, &old, |_| {
            read = true;
            Ok(())
        })
        .expect_err("old vault request must be rejected");

        assert!(!read);
        assert!(error.to_string().contains("belongs to vault"));
        assert!(error.to_string().contains(active.to_str().unwrap()));
    }

    #[test]
    fn project_configuration_read_guards_share_access_while_mutation_waits() {
        use std::{sync::mpsc, thread, time::Duration};

        let directory = tempdir().expect("temp directory");
        let active = directory.path().join("active-vault");
        fs::create_dir_all(&active).expect("active vault");
        let state = Arc::new(AppState::new(
            directory.path().join("denote.sqlite3"),
            Some(active.clone()),
        ));
        let expected = active.to_string_lossy().into_owned();
        let (reader_one_entered_tx, reader_one_entered_rx) = mpsc::channel();
        let (reader_one_release_tx, reader_one_release_rx) = mpsc::channel();
        let reader_one_state = Arc::clone(&state);
        let reader_one_expected = expected.clone();
        let reader_one = thread::spawn(move || {
            with_expected_vault_read(&reader_one_state, Path::new(&reader_one_expected), |_| {
                reader_one_entered_tx.send(()).expect("reader one entered");
                reader_one_release_rx.recv().expect("release reader one");
                Ok(())
            })
            .expect("reader one");
        });
        reader_one_entered_rx.recv().expect("reader one started");

        let (reader_two_entered_tx, reader_two_entered_rx) = mpsc::channel();
        let (reader_two_release_tx, reader_two_release_rx) = mpsc::channel();
        let reader_two_state = Arc::clone(&state);
        let reader_two_expected = expected.clone();
        let reader_two = thread::spawn(move || {
            with_expected_vault_read(&reader_two_state, Path::new(&reader_two_expected), |_| {
                reader_two_entered_tx.send(()).expect("reader two entered");
                reader_two_release_rx.recv().expect("release reader two");
                Ok(())
            })
            .expect("reader two");
        });
        reader_two_entered_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("read guards should share access");

        let (writer_started_tx, writer_started_rx) = mpsc::channel();
        let (writer_entered_tx, writer_entered_rx) = mpsc::channel();
        let writer_state = Arc::clone(&state);
        let writer = thread::spawn(move || {
            writer_started_tx.send(()).expect("writer started");
            with_expected_project_configuration_vault(&writer_state, &expected, |_| {
                writer_entered_tx.send(()).expect("writer entered");
                Ok(())
            })
            .expect("writer");
        });
        writer_started_rx.recv().expect("writer thread started");
        assert!(matches!(
            writer_entered_rx.recv_timeout(Duration::from_millis(100)),
            Err(mpsc::RecvTimeoutError::Timeout)
        ));

        reader_one_release_tx.send(()).expect("release reader one");
        reader_two_release_tx.send(()).expect("release reader two");
        writer_entered_rx
            .recv_timeout(Duration::from_secs(5))
            .expect("writer should run after readers");
        reader_one.join().expect("reader one thread");
        reader_two.join().expect("reader two thread");
        writer.join().expect("writer thread");
    }

    #[cfg(unix)]
    #[test]
    fn vault_trash_validation_rejects_symlinks() {
        use std::os::unix::fs::symlink;

        let directory = tempdir().expect("temp directory");
        let home = directory.path().join("home");
        let app_data = directory.path().join("application-data");
        let target = directory.path().join("target");
        let link = directory.path().join("vault-link");
        fs::create_dir_all(&home).expect("home");
        fs::create_dir_all(&app_data).expect("application data");
        fs::create_dir_all(&target).expect("target");
        symlink(&target, &link).expect("vault symlink");
        let home = fs::canonicalize(home).expect("canonical home");
        let app_data = fs::canonicalize(app_data).expect("canonical application data");

        assert!(validate_vault_trash_path(&link, &home, &app_data).is_err());
    }
}
