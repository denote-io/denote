//! Constructs transports from persisted configuration and keychain secrets.

use std::path::Path;

use crate::{
    error::{AppError, AppResult},
    sync::{
        backend::Backend,
        config::{BackendConfig, BackendContext, BackendSecrets, GoogleConnection},
        local::client::PairedDeviceBackend,
    },
};

use super::{
    folder::FolderBackend,
    gdrive::{self, GoogleClient, GoogleDriveBackend},
    s3::S3Backend,
    webdav::WebDavBackend,
};

/// Where a device without external storage keeps the store, inside the
/// transport data that Disconnect removes.
pub const THIS_DEVICE_STORE: &str = "backends/this-device";

/// Opens the transport `config` names. Secrets come from the keychain only.
/// The Git transport needs a host Git executable, so hosts that have one open
/// it in their own `SyncEnvironment::open_backend`.
pub fn open(
    config: &BackendConfig,
    secrets: &BackendSecrets,
    context: &BackendContext,
) -> AppResult<Box<dyn Backend>> {
    match (config, secrets) {
        (BackendConfig::ThisDevice {}, _) => {
            let root = context.sync_dir.join(THIS_DEVICE_STORE);
            std::fs::create_dir_all(&root)?;
            Ok(Box::new(FolderBackend::open(&root)?))
        }
        (
            BackendConfig::PairedDevice {
                name,
                addresses,
                port,
                fingerprint,
            },
            BackendSecrets::PairedDevice { token },
        ) => Ok(Box::new(PairedDeviceBackend::new(
            name,
            addresses,
            *port,
            fingerprint,
            token,
            context,
        )?)),
        (BackendConfig::Folder { path }, _) => {
            let root = Path::new(path);
            let canonical = std::fs::canonicalize(root).unwrap_or_else(|_| root.to_path_buf());
            if context
                .vault_roots
                .iter()
                .any(|vault| canonical.starts_with(vault) || vault.starts_with(&canonical))
            {
                return Err(AppError::InvalidPath(
                    "The sync folder cannot be inside a vault or contain one".into(),
                ));
            }
            Ok(Box::new(FolderBackend::open(root)?))
        }
        (BackendConfig::Webdav { url }, BackendSecrets::Webdav { username, password }) => {
            Ok(Box::new(WebDavBackend::new(url, username, password)?))
        }
        (
            BackendConfig::S3 {
                endpoint,
                region,
                bucket,
                prefix,
                path_style,
            },
            BackendSecrets::S3 {
                access_key_id,
                secret_access_key,
            },
        ) => Ok(Box::new(S3Backend::new(
            endpoint,
            region,
            bucket,
            prefix,
            *path_style,
            access_key_id,
            secret_access_key,
        )?)),
        (
            BackendConfig::GoogleDrive {
                folder_name,
                client_id,
                ..
            },
            BackendSecrets::GoogleDrive { refresh_token },
        ) => {
            let client = GoogleClient::resolve(client_id.clone())?;
            Ok(Box::new(GoogleDriveBackend::new(
                refresh_token,
                &client.id,
                client.secret.as_deref(),
                folder_name,
            )?))
        }
        (BackendConfig::Git { .. }, _) => Err(AppError::State(
            "Git sync is not available on this device.".into(),
        )),
        (_, _) => Err(AppError::State(format!(
            "The saved {} sync credentials are missing or do not match. Reconnect sync.",
            config.kind()
        ))),
    }
}

/// Runs the Google Drive OAuth PKCE loopback flow, opening the consent page
/// with `open_url`. The result stays host-side until `sync_configure`.
pub fn connect_google(
    client_id: Option<String>,
    open_url: &dyn Fn(&str) -> AppResult<()>,
) -> AppResult<GoogleConnection> {
    let mut connection = gdrive::connect(client_id, open_url)?;
    Ok(GoogleConnection {
        account_label: std::mem::take(&mut connection.account_label),
        refresh_token: std::mem::take(&mut connection.refresh_token),
        client_id: connection.client_id.take(),
    })
}
