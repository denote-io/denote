use std::collections::BTreeSet;
#[cfg(unix)]
use std::{sync::mpsc, thread, time::Duration};

use serde_json::{Map, Value};
use sha2::{Digest, Sha256};

#[cfg(unix)]
use super::sandbox::current_platform;
use super::{
    catalog::{
        catalog_fingerprint, compatibility_error, compatibility_error_for_host, validate_bundles,
        validate_catalog,
    },
    package::validate_plugin_download_url,
    sandbox::{enforce_storage_quota, host_matches},
    settings::{migrate_settings, validate_settings},
    types::MAX_PLUGIN_GUIDE_BYTES,
    *,
};
use flate2::{Compression, write::GzEncoder};
use tar::Builder;
use tempfile::TempDir;

use crate::{db, vault};

pub(super) fn catalog() -> PluginCatalogEntry {
    serde_json::from_str::<Vec<PluginCatalogEntry>>(CATALOG_JSON)
        .expect("catalog")
        .remove(0)
}

/// Catalog plugins with a minimum Denote version after 1.0.0. Every other plugin
/// runs on all of 1.x.
const LATER_MINIMUM: &[(&str, &str)] = &[
    ("denote.ai-assistant", "1.1.15"),
    ("denote.import-export", "1.1.14"),
    ("denote.math", "1.1.8"),
    ("denote.proofreading", "1.1.14"),
    ("denote.text-sorter", "1.3.0"),
    ("denote.sync", "1.1.0"),
    ("denote.templates", "1.1.14"),
];

#[test]
fn every_catalog_plugin_supports_api_one_hosts_throughout_denote_one_x() {
    let entries: Vec<PluginCatalogEntry> = serde_json::from_str(CATALOG_JSON).expect("catalog");
    for entry in &entries {
        let minimum = LATER_MINIMUM
            .iter()
            .find(|(id, _)| *id == entry.manifest.id)
            .map(|(_, minimum)| *minimum);
        let hosts: &[&str] = match minimum {
            Some(minimum) => {
                assert!(
                    compatibility_error_for_host(entry, "1.0.0").is_some(),
                    "{} on Denote 1.0.0",
                    entry.manifest.id,
                );
                &[minimum, "1.42.0"]
            }
            None => &["1.0.0-rc.1", "1.0.0", "1.42.0"],
        };
        for host in hosts {
            assert_eq!(
                compatibility_error_for_host(entry, host),
                None,
                "{} on Denote {host}",
                entry.manifest.id,
            );
        }
    }
}

#[test]
fn development_archive_is_listed_installed_and_removed_without_network() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let catalog = catalog();
    let manager = manager(catalog.clone(), &data, &cache);
    let mut development = catalog;
    development.manifest.id = "denote.synthetic".to_string();
    development.manifest.name = "Synthetic development plugin".to_string();
    let bytes = package_bytes(&development);
    let archive = data.path().join("denote.synthetic.tgz");
    fs::write(&archive, bytes).expect("development archive");

    let plugin_id = manager
        .load_development_archive(&archive)
        .expect("load development archive");
    let view = manager
        .list()
        .expect("list")
        .into_iter()
        .find(|plugin| plugin.catalog.manifest.id == plugin_id)
        .expect("development plugin");
    assert!(view.development);
    assert!(!view.catalog.provenance.trusted);
    assert_eq!(
        manager.read_guide(&plugin_id).expect("guide"),
        Some("# Synthetic plugin".to_string())
    );

    let installed = manager
        .prepare(&plugin_id, view.catalog.manifest.permissions.clone())
        .expect("prepare");
    manager
        .commit_enable(&installed.transaction_id)
        .expect("commit");
    assert!(manager.read_entrypoint(&plugin_id).is_ok());
    assert!(
        manager
            .state()
            .expect("state")
            .development_plugin_ids
            .contains(&plugin_id)
    );
    let error = manager
        .load_development_archive(&archive)
        .expect_err("enabled development plugin replacement");
    assert!(error.to_string().contains("Disable"));

    manager.disable(&plugin_id, false, false).expect("disable");
    assert!(!manager.plugin_root(&plugin_id).exists());
}

#[test]
fn guide_comes_from_the_package_on_disk_without_enabling_the_plugin() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut catalog = catalog();
    let bytes = package_bytes(&catalog);
    catalog.artifact.size_bytes = bytes.len() as u64;
    catalog.artifact.sha256 = hex::encode(Sha256::digest(&bytes));
    let manager = manager(catalog.clone(), &data, &cache);
    let id = &catalog.manifest.id;
    assert_eq!(manager.read_guide(id).expect("no package"), None);
    assert!(manager.read_guide("denote.unknown").is_err());

    manager.install_package(&catalog, &bytes).expect("package");
    assert!(manager.read_entrypoint(id).is_err());
    assert_eq!(
        manager.read_guide(id).expect("guide"),
        Some("# Synthetic plugin".to_string())
    );

    manager.remove_package(id).expect("remove");
    assert_eq!(manager.read_guide(id).expect("removed package"), None);
}

#[test]
fn unusable_guide_is_reported_and_leaves_the_plugin_installed() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut catalog = catalog();
    let bytes = package_bytes(&catalog);
    catalog.artifact.size_bytes = bytes.len() as u64;
    catalog.artifact.sha256 = hex::encode(Sha256::digest(&bytes));
    let manager = manager(catalog.clone(), &data, &cache);
    let id = &catalog.manifest.id;
    manager.install_package(&catalog, &bytes).expect("package");
    let installed = manager.install_dir(&catalog);
    let guide = installed.join(&catalog.manifest.documentation);
    let error = || manager.read_guide(id).expect_err("guide").to_string();

    fs::write(&guide, vec![b'a'; MAX_PLUGIN_GUIDE_BYTES as usize + 1]).expect("oversized");
    assert!(error().contains("too large"));
    fs::write(&guide, [0xff, 0xfe]).expect("binary");
    assert!(error().contains("UTF-8"));
    fs::remove_file(&guide).expect("missing");
    assert!(error().contains("Unable to read the guide"));
    #[cfg(unix)]
    {
        let outside = data.path().join("outside.md");
        fs::write(&outside, "Private").expect("outside");
        std::os::unix::fs::symlink(&outside, &guide).expect("link");
        assert!(error().contains("not a regular file"));
    }
    assert!(installed.join(&catalog.manifest.entrypoint).is_file());
}

#[test]
fn persisted_development_plugin_is_removed_before_startup_restore() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut development = catalog();
    development.manifest.id = "denote.synthetic".to_string();
    let bytes = package_bytes(&development);
    let archive = data.path().join("denote.synthetic.tgz");
    fs::write(&archive, bytes).expect("development archive");
    {
        let manager = PluginManager::new(data.path().to_path_buf(), cache.path().to_path_buf());
        let plugin_id = manager
            .load_development_archive(&archive)
            .expect("load development archive");
        let permissions = manager
            .catalog_entry(&plugin_id)
            .expect("development catalog")
            .manifest
            .permissions;
        let installed = manager
            .prepare(&plugin_id, permissions)
            .expect("prepare development plugin");
        manager
            .commit_enable(&installed.transaction_id)
            .expect("commit development plugin");
        assert!(manager.plugin_root(&plugin_id).is_dir());
    }

    let manager = PluginManager::new(data.path().to_path_buf(), cache.path().to_path_buf());

    assert!(!manager.plugin_root("denote.synthetic").exists());
    assert!(
        manager
            .state()
            .expect("state")
            .development_plugin_ids
            .is_empty()
    );
}

pub(super) fn package_bytes(catalog: &PluginCatalogEntry) -> Vec<u8> {
    package_bytes_with_entrypoints(
        catalog,
        b"export default {};",
        b"export async function renderDiagram() { return {}; }",
    )
}

