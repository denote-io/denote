//! Two simulated devices that sync over the local server, without storage.

use super::{super::pairing, *};
use crate::sync::{
    local::pairing::PairingCode,
    status::{PairingState, PairingView},
};

impl Device {
    fn setup_local(&self) {
        let status = self
            .service
            .configure(
                PLUGIN,
                SyncSetupRequest {
                    mode: SetupMode::Create,
                    device_name: "Synthetic computer".into(),
                    passphrase: String::new(),
                    remember_passphrase: false,
                    backend: SyncBackendRequest::ThisDevice {},
                },
            )
            .unwrap();
        assert_eq!(status.state, SyncState::Idle);
        assert!(status.remember_passphrase);
        self.share_vault();
    }

    fn share_vault(&self) {
        self.service
            .map_vault(
                PLUGIN,
                SyncVaultRequest::Enroll {
                    scope_id: self.scope_id.clone(),
                },
            )
            .unwrap();
    }

    /// A new code that also works without a network, over loopback.
    fn show_code(&self) -> String {
        let shown = self.service.start_pairing(PLUGIN).unwrap();
        assert!(shown.qr_size > 0 && !shown.qr_path.is_empty());
        let mut code = PairingCode::parse(&shown.code).unwrap();
        code.addresses = vec![std::net::Ipv4Addr::LOCALHOST.into()];
        code.encode().to_string()
    }

    fn join(&self, code: &str) -> AppResult<SyncStatusView> {
        self.service.join_with_code(PLUGIN, code, "Synthetic phone")
    }

    fn pairing(&self) -> Option<PairingView> {
        self.service.status(PLUGIN).unwrap().pairing
    }

    /// Downloads the only offered vault and returns its folder.
    fn download(&self) -> PathBuf {
        let sync_id = self
            .run()
            .vaults
            .iter()
            .find(|vault| vault.state == VaultViewState::PendingMapping)
            .and_then(|vault| vault.sync_id.clone())
            .unwrap();
        let target = self.data.path().join("Downloaded");
        self.service
            .map_vault(
                PLUGIN,
                SyncVaultRequest::MapNew {
                    sync_id,
                    path: target.to_string_lossy().into_owned(),
                },
            )
            .unwrap();
        self.run();
        fs::canonicalize(target).unwrap()
    }

    fn writer_id(&self) -> String {
        let status = self.service.status(PLUGIN).unwrap();
        status.device.unwrap().writer_id
    }
}

#[test]
fn a_phone_joins_by_code_and_syncs_both_ways_without_storage() {
    let (computer, phone) = (Device::new(), Device::new());
    computer.setup_local();
    fs::write(computer.vault_root.join("a.md"), "from the computer").unwrap();

    let code = computer.show_code();
    assert_eq!(computer.pairing().unwrap().state, PairingState::Waiting);
    let status = phone.join(&code).unwrap();
    assert_eq!(status.backend.unwrap().kind, "paired-device");
    assert_eq!(
        computer.pairing().unwrap(),
        PairingView {
            state: PairingState::Paired,
            device_name: Some("Synthetic phone".into()),
        }
    );
    let error = Device::new().join(&code).unwrap_err().to_string();
    assert!(error.contains("already used"), "{error}");
    assert!(
        computer
            .service
            .stop_pairing(PLUGIN)
            .unwrap()
            .pairing
            .is_none()
    );

    // The phone's refresh makes the computer publish, so one tap is enough.
    let notes = phone.download();
    assert_eq!(
        fs::read_to_string(notes.join("a.md")).unwrap(),
        "from the computer"
    );
    fs::write(notes.join("b.md"), "from the phone").unwrap();
    phone.run();
    computer.run();
    assert_eq!(
        fs::read_to_string(computer.vault_root.join("b.md")).unwrap(),
        "from the phone"
    );
    let devices = computer.service.status(PLUGIN).unwrap().devices;
    assert_eq!(devices.len(), 2, "{devices:?}");
}

