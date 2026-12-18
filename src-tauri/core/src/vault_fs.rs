//! Vault path safety, locking, and trash primitives shared by the desktop
//! application and the sync engine.

use std::{
    fs,
    path::{Component, Path, PathBuf},
};

use fs2::FileExt as Fs2FileExt;
use rusqlite::Connection;
use uuid::Uuid;

use crate::{
    db,
    error::{AppError, AppResult},
    models::{FileKind, FileNode, TrashItem},
};

/// Moves a file that a synced deletion removed into the vault's trash, where
/// it can be restored like any trashed file. The caller holds the vault
/// control lock. Denote's own files under `.denote/`, which the trash cannot
/// restore to their place, are kept under `.denote/trash/sync/<timestamp>/`
/// with their relative path instead.
pub fn trash_synced_removal(
    db_path: &Path,
    vault_path: &str,
    relative_path: &str,
) -> AppResult<()> {
    let root = canonical_vault(vault_path)?;
    if !is_internal_relative_path(relative_path) {
        return trash_entry_locked(db_path, &root, relative_path).map(|_| ());
    }
    let source = internal_entry(&root, relative_path)?;
    let now = jiff::Timestamp::now();
    let stamp = format!(
        "{}.{:03}Z",
        now.strftime("%Y%m%dT%H%M%S"),
        now.subsec_millisecond()
    );
    let destination = root
        .join(".denote")
        .join("trash")
        .join("sync")
        .join(stamp)
        .join(normalized_relative(relative_path, true)?);
    ensure_no_symlinks(&root, &destination, true)?;
    let parent = destination
        .parent()
        .ok_or_else(|| AppError::InvalidPath(relative_path.to_string()))?;
    fs::create_dir_all(parent)?;
    rename_no_replace(&source, &destination)?;
    Ok(())
}

pub fn trash_entry_locked(
    db_path: &Path,
    root: &Path,
    relative_path: &str,
) -> AppResult<TrashItem> {
    let source = existing_entry(root, relative_path)?;
    let is_directory = source.is_dir();
    let name = source
        .file_name()
        .and_then(|value| value.to_str())
        .ok_or_else(|| AppError::InvalidPath(relative_path.to_string()))?;
    let trash_directory = root
        .join(".denote")
        .join("trash")
        .join(Uuid::new_v4().to_string());
    ensure_no_symlinks(root, &trash_directory, true)?;
    fs::create_dir_all(&trash_directory)?;
    let destination = trash_directory.join(name);
    let mut connection = db::open(db_path)?;
    let (vault_id, _) = ensure_vault(&connection, root)?;
    let trash_relative = relative_internal_string(root, &destination)?;
    let operation_id = db::begin_file_operation(
        &connection,
        vault_id,
        "trash",
        relative_path,
        &trash_relative,
        None,
        is_directory,
    )?;
    if let Err(error) = fs::rename(&source, &destination) {
        db::cancel_file_operation(&connection, &operation_id)?;
        return Err(error.into());
    }
    let item_id = match db::trash_metadata(
        &mut connection,
        vault_id,
        relative_path,
        &trash_relative,
        is_directory,
        Some(&operation_id),
    ) {
        Ok(item_id) => item_id,
        Err(error) => {
            return Err(rollback_operation(
                &connection,
                &operation_id,
                &destination,
                &source,
                error,
            ));
        }
    };
    let item = db::trash_item(&connection, vault_id, item_id)?
        .ok_or_else(|| AppError::NotFound(format!("Trash item {item_id}")))?;
    update_cached_tree(&mut connection, vault_id, |tree| {
        remove_cached_path(tree, relative_path);
        true
    });
    Ok(item)
}

pub fn update_cached_tree(
    connection: &mut Connection,
    vault_id: i64,
    update: impl FnOnce(&mut Vec<FileNode>) -> bool,
) {
    let mut tree = match db::workspace_tree_cache(connection, vault_id) {
        Ok(Some(tree)) => tree,
        Ok(None) => return,
        Err(error) => {
            eprintln!("Unable to read the vault tree cache after a file mutation: {error}");
            return;
        }
    };
    if !update(&mut tree) {
        if let Err(error) = db::clear_workspace_tree_cache(connection, vault_id) {
            eprintln!("Unable to clear a stale vault tree cache: {error}");
        }
        return;
    }
    if let Err(error) = db::set_workspace_tree_cache(connection, vault_id, &tree) {
        eprintln!("Unable to update the vault tree cache after a file mutation: {error}");
    }
}

pub fn remove_cached_path(nodes: &mut Vec<FileNode>, path: &str) {
    nodes.retain(|node| node.path != path && !node.path.starts_with(&format!("{path}/")));
    for node in nodes {
        if node.kind == FileKind::Folder {
            remove_cached_path(&mut node.children, path);
        }
    }
}

pub fn ensure_vault(connection: &Connection, root: &Path) -> AppResult<(i64, String)> {
    let name = root
        .file_name()
        .and_then(|value| value.to_str())
        .unwrap_or("Vault")
        .to_string();
    let id = db::ensure_vault(connection, &path_to_string(root), &name)?;
    Ok((id, name))
}

