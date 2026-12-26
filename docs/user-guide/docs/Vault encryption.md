# Vault encryption

Vault encryption is optional. It protects file contents, Denote Trash, and saved
revision contents while leaving filenames and folder structure visible.

## Enable encryption

1. Open **Vault encryption** in the sidebar header.
2. Choose a password with at least 12 characters.
3. Save all ten one-time recovery codes outside the vault.

Files use chunked XChaCha20-Poly1305. The random vault key is wrapped with an
Argon2id password key and independently by each recovery code.

## Lock and recover

Locking, switching vaults, and closing Denote flush pending work and seal the
vault. A recovery code unlocks the vault once and is then removed. Replacing
recovery codes invalidates every unused old code.

A locked vault exposes no PDF page, text layer, or search result. Closing a PDF,
locking or switching the vault, trashing the file, or closing Denote destroys
its local renderer worker and clears decrypted PDF bytes, canvases, text,
search indexes, object URLs, and caches. Unlocking restores the tab through the
ordinary encrypted read boundary.

A locked vault also stops the optional JSON and YAML viewer worker and removes
its host-rendered tree and expansion model. Decrypted source is not sent again
until unlock. Closing the tab, switching vaults, disabling or updating the
plugin, a plugin crash, or closing Denote clears the same derived state without
changing the encrypted file.

Optional text styling, comments, and presentation workers also stop on lock or
vault switch. Their source snapshots, anchors, search excerpts, slide previews,
timers, and handlers are released. Note comments' hidden
`.denote/note-comments.json` participates in encryption and decryption with
ordinary vault files and is never written as a plaintext temporary file. Back
up it and `.denote/encryption.json` together.

The optional AI assistant cannot read a locked vault. For an unlocked encrypted
vault, its chats and search index are stored encrypted, and a remote provider
needs its own approval, because it receives readable text.

## Disable encryption

Denote must decrypt every file and saved revision successfully before it removes
the encryption manifest. Keep `.denote/encryption.json` with encrypted backups
or Git commits; it contains wrapped keys, never the password or plaintext key.

Encryption does not hide paths, sizes, timestamps, or operational metadata, and
cannot erase plaintext from backups or storage snapshots created earlier.

## Git vault versioning

The optional Git plugin commits the ciphertext already stored on disk. Before
status, staging, diffs, commits, or worktree-changing operations, Denote verifies
that the vault is unlocked, encryption is in its stable `encrypted` phase, and
every applicable file passes an encryption sweep. The operation stops if that
check cannot finish.

Keep `.denote/encryption.json` in Git. It contains the wrapped vault key needed
to unlock a clone, but never the password, a recovery code, or the unwrapped
key. Git repository metadata under `.git` remains plaintext and is never
encrypted; this includes paths, refs, commit messages, and repository history.
Automatic commit messages therefore contain no note text or file paths.

Encrypted files are treated as binary by Git. Denote does not show line-level
diffs or write textual conflict markers into ciphertext. Conflict resolution
offers only the complete Base, Ours, or Theirs blob. If a repository already had
plaintext commits before encryption was enabled, those old commits remain
plaintext until you explicitly replace or rewrite that history. Review, archive,
or replace it before publishing when it may contain sensitive content; Denote
never rewrites it automatically.

[Next: Editor display](<Editor display.md>)

#guide #security