pub(super) fn package_bytes_with_entrypoints(
    catalog: &PluginCatalogEntry,
    worker: &[u8],
    renderer: &[u8],
) -> Vec<u8> {
    let encoder = GzEncoder::new(Vec::new(), Compression::default());
    let mut builder = Builder::new(encoder);
    let manifest = serde_json::to_vec(&catalog.manifest).expect("manifest");
    append(&mut builder, "plugin.json", &manifest);
    append(&mut builder, &catalog.manifest.entrypoint, worker);
    if let Some(declaration) = &catalog.manifest.diagram_renderer {
        append(&mut builder, &declaration.entrypoint, renderer);
    }
    append(
        &mut builder,
        &catalog.manifest.documentation,
        b"# Synthetic plugin",
    );
    append(&mut builder, &catalog.manifest.icon, b"<svg></svg>");
    append(&mut builder, "package.json", br#"{"private":true}"#);
    builder
        .into_inner()
        .expect("archive")
        .finish()
        .expect("gzip")
}

fn append(builder: &mut Builder<GzEncoder<Vec<u8>>>, path: &str, content: &[u8]) {
    let mut header = tar::Header::new_gnu();
    header.set_size(content.len() as u64);
    header.set_mode(0o644);
    header.set_cksum();
    builder
        .append_data(&mut header, path, content)
        .expect("append");
}

pub(super) fn manager(
    catalog: PluginCatalogEntry,
    data: &TempDir,
    cache: &TempDir,
) -> PluginManager {
    fs::create_dir_all(data.path().join("plugins").join("packages")).expect("plugin packages");
    fs::create_dir_all(cache.path().join("plugin-downloads")).expect("plugin cache");
    PluginManager {
        inner: Arc::new(PluginManagerInner {
            safe_mode: false,
            app_data_dir: data.path().to_path_buf(),
            app_cache_dir: cache.path().to_path_buf(),
            resource_dir: PathBuf::new(),
            keychain_service: "dev.denote.plugin.test".to_string(),
            catalog: vec![catalog],
            development_plugins: Mutex::new(BTreeMap::new()),
            bundles: vec![],
            bundle_error: None,
            state: Mutex::new(PersistentPluginState::default()),
            pending_transactions: Mutex::new(BTreeMap::new()),
            preparation_lock: Mutex::new(()),
            operations: Mutex::new(HashSet::new()),
            initialization_error: Mutex::new(None),
            git_operations: Default::default(),
            code_sessions: Default::default(),
            tool_sessions: Default::default(),
            native_tool_access: Default::default(),
            clone_cleanups: Default::default(),
            clone_destinations: Default::default(),
            _process_lock: None,
        }),
    }
}

#[test]
fn keychain_services_follow_application_identity_without_changing_production() {
    assert_eq!(
        PluginManager::keychain_service_for_identifier("dev.mbianchi.denote"),
        "dev.denote.plugin"
    );
    assert_eq!(
        PluginManager::keychain_service_for_identifier("dev.mbianchi.denote.development"),
        "dev.denote.plugin.development"
    );
    assert_ne!(
        PluginManager::keychain_service_for_identifier("dev.mbianchi.denote.preview"),
        PluginManager::keychain_service_for_identifier("dev.mbianchi.denote")
    );
}

#[test]
fn verifies_and_installs_package_without_touching_vault_content() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let vault = data.path().join("vault");
    fs::create_dir(&vault).expect("vault");
    fs::write(vault.join("note.md"), "unchanged").expect("note");
    let mut catalog = catalog();
    let bytes = package_bytes(&catalog);
    catalog.artifact.size_bytes = bytes.len() as u64;
    catalog.artifact.sha256 = hex::encode(Sha256::digest(&bytes));
    let manager = manager(catalog.clone(), &data, &cache);

    manager.install_package(&catalog, &bytes).expect("install");

    assert!(
        manager
            .install_dir(&catalog)
            .join("dist/index.js")
            .is_file()
    );
    assert_eq!(
        fs::read_to_string(vault.join("note.md")).expect("note"),
        "unchanged"
    );
}

#[test]
fn safe_mode_blocks_execution_and_installation_but_preserves_packages_and_recovery() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut catalog = catalog();
    let bytes = package_bytes(&catalog);
    catalog.artifact.size_bytes = bytes.len() as u64;
    catalog.artifact.sha256 = hex::encode(Sha256::digest(&bytes));
    let mut manager = manager(catalog.clone(), &data, &cache);
    manager.install_package(&catalog, &bytes).expect("install");
    let plugin_id = &catalog.manifest.id;
    manager
        .update_state(|state| {
            state.enabled.insert(plugin_id.clone());
            state.approved_permissions.insert(
                plugin_id.clone(),
                catalog.manifest.permissions.iter().cloned().collect(),
            );
            state
                .storage
                .entry(plugin_id.clone())
                .or_default()
                .insert("preference".into(), Value::String("synthetic".into()));
            Ok(())
        })
        .expect("approved state");
    Arc::get_mut(&mut manager.inner)
        .expect("exclusive manager")
        .safe_mode = true;

    for result in [
        manager.read_entrypoint(plugin_id).map(|_| ()),
        manager
            .prepare(plugin_id, catalog.manifest.permissions.clone())
            .map(|_| ()),
        manager.authorize_runtime(plugin_id, None),
        manager
            .enabled_permission(plugin_id, "commands")
            .map(|_| ()),
    ] {
        assert!(
            result
                .expect_err("safe mode")
                .to_string()
                .contains("safe mode")
        );
    }
    assert!(
        manager
            .install_dir(&catalog)
            .join("dist/index.js")
            .is_file()
    );
    assert!(manager.state().expect("state").enabled.contains(plugin_id));
    assert_eq!(
        manager
            .storage_get(plugin_id, "preference")
            .expect("metadata"),
        Some(Value::String("synthetic".into()))
    );
    assert!(
        manager
            .pending_transactions()
            .expect("transactions")
            .is_empty()
    );

    manager
        .disable(plugin_id, false, false)
        .expect("recovery disable");
    assert!(!manager.plugin_root(plugin_id).exists());
    let state = manager.state().expect("state");
    assert!(!state.enabled.contains(plugin_id));
    assert_eq!(state.storage[plugin_id]["preference"], "synthetic");
}

#[test]
fn rejects_checksum_mismatch_without_partial_install() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut catalog = catalog();
    let bytes = package_bytes(&catalog);
    catalog.artifact.size_bytes = bytes.len() as u64;
    catalog.artifact.sha256 = "0".repeat(64);
    let manager = manager(catalog.clone(), &data, &cache);

    let error = manager
        .install_package(&catalog, &bytes)
        .expect_err("checksum");

    assert!(error.to_string().contains("SHA-256"));
    assert!(!manager.install_dir(&catalog).exists());
}

#[test]
fn disable_removes_package_but_retains_plugin_data_by_default() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut catalog = catalog();
    let bytes = package_bytes(&catalog);
    catalog.artifact.size_bytes = bytes.len() as u64;
    catalog.artifact.sha256 = hex::encode(Sha256::digest(&bytes));
    let manager = manager(catalog.clone(), &data, &cache);
    manager.install_package(&catalog, &bytes).expect("install");
    let plugin_cache = cache
        .path()
        .join("plugin-downloads")
        .join(&catalog.manifest.id);
    fs::create_dir(&plugin_cache).expect("plugin cache");
    fs::write(plugin_cache.join("cached.tgz"), b"cached").expect("cached archive");
    let unrelated_cache = cache.path().join("plugin-downloads").join("denote.other");
    fs::create_dir(&unrelated_cache).expect("unrelated cache");
    fs::write(unrelated_cache.join("cached.tgz"), b"unrelated").expect("unrelated archive");
    let staging = manager
        .plugin_root(&catalog.manifest.id)
        .join(".staging-test");
    fs::create_dir(&staging).expect("staging");
    let removal_backup = data
        .path()
        .join("plugins")
        .join("packages")
        .join(format!(".{}.removing-test", catalog.manifest.id));
    fs::create_dir(&removal_backup).expect("removal backup");
    fs::write(removal_backup.join("old.js"), b"old").expect("backup content");
    {
        let mut state = manager.state().expect("state");
        state.enabled.insert(catalog.manifest.id.clone());
        state.approved_permissions.insert(
            catalog.manifest.id.clone(),
            catalog.manifest.permissions.iter().cloned().collect(),
        );
        state
            .storage
            .entry(catalog.manifest.id.clone())
            .or_default()
            .insert("value".to_string(), Value::String("kept".to_string()));
    }

    manager
        .disable(&catalog.manifest.id, false, false)
        .expect("disable");

    assert!(!manager.plugin_root(&catalog.manifest.id).exists());
    assert!(!plugin_cache.exists());
    assert!(!removal_backup.exists());
    assert!(unrelated_cache.join("cached.tgz").is_file());
    assert_eq!(
        manager
            .state()
            .expect("state")
            .storage
            .get(&catalog.manifest.id)
            .and_then(|storage| storage.get("value")),
        Some(&Value::String("kept".to_string()))
    );
    assert!(
        manager
            .state()
            .expect("state")
            .approved_permissions
            .contains_key(&catalog.manifest.id)
    );
}

