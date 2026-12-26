mod cli;
pub(crate) mod commands;
mod config;
mod failure;
mod http;
mod index;
mod prompt;
mod proposals;
mod providers;
mod store;
#[cfg(test)]
mod tests;

use std::{
    collections::HashMap,
    path::Path,
    sync::{LazyLock, Mutex, MutexGuard, PoisonError},
};

use failure::{Failure, FailureCode, Outcome};

use crate::{db, db::AppState, error::AppResult};

pub(crate) const CAPABILITY: &str = "assistant";

struct Run {
    plugin_id: String,
    abort: Box<dyn Fn() + Send>,
}

/// Work in progress, by request.
#[derive(Default)]
struct Runs(Mutex<HashMap<String, Run>>);

static RUNS: LazyLock<Runs> = LazyLock::new(Runs::default);

impl Runs {
    fn entries(&self) -> MutexGuard<'_, HashMap<String, Run>> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// Runs work that can be stopped by the user, a vault lock, a vault
    /// switch, or disabling the plugin. Stopping drops its connections and
    /// processes.
    async fn cancellable<T: Send + 'static>(
        &self,
        plugin_id: &str,
        run_id: &str,
        work: impl Future<Output = Outcome<T>> + Send + 'static,
    ) -> Outcome<T> {
        let handle = {
            let mut entries = self.entries();
            if entries.contains_key(run_id) {
                return Err(Failure::new(
                    FailureCode::Host,
                    "This request is already running.",
                ));
            }
            let handle = tauri::async_runtime::spawn(work);
            let abort = handle.inner().abort_handle();
            entries.insert(
                run_id.to_string(),
                Run {
                    plugin_id: plugin_id.to_string(),
                    abort: Box::new(move || abort.abort()),
                },
            );
            handle
        };
        let result = handle.await;
        self.entries().remove(run_id);
        match result {
            Ok(result) => result,
            Err(tauri::Error::JoinError(error)) if error.is_cancelled() => {
                Err(Failure::cancelled())
            }
            Err(error) => {
                eprintln!("An assistant task stopped unexpectedly: {error}");
                Err(Failure::new(
                    FailureCode::Host,
                    "The assistant stopped unexpectedly. Try again.",
                ))
            }
        }
    }

    fn cancel_run(&self, plugin_id: &str, run_id: &str) {
        if let Some(run) = self
            .entries()
            .get(run_id)
            .filter(|run| run.plugin_id == plugin_id)
        {
            (run.abort)();
        }
    }

    fn cancel(&self, plugin_id: Option<&str>) {
        for run in self.entries().values() {
            if plugin_id.is_none_or(|plugin_id| plugin_id == run.plugin_id) {
                (run.abort)();
            }
        }
    }
}

pub(crate) fn cancel(plugin_id: Option<&str>) {
    RUNS.cancel(plugin_id);
}

/// Serializes writes with the cleanup that follows disabling, so a late write
/// cannot bring removed data back.
static STORE_GATE: Mutex<()> = Mutex::new(());

fn store_gate() -> MutexGuard<'static, ()> {
    STORE_GATE.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Runs after the plugin is disabled. The index is always removed because it
/// can be rebuilt; chats and settings go only when the user clears data.
pub(crate) fn cleanup_disabled(
    plugin_id: &str,
    app_data: &Path,
    clear_data: bool,
) -> AppResult<()> {
    cancel(Some(plugin_id));
    let _gate = store_gate();
    if clear_data {
        store::remove_all(app_data)
    } else {
        store::drop_indexes(app_data)
    }
}

fn app_data(state: &AppState) -> &Path {
    state.db_path.parent().unwrap_or(Path::new(""))
}

fn vault_scope(db_path: &Path, root: &Path) -> AppResult<String> {
    let connection = db::open(db_path)?;
    let path = root.to_string_lossy();
    let name = root.file_name().unwrap_or_default().to_string_lossy();
    let vault_id = db::ensure_vault(&connection, &path, &name)?;
    db::plugin_scope_id(&connection, vault_id)
}

/// Plain rows must not outlive encryption, so if they cannot be sealed they
/// are removed instead.
pub(crate) fn seal_vault(state: &AppState, root: &Path, key: &[u8; 32]) -> AppResult<()> {
    let _gate = store_gate();
    let folder = app_data(state);
    let scope = vault_scope(&state.db_path, root)?;
    if let Err(error) = store::seal(folder, &scope, key) {
        eprintln!("Assistant data could not be encrypted and was removed: {error}");
        if store::forget_vault(folder, &scope).is_err() {
            std::fs::remove_file(folder.join(store::FILE_NAME))?;
        }
    }
    Ok(())
}

pub(crate) fn unseal_vault(state: &AppState, root: &Path, key: &[u8; 32]) {
    let _gate = store_gate();
    let result = vault_scope(&state.db_path, root)
        .and_then(|scope| store::unseal(app_data(state), &scope, key));
    if let Err(error) = result {
        eprintln!("Assistant chats could not be decrypted with the vault: {error}");
    }
}

pub(crate) fn forget_vault(db_path: &Path, scope: &str) -> AppResult<()> {
    let _gate = store_gate();
    store::forget_vault(db_path.parent().unwrap_or(Path::new("")), scope)
}
