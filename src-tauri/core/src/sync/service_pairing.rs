//! Pairing by QR code, and serving the store to paired devices.
//! See `docs/sync.md` ("Local sync and pairing").

use std::{sync::mpsc, thread};

use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

use super::*;
use crate::sync::{
    local::{
        client, local_addresses,
        pairing::{Access, Grant, PairingCode, format_fingerprint, qr_image, random_secret},
        server::{LocalHost, PairRequest},
    },
    status::{PairingCodeView, PairingState, PairingView},
    store::{PairedPeer, WriterRow},
};

pub(super) const SECRET_IDENTITY: &str = "local-identity";
const PAIRING_TTL: Duration = Duration::from_secs(5 * 60);
/// A cycle this recent already published the host's latest changes.
const FRESH: Duration = Duration::from_secs(5);
/// How long a paired device waits for the host's own cycle.
const REFRESH_WAIT: Duration = Duration::from_secs(20);

pub(super) struct Pairing {
    /// Gone once redeemed, so a code works for one device only.
    secret: Option<Zeroizing<String>>,
    expires: Instant,
    device_name: Option<String>,
}

impl Pairing {
    fn waiting(&self) -> bool {
        self.secret.is_some() && Instant::now() < self.expires
    }

    pub(super) fn view(&self) -> PairingView {
        PairingView {
            state: if self.device_name.is_some() {
                PairingState::Paired
            } else if self.waiting() {
                PairingState::Waiting
            } else {
                PairingState::Expired
            },
            device_name: self.device_name.clone(),
        }
    }
}