#[test]
fn sensitive_plugin_removal_preserves_notes_decks_comments_audio_and_opaque_credentials() {
    for clear_data in [false, true] {
        let data = TempDir::new().unwrap();
        let cache = TempDir::new().unwrap();
        let vault = TempDir::new().unwrap();
        let mut catalog = catalog();
        catalog.manifest.id = "denote.synthetic-speech".into();
        catalog.manifest.permissions = vec![PluginPermission {
            capability: "speech".into(),
            hosts: vec![],
            executables: BTreeMap::new(),
        }];
        let bytes = package_bytes(&catalog);
        catalog.artifact.size_bytes = bytes.len() as u64;
        catalog.artifact.sha256 = hex::encode(Sha256::digest(&bytes));
        let manager = manager(catalog.clone(), &data, &cache);
        manager.install_package(&catalog, &bytes).unwrap();
        {
            let mut state = manager.state().unwrap();
            state.enabled.insert(catalog.manifest.id.clone());
            state.approved_permissions.insert(
                catalog.manifest.id.clone(),
                catalog.manifest.permissions.iter().cloned().collect(),
            );
        }
        let assets: [(&str, &[u8]); 5] = [
            (
                "Synthetic.md",
                b"Keep =red=these words=red= and [Voice](assets/synthetic.wav).\n",
            ),
            (
                "Deck.md",
                b"---\ncustom: retain\n---\n# First\n\n===\n# Second\n",
            ),
            (
                ".denote/note-comments.json",
                br#"{"schemaVersion":1,"owner":"denote.note-comments","notes":{}}"#,
            ),
            (
                ".denote/credentials.dncred",
                b"synthetic opaque credential backup bytes",
            ),
            ("assets/synthetic.wav", b"synthetic retained audio bytes"),
        ];
        for (path, bytes) in assets {
            let path = vault.path().join(path);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, bytes).unwrap();
        }
        let speech = data.path().join("speech");
        fs::create_dir_all(speech.join("runtime")).unwrap();
        fs::write(
            speech.join("runtime/synthetic-library"),
            b"synthetic native code",
        )
        .unwrap();
        fs::write(
            speech.join("nemotron-3.5-asr-streaming-0.6b.q8_0.gguf"),
            b"synthetic model data",
        )
        .unwrap();
        manager
            .disable(&catalog.manifest.id, clear_data, true)
            .unwrap();
        assert!(!manager.plugin_root(&catalog.manifest.id).exists());
        assert!(!speech.join("runtime").exists());
        assert_eq!(
            speech
                .join("nemotron-3.5-asr-streaming-0.6b.q8_0.gguf")
                .exists(),
            !clear_data
        );
        for (path, bytes) in assets {
            assert_eq!(fs::read(vault.path().join(path)).unwrap(), bytes);
        }
    }
}

#[test]
fn sensitive_permissions_are_isolated_at_the_native_catalog_boundary() {
    for capability in ["speech", "credential-store", "sync"] {
        let mut entry = catalog();
        entry.manifest.permissions = vec![PluginPermission {
            capability: capability.into(),
            hosts: vec![],
            executables: BTreeMap::new(),
        }];
        validate_catalog(&[entry.clone()]).unwrap();
        entry.manifest.permissions.push(PluginPermission {
            capability: "network".into(),
            hosts: vec!["synthetic.invalid".into()],
            executables: BTreeMap::new(),
        });
        assert!(
            validate_catalog(&[entry])
                .unwrap_err()
                .to_string()
                .contains("isolated")
        );
    }
}

#[test]
fn catalog_version_change_keeps_the_enabled_plugin_until_update() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let catalog = catalog();
    let manager = manager(catalog.clone(), &data, &cache);
    let mut installed_catalog = catalog.clone();
    installed_catalog.manifest.version = "0.0.9".to_string();
    let bytes = package_bytes(&installed_catalog);
    installed_catalog.artifact.size_bytes = bytes.len() as u64;
    installed_catalog.artifact.sha256 = hex::encode(Sha256::digest(&bytes));
    let entrypoint_hash = manager
        .install_package(&installed_catalog, &bytes)
        .expect("old package");
    {
        let mut state = manager.state().expect("state");
        state.enabled.insert(catalog.manifest.id.clone());
        state.approved_permissions.insert(
            catalog.manifest.id.clone(),
            installed_catalog
                .manifest
                .permissions
                .iter()
                .cloned()
                .collect(),
        );
        state.artifact_hashes.insert(
            catalog.manifest.id.clone(),
            installed_catalog.artifact.sha256.clone(),
        );
        state.catalog_fingerprints.insert(
            catalog.manifest.id.clone(),
            catalog_fingerprint(&installed_catalog).expect("fingerprint"),
        );
        state
            .entrypoint_hashes
            .insert(catalog.manifest.id.clone(), entrypoint_hash);
        state.installed_manifests.insert(
            catalog.manifest.id.clone(),
            installed_catalog.manifest.clone(),
        );
    }

    manager.reconcile_packages().expect("reconcile");

    let state = manager.state().expect("state");
    assert!(state.enabled.contains(&catalog.manifest.id));
    assert!(
        state
            .approved_permissions
            .contains_key(&catalog.manifest.id)
    );
    assert!(state.updates_available.contains(&catalog.manifest.id));
    assert!(!state.errors.contains_key(&catalog.manifest.id));
    assert!(manager.install_dir(&installed_catalog).exists());
    assert!(!manager.install_dir(&catalog).exists());
    drop(state);

    let view = manager
        .list()
        .expect("plugins")
        .into_iter()
        .find(|plugin| plugin.catalog.manifest.id == catalog.manifest.id)
        .expect("plugin");
    assert_eq!(view.status, "update-available");
    assert!(view.enabled);
    assert_eq!(
        view.runtime_manifest
            .as_ref()
            .map(|manifest| manifest.version.as_str()),
        Some("0.0.9")
    );
    fs::write(
        manager
            .install_dir(&installed_catalog)
            .join(&catalog.manifest.documentation),
        "# Guide of 0.0.9",
    )
    .expect("installed guide");
    assert_eq!(
        manager.read_guide(&catalog.manifest.id).expect("guide"),
        Some("# Guide of 0.0.9".to_string())
    );
    assert_eq!(
        manager
            .read_entrypoint(&catalog.manifest.id)
            .expect("entrypoint"),
        "export default {};"
    );
}

#[test]
fn failed_update_removes_only_the_new_package() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut catalog = catalog();
    let latest_bytes = package_bytes(&catalog);
    catalog.artifact.size_bytes = latest_bytes.len() as u64;
    catalog.artifact.sha256 = hex::encode(Sha256::digest(&latest_bytes));
    let manager = manager(catalog.clone(), &data, &cache);
    let mut installed_catalog = catalog.clone();
    installed_catalog.manifest.version = "0.0.9".to_string();
    let installed_bytes = package_bytes(&installed_catalog);
    installed_catalog.artifact.size_bytes = installed_bytes.len() as u64;
    installed_catalog.artifact.sha256 = hex::encode(Sha256::digest(&installed_bytes));
    let installed_hash = manager
        .install_package(&installed_catalog, &installed_bytes)
        .expect("installed package");
    let prepared_hash = manager
        .install_package(&catalog, &latest_bytes)
        .expect("prepared package");
    let transaction_id = "synthetic-update".to_string();
    {
        let mut state = manager.state().expect("state");
        state.enabled.insert(catalog.manifest.id.clone());
        state.updates_available.insert(catalog.manifest.id.clone());
        state.approved_permissions.insert(
            catalog.manifest.id.clone(),
            installed_catalog
                .manifest
                .permissions
                .iter()
                .cloned()
                .collect(),
        );
        state.artifact_hashes.insert(
            catalog.manifest.id.clone(),
            installed_catalog.artifact.sha256.clone(),
        );
        state.catalog_fingerprints.insert(
            catalog.manifest.id.clone(),
            catalog_fingerprint(&installed_catalog).expect("fingerprint"),
        );
        state
            .entrypoint_hashes
            .insert(catalog.manifest.id.clone(), installed_hash);
        state.installed_manifests.insert(
            catalog.manifest.id.clone(),
            installed_catalog.manifest.clone(),
        );
    }
    manager
        .pending_transactions()
        .expect("transactions")
        .insert(
            transaction_id.clone(),
            PreparedPluginTransaction {
                plugin_id: catalog.manifest.id.clone(),
                permissions: catalog.manifest.permissions.iter().cloned().collect(),
                artifact_sha256: catalog.artifact.sha256.clone(),
                catalog_fingerprint: catalog_fingerprint(&catalog).expect("fingerprint"),
                entrypoint_sha256: Some(prepared_hash),
                diagram_renderer_sha256: None,
                previously_enabled: true,
            },
        );

    manager
        .rollback_enable(
            &transaction_id,
            Some("Synthetic update failure".to_string()),
        )
        .expect("rollback");

    let state = manager.state().expect("state");
    assert!(state.enabled.contains(&catalog.manifest.id));
    assert!(state.updates_available.contains(&catalog.manifest.id));
    assert_eq!(
        state
            .installed_manifests
            .get(&catalog.manifest.id)
            .map(|manifest| manifest.version.as_str()),
        Some("0.0.9")
    );
    assert!(manager.install_dir(&installed_catalog).exists());
    assert!(!manager.install_dir(&catalog).exists());
}

