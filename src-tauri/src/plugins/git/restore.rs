//! Finds one note's version in Git so the user can preview and restore it.
//!
//! The lookup is host-owned and read-only. It never changes a branch, the
//! index, the worktree, or a remote-tracking ref; a remote lookup only adds
//! objects to the repository.

use std::{
    path::{Path, PathBuf},
    time::{Duration, Instant},
};

use serde::Deserialize;
use uuid::Uuid;

use crate::{
    error::{AppError, AppResult},
    plugins::{PluginManager, settings::GitCommitSigningMode, settings::GitSettingsPolicy},
};

use super::{
    tools::{ExecutableMode, resolve_git},
    transport::{
        CommandOutcome, GitDirectoryState, GitExecution, GitOperationToken, GitTransportPolicy,
        PluginGitAuthMode, PluginGitRequest, PluginGitScope, RemoteDirection,
        assert_repository_config_is_safe, first_line, read_remote_urls, read_request_git_settings,
        redact, resolve_git_directory, run_git_command, system_credential_arguments,
        validate_branch_name, validate_revision, validated_path,
    },
};

const PLUGIN_ID: &str = "denote.git";
const REMOTE: &str = "origin";
const LOOKUP_TIMEOUT: Duration = Duration::from_secs(60);

#[derive(Clone, Copy, Debug, Deserialize, Eq, PartialEq)]
#[serde(rename_all = "lowercase")]
pub(crate) enum GitRestoreSource {
    /// The last commit on the checked-out branch.
    Local,
    /// The newest commit on the remote's default branch.
    Remote,
}

#[derive(Debug)]
pub(crate) struct GitNoteVersion {
    pub(crate) bytes: Vec<u8>,
    pub(crate) commit: String,
    pub(crate) committed_at: String,
    pub(crate) branch: Option<String>,
}

/// The closest folder above `relative_path`, inside the vault, that holds a
/// `.git` entry.
pub(crate) fn containing_repository(vault_root: &Path, relative_path: &str) -> Option<PathBuf> {
    vault_root
        .join(relative_path)
        .ancestors()
        .skip(1)
        .take_while(|directory| directory.starts_with(vault_root))
        .find(|directory| directory.join(".git").exists())
        .map(Path::to_path_buf)
}

impl PluginManager {
    /// Returns nothing when that commit does not contain the note.
    pub(crate) fn find_note_in_git(
        &self,
        repository_root: &Path,
        path_in_repository: &str,
        source: GitRestoreSource,
        transport: GitTransportPolicy,
    ) -> AppResult<Option<GitNoteVersion>> {
        let path = validated_path(path_in_repository)?;
        if resolve_git_directory(repository_root)? == GitDirectoryState::Missing {
            return Err(AppError::Plugin(
                "This folder is not a Git repository".to_string(),
            ));
        }
        assert_repository_config_is_safe(&repository_root.join(".git"))?;
        let operation = self.register_git_operation(PLUGIN_ID, &Uuid::new_v4().to_string())?;
        // The Git plugin may be off, so its settings are a preference here.
        let executable = self
            .resolve_git_executable_for_plugin(PLUGIN_ID)
            .or_else(|_| {
                resolve_git(
                    Path::new(""),
                    Path::new(""),
                    Path::new(""),
                    ExecutableMode::System,
                    None,
                )
            })?;
        let hooks_directory = self.git_hooks_directory()?;
        let global_config = self.git_global_config()?;
        let execution = GitExecution {
            executable: &executable,
            repository_root,
            hooks_directory: &hooks_directory,
            global_config: &global_config,
            redacted_roots: vec![repository_root.to_path_buf()],
            askpass: None,
            encrypted: false,
            transport,
        };
        let lookup = Lookup {
            execution,
            token: operation.token(),
            deadline: Instant::now() + LOOKUP_TIMEOUT,
        };
        let (revision, branch) = match source {
            GitRestoreSource::Local => ("HEAD".to_string(), None),
            GitRestoreSource::Remote => {
                let policy = self
                    .git_settings_policy(PLUGIN_ID)
                    .unwrap_or(GitSettingsPolicy {
                        use_system_settings: true,
                        signing: GitCommitSigningMode::Never,
                        signing_key: None,
                    });
                let (commit, branch) = lookup.fetch_default_branch(&policy)?;
                (commit, Some(branch))
            }
        };
        lookup.read_version(&revision, &path, branch)
    }
}

