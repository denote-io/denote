//! Recovery when a vault file changes outside Denote: what is on disk now,
//! drafts that cannot be saved yet, and writing a draft back without ever
//! replacing a version of the note that Denote has not read.

use std::{
    collections::HashSet,
    fs,
    io::ErrorKind,
    path::{Path, PathBuf},
};

use serde::Serialize;

use super::{
    MAX_EDIT_BYTES, acquire_note_lock, acquire_vault_lock, available_duplicate_path,
    canonical_vault, create_file_no_replace, decode_file_content, encode_file_at_rest,
    encode_file_content, ensure_no_symlinks, ensure_vault, file_plaintext_len, hash_bytes,
    metadata_is_link, normalized_relative, path_to_string, read_plain_file, relative_string,
    rename_no_replace,
};
use crate::{
    crypto, db,
    error::{AppError, AppResult},
    models::{FileEncoding, FileLineEnding, GitNotePreview, NoteStats},
    plugins::git::restore::{GitNoteVersion, containing_repository},
};

pub(crate) const MAX_INSPECTED_PATHS: usize = 256;

#[derive(Clone, Copy, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "lowercase")]
pub enum DiskState {
    Missing,
    Directory,
    File,
    Unreadable,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiskPathStatus {
    pub path: String,
    pub state: DiskState,
    /// Plaintext hash, present only for a readable file that asked for one.
    pub content_hash: Option<String>,
    pub in_git_repository: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NoteDraft {
    pub path: String,
    pub content: String,
    pub encoding: FileEncoding,
    pub line_ending: FileLineEnding,
    pub base_hash: Option<String>,
    pub updated_at: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecreatedNote {
    pub content_hash: String,
    /// Where an unreadable file that occupied the path was moved.
    pub set_aside: Option<String>,
    pub stats: NoteStats,
}

fn is_missing(error: &std::io::Error) -> bool {
    matches!(error.kind(), ErrorKind::NotFound | ErrorKind::NotADirectory)
}

/// Reports what is on disk for each path without recording an open.
pub fn inspect_paths(
    vault_path: &str,
    paths: &[String],
    hashed_paths: &[String],
    vault_key: Option<&[u8; 32]>,
) -> AppResult<Vec<DiskPathStatus>> {
    if paths.len() > MAX_INSPECTED_PATHS {
        return Err(AppError::InvalidData(format!(
            "Denote checks at most {MAX_INSPECTED_PATHS} paths at a time"
        )));
    }
    let root = canonical_vault(vault_path)?;
    let _vault_lock = acquire_vault_lock(&root, false)?;
    let hashed: HashSet<&str> = hashed_paths.iter().map(String::as_str).collect();
    Ok(paths
        .iter()
        .map(|path| inspect_path(&root, path, hashed.contains(path.as_str()), vault_key))
        .collect())
}

fn inspect_path(
    root: &Path,
    relative_path: &str,
    hash: bool,
    vault_key: Option<&[u8; 32]>,
) -> DiskPathStatus {
    let mut content_hash = None;
    let mut inspect = || -> AppResult<DiskState> {
        let path = root.join(normalized_relative(relative_path, false)?);
        ensure_no_symlinks(root, &path, true)?;
        let metadata = fs::symlink_metadata(&path)?;
        if metadata.is_dir() {
            return Ok(DiskState::Directory);
        }
        if metadata_is_link(&metadata) || !metadata.is_file() {
            return Ok(DiskState::Unreadable);
        }
        if hash {
            if file_plaintext_len(&path)? > MAX_EDIT_BYTES {
                return Ok(DiskState::Unreadable);
            }
            content_hash = Some(hash_bytes(&read_plain_file(&path, vault_key)?));
        }
        Ok(DiskState::File)
    };
    let state = match inspect() {
        Ok(state) => state,
        Err(AppError::Io(error)) if is_missing(&error) => DiskState::Missing,
        Err(error) => {
            eprintln!("Unable to inspect {relative_path}: {error}");
            DiskState::Unreadable
        }
    };
    DiskPathStatus {
        path: relative_path.to_string(),
        state,
        content_hash,
        in_git_repository: normalized_relative(relative_path, false).is_ok()
            && containing_repository(root, relative_path).is_some(),
    }
}

/// Keeps a draft in the application database. The vault folder may be gone, so
/// this never touches it beyond checking for an encryption manifest.
#[allow(clippy::too_many_arguments)]
pub fn save_draft(
    db_path: &Path,
    vault_path: &str,
    relative_path: &str,
    content: &str,
    encoding: FileEncoding,
    line_ending: FileLineEnding,
    base_hash: Option<&str>,
    vault_key: Option<&[u8; 32]>,
) -> AppResult<()> {
    normalized_relative(relative_path, false)?;
    if content.len() as u64 > MAX_EDIT_BYTES.saturating_mul(2) {
        return Err(AppError::InvalidData(
            "Draft is larger than Denote can keep".to_string(),
        ));
    }
    let root = PathBuf::from(vault_path);
    if vault_key.is_none() && crypto::manifest_exists(&root) {
        return Err(AppError::Locked);
    }
    let (stored, encrypted) = match vault_key {
        Some(key) => (crypto::encrypt_history_content(key, content)?, true),
        None => (content.to_string(), false),
    };
    let connection = db::open(db_path)?;
    let (vault_id, _) = ensure_vault(&connection, &root)?;
    db::put_note_draft(
        &connection,
        vault_id,
        &db::StoredNoteDraft {
            path: relative_path.to_string(),
            content: stored,
            encoding,
            line_ending,
            base_hash: base_hash.map(str::to_string),
            is_encrypted: encrypted,
            updated_at: db::now(),
        },
    )
}

pub fn list_drafts(
    db_path: &Path,
    vault_path: &str,
    vault_key: Option<&[u8; 32]>,
) -> AppResult<Vec<NoteDraft>> {
    let connection = db::open(db_path)?;
    let (vault_id, _) = ensure_vault(&connection, Path::new(vault_path))?;
    db::note_drafts(&connection, vault_id)?
        .into_iter()
        .map(|draft| {
            let content = if draft.is_encrypted {
                crypto::decrypt_history_content(vault_key.ok_or(AppError::Locked)?, &draft.content)?
            } else {
                draft.content
            };
            Ok(NoteDraft {
                path: draft.path,
                content,
                encoding: draft.encoding,
                line_ending: draft.line_ending,
                base_hash: draft.base_hash,
                updated_at: draft.updated_at,
            })
        })
        .collect()
}

pub fn discard_draft(db_path: &Path, vault_path: &str, relative_path: &str) -> AppResult<()> {
    let connection = db::open(db_path)?;
    let (vault_id, _) = ensure_vault(&connection, Path::new(vault_path))?;
    db::delete_note_draft(&connection, vault_id, relative_path)
}

/// Writes a note back to a path whose file is gone. A readable file at that
/// path is never replaced; an unreadable one is moved beside it first.
pub fn recreate_note(
    db_path: &Path,
    vault_path: &str,
    relative_path: &str,
    content: &str,
    encoding: FileEncoding,
    line_ending: FileLineEnding,
    vault_key: Option<&[u8; 32]>,
) -> AppResult<RecreatedNote> {
    let root = canonical_vault(vault_path)?;
    let _vault_lock = acquire_vault_lock(&root, true)?;
    let path = root.join(normalized_relative(relative_path, false)?);
    ensure_no_symlinks(&root, &path, true)?;
    let bytes = draft_bytes(content, encoding, line_ending)?;
    let stored = encode_file_at_rest(&root, &bytes, vault_key)?;
    let _note_lock = acquire_note_lock(&root, relative_path)?;
    let mut set_aside = None;
    match fs::symlink_metadata(&path) {
        Ok(metadata) if !metadata.is_file() => {
            return Err(AppError::Conflict(format!(
                "{relative_path} is now a folder or another kind of item"
            )));
        }
        Ok(_) => {
            if read_plain_file(&path, vault_key).is_ok() {
                return Err(AppError::Conflict(format!(
                    "{relative_path} is back on disk. Compare it before replacing it."
                )));
            }
            let destination = available_duplicate_path(&path)?;
            rename_no_replace(&path, &destination)?;
            set_aside = Some(destination);
        }
        Err(error) if is_missing(&error) => {
            if let Some(parent) = path.parent() {
                fs::create_dir_all(parent)?;
            }
        }
        Err(error) => return Err(error.into()),
    }
    if let Err(error) = create_file_no_replace(&path, &stored) {
        if let Some(moved) = &set_aside
            && let Err(rollback) = rename_no_replace(moved, &path)
        {
            eprintln!("Unable to move {} back: {rollback}", path_to_string(moved));
        }
        return Err(error);
    }
    let connection = db::open(db_path)?;
    let (vault_id, _) = ensure_vault(&connection, &root)?;
    Ok(RecreatedNote {
        content_hash: hash_bytes(&bytes),
        set_aside: set_aside
            .map(|moved| relative_string(&root, &moved))
            .transpose()?,
        stats: db::get_stats(&connection, vault_id, relative_path)?,
    })
}

/// Saves a draft beside the original path under a free name and returns it.
/// When the original folder is gone, the nearest remaining folder is used.
pub fn save_draft_copy(
    vault_path: &str,
    relative_path: &str,
    content: &str,
    encoding: FileEncoding,
    line_ending: FileLineEnding,
    vault_key: Option<&[u8; 32]>,
) -> AppResult<String> {
    let root = canonical_vault(vault_path)?;
    let _vault_lock = acquire_vault_lock(&root, true)?;
    let path = root.join(normalized_relative(relative_path, false)?);
    ensure_no_symlinks(&root, &path, true)?;
    let name = path
        .file_name()
        .ok_or_else(|| AppError::InvalidPath(relative_path.to_string()))?;
    let directory = path
        .ancestors()
        .skip(1)
        .find(|ancestor| ancestor.is_dir())
        .filter(|ancestor| ancestor.starts_with(&root))
        .unwrap_or(&root);
    let destination = available_duplicate_path(&directory.join(name))?;
    let bytes = draft_bytes(content, encoding, line_ending)?;
    create_file_no_replace(
        &destination,
        &encode_file_at_rest(&root, &bytes, vault_key)?,
    )?;
    relative_string(&root, &destination)
}

pub(crate) fn git_note_preview(
    version: GitNoteVersion,
    vault_key: Option<&[u8; 32]>,
) -> AppResult<GitNotePreview> {
    let bytes = if crypto::is_encrypted_file(&version.bytes) {
        crypto::decrypt_file_content(vault_key.ok_or(AppError::Locked)?, &version.bytes)?
    } else {
        version.bytes
    };
    let (content, encoding, line_ending) = decode_file_content(&bytes);
    Ok(GitNotePreview {
        content,
        encoding,
        line_ending,
        commit: version.commit,
        committed_at: version.committed_at,
        branch: version.branch,
    })
}

fn draft_bytes(
    content: &str,
    encoding: FileEncoding,
    line_ending: FileLineEnding,
) -> AppResult<Vec<u8>> {
    let bytes = encode_file_content(content, encoding, line_ending)?;
    if bytes.len() as u64 > MAX_EDIT_BYTES {
        return Err(AppError::InvalidData(
            "File is larger than the 25 MB save limit".to_string(),
        ));
    }
    Ok(bytes)
}

#[cfg(test)]
mod tests {
    use tempfile::{TempDir, tempdir};

    use super::*;

    const LF: FileLineEnding = FileLineEnding::Lf;
    const UTF8: FileEncoding = FileEncoding::Utf8;

    struct Fixture {
        _directory: TempDir,
        database: PathBuf,
        root: PathBuf,
    }

    impl Fixture {
        fn new() -> Self {
            let directory = tempdir().unwrap();
            let root = directory.path().join("synthetic-vault");
            fs::create_dir(&root).unwrap();
            let root = fs::canonicalize(root).unwrap();
            let database = directory.path().join("synthetic.sqlite");
            db::initialize(&database).unwrap();
            Self {
                _directory: directory,
                database,
                root,
            }
        }

        fn vault(&self) -> &str {
            self.root.to_str().unwrap()
        }

        fn encrypt(&self) -> [u8; 32] {
            let (mut manifest, key, _) =
                crypto::create_manifest("synthetic draft password").unwrap();
            crypto::save_manifest(&self.root, &manifest).unwrap();
            let key = *key.copy_bytes();
            super::super::encrypt_vault_contents(&self.database, self.vault(), &key).unwrap();
            manifest.phase = crypto::EncryptionPhase::Encrypted;
            crypto::save_manifest(&self.root, &manifest).unwrap();
            key
        }

        fn draft(&self, content: &str, key: Option<&[u8; 32]>) -> AppResult<()> {
            save_draft(
                &self.database,
                self.vault(),
                "notes/alpha.md",
                content,
                UTF8,
                LF,
                Some("synthetic-hash"),
                key,
            )
        }
    }

    #[test]
    fn inspection_tells_missing_changed_and_unreadable_paths_apart() {
        let fixture = Fixture::new();
        fs::create_dir(fixture.root.join("notes")).unwrap();
        fs::write(fixture.root.join("notes/alpha.md"), "one").unwrap();
        let paths = ["notes/alpha.md", "notes", "gone/beta.md", "../outside.md"].map(String::from);
        let states = inspect_paths(fixture.vault(), &paths, &paths, None).unwrap();
        assert_eq!(
            states.iter().map(|entry| entry.state).collect::<Vec<_>>(),
            [
                DiskState::File,
                DiskState::Directory,
                DiskState::Missing,
                DiskState::Unreadable
            ]
        );
        assert_eq!(
            states[0].content_hash.as_deref(),
            Some(hash_bytes(b"one").as_str())
        );
    }

    #[test]
    fn drafts_survive_the_vault_folder_disappearing() {
        let fixture = Fixture::new();
        fixture.draft("first", None).unwrap();
        fs::remove_dir_all(&fixture.root).unwrap();
        fixture.draft("second", None).unwrap();
        let drafts = list_drafts(&fixture.database, fixture.vault(), None).unwrap();
        assert_eq!(drafts.len(), 1);
        assert_eq!(drafts[0].content, "second");
        assert_eq!(drafts[0].base_hash.as_deref(), Some("synthetic-hash"));
        discard_draft(&fixture.database, fixture.vault(), "notes/alpha.md").unwrap();
        assert!(
            list_drafts(&fixture.database, fixture.vault(), None)
                .unwrap()
                .is_empty()
        );
    }

    #[test]
    fn drafts_in_an_encrypted_vault_are_never_stored_as_plaintext() {
        let fixture = Fixture::new();
        fixture.draft("synthetic secret", None).unwrap();
        let stored = || {
            let connection = db::open(&fixture.database).unwrap();
            let (vault_id, _) = ensure_vault(&connection, &fixture.root).unwrap();
            db::note_drafts(&connection, vault_id).unwrap().remove(0)
        };
        assert!(!stored().is_encrypted);
        let key = fixture.encrypt();
        assert!(stored().is_encrypted);
        assert!(!stored().content.contains("synthetic secret"));
        assert!(matches!(
            fixture.draft("locked", None),
            Err(AppError::Locked)
        ));
        assert!(matches!(
            list_drafts(&fixture.database, fixture.vault(), None),
            Err(AppError::Locked)
        ));
        let drafts = list_drafts(&fixture.database, fixture.vault(), Some(&key)).unwrap();
        assert_eq!(drafts[0].content, "synthetic secret");
        super::super::decrypt_vault_contents(&fixture.database, fixture.vault(), &key).unwrap();
        assert!(!stored().is_encrypted);
        assert_eq!(stored().content, "synthetic secret");
    }

    #[test]
    fn recreating_a_note_restores_its_folder_but_never_replaces_a_readable_file() {
        let fixture = Fixture::new();
        let recreate = |content: &str| {
            recreate_note(
                &fixture.database,
                fixture.vault(),
                "notes/alpha.md",
                content,
                UTF8,
                LF,
                None,
            )
        };
        let outcome = recreate("draft").unwrap();
        assert_eq!(outcome.content_hash, hash_bytes(b"draft"));
        assert!(matches!(recreate("again"), Err(AppError::Conflict(_))));
        assert_eq!(
            fs::read(fixture.root.join("notes/alpha.md")).unwrap(),
            b"draft"
        );
    }

    #[test]
    fn recreating_over_an_unreadable_file_keeps_its_bytes() {
        let fixture = Fixture::new();
        fs::write(fixture.root.join("alpha.md"), "synthetic").unwrap();
        let key = fixture.encrypt();
        let path = fixture.root.join("alpha.md");
        let mut damaged = fs::read(&path).unwrap();
        *damaged.last_mut().unwrap() ^= 1;
        fs::write(&path, &damaged).unwrap();
        let outcome = recreate_note(
            &fixture.database,
            fixture.vault(),
            "alpha.md",
            "restored",
            UTF8,
            LF,
            Some(&key),
        )
        .unwrap();
        assert_eq!(outcome.set_aside.as_deref(), Some("alpha copy.md"));
        assert_eq!(
            fs::read(fixture.root.join("alpha copy.md")).unwrap(),
            damaged
        );
        assert!(crypto::is_encrypted_file(&fs::read(&path).unwrap()));
        assert_eq!(read_plain_file(&path, Some(&key)).unwrap(), b"restored");
    }

    #[test]
    fn a_draft_copy_uses_a_free_name_in_the_nearest_remaining_folder() {
        let fixture = Fixture::new();
        fs::write(fixture.root.join("alpha copy.md"), "taken").unwrap();
        let copy = save_draft_copy(
            fixture.vault(),
            "gone/deeper/alpha.md",
            "draft",
            UTF8,
            LF,
            None,
        )
        .unwrap();
        assert_eq!(copy, "alpha copy 2.md");
        assert_eq!(fs::read(fixture.root.join(copy)).unwrap(), b"draft");
        assert_eq!(
            fs::read(fixture.root.join("alpha copy.md")).unwrap(),
            b"taken"
        );
    }
}