#[test]
fn disabled_previously_approved_plugin_does_not_report_an_update() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let catalog = catalog();
    let manager = manager(catalog.clone(), &data, &cache);
    {
        let mut state = manager.state().expect("state");
        state.approved_permissions.insert(
            catalog.manifest.id.clone(),
            catalog.manifest.permissions.iter().cloned().collect(),
        );
        state
            .artifact_hashes
            .insert(catalog.manifest.id.clone(), "older-artifact".to_string());
        state
            .catalog_fingerprints
            .insert(catalog.manifest.id.clone(), "older-catalog".to_string());
        state.updates_available.insert(catalog.manifest.id.clone());
    }

    let before = manager.list().expect("plugins before recovery");
    let before = before
        .iter()
        .find(|plugin| plugin.catalog.manifest.id == catalog.manifest.id)
        .expect("plugin");
    assert_eq!(before.status, "not-installed");
    assert!(!before.enabled);

    manager.reconcile_packages().expect("reconcile");

    let view = manager
        .list()
        .expect("plugins")
        .into_iter()
        .find(|plugin| plugin.catalog.manifest.id == catalog.manifest.id)
        .expect("plugin");
    assert_eq!(view.status, "not-installed");
    assert!(!view.enabled);
    assert!(
        !manager
            .state()
            .expect("state")
            .updates_available
            .contains(&catalog.manifest.id)
    );
    assert!(view.previously_approved);
    assert!(
        manager
            .state()
            .expect("state")
            .approved_permissions
            .contains_key(&catalog.manifest.id)
    );
}

#[test]
fn rejects_link_entries_in_plugin_archives() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut catalog = catalog();
    let encoder = GzEncoder::new(Vec::new(), Compression::default());
    let mut builder = Builder::new(encoder);
    let manifest = serde_json::to_vec(&catalog.manifest).expect("manifest");
    append(&mut builder, "plugin.json", &manifest);
    let mut header = tar::Header::new_gnu();
    header.set_entry_type(tar::EntryType::Symlink);
    header.set_size(0);
    header.set_mode(0o777);
    header.set_cksum();
    builder
        .append_link(&mut header, "dist/index.js", "../../outside")
        .expect("link");
    let bytes = builder
        .into_inner()
        .expect("archive")
        .finish()
        .expect("gzip");
    catalog.artifact.size_bytes = bytes.len() as u64;
    catalog.artifact.sha256 = hex::encode(Sha256::digest(&bytes));
    let manager = manager(catalog.clone(), &data, &cache);

    let error = manager
        .install_package(&catalog, &bytes)
        .expect_err("link archive");

    assert!(error.to_string().contains("cannot contain links"));
    assert!(!manager.install_dir(&catalog).exists());
}

#[test]
fn mismatched_approved_permissions_disable_and_remove_installed_code() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut catalog = catalog();
    let bytes = package_bytes(&catalog);
    catalog.artifact.size_bytes = bytes.len() as u64;
    catalog.artifact.sha256 = hex::encode(Sha256::digest(&bytes));
    let manager = manager(catalog.clone(), &data, &cache);
    let hash = manager.install_package(&catalog, &bytes).expect("install");
    {
        let mut state = manager.state().expect("state");
        state.enabled.insert(catalog.manifest.id.clone());
        state.approved_permissions.insert(
            catalog.manifest.id.clone(),
            [PluginPermission {
                capability: "commands".to_string(),
                hosts: vec![],
                executables: BTreeMap::new(),
            }]
            .into_iter()
            .collect(),
        );
        state
            .entrypoint_hashes
            .insert(catalog.manifest.id.clone(), hash);
        state
            .artifact_hashes
            .insert(catalog.manifest.id.clone(), catalog.artifact.sha256.clone());
        state.catalog_fingerprints.insert(
            catalog.manifest.id.clone(),
            catalog_fingerprint(&catalog).expect("fingerprint"),
        );
    }

    manager.reconcile_packages().expect("reconcile");

    let state = manager.state().expect("state");
    assert!(!state.enabled.contains(&catalog.manifest.id));
    assert!(!manager.plugin_root(&catalog.manifest.id).exists());
    assert!(
        state
            .errors
            .get(&catalog.manifest.id)
            .is_some_and(|error| error.contains("failed its integrity check"))
    );
}

#[test]
fn tampered_entrypoint_is_removed_during_startup_recovery() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut catalog = catalog();
    let bytes = package_bytes(&catalog);
    catalog.artifact.size_bytes = bytes.len() as u64;
    catalog.artifact.sha256 = hex::encode(Sha256::digest(&bytes));
    let manager = manager(catalog.clone(), &data, &cache);
    let hash = manager.install_package(&catalog, &bytes).expect("install");
    {
        let mut state = manager.state().expect("state");
        state.enabled.insert(catalog.manifest.id.clone());
        state.approved_permissions.insert(
            catalog.manifest.id.clone(),
            catalog.manifest.permissions.iter().cloned().collect(),
        );
        state
            .entrypoint_hashes
            .insert(catalog.manifest.id.clone(), hash);
        state
            .artifact_hashes
            .insert(catalog.manifest.id.clone(), catalog.artifact.sha256.clone());
        state.catalog_fingerprints.insert(
            catalog.manifest.id.clone(),
            catalog_fingerprint(&catalog).expect("fingerprint"),
        );
    }

    fs::write(
        manager
            .install_dir(&catalog)
            .join(&catalog.manifest.entrypoint),
        "tampered",
    )
    .expect("tamper");

    manager.reconcile_packages().expect("reconcile");

    assert!(!manager.plugin_root(&catalog.manifest.id).exists());
    assert!(
        !manager
            .state()
            .expect("state")
            .enabled
            .contains(&catalog.manifest.id)
    );
    assert!(
        manager
            .state()
            .expect("state")
            .approved_permissions
            .contains_key(&catalog.manifest.id)
    );
    assert!(
        !manager
            .state()
            .expect("state")
            .updates_available
            .contains(&catalog.manifest.id)
    );
    let view = manager
        .list()
        .expect("plugins")
        .into_iter()
        .find(|plugin| plugin.catalog.manifest.id == catalog.manifest.id)
        .expect("plugin");
    assert_eq!(view.status, "failed");
    assert!(
        view.error
            .as_deref()
            .is_some_and(|error| error.contains("failed its integrity check"))
    );
}

#[test]
fn changed_catalog_metadata_keeps_installed_code_until_update() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut catalog = catalog();
    let bytes = package_bytes(&catalog);
    catalog.artifact.size_bytes = bytes.len() as u64;
    catalog.artifact.sha256 = hex::encode(Sha256::digest(&bytes));
    let manager = manager(catalog.clone(), &data, &cache);
    let hash = manager.install_package(&catalog, &bytes).expect("install");
    {
        let mut state = manager.state().expect("state");
        state.enabled.insert(catalog.manifest.id.clone());
        state.approved_permissions.insert(
            catalog.manifest.id.clone(),
            catalog.manifest.permissions.iter().cloned().collect(),
        );
        state
            .entrypoint_hashes
            .insert(catalog.manifest.id.clone(), hash);
        state
            .artifact_hashes
            .insert(catalog.manifest.id.clone(), "old-digest".to_string());
    }

    manager.reconcile_packages().expect("reconcile");

    assert!(manager.plugin_root(&catalog.manifest.id).exists());
    assert!(
        manager
            .state()
            .expect("state")
            .enabled
            .contains(&catalog.manifest.id)
    );
    assert!(
        manager
            .state()
            .expect("state")
            .updates_available
            .contains(&catalog.manifest.id)
    );
}

