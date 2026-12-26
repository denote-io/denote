use std::path::Path;

use rusqlite::{Connection, OptionalExtension, params};
use serde::{Serialize, de::DeserializeOwned};
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

use crate::{
    crypto, db,
    error::{AppError, AppResult},
};

pub(crate) const FILE_NAME: &str = "assistant.sqlite3";

#[derive(Clone, Copy, PartialEq, Eq)]
pub(crate) enum Kind {
    Providers,
    Settings,
    Document,
    Chat,
}

impl Kind {
    fn name(self) -> &'static str {
        match self {
            Self::Providers => "providers",
            Self::Settings => "settings",
            Self::Document => "document",
            Self::Chat => "chat",
        }
    }
}

/// Assistant data for one vault. Rows of an encrypted vault are sealed with
/// its key, and row names reveal no paths.
pub(crate) struct Store {
    connection: Connection,
    scope: String,
    key: Option<Zeroizing<[u8; 32]>>,
}

impl Store {
    pub(crate) fn open(app_data: &Path, scope: &str, key: Option<&[u8; 32]>) -> AppResult<Self> {
        let connection = db::open(&app_data.join(FILE_NAME))?;
        connection.execute_batch(
            "CREATE TABLE IF NOT EXISTS records (
                scope TEXT NOT NULL,
                kind TEXT NOT NULL,
                id TEXT NOT NULL,
                sealed INTEGER NOT NULL,
                data BLOB NOT NULL,
                PRIMARY KEY (scope, kind, id)
            ) WITHOUT ROWID;",
        )?;
        let store = Self {
            connection,
            scope: scope.to_string(),
            key: key.map(|key| Zeroizing::new(*key)),
        };
        store.reconcile()?;
        Ok(store)
    }

    pub(crate) fn global(app_data: &Path) -> AppResult<Self> {
        Self::open(app_data, "", None)
    }

    /// Brings rows left by an encryption change in line with the vault.
    fn reconcile(&self) -> AppResult<()> {
        let sealed = self.key.is_some();
        let stale = self
            .connection
            .query_row(
                "SELECT 1 FROM records WHERE scope = ?1 AND sealed != ?2 LIMIT 1",
                params![self.scope, sealed],
                |_| Ok(()),
            )
            .optional()?
            .is_some();
        if !stale {
            return Ok(());
        }
        if sealed {
            self.convert(None, self.key.as_deref())
        } else {
            eprintln!("Removing assistant data sealed with a vault key that no longer exists");
            self.connection.execute(
                "DELETE FROM records WHERE scope = ?1 AND sealed = 1",
                [&self.scope],
            )?;
            db::scrub_deleted_content(&self.connection)
        }
    }

    /// Reseals chats and settings and drops the rebuildable index.
    fn convert(&self, from: Option<&[u8; 32]>, to: Option<&[u8; 32]>) -> AppResult<()> {
        let transaction = self.connection.unchecked_transaction()?;
        transaction.execute(
            "DELETE FROM records WHERE scope = ?1 AND kind = ?2",
            params![self.scope, Kind::Document.name()],
        )?;
        let rows = {
            let mut statement = transaction
                .prepare("SELECT kind, id, data FROM records WHERE scope = ?1 AND sealed = ?2")?;
            statement
                .query_map(params![self.scope, from.is_some()], |row| {
                    Ok((
                        row.get::<_, String>(0)?,
                        row.get::<_, String>(1)?,
                        row.get::<_, Vec<u8>>(2)?,
                    ))
                })?
                .collect::<Result<Vec<_>, _>>()?
        };
        for (kind, id, data) in rows {
            let plain = Zeroizing::new(match from {
                Some(key) => crypto::decrypt_file_content(key, &data)?,
                None => data,
            });
            let next = match to {
                Some(key) => crypto::encrypt_file_content(key, &plain)?,
                None => plain.to_vec(),
            };
            transaction.execute(
                "UPDATE records SET data = ?1, sealed = ?2 WHERE scope = ?3 AND kind = ?4 AND id = ?5",
                params![next, to.is_some(), self.scope, kind, id],
            )?;
        }
        transaction.commit()?;
        db::scrub_deleted_content(&self.connection)
    }

    fn row_id(&self, id: &str) -> String {
        let mut hash = Sha256::new();
        if let Some(key) = &self.key {
            hash.update(b"denote-assistant-row");
            hash.update(key.as_slice());
        }
        hash.update(id.as_bytes());
        hex::encode(hash.finalize())
    }

    fn row(&self, kind: Kind, id: &str) -> String {
        // Only document names are derived from paths. Other identifiers must
        // survive a change of vault key.
        if kind == Kind::Document {
            self.row_id(id)
        } else {
            id.to_string()
        }
    }

    pub(crate) fn put<T: Serialize>(&self, kind: Kind, id: &str, value: &T) -> AppResult<()> {
        let plain = Zeroizing::new(
            serde_json::to_vec(value)
                .map_err(|_| AppError::InvalidData("Assistant data is invalid.".into()))?,
        );
        let data = match &self.key {
            Some(key) => crypto::encrypt_file_content(key, &plain)?,
            None => plain.to_vec(),
        };
        self.connection.execute(
            "INSERT INTO records (scope, kind, id, sealed, data) VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(scope, kind, id) DO UPDATE SET sealed = excluded.sealed, data = excluded.data",
            params![self.scope, kind.name(), self.row(kind, id), self.key.is_some(), data],
        )?;
        Ok(())
    }

    fn decode<T: DeserializeOwned>(&self, data: Vec<u8>) -> AppResult<T> {
        let plain = Zeroizing::new(match &self.key {
            Some(key) => crypto::decrypt_file_content(key, &data)?,
            None => data,
        });
        serde_json::from_slice(&plain)
            .map_err(|_| AppError::InvalidData("Saved assistant data is unreadable.".into()))
    }

    pub(crate) fn get<T: DeserializeOwned>(&self, kind: Kind, id: &str) -> AppResult<Option<T>> {
        self.connection
            .query_row(
                "SELECT data FROM records WHERE scope = ?1 AND kind = ?2 AND id = ?3",
                params![self.scope, kind.name(), self.row(kind, id)],
                |row| row.get(0),
            )
            .optional()?
            .map(|data| self.decode(data))
            .transpose()
    }

    pub(crate) fn list<T: DeserializeOwned>(&self, kind: Kind) -> AppResult<Vec<T>> {
        let mut statement = self
            .connection
            .prepare("SELECT data FROM records WHERE scope = ?1 AND kind = ?2")?;
        let rows = statement.query_map(params![self.scope, kind.name()], |row| row.get(0))?;
        rows.map(|row| self.decode(row?)).collect()
    }

    pub(crate) fn delete(&self, kind: Kind, id: &str) -> AppResult<()> {
        self.connection.execute(
            "DELETE FROM records WHERE scope = ?1 AND kind = ?2 AND id = ?3",
            params![self.scope, kind.name(), self.row(kind, id)],
        )?;
        Ok(())
    }

    pub(crate) fn clear(&self, kind: Kind) -> AppResult<()> {
        self.connection.execute(
            "DELETE FROM records WHERE scope = ?1 AND kind = ?2",
            params![self.scope, kind.name()],
        )?;
        db::scrub_deleted_content(&self.connection)
    }

    /// Groups many writes, such as an index refresh, into one commit.
    pub(crate) fn batch<T>(&self, operation: impl FnOnce() -> AppResult<T>) -> AppResult<T> {
        let transaction = self.connection.unchecked_transaction()?;
        let result = operation()?;
        transaction.commit()?;
        Ok(result)
    }
}

