use std::{fs, path::Path};

use super::signing::{
    SigningFormat, default_ssh_signing_key, parse_secret_key_fingerprints,
    resolve_program_in_paths, resolve_signer_with_home, signing_credential_id,
};
use super::transport::GitOperationToken;
use super::transport::SystemGitSettings;
use super::{askpass::AskpassMaterial, gpg_signer::signer_command};
use crate::plugins::settings::{GitCommitSigningMode, GitSettingsPolicy};

#[test]
fn repository_signing_overrides_do_not_import_commands_or_reject_unrelated_identity_text() {
    let mut settings = SystemGitSettings::from_pairs([
        ("gpg.format", "openpgp"),
        ("user.signingkey", "SYSTEM"),
        ("gpg.program", "/synthetic/system-gpg"),
    ]);
    settings.append_repository_signing(
        "user.name\nSynthetic\tAuthor\0gpg.format\nssh\0user.signingkey\n/synthetic/key\0gpg.program\nuntrusted-program\0"
    ).expect("safe local settings");
    assert_eq!(settings.last("gpg.format"), Some("ssh"));
    assert_eq!(settings.last("user.signingkey"), Some("/synthetic/key"));
    assert_eq!(settings.last("gpg.program"), Some("/synthetic/system-gpg"));
    assert!(settings.last("user.name").is_none());
}

#[test]
fn signing_program_resolution_uses_absolute_search_paths_without_repository_fallback() {
    let root = tempfile::tempdir().expect("directory");
    let intended = root.path().join("GnuPG").join("bin");
    let bundled = root.path().join("Git").join("usr").join("bin");
    fs::create_dir_all(&intended).expect("intended");
    fs::create_dir_all(&bundled).expect("bundled");
    let name = if cfg!(windows) { "gpg.exe" } else { "gpg" };
    for directory in [&intended, &bundled] {
        fs::write(directory.join(name), "synthetic executable").expect("program");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(directory.join(name), fs::Permissions::from_mode(0o700))
                .expect("executable");
        }
    }
    assert_eq!(
        resolve_program_in_paths("gpg", &[intended.clone(), bundled]).expect("resolution"),
        fs::canonicalize(intended.join(name)).expect("canonical program"),
    );
    assert!(resolve_program_in_paths("gpg", &[Path::new(".").to_path_buf()]).is_err());
    assert!(resolve_program_in_paths("./gpg", &[intended]).is_err());
}

#[test]
fn gpg_discovery_uses_complete_valid_primary_fingerprints_not_user_text() {
    let first = "A".repeat(40);
    let second = "B".repeat(40);
    let output = format!(
        "sec:u:255:22:1111111111111111:1:0:::::scSC:\nfpr:::::::::{first}:\nuid:u::::1::fake::Synthetic <author@example.invalid>:\nssb:u:255:18:2222222222222222:1:0:::::e:\nfpr:::::::::{}:\nsec:r:255:22:3333333333333333:1:0:::::scSC:\nfpr:::::::::{second}:\n",
        "C".repeat(40),
    );
    assert_eq!(
        parse_secret_key_fingerprints(&output).expect("fingerprints"),
        vec![first]
    );
    assert!(parse_secret_key_fingerprints("sec:u:255:22:bad:1:0:::::s:\n").is_err());
}

#[test]
fn saved_passphrases_are_bound_to_format_program_key_and_home() {
    let base = signing_credential_id(
        SigningFormat::OpenPgp,
        Path::new("/synthetic/gpg"),
        "A",
        "home",
    );
    for changed in [
        signing_credential_id(SigningFormat::Ssh, Path::new("/synthetic/gpg"), "A", "home"),
        signing_credential_id(
            SigningFormat::OpenPgp,
            Path::new("/synthetic/other"),
            "A",
            "home",
        ),
        signing_credential_id(
            SigningFormat::OpenPgp,
            Path::new("/synthetic/gpg"),
            "B",
            "home",
        ),
        signing_credential_id(
            SigningFormat::OpenPgp,
            Path::new("/synthetic/gpg"),
            "A",
            "other",
        ),
    ] {
        assert_ne!(base, changed);
    }
    assert_eq!(base.len(), 64);
    assert!(base.chars().all(|character| character.is_ascii_hexdigit()));
}

