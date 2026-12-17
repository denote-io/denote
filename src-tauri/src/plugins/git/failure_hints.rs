//! Turns common Git failures into one actionable sentence appended to stderr.

const SETTINGS: &str = "Settings → Plugins → Git vault versioning";

struct Hint {
    markers: &'static [&'static str],
    signing_only: bool,
    message: fn() -> String,
}

const HINTS: &[Hint] = &[
    Hint {
        markers: &[
            "please tell me who you are",
            "empty ident name",
            "unable to auto-detect email address",
        ],
        signing_only: false,
        message: || {
            format!(
                "Fix: set Commit author name and email in {SETTINGS}, or run git config --global user.name \"Your Name\" and git config --global user.email you@example.com."
            )
        },
    },
    Hint {
        markers: &["nothing to commit", "no changes added to commit"],
        signing_only: false,
        message: || "Fix: stage at least one change before committing.".to_string(),
    },
    Hint {
        markers: &["user.signingkey needs to be set"],
        signing_only: false,
        message: || {
            format!(
                "Fix: set Signing key in {SETTINGS} to your SSH public key, for example ~/.ssh/id_ed25519.pub, or run git config --global user.signingKey ~/.ssh/id_ed25519.pub."
            )
        },
    },
    Hint {
        markers: &[
            "couldn't find key in agent",
            "agent refused operation",
            "could not open a connection to your authentication agent",
            "error connecting to agent",
            "the agent has no identities",
        ],
        signing_only: true,
        message: || {
            format!(
                "Fix: the SSH signing key is not in ssh-agent. Run ssh-add ~/.ssh/id_ed25519 (on macOS add --apple-use-keychain), or save its passphrase under Signing credentials in {SETTINGS}."
            )
        },
    },
    Hint {
        markers: &["incorrect passphrase", "bad passphrase"],
        signing_only: true,
        message: || {
            format!(
                "Fix: the signing passphrase was rejected. Replace the saved passphrase under Signing credentials in {SETTINGS}."
            )
        },
    },
    Hint {
        markers: &["no secret key", "secret key not available"],
        signing_only: true,
        message: || {
            format!(
                "Fix: GPG has no secret key for the configured signing key. Run gpg --list-secret-keys --keyid-format=long and set that fingerprint as Signing key in {SETTINGS}."
            )
        },
    },
    Hint {
        markers: &["inappropriate ioctl for device", "pinentry"],
        signing_only: true,
        message: || {
            format!(
                "Fix: GPG could not ask for the passphrase. Install pinentry-mac on macOS or Gpg4win on Windows, or save the passphrase under Signing credentials in {SETTINGS}."
            )
        },
    },
    Hint {
        markers: &["no such file or directory", "not found"],
        signing_only: true,
        message: || {
            format!(
                "Fix: the signing program or key file is missing. Choose Detect signing key under Signing credentials in {SETTINGS} and check the program and key it reports."
            )
        },
    },
    Hint {
        markers: &[
            "[rejected]",
            "non-fast-forward",
            "fetch first",
            "updates were rejected",
        ],
        signing_only: false,
        message: || {
            "Fix: the remote has commits you do not have. Pull, resolve any conflicts, then push again.".to_string()
        },
    },
    Hint {
        markers: &[
            "has no upstream branch",
            "no upstream configured",
            "there is no tracking information",
        ],
        signing_only: false,
        message: || {
            "Fix: this branch has no upstream. Push it once with Set upstream, or run git push -u origin <branch>.".to_string()
        },
    },
    Hint {
        markers: &["gh006", "protected branch"],
        signing_only: false,
        message: || {
            "Fix: the remote protects this branch. Push to a new branch and open a pull request."
                .to_string()
        },
    },
    Hint {
        markers: &[
            "gh001",
            "large files detected",
            "exceeds github's file size limit",
        ],
        signing_only: false,
        message: || {
            "Fix: a committed file exceeds the remote's size limit. Remove it from the commit or track it with Git LFS, then push again.".to_string()
        },
    },
    Hint {
        markers: &["permission denied (publickey)"],
        signing_only: false,
        message: || {
            "Fix: the remote refused your SSH key. Add ~/.ssh/id_ed25519.pub to your account on the Git host, run ssh-add ~/.ssh/id_ed25519, and test with ssh -T git@github.com.".to_string()
        },
    },
    Hint {
        markers: &["host key verification failed"],
        signing_only: false,
        message: || {
            "Fix: the remote's SSH host key is not trusted yet. Run ssh -T git@<host> once in a terminal, verify the fingerprint, and accept it.".to_string()
        },
    },
    Hint {
        markers: &[
            "authentication failed",
            "could not read username",
            "could not read password",
            "invalid username or password",
            "terminal prompts disabled",
        ],
        signing_only: false,
        message: || {
            format!(
                "Fix: Git could not sign in to the remote. Sign in with GitHub in {SETTINGS}, or configure a Git credential helper for this remote."
            )
        },
    },
    Hint {
        markers: &[
            "repository not found",
            "does not appear to be a git repository",
            "no configured push destination",
        ],
        signing_only: false,
        message: || {
            "Fix: the remote is missing or you lack access. Check the URL with git remote -v and your permissions on the Git host.".to_string()
        },
    },
    Hint {
        markers: &[
            "could not resolve host",
            "failed to connect",
            "connection timed out",
            "network is unreachable",
        ],
        signing_only: false,
        message: || {
            "Fix: Denote could not reach the remote. Check your network connection, VPN, or proxy, then retry.".to_string()
        },
    },
];