#[test]
fn release_url_change_does_not_mark_unchanged_plugin_for_update() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut installed_catalog = catalog();
    let bytes = package_bytes(&installed_catalog);
    installed_catalog.artifact.size_bytes = bytes.len() as u64;
    installed_catalog.artifact.sha256 = hex::encode(Sha256::digest(&bytes));
    let mut release_catalog = installed_catalog.clone();
    release_catalog.artifact.url = format!(
        "https://github.com/mbianchidev/denote/releases/download/v0.2.0/{}-{}.tgz",
        release_catalog.manifest.id, release_catalog.manifest.version
    );
    let manager = manager(release_catalog, &data, &cache);
    let hash = manager
        .install_package(&installed_catalog, &bytes)
        .expect("install");
    {
        let mut state = manager.state().expect("state");
        state.enabled.insert(installed_catalog.manifest.id.clone());
        state.approved_permissions.insert(
            installed_catalog.manifest.id.clone(),
            installed_catalog
                .manifest
                .permissions
                .iter()
                .cloned()
                .collect(),
        );
        state.artifact_hashes.insert(
            installed_catalog.manifest.id.clone(),
            installed_catalog.artifact.sha256.clone(),
        );
        state.catalog_fingerprints.insert(
            installed_catalog.manifest.id.clone(),
            catalog_fingerprint(&installed_catalog).expect("fingerprint"),
        );
        state
            .entrypoint_hashes
            .insert(installed_catalog.manifest.id.clone(), hash);
        state.installed_manifests.insert(
            installed_catalog.manifest.id.clone(),
            installed_catalog.manifest.clone(),
        );
    }

    manager.reconcile_packages().expect("reconcile");

    assert!(
        !manager
            .state()
            .expect("state")
            .updates_available
            .contains(&installed_catalog.manifest.id)
    );
    assert!(manager.install_dir(&installed_catalog).is_dir());
}

#[test]
fn invalid_transaction_cannot_delete_arbitrary_paths() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let manager = manager(catalog(), &data, &cache);
    let sentinel = data.path().join("sentinel");
    fs::create_dir(&sentinel).expect("sentinel");
    fs::write(sentinel.join("keep.txt"), "keep").expect("keep");

    assert!(manager.rollback_enable("../../sentinel", None).is_err());
    assert!(sentinel.join("keep.txt").is_file());
}

#[test]
fn prepared_transaction_blocks_disable_until_rollback() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut catalog = catalog();
    let bytes = package_bytes(&catalog);
    catalog.artifact.size_bytes = bytes.len() as u64;
    catalog.artifact.sha256 = hex::encode(Sha256::digest(&bytes));
    let manager = manager(catalog.clone(), &data, &cache);
    let entrypoint_sha256 = manager.install_package(&catalog, &bytes).expect("install");
    manager
        .operations()
        .expect("operations")
        .insert(catalog.manifest.id.clone());
    let transaction_id = "transaction".to_string();
    manager
        .pending_transactions()
        .expect("transactions")
        .insert(
            transaction_id.clone(),
            PreparedPluginTransaction {
                plugin_id: catalog.manifest.id.clone(),
                permissions: catalog.manifest.permissions.iter().cloned().collect(),
                artifact_sha256: catalog.artifact.sha256.clone(),
                catalog_fingerprint: catalog_fingerprint(&catalog).expect("fingerprint"),
                entrypoint_sha256: Some(entrypoint_sha256),
                diagram_renderer_sha256: None,
                previously_enabled: false,
            },
        );

    assert!(manager.disable(&catalog.manifest.id, false, false).is_err());
    manager
        .rollback_enable(&transaction_id, None)
        .expect("rollback");

    assert!(!manager.plugin_root(&catalog.manifest.id).exists());
    assert!(
        !manager
            .operations()
            .expect("operations")
            .contains(&catalog.manifest.id)
    );
}

#[test]
fn read_entrypoint_rejects_changes_after_preparation() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut catalog = catalog();
    let bytes = package_bytes(&catalog);
    catalog.artifact.size_bytes = bytes.len() as u64;
    catalog.artifact.sha256 = hex::encode(Sha256::digest(&bytes));
    let manager = manager(catalog.clone(), &data, &cache);
    let entrypoint_sha256 = manager.install_package(&catalog, &bytes).expect("install");
    manager
        .pending_transactions()
        .expect("transactions")
        .insert(
            "transaction".to_string(),
            PreparedPluginTransaction {
                plugin_id: catalog.manifest.id.clone(),
                permissions: catalog.manifest.permissions.iter().cloned().collect(),
                artifact_sha256: catalog.artifact.sha256.clone(),
                catalog_fingerprint: catalog_fingerprint(&catalog).expect("fingerprint"),
                entrypoint_sha256: Some(entrypoint_sha256),
                diagram_renderer_sha256: None,
                previously_enabled: false,
            },
        );
    fs::write(
        manager
            .install_dir(&catalog)
            .join(&catalog.manifest.entrypoint),
        "tampered after prepare",
    )
    .expect("tamper");

    let error = manager
        .read_entrypoint(&catalog.manifest.id)
        .expect_err("integrity");

    assert!(error.to_string().contains("integrity check failed"));
}

#[test]
fn catalog_rejects_versions_that_can_escape_install_paths() {
    let mut catalog = catalog();
    catalog.manifest.version = "../outside".to_string();

    assert!(validate_catalog(&[catalog]).is_err());
}

#[test]
fn revoked_catalog_version_is_incompatible_before_install() {
    let mut catalog = catalog();
    catalog.revoked = Some(PluginRevocation {
        reason: "Compromised artifact".to_string(),
        revoked_at: "2026-08-31T00:00:00Z".to_string(),
    });

    assert!(compatibility_error(&catalog).is_some_and(|error| error.contains("revoked")));
}

#[test]
fn catalog_rejects_raw_artifact_with_mismatched_provenance() {
    let mut catalog = catalog();
    catalog.provenance.source_commit = "a".repeat(40);
    catalog.artifact.url = format!(
        "https://raw.githubusercontent.com/mbianchidev/denote/{}/plugin-artifacts/{}-{}.tgz",
        catalog.provenance.source_commit, catalog.manifest.id, catalog.manifest.version
    );
    assert!(validate_catalog(&[catalog.clone()]).is_ok());
    catalog.provenance.source_commit = "b".repeat(40);

    assert!(validate_catalog(&[catalog]).is_err());
}

#[test]
fn catalog_accepts_versioned_release_asset_url() {
    let mut catalog = catalog();
    // Release tags and source commits are independent pins.
    catalog.provenance.source_commit = "a".repeat(40);
    catalog.artifact.url = format!(
        "https://github.com/mbianchidev/denote/releases/download/v0.2.0/{}-{}.tgz",
        catalog.manifest.id, catalog.manifest.version
    );

    assert!(validate_catalog(&[catalog]).is_ok());
}

#[test]
fn release_catalog_still_requires_valid_trusted_provenance() {
    let mut catalog = catalog();
    catalog.artifact.url = format!(
        "https://github.com/mbianchidev/denote/releases/download/v1.2.3/{}-{}.tgz",
        catalog.manifest.id, catalog.manifest.version
    );
    for invalid_commit in ["main".to_string(), "a".repeat(39), "g".repeat(40)] {
        catalog.provenance.source_commit = invalid_commit;
        assert!(validate_catalog(&[catalog.clone()]).is_err());
    }
    catalog.provenance.source_commit = "a".repeat(40);
    catalog.provenance.trusted = false;
    assert!(validate_catalog(&[catalog.clone()]).is_err());
    catalog.provenance.trusted = true;
    catalog.provenance.publisher_id = "synthetic-untrusted".to_string();
    assert!(validate_catalog(&[catalog]).is_err());
}