pub fn canonical_vault(path: &str) -> AppResult<PathBuf> {
    let root = fs::canonicalize(path)?;
    if !root.is_dir() {
        return Err(AppError::InvalidPath(format!("{path} is not a folder")));
    }
    Ok(root)
}

pub fn existing_entry(root: &Path, relative_path: &str) -> AppResult<PathBuf> {
    let relative = normalized_relative(relative_path, false)?;
    let candidate = root.join(relative);
    ensure_no_symlinks(root, &candidate, false)?;
    let candidate = fs::canonicalize(candidate)?;
    if !candidate.starts_with(root) {
        return Err(AppError::InvalidPath(relative_path.to_string()));
    }
    Ok(candidate)
}

pub fn internal_entry(root: &Path, relative_path: &str) -> AppResult<PathBuf> {
    let relative = normalized_relative(relative_path, true)?;
    let candidate = root.join(relative);
    ensure_no_symlinks(root, &candidate, false)?;
    let candidate = fs::canonicalize(candidate)?;
    if !candidate.starts_with(root) {
        return Err(AppError::InvalidPath(relative_path.to_string()));
    }
    Ok(candidate)
}

pub fn normalized_relative(path: &str, allow_internal: bool) -> AppResult<PathBuf> {
    if path.is_empty() {
        return Err(AppError::InvalidPath("Path is empty".to_string()));
    }
    let candidate = Path::new(path);
    if candidate.is_absolute() {
        return Err(AppError::InvalidPath(path.to_string()));
    }
    for component in candidate.components() {
        match component {
            Component::Normal(value) => {
                if !allow_internal && value.to_string_lossy().eq_ignore_ascii_case(".denote") {
                    return Err(AppError::InvalidPath(path.to_string()));
                }
            }
            _ => return Err(AppError::InvalidPath(path.to_string())),
        }
    }
    Ok(candidate.to_path_buf())
}

pub fn relative_internal_string(root: &Path, path: &Path) -> AppResult<String> {
    let relative = path
        .strip_prefix(root)
        .map_err(|_| AppError::InvalidPath(path_to_string(path)))?;
    Ok(path_to_forward_slashes(relative))
}

pub fn path_to_forward_slashes(path: &Path) -> String {
    path.components()
        .filter_map(|component| match component {
            Component::Normal(value) => Some(value.to_string_lossy().into_owned()),
            _ => None,
        })
        .collect::<Vec<_>>()
        .join("/")
}

pub fn path_to_string(path: &Path) -> String {
    path.to_string_lossy().into_owned()
}

pub fn is_internal_relative_path(path: &str) -> bool {
    path.split('/')
        .next()
        .is_some_and(|component| component.eq_ignore_ascii_case(".denote"))
}

#[cfg(any(target_os = "linux", target_os = "android"))]
pub fn rename_no_replace(source: &Path, destination: &Path) -> std::io::Result<()> {
    use std::{ffi::CString, os::unix::ffi::OsStrExt};

    let source = CString::new(source.as_os_str().as_bytes()).map_err(|_| {
        std::io::Error::new(std::io::ErrorKind::InvalidInput, "Invalid source path")
    })?;
    let destination = CString::new(destination.as_os_str().as_bytes()).map_err(|_| {
        std::io::Error::new(std::io::ErrorKind::InvalidInput, "Invalid destination path")
    })?;
    // SAFETY: Both paths are valid NUL-terminated strings and remain alive for the call.
    #[allow(clippy::unnecessary_cast)]
    let result = unsafe {
        libc::renameat2(
            libc::AT_FDCWD,
            source.as_ptr(),
            libc::AT_FDCWD,
            destination.as_ptr(),
            // The flag constant is signed in Android's libc and unsigned in glibc.
            libc::RENAME_NOREPLACE as libc::c_uint,
        )
    };
    if result == 0 {
        Ok(())
    } else {
        Err(std::io::Error::last_os_error())
    }
}

#[cfg(any(target_os = "macos", target_os = "ios"))]
pub fn rename_no_replace(source: &Path, destination: &Path) -> std::io::Result<()> {
    use std::{ffi::CString, os::unix::ffi::OsStrExt};

    let source = CString::new(source.as_os_str().as_bytes()).map_err(|_| {
        std::io::Error::new(std::io::ErrorKind::InvalidInput, "Invalid source path")
    })?;
    let destination = CString::new(destination.as_os_str().as_bytes()).map_err(|_| {
        std::io::Error::new(std::io::ErrorKind::InvalidInput, "Invalid destination path")
    })?;
    // SAFETY: Both paths are valid NUL-terminated strings and remain alive for the call.
    let result =
        unsafe { libc::renamex_np(source.as_ptr(), destination.as_ptr(), libc::RENAME_EXCL) };
    if result == 0 {
        Ok(())
    } else {
        Err(std::io::Error::last_os_error())
    }
}