const SIGNING_MARKERS: &[&str] = &["gpg", "sign", "ssh-keygen", "failed to write commit object"];

/// Returns a fix for the first recognized failure in `stderr`, if any.
pub(crate) fn failure_hint(stderr: &str, signing: bool) -> Option<String> {
    let text = stderr.to_ascii_lowercase();
    let signing_failure = signing && SIGNING_MARKERS.iter().any(|marker| text.contains(marker));
    HINTS
        .iter()
        .find(|hint| {
            (!hint.signing_only || signing_failure)
                && hint.markers.iter().any(|marker| text.contains(marker))
        })
        .map(|hint| (hint.message)())
        .or_else(|| signing_failure.then(|| format!(
            "Signing failed. Check Signing credentials in {SETTINGS}: verify the detected Git format, signing program and key; replace a saved passphrase if necessary. Denote did not retry without a signature."
        )))
}

#[cfg(test)]
mod tests {
    use super::failure_hint;

    #[test]
    fn identity_failures_explain_how_to_set_author() {
        let hint = failure_hint(
            "Author identity unknown\n*** Please tell me who you are.",
            false,
        )
        .expect("hint");
        assert!(hint.contains("Commit author name and email"));
    }

    #[test]
    fn ssh_agent_failures_suggest_ssh_add_only_when_signing() {
        let stderr = "error: Couldn't find key in agent?\nfatal: failed to write commit object";
        assert!(
            failure_hint(stderr, true)
                .expect("hint")
                .contains("ssh-add")
        );
        assert!(failure_hint("Couldn't find key in agent", false).is_none());
    }

    #[test]
    fn unrecognized_signing_failures_keep_the_generic_signing_advice() {
        let hint = failure_hint("error: gpg failed to sign the data", true).expect("hint");
        assert!(hint.starts_with("Signing failed."));
    }

    #[test]
    fn signing_does_not_label_unrelated_commit_failures() {
        assert!(failure_hint("fatal: synthetic hook failure", true).is_none());
        assert!(
            failure_hint("nothing to commit, working tree clean", true)
                .expect("hint")
                .contains("stage at least one change")
        );
    }

    #[test]
    fn push_failures_name_the_next_step() {
        let rejected = " ! [rejected]        main -> main (fetch first)";
        assert!(
            failure_hint(rejected, false)
                .expect("hint")
                .contains("Pull")
        );
        let denied = "git@github.com: Permission denied (publickey).";
        assert!(
            failure_hint(denied, false)
                .expect("hint")
                .contains("ssh-add")
        );
        let auth = "fatal: Authentication failed for 'https://example.invalid/repo.git/'";
        assert!(
            failure_hint(auth, false)
                .expect("hint")
                .contains("credential helper")
        );
        assert!(failure_hint("fatal: synthetic unknown failure", false).is_none());
    }
}