#[test]
fn catalog_accepts_only_the_plugins_own_repository_release() {
    let mut catalog = catalog();
    let version = catalog.manifest.version.clone();
    let release = |repository: &str, tag: &str, version: &str| {
        format!(
            "https://github.com/denote-io/{repository}/releases/download/{tag}/denote.reference-{version}.tgz"
        )
    };
    catalog.manifest.id = "denote.reference".to_string();
    catalog.artifact.url = release("denote-reference", &format!("v{version}"), &version);
    assert!(validate_catalog(&[catalog.clone()]).is_ok());
    for repository in [
        "https://github.com/mbianchidev/denote",
        "https://github.com/denote-io/denote",
        "https://github.com/denote-io/denote-reference",
    ] {
        catalog.manifest.repository = repository.to_string();
        assert!(validate_catalog(&[catalog.clone()]).is_ok(), "{repository}");
    }
    for repository in [
        "https://github.com/denote-io/denote-kanban",
        "https://github.com/synthetic/denote-reference",
    ] {
        catalog.manifest.repository = repository.to_string();
        assert!(
            validate_catalog(&[catalog.clone()]).is_err(),
            "{repository}"
        );
    }
    catalog.manifest.repository = "https://github.com/denote-io/denote-reference".to_string();
    for url in [
        release("denote-kanban", &format!("v{version}"), &version),
        release("denote-reference", "v9.9.9", &version),
        release("denote-reference", &format!("v{version}"), "9.9.9"),
        format!(
            "https://github.com/synthetic/denote-reference/releases/download/v{version}/denote.reference-{version}.tgz"
        ),
    ] {
        catalog.artifact.url = url.clone();
        assert!(validate_catalog(&[catalog.clone()]).is_err(), "{url}");
    }
}

#[test]
fn catalog_rejects_release_asset_for_another_plugin_version() {
    let mut catalog = catalog();
    catalog.artifact.url =
        "https://github.com/mbianchidev/denote/releases/download/v0.2.0/denote.reference-9.9.9.tgz"
            .to_string();

    assert!(validate_catalog(&[catalog]).is_err());
}

#[test]
fn plugin_download_redirects_accept_only_approved_github_https_hosts() {
    for url in [
        "https://github.com/mbianchidev/denote/releases/download/v0.2.0/plugin.tgz",
        "https://raw.githubusercontent.com/mbianchidev/denote/commit/plugin.tgz",
        "https://objects.githubusercontent.com/plugin.tgz",
        "https://release-assets.githubusercontent.com/plugin.tgz",
    ] {
        assert!(
            validate_plugin_download_url(&reqwest::Url::parse(url).expect("URL")).is_ok(),
            "{url}"
        );
    }
    for url in [
        "http://github.com/plugin.tgz",
        "https://example.invalid/plugin.tgz",
        "https://user@github.com/plugin.tgz",
        "https://github.com:444/plugin.tgz",
    ] {
        assert!(
            validate_plugin_download_url(&reqwest::Url::parse(url).expect("URL")).is_err(),
            "{url}"
        );
    }
}

#[test]
fn bundle_metadata_accepts_empty_candidates_and_rejects_invalid_references() {
    let catalog = catalog();
    let valid = PluginBundle {
        id: "synthetic-tools".to_string(),
        name: "Synthetic tools".to_string(),
        categories: vec!["code".to_string()],
        roles: vec![PluginBundleRole {
            id: "terminal".to_string(),
            name: "Terminal".to_string(),
            candidate_plugin_ids: vec![],
        }],
    };
    assert!(validate_bundles(std::slice::from_ref(&valid), std::slice::from_ref(&catalog)).is_ok());

    let mut invalid = valid;
    invalid.roles.push(PluginBundleRole {
        id: "terminal".to_string(),
        name: "Other terminal".to_string(),
        candidate_plugin_ids: vec!["denote.missing".to_string()],
    });
    assert!(validate_bundles(&[invalid], &[catalog]).is_err());
}

#[test]
fn embedded_bundle_metadata_is_valid_and_exposes_code_tooling_roles() {
    let catalog =
        serde_json::from_str::<Vec<PluginCatalogEntry>>(CATALOG_JSON).expect("catalog metadata");
    let bundles = serde_json::from_str::<Vec<PluginBundle>>(BUNDLES_JSON).expect("bundle metadata");

    validate_bundles(&bundles, &catalog).expect("valid bundles");
    let code_tooling = bundles
        .iter()
        .find(|bundle| bundle.id == "code-tooling")
        .expect("code tooling bundle");
    assert_eq!(code_tooling.roles.len(), 6);
    let git = code_tooling
        .roles
        .iter()
        .find(|role| role.id == "git")
        .expect("git role");
    assert_eq!(git.candidate_plugin_ids, vec!["denote.git".to_string()]);
    for role_id in ["language-server", "code-navigation"] {
        let role = code_tooling
            .roles
            .iter()
            .find(|role| role.id == role_id)
            .expect("code intelligence role");
        assert_eq!(
            role.candidate_plugin_ids,
            vec!["denote.code-intelligence".to_string()]
        );
    }
    for (role_id, candidate) in [
        ("terminal", "denote.terminal"),
        ("linter", "denote.linter"),
        ("compiler", "denote.compiler"),
    ] {
        let role = code_tooling
            .roles
            .iter()
            .find(|role| role.id == role_id)
            .expect("tooling role");
        assert_eq!(role.candidate_plugin_ids, vec![candidate.to_string()]);
    }
}

#[test]
fn bundle_errors_do_not_block_the_plugin_catalog() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut manager = manager(catalog(), &data, &cache);
    Arc::get_mut(&mut manager.inner)
        .expect("unique manager")
        .bundle_error = Some("Synthetic bundle error".to_string());

    assert!(manager.list().is_ok());
    assert!(manager.bundles().is_err());
}

#[test]
fn catalog_accepts_unconstrained_project_context_capability() {
    let mut catalog = catalog();
    catalog.manifest.permissions.push(PluginPermission {
        capability: "project-context".to_string(),
        hosts: vec![],
        executables: BTreeMap::new(),
    });

    assert!(validate_catalog(&[catalog]).is_ok());
}

#[test]
fn catalog_accepts_unconstrained_source_control_capabilities() {
    let mut catalog = catalog();
    for capability in [
        "source-control",
        "automatic-local-commit",
        "automatic-git-push",
        "git",
    ] {
        catalog.manifest.permissions.push(PluginPermission {
            capability: capability.to_string(),
            hosts: vec![],
            executables: BTreeMap::new(),
        });
    }

    assert!(validate_catalog(&[catalog]).is_ok());
}

#[test]
fn catalog_accepts_unconstrained_structured_viewer_capability() {
    let mut catalog = catalog();
    catalog.manifest.permissions.push(PluginPermission {
        capability: "structured-viewer".to_string(),
        hosts: vec![],
        executables: BTreeMap::new(),
    });

    assert!(validate_catalog(&[catalog]).is_ok());
}

#[test]
fn catalog_accepts_only_unconstrained_calendar_permission() {
    let mut entry = catalog();
    entry.manifest.permissions.push(PluginPermission {
        capability: "calendar".to_string(),
        hosts: vec![],
        executables: BTreeMap::new(),
    });
    assert!(validate_catalog(&[entry.clone()]).is_ok());
    entry.manifest.permissions.last_mut().unwrap().hosts = vec!["example.test".to_string()];
    assert!(validate_catalog(&[entry]).is_err());
}

#[test]
fn catalog_accepts_unconstrained_note_graph_capability() {
    let mut catalog = catalog();
    catalog.manifest.permissions.push(PluginPermission {
        capability: "note-graph".to_string(),
        hosts: vec![],
        executables: BTreeMap::new(),
    });

    assert!(validate_catalog(&[catalog]).is_ok());
}

#[test]
fn catalog_accepts_unconstrained_task_list_capability() {
    let mut catalog = catalog();
    catalog.manifest.permissions.push(PluginPermission {
        capability: "task-list".to_string(),
        hosts: vec![],
        executables: BTreeMap::new(),
    });
    validate_catalog(&[catalog]).expect("task-list capability");
}

#[test]
fn catalog_accepts_only_unconstrained_text_sorter_permission() {
    let mut entry = catalog();
    entry.manifest.permissions.push(PluginPermission {
        capability: "text-sorter".to_string(),
        hosts: vec![],
        executables: BTreeMap::new(),
    });
    validate_catalog(&[entry.clone()]).expect("text-sorter capability");
    entry.manifest.permissions.last_mut().unwrap().hosts = vec!["example.test".to_string()];
    assert!(validate_catalog(&[entry]).is_err());
}