struct Lookup<'a> {
    execution: GitExecution<'a>,
    token: &'a GitOperationToken,
    deadline: Instant,
}

impl Lookup<'_> {
    fn run(&self, arguments: &[&str]) -> AppResult<CommandOutcome> {
        let arguments: Vec<String> = arguments.iter().map(|value| value.to_string()).collect();
        self.run_owned(&arguments)
    }

    fn run_owned(&self, arguments: &[String]) -> AppResult<CommandOutcome> {
        let outcome =
            run_git_command(arguments, &self.execution, self.token, self.deadline, false)?;
        if outcome.cancelled {
            return Err(AppError::Plugin("The Git lookup was cancelled".to_string()));
        }
        Ok(outcome)
    }

    fn failure(&self, action: &str, outcome: &CommandOutcome) -> AppError {
        let detail = first_line(&redact(
            &String::from_utf8_lossy(&outcome.stderr),
            &self.execution.redacted_roots,
        ));
        AppError::Plugin(format!("Denote could not {action}. {detail}"))
    }

    fn read_version(
        &self,
        revision: &str,
        path: &str,
        branch: Option<String>,
    ) -> AppResult<Option<GitNoteVersion>> {
        let described = self.run(&[
            "show",
            "--no-patch",
            "--no-show-signature",
            "--format=%H%n%cI",
            "--end-of-options",
            revision,
            "--",
        ])?;
        if described.exit_code != 0 {
            // A repository without commits has nothing to restore from.
            return Ok(None);
        }
        let description = String::from_utf8_lossy(&described.stdout).into_owned();
        let mut lines = description.lines();
        let commit = lines.next().unwrap_or_default().to_string();
        validate_revision(&commit)?;
        let committed_at = lines.next().unwrap_or_default().to_string();
        let object = format!("{commit}:{path}");
        let kind = self.run(&["cat-file", "-t", &object])?;
        if kind.exit_code != 0 || kind.stdout.trim_ascii() != b"blob" {
            return Ok(None);
        }
        let blob = self.run(&["cat-file", "blob", &object])?;
        if blob.exit_code != 0 {
            return Err(self.failure("read the note from Git", &blob));
        }
        if blob
            .stdout
            .starts_with(b"version https://git-lfs.github.com/spec/")
        {
            return Err(AppError::UnsupportedFile(
                "Git stores this file with Git LFS, so Denote cannot restore it".to_string(),
            ));
        }
        Ok(Some(GitNoteVersion {
            bytes: blob.stdout,
            commit,
            committed_at,
            branch,
        }))
    }

    /// Asks the remote for its default branch and downloads that commit. The
    /// empty refmap keeps every remote-tracking ref where it was.
    fn fetch_default_branch(&self, policy: &GitSettingsPolicy) -> AppResult<(String, String)> {
        read_remote_urls(&self.execution, REMOTE, RemoteDirection::Fetch, self.token)?;
        let request = PluginGitRequest::Fetch {
            scope: PluginGitScope::Vault,
            remote: REMOTE.to_string(),
            prune: false,
            auth_mode: PluginGitAuthMode::System,
        };
        let settings = read_request_git_settings(
            self.execution.executable,
            Some(self.execution.repository_root),
            &request,
            policy,
        )?;
        let credentials = system_credential_arguments(&settings)?;
        let remote = |arguments: &[&str]| {
            let mut full = credentials.clone();
            full.extend(arguments.iter().map(|value| value.to_string()));
            self.run_owned(&full)
        };
        let listed = remote(&["ls-remote", "--symref", REMOTE, "HEAD"])?;
        if listed.exit_code != 0 {
            return Err(self.failure("reach the remote", &listed));
        }
        let (branch, commit) = parse_remote_head(&String::from_utf8_lossy(&listed.stdout))
            .ok_or_else(|| {
                AppError::Plugin("The remote does not report a default branch".to_string())
            })?;
        validate_branch_name(&branch)?;
        validate_revision(&commit)?;
        let reference = format!("refs/heads/{branch}");
        let fetched = remote(&[
            "fetch",
            "--no-tags",
            "--no-recurse-submodules",
            "--no-auto-gc",
            "--no-write-fetch-head",
            "--refmap=",
            REMOTE,
            &reference,
        ])?;
        if fetched.exit_code != 0 {
            return Err(self.failure("download the default branch", &fetched));
        }
        Ok((commit, branch))
    }
}