#[test]
fn removing_a_paired_device_and_disconnecting_cut_it_off() {
    let (computer, phone) = (Device::new(), Device::new());
    computer.setup_local();
    phone.join(&computer.show_code()).unwrap();
    let writer = phone.writer_id();
    // Listed before its first sync, so it can be removed right away.
    assert!(
        computer
            .service
            .status(PLUGIN)
            .unwrap()
            .devices
            .iter()
            .any(|device| device.writer_id == writer && device.name == "Synthetic phone")
    );
    computer.service.retire_device(PLUGIN, &writer).unwrap();
    let error = phone.service.run_now(PLUGIN).unwrap_err().to_string();
    assert!(error.contains("no longer paired"), "{error}");

    phone.service.disconnect(PLUGIN).unwrap();
    phone.join(&computer.show_code()).unwrap();
    phone.run();
    computer.service.disconnect(PLUGIN).unwrap();
    assert!(
        !computer
            .data
            .path()
            .join("sync")
            .join(backends::THIS_DEVICE_STORE)
            .exists()
    );
    assert!(
        computer
            .environment
            .secrets
            .get(PLUGIN, pairing::SECRET_IDENTITY)
            .unwrap()
            .is_none()
    );
    assert!(phone.service.run_now(PLUGIN).is_err());
}

#[test]
fn a_locked_computer_serves_nothing_and_recovers() {
    let (computer, phone) = (Device::new(), Device::new());
    computer.setup_local();
    phone.join(&computer.show_code()).unwrap();
    phone.run();
    computer.environment.denied.store(true, Ordering::SeqCst);
    assert!(phone.service.run_now(PLUGIN).is_err());
    assert!(computer.service.start_pairing(PLUGIN).is_err());
    computer.environment.denied.store(false, Ordering::SeqCst);
    // What the scheduler does every few seconds.
    let deadline = Instant::now() + Duration::from_secs(10);
    loop {
        assert!(computer.service.maintain_server());
        let Err(error) = phone.service.run_now(PLUGIN) else {
            break;
        };
        assert!(
            Instant::now() < deadline,
            "the phone never reconnected: {error}"
        );
        thread::sleep(Duration::from_millis(200));
    }
}

#[test]
fn a_paired_device_may_only_add_data_under_its_own_name() {
    use crate::sync::local::server::LocalHost;

    let (computer, phone) = (Device::new(), Device::new());
    computer.setup_local();
    phone.join(&computer.show_code()).unwrap();
    let secret = phone
        .environment
        .secrets
        .get(PLUGIN, SECRET_BACKEND)
        .unwrap()
        .unwrap();
    let secret: serde_json::Value = serde_json::from_str(&secret).unwrap();
    let token = secret["token"].as_str().unwrap();
    let own = phone.writer_id();
    let host = computer.writer_id();
    let check = |key: &str, mode| computer.service.authorize_put(token, key, mode);

    check("objects/ab/abc", PutMode::CreateOnly).unwrap();
    check(&format!("heads/{own}/1"), PutMode::CreateOnly).unwrap();
    for (key, mode) in [
        ("repository.json".to_string(), PutMode::Overwrite),
        ("repository.json".to_string(), PutMode::CreateOnly),
        ("objects/ab/abc".to_string(), PutMode::Overwrite),
        (format!("heads/{own}/1"), PutMode::Overwrite),
        (format!("heads/{host}/9"), PutMode::CreateOnly),
        ("other/file".to_string(), PutMode::CreateOnly),
    ] {
        assert!(check(&key, mode).is_err(), "{key} {mode:?}");
    }
    // A new identity of the same device keeps the pairing.
    let fresh = "c".repeat(32);
    check(&format!("heads/{fresh}/1"), PutMode::CreateOnly).unwrap();
    check(&format!("heads/{own}/2"), PutMode::CreateOnly).unwrap_err();
    assert!(computer.service.authenticate("not-the-token").is_err());
}

#[test]
fn a_folder_store_is_served_only_while_devices_are_paired() {
    let storage = tempfile::tempdir().unwrap();
    let (computer, phone) = (Device::new(), Device::new());
    computer
        .setup(SetupMode::Create, storage.path(), PASSPHRASE, true)
        .unwrap();
    computer.share_vault();
    fs::write(computer.vault_root.join("a.md"), "in a folder").unwrap();
    assert!(!computer.service.maintain_server());
    phone.join(&computer.show_code()).unwrap();
    assert!(computer.service.maintain_server());
    assert_eq!(
        fs::read_to_string(phone.download().join("a.md")).unwrap(),
        "in a folder"
    );
}

#[test]
fn codes_are_refused_where_a_phone_could_not_sync() {
    let computer = Device::new();
    assert!(computer.service.start_pairing(PLUGIN).is_err());
    for (url, pairable) in [
        ("https://dav.example.invalid/denote", true),
        ("http://localhost:8080/denote", false),
        ("http://[::1]:8080/denote", false),
    ] {
        assert_eq!(pairing::ensure_reachable(url).is_ok(), pairable, "{url}");
    }
    computer.setup_local();
    assert!(
        computer
            .service
            .change_passphrase(PLUGIN, PASSPHRASE, PASSPHRASE)
            .is_err()
    );
}