#[test]
fn catalog_checks_global_clock_notification_and_content_boundaries() {
    let mut entry = catalog();
    let permission = |capability: &str| PluginPermission {
        capability: capability.to_string(),
        hosts: vec![],
        executables: BTreeMap::new(),
    };
    entry.manifest.permissions = vec![permission("clocks")];
    assert!(validate_catalog(&[entry.clone()]).is_err());
    entry.manifest.permissions.push(permission("notifications"));
    entry.manifest.permissions.push(permission("time-tracking"));
    validate_catalog(&[entry.clone()]).expect("metadata-only global clocks");
    for capability in [
        "structured-viewer",
        "kanban-board",
        "task-list",
        "text-sorter",
        "note-graph",
        "calendar",
        "diagram-renderer",
        "code-intelligence",
    ] {
        let mut incompatible = entry.clone();
        incompatible
            .manifest
            .permissions
            .push(permission(capability));
        assert!(validate_catalog(&[incompatible]).is_err(), "{capability}");
    }
}

#[test]
fn catalog_rejects_project_context_constraints() {
    let mut catalog = catalog();
    catalog.manifest.permissions.push(PluginPermission {
        capability: "project-context".to_string(),
        hosts: vec!["projects.example".to_string()],
        executables: BTreeMap::new(),
    });

    assert!(validate_catalog(&[catalog]).is_err());
}

#[test]
fn removed_catalog_entries_drop_namespaced_state() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let manager = manager(catalog(), &data, &cache);
    {
        let mut state = manager.state().expect("state");
        state
            .settings
            .insert("removed.plugin".to_string(), Value::Object(Map::new()));
        state.storage.insert(
            "removed.plugin".to_string(),
            BTreeMap::from([("key".to_string(), Value::String("value".to_string()))]),
        );
    }

    manager.reconcile_packages().expect("reconcile");

    let state = manager.state().expect("state");
    assert!(!state.settings.contains_key("removed.plugin"));
    assert!(!state.storage.contains_key("removed.plugin"));
}

#[test]
fn corrupt_state_is_quarantined_without_blocking_core_startup() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let plugins_dir = data.path().join("plugins");
    fs::create_dir_all(&plugins_dir).expect("plugins");
    fs::write(plugins_dir.join("state.json"), "{broken").expect("state");

    let manager = PluginManager::new(data.path().to_path_buf(), cache.path().to_path_buf());

    assert!(manager.list().is_ok());
    assert!(
        fs::read_dir(&plugins_dir)
            .expect("plugins")
            .filter_map(Result::ok)
            .any(|entry| entry
                .file_name()
                .to_string_lossy()
                .starts_with("state.corrupt-"))
    );
}

#[test]
fn credential_ledger_survives_corrupt_main_state() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let plugins_dir = data.path().join("plugins");
    fs::create_dir_all(&plugins_dir).expect("plugins");
    fs::write(plugins_dir.join("state.json"), "{broken").expect("state");
    let ledger = CredentialLedger {
        credential_keys: BTreeMap::from([(
            "denote.reference".to_string(),
            BTreeSet::from(["token".to_string()]),
        )]),
        pending_credential_keys: BTreeMap::new(),
    };
    fs::write(
        plugins_dir.join("credentials.json"),
        serde_json::to_vec(&ledger).expect("ledger"),
    )
    .expect("ledger");

    let manager = PluginManager::new(data.path().to_path_buf(), cache.path().to_path_buf());

    assert!(
        manager
            .list()
            .expect("list")
            .first()
            .is_some_and(|plugin| plugin.has_credentials)
    );
}

#[test]
fn plugin_storage_quota_rejects_oversized_values_without_mutating_state() {
    let storage = BTreeMap::new();
    let value = Value::String("x".repeat(MAX_PLUGIN_STORAGE_VALUE_BYTES));

    assert!(enforce_storage_quota(&storage, "large", &value).is_err());
    assert!(storage.is_empty());
}

#[test]
fn retained_settings_are_normalized_against_current_schema() {
    let mut manifest = catalog().manifest;
    manifest.settings = Some(serde_json::json!({
        "properties": {
            "count": {
                "type": "number",
                "title": "Count",
                "default": 2,
                "minimum": 1,
                "maximum": 3
            }
        }
    }));

    assert!(validate_settings(&manifest, serde_json::json!({ "count": 9 })).is_err());
    assert_eq!(
        validate_settings(&manifest, serde_json::json!({})).expect("defaults"),
        serde_json::json!({ "count": 2 })
    );
}

#[test]
fn settings_migrations_rename_and_default_values() {
    let mut manifest = catalog().manifest;
    manifest.settings = Some(serde_json::json!({
        "version": 2,
        "properties": {
            "newName": {
                "type": "string",
                "title": "Name",
                "default": ""
            },
            "enabled": {
                "type": "boolean",
                "title": "Enabled",
                "default": false
            }
        },
        "migrations": [{
            "from": 1,
            "to": 2,
            "rename": { "oldName": "newName" },
            "defaults": { "enabled": true }
        }]
    }));

    assert_eq!(
        migrate_settings(&manifest, serde_json::json!({ "oldName": "kept" }), Some(1),)
            .expect("migration"),
        serde_json::json!({ "newName": "kept", "enabled": true })
    );
    assert_eq!(
        migrate_settings(&manifest, serde_json::json!({ "oldName": "legacy" }), None)
            .expect("legacy migration"),
        serde_json::json!({ "newName": "legacy", "enabled": true })
    );
}

#[test]
fn first_settings_schema_starts_from_its_defaults() {
    let mut manifest = catalog().manifest;
    manifest.settings = Some(serde_json::json!({
        "version": 1,
        "properties": {
            "address": { "type": "string", "title": "Address", "default": "" }
        }
    }));
    let defaults = serde_json::json!({ "address": "" });

    assert_eq!(
        migrate_settings(&manifest, serde_json::json!({}), Some(0)).expect("first schema"),
        defaults
    );
    assert!(migrate_settings(&manifest, serde_json::json!({ "unknown": true }), Some(0)).is_err());

    let schema = manifest.settings.as_mut().expect("settings");
    schema["version"] = serde_json::json!(2);
    schema["migrations"] = serde_json::json!([
        { "from": 1, "to": 2, "defaults": { "address": "kept for older installs" } }
    ]);
    assert_eq!(
        migrate_settings(&manifest, serde_json::json!({}), Some(0)).expect("later first schema"),
        defaults
    );

    manifest.settings.as_mut().expect("settings")["migrations"] = serde_json::json!([
        { "from": 0, "to": 1, "defaults": { "address": "declared" } },
        { "from": 1, "to": 2 }
    ]);
    assert_eq!(
        migrate_settings(&manifest, serde_json::json!({}), Some(0)).expect("declared migration"),
        serde_json::json!({ "address": "declared" })
    );
}

#[test]
fn wildcard_network_hosts_match_only_subdomains() {
    assert!(host_matches("api.example.com", "*.example.com"));
    assert!(!host_matches("example.com", "*.example.com"));
    assert!(!host_matches("example.org", "*.example.com"));
}

#[cfg(unix)]
#[test]
fn process_capability_runs_only_an_approved_absolute_executable() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let mut catalog = catalog();
    let permission = PluginPermission {
        capability: "process".to_string(),
        hosts: vec![],
        executables: BTreeMap::from([(
            current_platform().to_string(),
            vec!["/usr/bin/printf".to_string()],
        )]),
    };
    catalog.manifest.permissions.push(permission.clone());
    let manager = manager(catalog.clone(), &data, &cache);
    {
        let mut state = manager.state().expect("state");
        state.enabled.insert(catalog.manifest.id.clone());
        state.approved_permissions.insert(
            catalog.manifest.id.clone(),
            catalog.manifest.permissions.iter().cloned().collect(),
        );
    }

    let result = manager
        .process_request(
            &catalog.manifest.id,
            PluginProcessRequest {
                executable: "/usr/bin/printf".to_string(),
                arguments: vec!["hello".to_string()],
            },
            None,
            manager
                .read_native_tool_access()
                .expect("tool startup access"),
        )
        .expect("process");

    assert_eq!(result.exit_code, 0);
    assert_eq!(result.stdout, "hello");
    assert!(
        manager
            .process_request(
                &catalog.manifest.id,
                PluginProcessRequest {
                    executable: "/bin/sh".to_string(),
                    arguments: vec![],
                },
                None,
                manager
                    .read_native_tool_access()
                    .expect("tool startup access"),
            )
            .is_err()
    );
}