/// Reads `ref: refs/heads/<branch>\tHEAD` and `<commit>\tHEAD`.
fn parse_remote_head(output: &str) -> Option<(String, String)> {
    let mut branch = None;
    let mut commit = None;
    for line in output.lines() {
        let Some((value, "HEAD")) = line.split_once('\t') else {
            continue;
        };
        match value.strip_prefix("ref: refs/heads/") {
            Some(name) => branch = Some(name.to_string()),
            None => commit = Some(value.to_string()),
        }
    }
    branch.zip(commit)
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::{
        super::{
            auto_commit_tests::{git, git_output},
            git_tests::{fixture, identify},
        },
        *,
    };

    #[test]
    fn finds_the_last_commit_and_the_newer_default_branch_without_moving_refs() {
        let Some(fixture) = fixture() else {
            return;
        };
        let root = &fixture.vault_root;
        git(root, &["init", "--initial-branch", "main"]);
        identify(root);
        fs::create_dir(root.join("notes")).unwrap();
        fs::write(root.join("notes/alpha.md"), "first synthetic\n").unwrap();
        git(root, &["add", "--", "notes"]);
        git(root, &["commit", "--message", "Add alpha"]);

        let parent = root.parent().unwrap();
        let remote = parent.join("remote.git");
        let remote_path = super::super::transport::git_cli_path_string(&remote);
        git(root, &["clone", "--bare", ".", &remote_path]);
        git(root, &["remote", "add", "origin", &remote_path]);
        git(root, &["fetch", "origin"]);

        // Someone else publishes a newer note and a second one.
        let other = parent.join("other");
        let other_path = super::super::transport::git_cli_path_string(&other);
        git(root, &["clone", &remote_path, &other_path]);
        identify(&other);
        fs::write(other.join("notes/alpha.md"), "second synthetic\n").unwrap();
        fs::write(other.join("notes/beta.md"), "synthetic beta\n").unwrap();
        git(&other, &["add", "--", "notes"]);
        git(&other, &["commit", "--message", "Update alpha"]);
        git(&other, &["push", "origin", "main"]);

        fs::remove_file(root.join("notes/alpha.md")).unwrap();
        let refs = || git_output(root, &["for-each-ref"]);
        let before = (refs(), git_output(root, &["status", "--porcelain"]));
        let find = |path: &str, source| {
            fixture
                .manager
                .find_note_in_git(root, path, source, GitTransportPolicy::AllowLocal)
                .unwrap()
        };

        let local = find("notes/alpha.md", GitRestoreSource::Local).unwrap();
        assert_eq!(local.bytes, b"first synthetic\n");
        assert_eq!(local.branch, None);
        assert!(find("notes/beta.md", GitRestoreSource::Local).is_none());
        let remote = find("notes/beta.md", GitRestoreSource::Remote).unwrap();
        assert_eq!(remote.bytes, b"synthetic beta\n");
        assert_eq!(remote.branch.as_deref(), Some("main"));
        assert_eq!(
            find("notes/alpha.md", GitRestoreSource::Remote)
                .unwrap()
                .bytes,
            b"second synthetic\n"
        );
        assert!(find("notes", GitRestoreSource::Local).is_none());
        assert_eq!(
            before,
            (refs(), git_output(root, &["status", "--porcelain"]))
        );
    }

    #[test]
    fn a_repository_without_commits_has_nothing_to_restore() {
        let Some(fixture) = fixture() else {
            return;
        };
        git(&fixture.vault_root, &["init"]);
        assert!(
            fixture
                .manager
                .find_note_in_git(
                    &fixture.vault_root,
                    "alpha.md",
                    GitRestoreSource::Local,
                    GitTransportPolicy::AllowLocal,
                )
                .unwrap()
                .is_none()
        );
    }

    #[test]
    fn the_nearest_repository_inside_the_vault_is_used() {
        let directory = tempfile::tempdir().unwrap();
        let vault = directory.path().join("vault");
        fs::create_dir_all(vault.join("project/.git")).unwrap();
        fs::create_dir(directory.path().join(".git")).unwrap();
        assert_eq!(
            containing_repository(&vault, "project/gone/alpha.md"),
            Some(vault.join("project"))
        );
        assert_eq!(containing_repository(&vault, "alpha.md"), None);
    }
}