/// Seals existing data when a vault becomes encrypted.
pub(crate) fn seal(app_data: &Path, scope: &str, key: &[u8; 32]) -> AppResult<()> {
    if app_data.join(FILE_NAME).exists() {
        Store::open(app_data, scope, Some(key))?;
    }
    Ok(())
}

/// Opens sealed data when a vault stops being encrypted.
pub(crate) fn unseal(app_data: &Path, scope: &str, key: &[u8; 32]) -> AppResult<()> {
    if app_data.join(FILE_NAME).exists() {
        Store::open(app_data, scope, Some(key))?.convert(Some(key), None)?;
    }
    Ok(())
}

pub(crate) fn forget_vault(app_data: &Path, scope: &str) -> AppResult<()> {
    remove(app_data, "scope = ?1", scope)
}

pub(crate) fn drop_indexes(app_data: &Path) -> AppResult<()> {
    remove(app_data, "kind = ?1", Kind::Document.name())
}

pub(crate) fn remove_all(app_data: &Path) -> AppResult<()> {
    remove(app_data, "?1 = ''", "")
}

fn remove(app_data: &Path, filter: &str, value: &str) -> AppResult<()> {
    if app_data.join(FILE_NAME).exists() {
        let store = Store::global(app_data)?;
        store
            .connection
            .execute(&format!("DELETE FROM records WHERE {filter}"), [value])?;
        db::scrub_deleted_content(&store.connection)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const KEY: [u8; 32] = [7; 32];
    const MARKER: &str = "synthetic-marker-text";

    fn on_disk(directory: &Path) -> String {
        std::fs::read_dir(directory)
            .unwrap()
            .map(|entry| {
                String::from_utf8_lossy(&std::fs::read(entry.unwrap().path()).unwrap()).into_owned()
            })
            .collect()
    }

    #[test]
    fn encrypted_vault_rows_never_reach_the_disk_in_plain_text() {
        let directory = tempfile::tempdir().unwrap();
        let store = Store::open(directory.path(), "vault", Some(&KEY)).unwrap();
        store
            .put(Kind::Document, "Folder/Secret plan.md", &MARKER)
            .unwrap();
        store.put(Kind::Chat, "chat", &MARKER).unwrap();
        let raw = on_disk(directory.path());
        assert!(!raw.contains(MARKER));
        assert!(!raw.contains("Secret plan"));
        assert_eq!(
            store.get::<String>(Kind::Chat, "chat").unwrap().as_deref(),
            Some(MARKER)
        );
        drop(store);
        assert!(
            Store::open(directory.path(), "vault", Some(&[8; 32]))
                .unwrap()
                .get::<String>(Kind::Chat, "chat")
                .is_err()
        );
    }

    #[test]
    fn encryption_changes_keep_chats_and_drop_the_index() {
        let directory = tempfile::tempdir().unwrap();
        let store = Store::open(directory.path(), "vault", None).unwrap();
        store.put(Kind::Document, "Note.md", &MARKER).unwrap();
        store.put(Kind::Chat, "chat", &MARKER).unwrap();
        drop(store);
        assert!(on_disk(directory.path()).contains(MARKER));

        seal(directory.path(), "vault", &KEY).unwrap();
        assert!(!on_disk(directory.path()).contains(MARKER));
        let store = Store::open(directory.path(), "vault", Some(&KEY)).unwrap();
        assert!(store.list::<String>(Kind::Document).unwrap().is_empty());
        assert_eq!(store.list::<String>(Kind::Chat).unwrap(), [MARKER]);
        drop(store);

        unseal(directory.path(), "vault", &KEY).unwrap();
        let store = Store::open(directory.path(), "vault", None).unwrap();
        assert_eq!(store.list::<String>(Kind::Chat).unwrap(), [MARKER]);
    }

    #[test]
    fn vaults_are_separate_and_can_be_forgotten() {
        let directory = tempfile::tempdir().unwrap();
        for scope in ["one", "two"] {
            Store::open(directory.path(), scope, None)
                .unwrap()
                .put(Kind::Chat, "chat", &scope)
                .unwrap();
        }
        forget_vault(directory.path(), "one").unwrap();
        let read = |scope| {
            Store::open(directory.path(), scope, None)
                .unwrap()
                .list::<String>(Kind::Chat)
                .unwrap()
        };
        assert!(read("one").is_empty());
        assert_eq!(read("two"), ["two"]);
        remove_all(directory.path()).unwrap();
        assert!(read("two").is_empty());
    }
}