#[cfg(unix)]
#[test]
fn process_capability_uses_an_approved_project_working_directory() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let project = data.path().join("synthetic-project");
    fs::create_dir(&project).expect("project");
    let project = fs::canonicalize(project).expect("canonical project");
    let mut catalog = catalog();
    let permission = PluginPermission {
        capability: "process".to_string(),
        hosts: vec![],
        executables: BTreeMap::from([(
            current_platform().to_string(),
            vec!["/bin/pwd".to_string()],
        )]),
    };
    catalog.manifest.permissions.push(permission);
    let manager = manager(catalog.clone(), &data, &cache);
    {
        let mut state = manager.state().expect("state");
        state.enabled.insert(catalog.manifest.id.clone());
        state.approved_permissions.insert(
            catalog.manifest.id.clone(),
            catalog.manifest.permissions.iter().cloned().collect(),
        );
    }

    let result = manager
        .process_request(
            &catalog.manifest.id,
            PluginProcessRequest {
                executable: "/bin/pwd".to_string(),
                arguments: vec![],
            },
            Some(&project),
            manager
                .read_native_tool_access()
                .expect("tool startup access"),
        )
        .expect("process");

    assert_eq!(result.exit_code, 0);
    assert_eq!(result.stdout.trim(), project.to_string_lossy());
}

#[cfg(unix)]
#[test]
fn project_process_waits_for_project_root_mutations() {
    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let db_path = data.path().join("denote.db");
    db::initialize(&db_path).expect("database");
    let vault_root = data.path().join("synthetic-vault");
    let project_root = vault_root.join("code");
    fs::create_dir_all(&project_root).expect("project");
    let vault_root = fs::canonicalize(vault_root).expect("canonical vault");
    let project_root = fs::canonicalize(project_root).expect("canonical project");
    let connection = db::open(&db_path).expect("connection");
    let vault_id = db::ensure_vault(
        &connection,
        &vault_root.to_string_lossy(),
        "Synthetic Vault",
    )
    .expect("vault record");
    let project_id =
        db::ensure_project_root(&connection, vault_id, "code", true).expect("project record");
    drop(connection);

    let mut catalog = catalog();
    catalog.manifest.permissions.push(PluginPermission {
        capability: "process".to_string(),
        hosts: vec![],
        executables: BTreeMap::from([(
            current_platform().to_string(),
            vec!["/bin/pwd".to_string()],
        )]),
    });
    let manager = manager(catalog.clone(), &data, &cache);
    {
        let mut state = manager.state().expect("state");
        state.enabled.insert(catalog.manifest.id.clone());
        state.approved_permissions.insert(
            catalog.manifest.id.clone(),
            catalog.manifest.permissions.iter().cloned().collect(),
        );
    }
    let app_state = Arc::new(db::AppState::new(db_path, Some(vault_root)));
    let worker_state = Arc::clone(&app_state);
    let worker_manager = manager.clone();
    let plugin_id = catalog.manifest.id.clone();
    let mutation_guard = app_state.write_vault_access().expect("mutation guard");
    let (started_tx, started_rx) = mpsc::channel();
    let (result_tx, result_rx) = mpsc::channel();
    let worker = thread::spawn(move || {
        started_tx.send(()).expect("started");
        let result = super::commands::process_request_with_app_state(
            &worker_manager,
            &worker_state,
            &plugin_id,
            PluginProcessRequest {
                executable: "/bin/pwd".to_string(),
                arguments: vec![],
            },
            Some(&project_id),
        );
        result_tx.send(result).expect("result");
    });

    started_rx.recv().expect("worker started");
    assert!(matches!(
        result_rx.recv_timeout(Duration::from_millis(100)),
        Err(mpsc::RecvTimeoutError::Timeout)
    ));
    drop(mutation_guard);
    let result = result_rx
        .recv_timeout(Duration::from_secs(5))
        .expect("process result")
        .expect("process");
    worker.join().expect("worker");

    assert_eq!(result.stdout.trim(), project_root.to_string_lossy());
}

#[test]
fn project_process_resolution_uses_current_path_and_rejects_stale_identity() {
    let data = TempDir::new().expect("data");
    let db_path = data.path().join("denote.db");
    db::initialize(&db_path).expect("database");
    let trusted_vault = data.path().join("trusted-vault");
    let other_vault = data.path().join("other-vault");
    fs::create_dir(&trusted_vault).expect("trusted vault");
    fs::create_dir(&other_vault).expect("other vault");
    fs::create_dir_all(trusted_vault.join("code").join("before")).expect("initial project");
    fs::create_dir_all(trusted_vault.join("code").join("after")).expect("moved project");
    let trusted_vault = fs::canonicalize(trusted_vault).expect("canonical trusted vault");
    let other_vault = fs::canonicalize(other_vault).expect("canonical other vault");
    let connection = db::open(&db_path).expect("connection");
    let trusted_vault_id = db::ensure_vault(
        &connection,
        &trusted_vault.to_string_lossy(),
        "Trusted Vault",
    )
    .expect("trusted vault record");
    let other_vault_id =
        db::ensure_vault(&connection, &other_vault.to_string_lossy(), "Other Vault")
            .expect("other vault record");
    let project_id = db::ensure_project_root(&connection, trusted_vault_id, "code/before", true)
        .expect("project");
    let other_project_id =
        db::ensure_project_root(&connection, other_vault_id, "", true).expect("other project");
    connection
        .execute(
            "UPDATE project_roots SET root_path = 'code/after' WHERE id = ?1",
            [&project_id],
        )
        .expect("move project metadata");
    drop(connection);

    assert_eq!(
        vault::resolve_project_root(&db_path, &trusted_vault.to_string_lossy(), &project_id,)
            .expect("current project path"),
        trusted_vault.join("code").join("after"),
    );
    fs::remove_dir_all(trusted_vault.join("code").join("after")).expect("remove project folder");
    let unavailable_error =
        vault::resolve_project_root(&db_path, &trusted_vault.to_string_lossy(), &project_id)
            .expect_err("unavailable project");
    assert!(unavailable_error.to_string().contains("unavailable"));
    let other_error = vault::resolve_project_root(
        &db_path,
        &trusted_vault.to_string_lossy(),
        &other_project_id,
    )
    .expect_err("other vault project");
    assert!(other_error.to_string().contains("current vault"));

    let mut connection = db::open(&db_path).expect("connection");
    db::clear_explicit_project_root(&mut connection, trusted_vault_id, &project_id)
        .expect("unmark project");
    drop(connection);
    let missing_error =
        vault::resolve_project_root(&db_path, &trusted_vault.to_string_lossy(), &project_id)
            .expect_err("unmarked project");
    assert!(missing_error.to_string().contains("no longer marked"));
}

#[cfg(unix)]
#[test]
fn project_process_resolution_rejects_a_symlinked_project_folder() {
    use std::os::unix::fs::symlink;

    let data = TempDir::new().expect("data");
    let db_path = data.path().join("denote.db");
    db::initialize(&db_path).expect("database");
    let trusted_vault = data.path().join("trusted-vault");
    let outside = data.path().join("outside");
    fs::create_dir(&trusted_vault).expect("trusted vault");
    fs::create_dir(&outside).expect("outside");
    symlink(&outside, trusted_vault.join("linked-project")).expect("project symlink");
    let trusted_vault = fs::canonicalize(trusted_vault).expect("canonical trusted vault");
    let connection = db::open(&db_path).expect("connection");
    let vault_id = db::ensure_vault(
        &connection,
        &trusted_vault.to_string_lossy(),
        "Trusted Vault",
    )
    .expect("vault record");
    let project_id = db::ensure_project_root(&connection, vault_id, "linked-project", true)
        .expect("project record");
    drop(connection);

    let error =
        vault::resolve_project_root(&db_path, &trusted_vault.to_string_lossy(), &project_id)
            .expect_err("symlinked project");
    assert!(error.to_string().contains("safe real directory"));
}

#[cfg(unix)]
#[test]
fn symlinked_cache_root_is_not_traversed_during_startup() {
    use std::os::unix::fs::symlink;

    let data = TempDir::new().expect("data");
    let cache = TempDir::new().expect("cache");
    let outside = TempDir::new().expect("outside");
    fs::write(outside.path().join("keep.txt"), "keep").expect("keep");
    fs::create_dir_all(cache.path()).expect("cache");
    symlink(outside.path(), cache.path().join("plugin-downloads")).expect("symlink");

    let manager = PluginManager::new(data.path().to_path_buf(), cache.path().to_path_buf());

    assert!(outside.path().join("keep.txt").is_file());
    assert!(manager.list().is_err());
}