#[cfg(windows)]
pub fn rename_no_replace(source: &Path, destination: &Path) -> std::io::Result<()> {
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Storage::FileSystem::MoveFileExW;

    let source = source
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect::<Vec<_>>();
    let destination = destination
        .as_os_str()
        .encode_wide()
        .chain(std::iter::once(0))
        .collect::<Vec<_>>();
    // SAFETY: Both paths are valid NUL-terminated UTF-16 strings for the duration of the call.
    let result = unsafe { MoveFileExW(source.as_ptr(), destination.as_ptr(), 0) };
    if result != 0 {
        Ok(())
    } else {
        Err(std::io::Error::last_os_error())
    }
}

#[cfg(not(any(
    target_os = "linux",
    target_os = "android",
    target_os = "macos",
    target_os = "ios",
    windows
)))]
pub fn rename_no_replace(source: &Path, destination: &Path) -> std::io::Result<()> {
    if destination.exists() {
        return Err(std::io::Error::new(
            std::io::ErrorKind::AlreadyExists,
            "Destination already exists",
        ));
    }
    fs::rename(source, destination)
}

pub fn acquire_vault_lock(root: &Path, exclusive: bool) -> AppResult<fs::File> {
    acquire_named_vault_lock(root, "vault.lock", exclusive)
}

pub fn acquire_named_vault_lock(
    root: &Path,
    lock_name: &str,
    exclusive: bool,
) -> AppResult<fs::File> {
    let lock_directory = root.join(".denote").join("locks");
    ensure_no_symlinks(root, &lock_directory, true)?;
    fs::create_dir_all(&lock_directory)?;
    let lock_path = lock_directory.join(lock_name);
    ensure_no_symlinks(root, &lock_path, true)?;
    let file = fs::OpenOptions::new()
        .create(true)
        .read(true)
        .write(true)
        .open(lock_path)?;
    if exclusive {
        Fs2FileExt::lock_exclusive(&file)?;
    } else {
        Fs2FileExt::lock_shared(&file)?;
    }
    Ok(file)
}

pub fn acquire_vault_control_lock(root: &Path) -> AppResult<fs::File> {
    acquire_vault_lock(root, true)
}

/// True when the destination only exists because a case-insensitive disk
/// resolves it to the source itself.
pub fn is_recased_entry(source: &Path, destination: &Path) -> std::io::Result<bool> {
    Ok(is_case_variant(source, destination)
        && destination.exists()
        && !entry_is_listed(destination)?)
}

pub fn rename_entry_path(source: &Path, destination: &Path) -> std::io::Result<()> {
    if is_recased_entry(source, destination)? {
        fs::rename(source, destination)
    } else {
        rename_no_replace(source, destination)
    }
}

pub fn rollback_operation(
    connection: &Connection,
    operation_id: &str,
    current: &Path,
    original: &Path,
    cause: AppError,
) -> AppError {
    match rename_entry_path(current, original) {
        Ok(()) => match db::cancel_file_operation(connection, operation_id) {
            Ok(()) => cause,
            Err(cancel_error) => AppError::InvalidData(format!(
                "{cause}. The filesystem move was rolled back, but the recovery journal could not be cleared: {cancel_error}"
            )),
        },
        Err(rollback_error) => AppError::InvalidData(format!(
            "{cause}. Rollback also failed: {rollback_error}. The recovery journal was preserved for the next vault open."
        )),
    }
}

pub fn ensure_no_symlinks(root: &Path, path: &Path, allow_missing: bool) -> AppResult<()> {
    let relative = path
        .strip_prefix(root)
        .map_err(|_| AppError::InvalidPath(path_to_string(path)))?;
    let mut current = root.to_path_buf();
    for component in relative.components() {
        let Component::Normal(component) = component else {
            return Err(AppError::InvalidPath(path_to_string(path)));
        };
        current.push(component);
        match fs::symlink_metadata(&current) {
            Ok(metadata) if metadata_is_link(&metadata) => {
                return Err(AppError::InvalidPath(format!(
                    "Symbolic links are not supported: {}",
                    path_to_string(&current)
                )));
            }
            Ok(_) => {}
            Err(error) if allow_missing && error.kind() == std::io::ErrorKind::NotFound => {
                return Ok(());
            }
            Err(error) => return Err(error.into()),
        }
    }
    Ok(())
}

pub fn metadata_is_link(metadata: &fs::Metadata) -> bool {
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

pub fn is_case_variant(left: &Path, right: &Path) -> bool {
    left != right
        && left.parent() == right.parent()
        && match (
            left.file_name().and_then(|name| name.to_str()),
            right.file_name().and_then(|name| name.to_str()),
        ) {
            (Some(left), Some(right)) => left.to_lowercase() == right.to_lowercase(),
            _ => false,
        }
}

/// Whether the parent folder lists this exact spelling, whatever the disk's
/// case sensitivity.
pub fn entry_is_listed(path: &Path) -> std::io::Result<bool> {
    let (Some(parent), Some(name)) = (path.parent(), path.file_name()) else {
        return Ok(false);
    };
    let entries = match fs::read_dir(parent) {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(false),
        Err(error) => return Err(error),
    };
    for entry in entries {
        if entry?.file_name() == name {
            return Ok(true);
        }
    }
    Ok(false)
}