fn token_hash(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

fn not_paired() -> AppError {
    AppError::State(
        "This device is no longer paired with your computer. Disconnect sync here, then scan a new QR code."
            .into(),
    )
}

/// A phone cannot use storage that only this computer reaches.
pub(super) fn ensure_reachable(url: &str) -> AppResult<()> {
    let host = reqwest::Url::parse(url)
        .ok()
        .and_then(|url| url.host_str().map(str::to_string))
        .unwrap_or_default();
    let address = host.trim_start_matches('[').trim_end_matches(']');
    let loopback = host.eq_ignore_ascii_case("localhost")
        || address
            .parse::<std::net::IpAddr>()
            .is_ok_and(|address| address.is_loopback());
    if loopback {
        return Err(AppError::State(
            "Your sync storage is only reachable from this computer, so a phone cannot use it."
                .into(),
        ));
    }
    Ok(())
}

fn ensure_pairable(config: &PersistedConfig) -> AppResult<()> {
    match &config.backend {
        BackendConfig::ThisDevice {} | BackendConfig::Folder { .. } => Ok(()),
        BackendConfig::Webdav { url } => ensure_reachable(url),
        BackendConfig::S3 { endpoint, .. } => ensure_reachable(endpoint),
        BackendConfig::GoogleDrive { .. } | BackendConfig::Git { .. } => Err(AppError::State(
            "The phone app cannot use this kind of sync storage.".into(),
        )),
        BackendConfig::PairedDevice { name, .. } => Err(AppError::State(format!(
            "Show the QR code on {name}, which keeps the sync data."
        ))),
    }
}

impl SyncService {
    /// Clears what an interrupted setup left and returns a passphrase nobody
    /// needs: the key is remembered here and handed to paired devices.
    pub(super) fn prepare_local_store(&self, mode: SetupMode) -> AppResult<Zeroizing<String>> {
        if mode == SetupMode::Join {
            return Err(AppError::State(
                "Scan the QR code of the computer that keeps the sync data instead.".into(),
            ));
        }
        match fs::remove_dir_all(self.inner.sync_dir.join(backends::THIS_DEVICE_STORE)) {
            Err(error) if error.kind() != std::io::ErrorKind::NotFound => return Err(error.into()),
            _ => {}
        }
        random_secret::<32>()
    }

    // ----- Host -----

    fn peers(&self) -> AppResult<Vec<PairedPeer>> {
        Ok(
            store::get_meta(&self.inner.store.connection()?, store::META_PAIRED_PEERS)?
                .unwrap_or_default(),
        )
    }

    fn update_peers(&self, change: impl FnOnce(&mut Vec<PairedPeer>)) -> AppResult<()> {
        self.inner.store.transaction(|transaction| {
            let mut peers: Vec<PairedPeer> =
                store::get_meta(transaction, store::META_PAIRED_PEERS)?.unwrap_or_default();
            change(&mut peers);
            store::set_meta(transaction, store::META_PAIRED_PEERS, &peers)
        })
    }

    pub(super) fn revoke_peer(&self, writer_id: &str) -> AppResult<()> {
        self.update_peers(|peers| peers.retain(|peer| peer.writer_id != writer_id))
    }

    /// Whether this configuration lets devices connect, pairing aside.
    fn serves_store(&self, config: &PersistedConfig) -> AppResult<bool> {
        Ok(match config.backend {
            BackendConfig::ThisDevice {} => true,
            BackendConfig::Folder { .. } => !self.peers()?.is_empty(),
            _ => false,
        })
    }

    /// The plugin devices are served for, or why they are not.
    fn serving_config(&self) -> AppResult<PersistedConfig> {
        let (shutdown, pairing) = {
            let runtime = self.runtime()?;
            (
                runtime.shutdown,
                runtime.pairing.as_ref().is_some_and(Pairing::waiting),
            )
        };
        let config = self.config()?.ok_or_else(not_paired)?;
        if shutdown || !(pairing || self.serves_store(&config)?) {
            return Err(not_paired());
        }
        self.environment().authorize(&config.plugin_id)?;
        Ok(config)
    }

    fn identity(&self, config: &PersistedConfig) -> AppResult<Arc<HostIdentity>> {
        if let Some(identity) = &self.runtime()?.identity {
            return Ok(identity.clone());
        }
        let secrets = self.environment().secrets()?;
        let identity = match secrets.get(&config.plugin_id, SECRET_IDENTITY)? {
            Some(saved) => HostIdentity::from_secret(&saved)?,
            None => {
                let identity = HostIdentity::generate()?;
                secrets.set(&config.plugin_id, SECRET_IDENTITY, &identity.to_secret()?)?;
                identity
            }
        };
        let identity = Arc::new(identity);
        self.runtime()?.identity = Some(identity.clone());
        Ok(identity)
    }

    /// Starts the server unless it runs, and returns its port and identity.
    fn ensure_server(&self, config: &PersistedConfig) -> AppResult<(u16, Arc<HostIdentity>)> {
        let mut server = self
            .inner
            .server
            .lock()
            .map_err(|_| AppError::State("Local sync lock is poisoned".into()))?;
        let identity = self.identity(config)?;
        if let Some(server) = server.as_ref().filter(|server| server.is_running()) {
            return Ok((server.port(), identity));
        }
        let connection = self.inner.store.connection()?;
        let known: Option<u16> = store::get_meta(&connection, store::META_LOCAL_PORT)?;
        let started = LocalServer::start(&identity, known, Arc::new(self.clone()))?;
        let port = started.port();
        *server = Some(started);
        if known != Some(port) {
            store::set_meta(&connection, store::META_LOCAL_PORT, &port)?;
        }
        Ok((port, identity))
    }

    /// Keeps the server up while devices may connect. Returns whether this
    /// device serves its store at all, so the scheduler checks again soon: the
    /// server stops by itself while the app is locked or the plugin is off.
    pub(super) fn maintain_server(&self) -> bool {
        let Ok(Some(config)) = self.config() else {
            return false;
        };
        if !self.serves_store(&config).unwrap_or(false) {
            return false;
        }
        if self.environment().authorize(&config.plugin_id).is_err() {
            return true;
        }
        let error = self
            .ensure_server(&config)
            .err()
            .map(|error| format!("Paired devices cannot connect: {error}"));
        let changed = self.runtime().is_ok_and(|mut runtime| {
            let changed = runtime.server_error != error;
            runtime.server_error = error;
            changed
        });
        if changed {
            self.emit_status();
        }
        true
    }

    /// Shows a new QR code. The previous one stops working.
    pub fn start_pairing(&self, plugin_id: &str) -> AppResult<PairingCodeView> {
        let config = self.configured(plugin_id)?;
        ensure_pairable(&config)?;
        if self.keys(&config)?.is_none() {
            return Err(needs_passphrase());
        }
        let addresses = local_addresses()?;
        if addresses.is_empty() {
            return Err(AppError::State(
                "This computer is not on a local network. Connect it to the same Wi-Fi as your phone."
                    .into(),
            ));
        }
        let secret = random_secret::<16>()?;
        self.runtime()?.pairing = Some(Pairing {
            secret: Some(secret.clone()),
            expires: Instant::now() + PAIRING_TTL,
            device_name: None,
        });
        let shown = self.ensure_server(&config).and_then(|(port, identity)| {
            let code = PairingCode {
                addresses,
                port,
                fingerprint: identity.fingerprint(),
                secret,
            }
            .encode();
            let image = qr_image(&code)?;
            Ok(PairingCodeView {
                code: code.to_string(),
                qr_path: image.path,
                qr_size: image.size,
                expires_in_seconds: PAIRING_TTL.as_secs(),
            })
        });
        if shown.is_err() {
            self.runtime()?.pairing = None;
        }
        self.emit_status();
        shown
    }

    /// Withdraws the QR code, or dismisses its result.
    pub fn stop_pairing(&self, plugin_id: &str) -> AppResult<SyncStatusView> {
        self.configured(plugin_id)?;
        self.runtime()?.pairing = None;
        let status = self.build_status()?;
        self.environment().emit_status(&status);
        Ok(status)
    }

    fn redeem(&self, secret: &str) -> AppResult<()> {
        let mut runtime = self.runtime()?;
        let pairing = runtime.pairing.as_mut().filter(|pairing| pairing.waiting());
        if let Some(pairing) = pairing
            && pairing
                .secret
                .as_ref()
                .is_some_and(|expected| expected.as_bytes().ct_eq(secret.as_bytes()).into())
        {
            pairing.secret = None;
            return Ok(());
        }
        Err(AppError::State(
            "This QR code was already used or has expired. Show a new one on your computer.".into(),
        ))
    }

    fn grant(&self, config: &PersistedConfig, request: &PairRequest) -> AppResult<Grant> {
        validate_writer_id(&request.writer_id)?;
        let device_name = validate_device_name(&request.device_name)?;
        let connection = self.inner.store.connection()?;
        let own: Identity =
            store::get_meta(&connection, store::META_IDENTITY)?.ok_or_else(not_configured)?;
        if own.writer_id == request.writer_id
            || store::list_writers(&connection)?
                .iter()
                .any(|writer| writer.writer_id == request.writer_id)
        {
            return Err(AppError::InvalidData(
                "That device is already known. Scan the QR code again.".into(),
            ));
        }
        // Loads a remembered key if nothing needed it yet.
        self.keys(config)?.ok_or_else(needs_passphrase)?;
        let master_key = self
            .runtime()?
            .master
            .as_ref()
            .ok_or_else(needs_passphrase)?
            .to_base64()
            .to_string();
        let access = match &config.backend {
            BackendConfig::ThisDevice {} | BackendConfig::Folder { .. } => {
                let token = random_secret::<32>()?;
                self.update_peers(|peers| {
                    peers.push(PairedPeer {
                        token_hash: token_hash(&token),
                        writer_id: request.writer_id.clone(),
                    });
                })?;
                Access::Host {
                    token: token.to_string(),
                }
            }
            storage => Access::Storage {
                config: storage.clone(),
                secrets: self.backend_secrets(config)?,
            },
        };
        store::upsert_writer(
            &connection,
            &WriterRow {
                writer_id: request.writer_id.clone(),
                name: device_name,
                last_applied: 0,
                highest_seen: 0,
                last_seen_at: None,
                retired: false,
            },
        )?;
        Ok(Grant {
            repository_id: config.repository_id.clone(),
            master_key,
            host_name: config.device_name.clone(),
            access,
        })
    }

    // ----- Paired device -----

    /// Joins sync with the code another device shows. No passphrase is needed:
    /// the key arrives over the connection the code pins.
    pub fn join_with_code(
        &self,
        plugin_id: &str,
        code: &str,
        device_name: &str,
    ) -> AppResult<SyncStatusView> {
        if self.authorize(plugin_id)?.is_some() {
            return Err(AppError::State(
                "Sync is already set up on this device. Disconnect it first.".into(),
            ));
        }
        let operation = self.begin(plugin_id);
        let cycle = self.cycle_guard()?;
        let device_name = validate_device_name(device_name)?;
        let code = PairingCode::parse(code)?;
        let writer_id = random_hex_id()?;
        let grant = client::pair(&code, &writer_id, &device_name, operation.token())?;
        let master = MasterKey::from_base64(&grant.master_key)?;
        Keys::derive(&master, &grant.repository_id)?;
        let (backend, secrets) = match &grant.access {
            Access::Host { token } => (
                BackendConfig::PairedDevice {
                    name: validate_device_name(&grant.host_name)?,
                    addresses: code.addresses.clone(),
                    port: code.port,
                    fingerprint: format_fingerprint(&code.fingerprint),
                },
                BackendSecrets::PairedDevice {
                    token: token.clone(),
                },
            ),
            // Only network storage makes sense on another device; a path from
            // the other side must never be used here.
            Access::Storage { config, secrets }
                if matches!(
                    config,
                    BackendConfig::Webdav { .. } | BackendConfig::S3 { .. }
                ) =>
            {
                let secrets = serde_json::to_string(secrets)
                    .map(Zeroizing::new)
                    .and_then(|encoded| serde_json::from_str(&encoded))
                    .map_err(|_| AppError::InvalidData("The pairing answer is damaged".into()))?;
                (config.clone(), secrets)
            }
            Access::Storage { .. } => {
                return Err(AppError::InvalidData(
                    "This device cannot use the sync storage of your computer.".into(),
                ));
            }
        };
        let storage = self.environment().open_backend(
            &backend,
            &secrets,
            &self.context(plugin_id, &operation)?,
        )?;
        let header = parse_header(&storage.get("repository.json")?.ok_or_else(|| {
            AppError::NotFound("The sync repository is missing from storage.".into())
        })?)?;
        if header.repository_id != grant.repository_id {
            return Err(AppError::State(
                "The sync storage holds a different repository than your computer.".into(),
            ));
        }
        self.enroll(
            PersistedConfig {
                plugin_id: plugin_id.to_string(),
                repository_id: grant.repository_id.clone(),
                backend,
                device_name,
                remember_passphrase: true,
                options: SyncOptions::default(),
            },
            secrets,
            master,
            writer_id,
        )?;
        drop(cycle);
        self.finish_setup()
    }
}

impl LocalHost for SyncService {
    fn serving(&self) -> AppResult<()> {
        self.serving_config().map(|_| ())
    }

    fn pair(&self, request: &PairRequest) -> AppResult<Zeroizing<Vec<u8>>> {
        let config = self.serving_config()?;
        self.redeem(&request.secret)?;
        let granted = self.grant(&config, request).and_then(|grant| {
            serde_json::to_vec(&grant)
                .map(Zeroizing::new)
                .map_err(|error| AppError::State(format!("Unable to pair the device: {error}")))
        });
        if granted.is_ok()
            && let Some(pairing) = &mut self.runtime()?.pairing
        {
            pairing.device_name = Some(request.device_name.trim().to_string());
        }
        self.emit_status();
        granted
    }

    fn authenticate(&self, token: &str) -> AppResult<()> {
        let peer = self.peer(token)?;
        // Another device may have removed it through shared storage.
        let retired = store::list_writers(&self.inner.store.connection()?)?
            .iter()
            .any(|writer| writer.retired && writer.writer_id == peer.writer_id);
        if retired { Err(not_paired()) } else { Ok(()) }
    }

    fn storage(&self) -> AppResult<Box<dyn Backend>> {
        let config = self.serving_config()?;
        if !self.serves_store(&config)? {
            return Err(not_paired());
        }
        let operation = self.begin(&config.plugin_id);
        self.open_backend(&config, &operation)
    }

    fn refresh(&self) {
        let fresh = self
            .runtime()
            .is_ok_and(|runtime| runtime.last_cycle.is_some_and(|at| at.elapsed() < FRESH));
        if fresh {
            return;
        }
        let (sender, receiver) = mpsc::channel();
        let service = self.clone();
        thread::spawn(move || {
            // Failures are recorded in the last run shown by the panel.
            let _ = service.scheduled_cycle();
            let _ = sender.send(());
        });
        // On a timeout the device syncs with what is already published.
        let _ = receiver.recv_timeout(REFRESH_WAIT);
    }

    /// A paired device adds objects and its own snapshots, and may remove
    /// other devices. It never replaces what is stored.
    fn authorize_put(&self, token: &str, key: &str, mode: PutMode) -> AppResult<()> {
        let refused = || {
            AppError::InvalidData(
                "This device may not change that sync data on your computer.".into(),
            )
        };
        let mut parts = key.split('/');
        match (parts.next(), parts.next(), mode) {
            (Some("objects"), Some(_), PutMode::CreateOnly) => Ok(()),
            (Some("retired"), Some(writer), _) => validate_writer_id(writer),
            (Some("heads"), Some(writer), PutMode::CreateOnly) => {
                let peer = self.peer(token)?;
                if peer.writer_id == writer {
                    return Ok(());
                }
                // A restored device starts over under a new identity. It keeps
                // its pairing unless that identity belongs to someone else.
                validate_writer_id(writer)?;
                let connection = self.inner.store.connection()?;
                let own: Option<Identity> = store::get_meta(&connection, store::META_IDENTITY)?;
                if own.is_some_and(|own| own.writer_id == writer)
                    || store::list_writers(&connection)?
                        .iter()
                        .any(|known| known.writer_id == writer)
                    || self.peers()?.iter().any(|known| known.writer_id == writer)
                {
                    return Err(refused());
                }
                self.update_peers(|peers| {
                    for known in peers {
                        if known.token_hash == peer.token_hash {
                            known.writer_id = writer.to_string();
                        }
                    }
                })
            }
            _ => Err(refused()),
        }
    }

    fn stored(&self, key: &str) {
        if key.starts_with("heads/") {
            // Apply what the device just published.
            self.wake(true, false);
        } else if let Some(writer) = key.strip_prefix("retired/")
            && let Err(error) = self.revoke_peer(writer)
        {
            eprintln!("Unable to unpair a removed device: {error}");
        }
    }
}

impl SyncService {
    fn peer(&self, token: &str) -> AppResult<PairedPeer> {
        let hash = token_hash(token);
        self.peers()?
            .into_iter()
            .find(|peer| peer.token_hash.as_bytes().ct_eq(hash.as_bytes()).into())
            .ok_or_else(not_paired)
    }
}
