//! Watches the open vault for changes made outside Denote.
//!
//! Events are only a hint to look at the disk again. Denote's own saves are
//! reported too, so the renderer compares hashes before it reloads anything.

use std::{
    collections::BTreeSet,
    path::{Path, PathBuf},
    sync::{Mutex, mpsc},
    thread,
    time::{Duration, Instant},
};

use notify::{EventKind, RecommendedWatcher, RecursiveMode, Watcher};
use serde::Serialize;

use crate::{
    error::{AppError, AppResult},
    vault::{external::MAX_INSPECTED_PATHS, is_git_metadata_name},
};

pub(crate) const VAULT_CHANGED_EVENT: &str = "denote://vault-changed";
const QUIET_PERIOD: Duration = Duration::from_millis(300);
const MAX_DELAY: Duration = Duration::from_secs(2);

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct VaultChanged {
    pub(crate) vault_path: String,
    pub(crate) paths: Vec<String>,
    /// Too much changed to list, or the system dropped events.
    pub(crate) rescan: bool,
}

struct ActiveWatch {
    root: PathBuf,
    _watcher: RecommendedWatcher,
}

#[derive(Default)]
pub(crate) struct VaultWatcher(Mutex<Option<ActiveWatch>>);

impl VaultWatcher {
    /// Replaces the watched vault. Dropping the old watcher ends its thread.
    pub(crate) fn watch(
        &self,
        root: &Path,
        emit: impl Fn(VaultChanged) + Send + 'static,
    ) -> AppResult<()> {
        let mut active = self
            .0
            .lock()
            .map_err(|_| AppError::State("Vault watcher lock is poisoned".to_string()))?;
        if active.as_ref().is_some_and(|watch| watch.root == root) && root.is_dir() {
            return Ok(());
        }
        *active = None;
        let (sender, receiver) = mpsc::channel();
        let mut watcher = notify::recommended_watcher(sender).map_err(watch_error)?;
        watcher
            .watch(root, RecursiveMode::Recursive)
            .map_err(watch_error)?;
        let watched = root.to_path_buf();
        thread::Builder::new()
            .name("vault-watcher".to_string())
            .spawn(move || collect(&receiver, &watched, emit))?;
        *active = Some(ActiveWatch {
            root: root.to_path_buf(),
            _watcher: watcher,
        });
        Ok(())
    }
}

fn watch_error(error: notify::Error) -> AppError {
    AppError::State(format!(
        "Denote cannot watch this vault for outside changes: {error}"
    ))
}

fn collect(
    receiver: &mpsc::Receiver<notify::Result<notify::Event>>,
    root: &Path,
    emit: impl Fn(VaultChanged),
) {
    while let Ok(first) = receiver.recv() {
        let started = Instant::now();
        let mut paths = BTreeSet::new();
        let mut rescan = false;
        let mut next = Some(first);
        while let Some(event) = next {
            match event {
                Ok(event) => rescan |= record(root, &event, &mut paths),
                Err(error) => {
                    eprintln!("Vault watcher reported an error: {error}");
                    rescan = true;
                }
            }
            if started.elapsed() >= MAX_DELAY {
                break;
            }
            next = receiver.recv_timeout(QUIET_PERIOD).ok();
        }
        rescan |= paths.len() > MAX_INSPECTED_PATHS;
        if rescan || !paths.is_empty() {
            emit(VaultChanged {
                vault_path: root.to_string_lossy().into_owned(),
                paths: if rescan {
                    Vec::new()
                } else {
                    paths.into_iter().collect()
                },
                rescan,
            });
        }
    }
}

/// Adds the vault-relative paths of one event. Returns true when the event
/// cannot be narrowed to paths.
fn record(root: &Path, event: &notify::Event, paths: &mut BTreeSet<String>) -> bool {
    if event.need_rescan() {
        return true;
    }
    if matches!(event.kind, EventKind::Access(_)) {
        return false;
    }
    let mut rescan = false;
    for path in &event.paths {
        let Ok(relative) = path.strip_prefix(root) else {
            continue;
        };
        if relative.as_os_str().is_empty() {
            // The vault folder itself only matters when it went away.
            rescan |= !root.is_dir();
            continue;
        }
        let internal = relative.components().any(|component| {
            let name = component.as_os_str();
            is_git_metadata_name(name) || name.eq_ignore_ascii_case(".denote")
        });
        let temporary = relative
            .extension()
            .is_some_and(|extension| extension == "denote-create");
        if !internal && !temporary {
            paths.insert(relative.to_string_lossy().replace('\\', "/"));
        }
    }
    rescan
}

#[cfg(test)]
mod tests {
    use std::fs;

    use notify::{Event, event::CreateKind};
    use tempfile::tempdir;

    use super::*;

    #[test]
    fn events_keep_vault_paths_and_drop_internal_ones() {
        let root = Path::new("/synthetic/vault");
        let mut paths = BTreeSet::new();
        let mut event = Event::new(EventKind::Create(CreateKind::File));
        for path in [
            "notes/alpha.md",
            ".git/index",
            "project/.git/HEAD",
            ".denote/locks/vault.lock",
            "notes/.alpha.md.synthetic.denote-create",
        ] {
            event = event.add_path(root.join(path));
        }
        assert!(!record(root, &event, &mut paths));
        assert_eq!(paths.into_iter().collect::<Vec<_>>(), ["notes/alpha.md"]);
    }

    #[test]
    fn a_flood_of_changes_becomes_one_rescan() {
        let root = Path::new("/synthetic/vault");
        let (sender, receiver) = mpsc::channel();
        for index in 0..=MAX_INSPECTED_PATHS {
            sender
                .send(Ok(Event::new(EventKind::Create(CreateKind::File))
                    .add_path(root.join(format!("{index}.md")))))
                .unwrap();
        }
        drop(sender);
        let (emitted, changes) = mpsc::channel();
        collect(&receiver, root, move |change| {
            emitted.send(change).unwrap();
        });
        let changes: Vec<_> = changes.iter().collect();
        assert_eq!(changes.len(), 1);
        assert!(changes[0].rescan && changes[0].paths.is_empty());
    }

    #[test]
    fn reports_a_file_written_by_another_application() {
        let directory = tempdir().unwrap();
        let root = fs::canonicalize(directory.path()).unwrap();
        let watcher = VaultWatcher::default();
        let (sender, receiver) = mpsc::channel();
        watcher
            .watch(&root, move |change| {
                let _ = sender.send(change);
            })
            .unwrap();
        let deadline = Instant::now() + Duration::from_secs(20);
        // Native backends may start delivering shortly after `watch` returns.
        for attempt in 0.. {
            fs::write(root.join("alpha.md"), format!("synthetic {attempt}")).unwrap();
            if let Ok(change) = receiver.recv_timeout(Duration::from_secs(2))
                && (change.rescan || change.paths.iter().any(|path| path == "alpha.md"))
            {
                return;
            }
            assert!(Instant::now() < deadline, "no change was reported");
        }
    }
}