#[test]
fn signing_passphrase_material_is_private_ephemeral_and_not_a_command_argument() {
    let root = tempfile::tempdir().expect("directory");
    let program = root.path().join("synthetic-gpg");
    fs::write(&program, "synthetic executable").expect("program");
    let material = AskpassMaterial::create_openpgp(
        root.path(),
        program.clone(),
        program.clone(),
        " synthetic secret ",
    )
    .expect("secret");
    let path = material.file().to_path_buf();
    assert_eq!(
        &*super::askpass::read_signing_secret(&path).expect("read"),
        " synthetic secret "
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        assert_eq!(
            fs::metadata(&path).expect("metadata").permissions().mode() & 0o777,
            0o600
        );
        assert_eq!(
            fs::metadata(path.parent().expect("parent"))
                .expect("metadata")
                .permissions()
                .mode()
                & 0o777,
            0o700
        );
    }
    let command = signer_command(
        &program,
        &[
            "--status-fd=2".to_string(),
            "-bsau".to_string(),
            "A".repeat(40),
        ],
    )
    .expect("command");
    assert!(!format!("{command:?}").contains("synthetic secret"));
    assert!(signer_command(&program, &["--decrypt".to_string()]).is_err());
    drop(material);
    assert!(!path.exists());
    assert!(!path.parent().expect("parent").exists());
}

fn synthetic_program(directory: &Path, name: &str) -> String {
    let path = directory.join(name);
    fs::write(&path, "synthetic executable").expect("program");
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(&path, fs::Permissions::from_mode(0o700)).expect("executable");
    }
    path.to_string_lossy().into_owned()
}

fn synthetic_home_with_ssh_key() -> tempfile::TempDir {
    let home = tempfile::tempdir().expect("home");
    fs::create_dir_all(home.path().join(".ssh")).expect("ssh directory");
    fs::write(
        home.path().join(".ssh").join("id_ed25519.pub"),
        "ssh-ed25519 AAAAsynthetic synthetic@example.invalid\n",
    )
    .expect("public key");
    home
}

fn signing_policy(signing_key: Option<&str>) -> GitSettingsPolicy {
    GitSettingsPolicy {
        use_system_settings: true,
        signing: GitCommitSigningMode::Always,
        signing_key: signing_key.map(str::to_string),
    }
}

#[test]
fn default_ssh_signing_key_is_detected_only_when_present() {
    let empty = tempfile::tempdir().expect("home");
    assert!(default_ssh_signing_key(empty.path()).is_none());
    let home = synthetic_home_with_ssh_key();
    let key = default_ssh_signing_key(home.path()).expect("detected key");
    assert!(Path::new(&key).ends_with(Path::new(".ssh").join("id_ed25519.pub")));
}

#[test]
fn ssh_signing_without_a_configured_key_uses_the_default_public_key() {
    let tools = tempfile::tempdir().expect("tools");
    let ssh_keygen = synthetic_program(tools.path(), "ssh-keygen");
    let home = synthetic_home_with_ssh_key();
    let settings = SystemGitSettings::from_pairs([
        ("gpg.format", "ssh"),
        ("gpg.ssh.program", ssh_keygen.as_str()),
    ]);
    let selection = resolve_signer_with_home(
        tools.path(),
        &signing_policy(None),
        &settings,
        None,
        &GitOperationToken::detached(),
        None,
        Some(home.path()),
    )
    .expect("detected SSH signer");
    assert_eq!(selection.status.format, SigningFormat::Ssh);
    assert!(
        selection
            .status
            .key
            .expect("key")
            .ends_with("id_ed25519.pub")
    );
    assert!(selection.status.key_source.starts_with("Detected SSH key"));

    let missing = tempfile::tempdir().expect("empty home");
    let error = resolve_signer_with_home(
        tools.path(),
        &signing_policy(None),
        &settings,
        None,
        &GitOperationToken::detached(),
        None,
        Some(missing.path()),
    )
    .err()
    .expect("missing key");
    assert!(error.to_string().contains("id_ed25519.pub was not found"));
}

#[test]
fn unset_format_falls_back_to_the_default_ssh_key_when_openpgp_is_unavailable() {
    let tools = tempfile::tempdir().expect("tools");
    let ssh_keygen = synthetic_program(tools.path(), "ssh-keygen");
    let home = synthetic_home_with_ssh_key();
    let missing_gpg = tools.path().join("missing-gpg");
    let settings = SystemGitSettings::from_pairs([
        ("gpg.program", missing_gpg.to_string_lossy().as_ref()),
        ("gpg.ssh.program", ssh_keygen.as_str()),
    ]);
    let selection = resolve_signer_with_home(
        tools.path(),
        &signing_policy(None),
        &settings,
        None,
        &GitOperationToken::detached(),
        None,
        Some(home.path()),
    )
    .expect("fallback signer");
    assert_eq!(selection.status.format, SigningFormat::Ssh);

    let configured = resolve_signer_with_home(
        tools.path(),
        &signing_policy(Some("ABCDEF")),
        &settings,
        None,
        &GitOperationToken::detached(),
        None,
        Some(home.path()),
    );
    assert!(
        configured.is_err(),
        "a configured OpenPGP key is never replaced"
    );
}
