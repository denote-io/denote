use std::{
    path::PathBuf,
    sync::{
        RwLock, RwLockReadGuard, RwLockWriteGuard,
        atomic::{AtomicBool, Ordering},
    },
};

pub use denote_core::db::*;

use zeroize::Zeroizing;

use crate::{crypto::VaultKey, error::AppResult};

pub struct AppState {
    pub db_path: PathBuf,
    pub(crate) app_lock: crate::app_lock::AppLockManager,
    active_vault: RwLock<Option<PathBuf>>,
    vault_key: RwLock<Option<VaultKey>>,
    vault_access: RwLock<()>,
    allow_exit: AtomicBool,
}

impl AppState {
    #[cfg(test)]
    pub fn new(db_path: PathBuf, active_vault: Option<PathBuf>) -> Self {
        let app_lock = crate::app_lock::AppLockManager::disabled(db_path.clone());
        Self::with_app_lock(db_path, active_vault, app_lock)
    }

    pub(crate) fn with_app_lock(
        db_path: PathBuf,
        active_vault: Option<PathBuf>,
        app_lock: crate::app_lock::AppLockManager,
    ) -> Self {
        Self {
            db_path,
            app_lock,
            active_vault: RwLock::new(active_vault),
            vault_key: RwLock::new(None),
            vault_access: RwLock::new(()),
            allow_exit: AtomicBool::new(false),
        }
    }

    pub fn active_vault(&self) -> AppResult<PathBuf> {
        self.active_vault_optional()?
            .ok_or_else(|| crate::error::AppError::State("No vault is open".to_string()))
    }

    pub fn active_vault_optional(&self) -> AppResult<Option<PathBuf>> {
        self.app_lock.ensure_unlocked()?;
        Ok(self
            .active_vault
            .read()
            .map_err(|_| crate::error::AppError::State("Vault lock is poisoned".to_string()))?
            .clone())
    }

    pub fn set_active_vault(&self, path: PathBuf) -> AppResult<()> {
        self.app_lock.ensure_unlocked()?;
        self.clear_vault_key()?;
        *self
            .active_vault
            .write()
            .map_err(|_| crate::error::AppError::State("Vault lock is poisoned".to_string()))? =
            Some(path);
        Ok(())
    }

    pub fn set_vault_key(&self, key: VaultKey) -> AppResult<()> {
        self.app_lock.ensure_unlocked()?;
        *self.vault_key.write().map_err(|_| {
            crate::error::AppError::State("Vault key lock is poisoned".to_string())
        })? = Some(key);
        Ok(())
    }

    pub fn clear_vault_key(&self) -> AppResult<()> {
        self.vault_key
            .write()
            .map_err(|_| crate::error::AppError::State("Vault key lock is poisoned".to_string()))?
            .take();
        crate::sensitive::revoke_all()?;
        Ok(())
    }

    pub fn vault_key(&self) -> AppResult<Zeroizing<[u8; 32]>> {
        self.app_lock.ensure_unlocked()?;
        self.vault_key
            .read()
            .map_err(|_| crate::error::AppError::State("Vault key lock is poisoned".to_string()))?
            .as_ref()
            .map(VaultKey::copy_bytes)
            .ok_or(crate::error::AppError::Locked)
    }

    pub fn vault_is_unlocked(&self) -> AppResult<bool> {
        Ok(self
            .vault_key
            .read()
            .map_err(|_| crate::error::AppError::State("Vault key lock is poisoned".to_string()))?
            .is_some())
    }

    pub fn read_vault_access(&self) -> AppResult<RwLockReadGuard<'_, ()>> {
        let access = self.vault_access.read().map_err(|_| {
            crate::error::AppError::State("Vault access lock is poisoned".to_string())
        })?;
        self.app_lock.ensure_unlocked()?;
        Ok(access)
    }

    pub fn write_vault_access(&self) -> AppResult<RwLockWriteGuard<'_, ()>> {
        let access = self.vault_access.write().map_err(|_| {
            crate::error::AppError::State("Vault access lock is poisoned".to_string())
        })?;
        self.app_lock.ensure_unlocked()?;
        Ok(access)
    }

    /// Exclusive vault access for locking the app or a vault, or switching
    /// vaults. Running sync is cancelled before waiting, so a sync apply
    /// releases the vault after its current batch instead of holding the
    /// transition, and the window, until every file is written.
    pub fn transition_vault_access(&self) -> AppResult<RwLockWriteGuard<'_, ()>> {
        self.cancel_sync_then_write_vault_access(None)
    }

    /// Cancels the running sync operations of `plugin_id` (all for `None`),
    /// then waits for exclusive vault access.
    pub(crate) fn cancel_sync_then_write_vault_access(
        &self,
        plugin_id: Option<&str>,
    ) -> AppResult<RwLockWriteGuard<'_, ()>> {
        crate::sync::service::cancel_running(plugin_id);
        self.write_vault_access()
    }

    pub fn allow_exit(&self) {
        self.allow_exit.store(true, Ordering::SeqCst);
    }

    pub fn exit_is_allowed(&self) -> bool {
        self.allow_exit.load(Ordering::SeqCst)
    }
}

#[cfg(test)]
mod tests {
    use std::{
        sync::{Arc, atomic::Ordering},
        thread,
        time::{Duration, Instant},
    };

    use super::AppState;
    use crate::sync::service::TestOperation;

    #[test]
    fn locking_or_switching_vaults_cancels_sync_before_waiting_for_the_vault() {
        let data = tempfile::tempdir().unwrap();
        let state = Arc::new(AppState::new(data.path().join("denote.sqlite3"), None));
        let operation = TestOperation::begin("denote.sync.transition-test-only");
        let token = operation.token();
        let (held, holding) = std::sync::mpsc::channel();
        // Like a sync apply batch, the holder keeps the vault until it is cancelled.
        let holder = {
            let state = state.clone();
            thread::spawn(move || {
                let _access = state.write_vault_access().unwrap();
                held.send(()).unwrap();
                let deadline = Instant::now() + Duration::from_secs(5);
                while !token.load(Ordering::SeqCst) && Instant::now() < deadline {
                    thread::sleep(Duration::from_millis(5));
                }
                token.load(Ordering::SeqCst)
            })
        };
        holding.recv().unwrap();
        // Scoped to this test's operation so parallel tests are not cancelled.
        let _access = state
            .cancel_sync_then_write_vault_access(Some("denote.sync.transition-test-only"))
            .unwrap();
        assert!(
            holder.join().unwrap(),
            "sync was cancelled before the transition waited for the vault"
        );
        drop(operation);
    }
}
