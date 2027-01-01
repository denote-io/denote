# Architecture

Denote is a Tauri v2 desktop application with a React 19 and TypeScript
frontend plus a Rust native core.

Production builds pin one verified Tauri 2.13 runtime family: Tauri 2.13.1,
runtime 2.13.1, runtime-wry 2.14.0, Tao 0.38.0, and Wry 0.58.2. The matching
build/codegen/macro crates stay at 2.8.1 and `tauri-utils` at 2.11.1. The Tauri
2.12 family, including `tauri-utils` 2.10, created an entirely blank Windows
webview and left the native process alive after its last window closed. CI
therefore builds the package-equivalent application, captures
its client area, requires the dark Denote surface rather than a uniform frame
or browser error page, then closes the window and requires the process to exit.
A newer runtime may replace the pin only when that gate passes.
`docs/development.md` records the upstream-check sources and coordinated upgrade
procedure; dependency automation or an agent must follow it before changing any
member of this family.

That family uses the maintained GTK 0.19 / GLib 0.22 bindings and URLPattern
0.6 from the registry. Three source-level compatibility backports remain in
`src-tauri/vendor/`: the Tauri opener, single-instance, and notification
plugins, which replace the unmaintained split D-Bus dependencies on Linux.
Original crate names, versions, licenses, and source provenance remain intact. The
application reaches them only through `[patch.crates-io]`, so dependency
automation cannot edit them; their regression tests run in the separate
`src-tauri/vendor/` test workspace. The source-aware audit also scans the
backports' original registry identities because RustSec skips path packages.
CI rejects unmaintained dependencies and yanked versions. Both audit passes
fetch registry metadata, including the backports' published identities; missing
metadata, failed lookups, or other incomplete-check diagnostics fail the wrapper
even if `cargo-audit` returns zero. `docs/development.md` records each
backport, original archive digest, retirement condition, and validation command.

The Linux opener and single-instance adapters use maintained `zbus` 6 on
Tauri's persistent Tokio runtime. Their synchronous entry points run outside an
already-entered Tokio context, and the single-instance connection stays alive
after setup to receive secondary launches until its name is released at exit.
Linux notifications use `notify-rust`'s maintained libdbus backend on a blocking
worker. Linux regression tests use an isolated session bus and synthetic
notification, file-manager, and single-instance services.

Credential access uses `keyring-core` and explicit platform stores: the same
Keychain Services and Windows Credential Manager implementations, plus the
maintained libdbus Secret Service store on Linux. Store initialization remains
lazy and fallible; no in-memory or plaintext fallback is allowed. Service names,
SHA-256 account identifiers, Secret Service `service`/`username` attributes,
default collections, and credential cleanup journals stay unchanged, so
existing secrets remain discoverable across the backend migration.

The frontend build caps emitted main-thread JavaScript chunks at 500,000 bytes.
Entry-aware chunks preserve lazy dependency boundaries for Markdown editing,
formatted Git diffs, PDF rendering, and individual syntax languages. Each pane
has a loading surface and an error boundary, keeping other tabs and panes
usable while a feature loads or fails. PDF.js's upstream worker remains a
separate lazy worker asset.

Large Shiki grammar literals become byte-equivalent, hashed local JSON assets;
their modules await successful fetch and parsing before exporting the original
frozen grammar objects and imported language dependencies. Build-time AST checks
reject unexpected package formats without evaluating package code. Oniguruma's
optional WebAssembly is also emitted separately. These assets remain offline,
same-origin resources under the existing content security policy.

Vite injects the package version and full `git rev-parse HEAD` SHA as compile-time
constants. The About dialog therefore reports the exact desktop artifact build,
not a later runtime checkout or mutable environment value.

The root theme preference is one of `dark`, `light`, or `system`. An inline
bootstrap reads that origin-local preference before first paint, defaults
missing or invalid state to Dark, and resolves System through
`prefers-color-scheme`. React owns the same preference after startup, listens
for system and storage changes, and updates semantic CSS tokens without
remounting editors. The development application identity does not special-case
theme state; the earlier unexpected light development window came from the
persisted `http://localhost:1420` browser origin, not the Tauri app-data
identity.

## Support and application updates

`src-tauri/src/updater.rs` owns runtime platform metadata and the application
update boundary. After the renderer finishes startup vault restoration, it
automatically requests one check per application launch and drives a newer
release through verified download. The prepared update remains in native memory
while the user keeps working. The renderer opens About and waits for an explicit
**Restart to update** action before installation. It can also ask for a manual
retry, receive bounded metadata and progress, and request installation of one
prepared version; it never supplies a download URL, filesystem path, public
key, or update bytes.

Updater configuration is explicit in `src-tauri/updater.json`. Until a durable
public key is committed and `enabled` is true, the native check fails before
network access and About reports an unconfigured stable channel. Denote
Development always rejects self-update so a development bundle cannot replace
itself with production bytes.

When enabled, the Rust wrapper uses Tauri v2's mandatory Minisign verification,
default greater-version comparison, bounded timeouts, and a GitHub-only redirect
policy. It validates the selected URL against the exact Denote repository path
(`mbianchidev/denote` or, after the organization transfer, `denote-io/denote`),
release version, package type, architecture, and `release-assets.json` contract.
One verified update may be retained in memory. Starting a different download or
discarding a failed flow removes it.

The renderer passes only a `stable` or `beta` channel, stored in local
preferences and defaulting to stable. Stable reads the fixed
`releases/latest/download/latest.json` endpoint, which GitHub resolves only to
full releases. Beta lists the 10 newest releases from the same official
repository through `api.github.com`, with a 16 MiB response limit and redirects
confined to that host. It selects the highest semantic version among
non-draft releases that publish `latest.json`, including prereleases and
stable releases, and falls back to the stable endpoint when none qualify. The
listing only chooses which tagged manifest to read: that endpoint must be an
exact official `releases/download/v<version>/latest.json` path, and the manifest
signature, greater-version comparison, artifact URL, and release contract are
verified exactly as for stable. Leaving beta never selects an older release.

When the user chooses restart, the renderer drains uploads, preferences,
tab-session writes, and note saves through the workspace-operation barrier,
then seals an unlocked encrypted vault. A save failure keeps the prepared
update ready for another restart attempt. Windows uses the matching passive
NSIS/MSI updater; AppImage uses Tauri's replacement and rollback path; supported
DEB/RPM packages use the matching system package flow. macOS derives
`Denote.app` only from the running executable, copies the current bundle into
private recovery storage, and removes `com.apple.quarantine` only inside the
exact verified replacement before relaunch. On APFS the updater plugin exchanges
the installed and new bundles in one step, so `Denote.app` always exists at its
path and the Dock keeps its icon. A finalization failure restores the
recovery copy. Denote deletes that copy before relaunching and removes any left
by an earlier update at startup. No update accepts a caller path, arbitrary host, checksum-only
integrity, or downgrade. The updater plugin excludes Tauri v1 compressed Windows
and Linux bundles, so those platforms install only the raw signed artifacts
named by the release contract.

`release-assets.json` is the shared desktop download and updater naming
contract. The public website in
[denote-io/denote.synctune.it](https://github.com/denote-io/denote.synctune.it) reads it from
`main` to resolve platform downloads. Release scripts stage architecture-qualified updater assets, require
their `.sig` files, include them in checksums/attestations, and generate complete
static `latest.json` metadata only when updater provisioning is enabled.
`tauri.release.conf.json` supplies the same Base64 public-key value to Tauri's
artifact signer, and current-source validation rejects a missing or mismatched
copy. The release workflow also derives an ephemeral config copy from the tagged
updater policy using its own reviewed workflow-tool revision. This lets a
workflow-only repair retry an immutable release tag without changing the
source commit or updater trust key.
Platform code signing remains separate. macOS release builds never use
`--no-sign`: a workflow-revision helper preserves configured Apple signing
identities/certificates and otherwise selects `-` for a complete ad-hoc
signature. Tauri signs the assembled main app after copying resources and the
independently signed speech helper, before creating disk images, updater
archives, Minisign signatures, checksums, and attestations. Packaging verifies
both apps' complete signatures, distinct entitlements, hardened runtime, and
target architecture from the mounted disk image and extracted updater archive.
Tool archives remain external and unchanged. Ad-hoc signatures do not establish
Developer ID trust or notarization. Other platforms retain `--no-sign` when
updater provisioning is disabled; the workflow provisions no Apple Developer ID
or Windows Authenticode credentials.

Bug reporting collects only recent user-visible error categories and sanitized
summaries in a small in-memory ring. URL construction strips absolute and relative paths, file names, link targets, every entry name
of the open vault, usernames, remote URLs, credentials, token-shaped values, and excess text before opening
the canonical GitHub bug template through the ordinary external-domain policy.
The browser is the review/edit surface; Denote never submits an issue.

## Data boundaries

Remote image consent is a separate, off-by-default host preference, not an
external-link domain grant or a plugin permission. One React context governs
ordinary Markdown images, supported HTML, read views and presentations.
Preview resolution substitutes an explicitly labelled local placeholder before
any remote URL reaches an image element while consent is absent; local vault
images continue through native bounded reads. Revocation updates existing
renderers without rewriting Markdown. Only the boolean is persisted, and a
failed read/save keeps this session blocked with a visible error. Browser
referrers are disabled for approved image requests. This preference does not
sandbox explicitly approved native tools or disable their own networking.

### Optional app lock

`src-tauri/src/app_lock.rs` owns device-local app-lock configuration and native
authorization. Its private SQLite `settings.app_lock` record contains a version,
an optional random-salted Argon2id verifier, a device-authentication flag, and
an optional bounded inactivity interval. It never stores a password, vault key,
biometric sample, or synced passkey. The verifier reuses the existing 19 MiB,
two-iteration Argon2id implementation and constant-time comparison. Inputs and
configuration size are bounded; unknown fields, invalid versions, unreadable
configuration, and unsupported bounds fail closed rather than disabling lock.
Authentication is single-flight, failed passwords have a bounded monotonic
cooldown, and a lock-generation change invalidates outstanding native prompts.

The platform adapter creates a fresh macOS LocalAuthentication context with
biometric-only policy, no reuse window, and explicit invalidation. Windows uses
the desktop `IUserConsentVerifierInterop` API tied to the main Denote HWND,
with balanced WinRT apartment initialization and bounded completion/cancellation.
Only the native verified result authorizes unlock. Prompts name their actual
unlock or settings-change purpose. Native availability does not authorize
anything; unsupported or cancelled authentication never falls back to success.
Linux has no native adapter and retains the app-password path.

The main invoke handler and every installed Tauri plugin have separate native
guards because Tauri routes their IPC independently. Locked access permits only
lock status, authentication, exit, and named resource-cleanup commands that
return no workspace data. AppState rechecks the lock after acquiring vault
access, so queued reads and writes cannot resume into a locked app. The dispatch
guard uses nonblocking atomic state; password hashing cannot stall the UI thread.
The explicit `tauri-runtime` dependency supplies the plugin initialization-script
type at the existing exact 2.11.3 pin; no runtime-family version changes.

`AppLockBoundary` does not mount the workspace, restore vaults, or start plugin
workers before native authorization. Manual and idle locks use the existing
workspace-operation barrier, require successful session persistence, and drain
plugin shutdown before native sealing, sensitive-session revocation, owned
clipboard-file cleanup, and key removal. Workspace unmount withdraws editors,
PDF bytes, search workers, recordings, derived models, and plugin views.
Native lock failures remain on an error surface until an explicit state check;
pre-lock save failures preserve the current workspace. The outer boundary owns
exit handling while no workspace is mounted, preventing an orphaned process.

App lock is an application-access boundary, not vault encryption or a defense
against the same OS account changing its files, process inspection, compromised
devices, clipboard history, or already exported plaintext. An app unlock restores
the ordinary workspace path; encrypted vaults still require their own password
or recovery code.

The selected vault is the content boundary. Every regular file up to 25 MB can
be opened. Markdown (`.md`, `.markdown`) gets the rich/source editor, `.mdx`
uses non-executing JSX-highlighted source editing, other valid UTF-8 files use
the plain editor, and invalid UTF-8 uses a byte-preserving Base64
representation. Images keep their visual preview and offer a raw-edit toggle.
Case-insensitive `.pdf` paths use a separate read-only core route.

The native `read_pdf` command resolves the file through the active canonical
vault and encryption key, enforces the existing 25 MB file limit, records the
ordinary open statistic, hashes the exact plaintext bytes, and returns those
bytes as Base64 without UTF-8 or line-ending normalization. `read_note` and
`save_note` reject PDF paths, so an accidental editor route cannot read a
normalized representation or write one back. Search and editable-document
scans skip PDFs before reading their contents; PDF text search belongs to the
bounded in-document reader, and vault-wide replace cannot target a PDF.

The renderer pins `pdfjs-dist` 6.5.438 exactly. This reviewed release avoids
the arbitrary-JavaScript-execution advisory affecting 5.6.83 through 5.7.x and
supports Denote's Node.js build toolchain. The Apache-2.0 package is
imported directly rather than through a React wrapper.

`scripts/pdfjs-assets.mjs` copies only regular files from the installed PDF.js
CMaps, standard fonts, ICC profile, and image-decoder WebAssembly directories
into ignored `public/pdfjs-assets/` staging. It rejects links, unknown file
types, a changed upstream license, or more than 8 MB of runtime assets. Vite
emits the PDF worker as a same-origin module worker and copies that staging into
the application bundle. QuickJS evaluation assets are deliberately excluded.
The content security policy permits same-origin fetches for those bundled files
and WebAssembly compilation for the pinned image decoders while continuing to
deny external connections and string evaluation.

`PdfReader` uses PDF.js's `PDFViewer` rendering queue and text layer. Each
visible PDF pane owns one loading task and worker; at most four panes can be
visible. Inactive tabs retain only the original bounded byte array and view
state. PDFViewer lazily materializes page content near the viewport and is
configured for a 16-megapixel canvas ceiling, a 16,384-pixel dimension ceiling,
partial detail canvases, no right-click image extraction, and no pinch-driven
state. Documents above 5,000 pages are refused as unsupported. Search uses
PDF.js's cancellable find controller only for documents up to 500 pages.

The document is loaded from a `Uint8Array`, never a URL. `docBaseUrl` is absent,
external links are disabled, automatic URL linking is disabled, annotations
and forms are not rendered, no scripting manager is created, XFA is disabled,
and JavaScript evaluation is disabled. Embedded attachments have no extraction
surface. CMaps, fonts, color profiles, image decoders, and worker code resolve
only against the current Tauri or localhost development origin.

PDF passwords flow only through PDF.js's active password callback. The in-pane
prompt clears its native field before retry, retains no password in React state,
and never persists, logs, or transmits it. Cancel destroys the loading task.
Unsupported versions are rejected from the bounded header scan before worker
startup; PDF.js exceptions distinguish corrupted and password failures, while
page rendering and search errors stay scoped to the reader.

Every PDF component copies the tab bytes for transfer to its worker. Unmount
destroys the PDFViewer document, find controller, loading task, worker, canvases,
text layers, fonts, renderer caches, and library-created object URLs, then
zeroes any non-detached transfer copy. The tab-owned byte array is zeroed before
tab close, clean-tab replacement, history navigation replacement, trash,
cross-type rename, vault lock/switch, and application teardown. Reload replaces
and zeroes the previous array. Locking an encrypted vault clears the pane state
before the unlock surface is shown, so no decrypted PDF DOM or search state
survives the native seal.

Consistent LF, CRLF, and CR files are normalized in the editor and restored to
their original line-ending style when saved. Mixed line endings use Base64 so
no newline information is discarded.

At startup, Rust atomically seeds an embedded **Denote Welcome** folder beside
the application-data database if that folder does not exist. The complete
directory is written to a random staging path and renamed into place, so a crash
cannot expose a partial guide. Existing files are never merged or overwritten.
The vault is registered as the built-in default, used when no valid last vault
exists, and new copies contain `.denote.md` plus the link-compatible
`Welcome.md`. Existing copies without `.denote.md` continue opening
`Welcome.md`.
The canonical seed content lives under `docs/user-guide/` and is embedded by
`src-tauri/src/default_vault.rs`.

A versioned marker under `.denote/fixtures` adds the multilingual `test` folder
once to older unencrypted Welcome vaults. Existing `test` entries are preserved,
symlinks are never traversed, and encrypted vaults defer the addition until the
encryption manifest is removed.

A separate `examples-v1` marker adds only missing canonical `examples/` and
`code/` files to older Welcome vaults. Existing paths and user-added files are
never replaced or removed. Locked encrypted vaults defer this addition; after a
password or recovery-code unlock, the native host confirms the active vault is
the registered default and writes every missing file plus the marker directly
as authenticated ciphertext. Symlinked/reparse-point folders, files, or markers
are refused without following them.

The independent `plugins-v1` marker applies those rules to the original
`plugins/Kanban board.kanban.md` only. `plugins-v2` adds a fixed inventory of
new `plugins/` examples: a local index, daily/dated notes, emoji practice, a
manual Git exercise, JSON/YAML data, a Mermaid flow, three linked graph notes,
and advanced tasks. The developer-only Reference plugin has no user exercise.
Fresh Welcome vaults record both markers. Older vaults apply only pending
versions, so a completed `plugins-v1` never recreates a deleted Kanban sample.
Neither version broadens `examples-v1`, modifies existing files or marker
bytes, enables a plugin, or creates a Git repository. Both password and
recovery-code unlock paths use the same registered-default-vault guard and
write missing samples and their new marker as authenticated ciphertext.

The native folder picker establishes the active vault inside Rust. Later IPC
commands do not accept arbitrary vault roots. The Rust core canonicalizes every
path, rejects parent traversal and symlink/reparse-point escapes, hides Denote's
internal `.denote` folder, and limits document and image sizes before reading
them into memory. Windows keeps verbatim canonical paths internally for identity
and containment checks, but UI presentation, copied absolute paths, executable
status, and renderer error formatting remove the `\\?\` prefix and convert
verbatim UNC paths back to ordinary `\\server\share` form.
When the desktop window regains focus, the renderer requests a fresh active-vault
snapshot and search index so files created, renamed, moved, removed, or edited by
another application are reconciled before the next action. Clean open tabs
reload from disk and clean background tabs whose paths disappeared close;
unsaved tabs are preserved without being overwritten or closed. `vault_watcher`
also watches the canonical vault root with the `notify` crate. It ignores
`.git`, `.denote`, and Denote's temporary files, groups events for 300 ms (at
most 2 s), and emits `denote://vault-changed` with up to 256 vault-relative
paths, or a rescan request when more changed. An event is only a hint: the
renderer waits for pending saves, asks `inspect_vault_paths` for hashes, and
ignores files that match an open tab, so Denote's own saves cause no reload. A
path reported missing is checked again after 400 ms, because other editors may
replace a file in two steps. If watching fails, focus refresh still applies. A file that disappears between
the focus refresh and an open request triggers one more guarded refresh and
reports the stale path instead of the raw operating-system read error.
Project-configuration IPC carries the originating snapshot's vault path only as
an identity guard. Rust compares that value to the current active vault and
rejects stale queued requests before using the active vault as the operation
root. Project/workspace mutations hold the workspace write guard; read-only
`.gitignore` status refreshes hold the shared read guard so they may run
concurrently without racing a vault switch or mutation.
Workspace snapshots also carry the vault-relative paths currently matched by
`.gitignore` rules within each file's closest explicit or implicit project.
Generation- and vault-guarded frontend status refreshes run through one ordered
queue: complete root scopes replace the full set and complete narrow scopes merge
in invocation order. Workspace snapshots preserve a queued result only when a
complete status update applied while the snapshot was in flight; failed or
incomplete requests do not suppress the snapshot's full set. This status is
presentation metadata only: ignored files stay in the tree, cache, search index,
project model, and open tabs.

Explicit project roots and workspace roots are independent operational path
metadata in the application-data SQLite database, never files or markers inside
vault/project content. Each root has a stable opaque ID and validated
vault-relative folder path; one folder may hold both roles.

A workspace discovers each safe, real direct child directory as an implicit
project with its own stable opaque ID. Descendants resolve to that child, while
files directly in the workspace container receive no implicit project. Refresh
discovers new direct children. Explicit nested roots still win through
closest-root resolution, and marking an implicit child as a project promotes the
same identity rather than replacing it.
Filesystem discovery is optional: an unavailable workspace or child is logged
and skipped without blocking cached or full vault snapshots. Each complete
reconciliation lists workspaces, materializes implicit roots, and associates
them in one SQLite immediate transaction, serializing concurrent workspace
removal and rolling back all partial metadata on error. Snapshot reconciliation
errors are logged and the last committed project configuration remains usable;
explicit mark and refresh commands return the error. Marking a workspace also
includes its new workspace row and root-suggestion dismissal in that transaction.

Denote-managed rename and move operations rekey explicit roots, workspaces, and
implicit children without changing their IDs. Unmarking a workspace deletes
only implicit-only children; promoted explicit children remain. Missing roots
and children stay recorded but unavailable. Trash clears affected project and
workspace metadata. If a trashed child is restored beneath a still-marked
workspace, refresh discovers it as a new implicit project.

The root Git suggestion is derived only when the canonical vault safely contains
a `.git` regular file or directory and the root is neither an explicit project
nor a workspace. Acceptance creates an explicit root project. Dismissal and
manual root project/workspace marking persist a per-vault dismissal; no
filesystem marker is written and no root is marked automatically. IDs, paths,
and dismissal state are outside vault content encryption, like other operational
path metadata.

## Plugin boundary

Plugin implementations live in their own repositories, `denote-io/denote-<name>`
for plugin ID `denote.<name>`, separate from the editor and from every other
plugin. Each repository owns its implementation, manifest, guide, tests,
releases, and release history. This repository keeps only the shared discovery
metadata in `plugins/catalog.json` and `plugins/bundles.json`. Guides are not part
of it: `PluginManager` reads an installed plugin's guide from its package without
starting the plugin, and the renderer shows it as restricted Markdown. The public,
versioned contract lives in the
[plugin SDK](https://github.com/denote-io/denote-plugin-sdk). `src/plugins/usePlugins.ts` is the
renderer-side orchestrator that drives the lifecycle against that contract;
`src/plugins/workerRuntime.ts` (`PluginWorkerRuntime`) and
`src/plugins/pluginWorker.ts` provide the typed, isolated runtime each enabled
plugin executes in. The native `PluginManager` is the installer, state, and
security boundary: it downloads, verifies, installs, persists state, and
recovers transactions. Denote's `check:plugins` rejects editor imports of plugin
implementation packages; each plugin repository's `denote-plugin check` rejects
plugin imports of editor/Tauri internals and direct plugin-to-plugin
dependencies.

Startup safe mode is an immutable native manager policy captured from
`--safe-mode`, not a URL or downloaded-plugin setting. The renderer reads it
before restoring workers. Obsolete startup-policy and catalog responses cannot
recover transactions, replace current state, or report into a newer controller.
Native authorization also refuses entrypoint reads,
installation, updates, executable probes and privileged runtime calls. Explicit
recovery keeps approved namespace metadata and non-executing clock samples
available for timer-stop journals, without permitting vault content or external
execution. Safe mode retains persisted enablement rather than disabling every
package as a side effect of launch.

The plugin catalog accepts metadata, not executable modules. Catalog display is
therefore safe before enablement and cannot run plugin code. Each catalog URL is
the plugin's own release asset,
`https://github.com/denote-io/denote-<name>/releases/download/v<version>/<plugin-id>-<version>.tgz`,
with an independently pinned byte count, SHA-256 digest, and source commit. The
native validator also accepts the earlier `mbianchidev/denote` release and
commit-addressed raw URLs so previously installed plugins keep validating.
Update detection keys on the artifact digest and permissions, not the URL. The
downloader follows only bounded HTTPS redirects across approved GitHub asset
hosts. Installers contain the catalog but no plugin archive.

Plugin archives are never tracked in Git. Plugin repositories build them
reproducibly and publish them as immutable release assets; each repository's
`releases.json` keeps the history of versions published from
`mbianchidev/denote`. `npm run update:plugin` adopts a published release by
reading the archive's own manifest and guide and recording its URL, size,
SHA-256 digest, and release tag commit. `provenance.sourceCommit` is the
`mbianchidev/denote` commit that built the versions current when plugins moved
to their own repositories, and the plugin repository's release tag commit for
later versions. `npm run fetch:plugins` verifies every catalog archive and
writes only ignored `.plugin-artifacts/` staging output for tests. Denote
releases verify the published downloads but neither rehost plugin archives nor
rewrite catalog URLs.

Debug builds have a separate local-development adapter, compiled out of release
builds. It is available only when Tauri runs with the
`dev.mbianchi.denote.development` identifier. The native file picker reads one
regular bounded `.tgz` into memory, derives an explicitly untrusted development
entry, and overlays it on the embedded catalog for that process only. It never
adds `file:` or localhost support to the production downloader. The archive
still passes common manifest, category, permission, settings, path, extraction,
entrypoint, and worker checks before enablement. A local package must be
disabled before replacement, and stale development enablement is removed at
startup instead of being restored under production metadata.

Vault, app-link, development archive, custom-executable, and clone-destination
pickers share an asynchronous native selection adapter. On macOS, panel
construction is deferred onto the main dispatch queue rather than nesting
AppKit's file-service initialization inside tao's run-loop observer. After the
main window finishes loading, the host prepares and retains one invisible
`NSOpenPanel` on that queue. File and folder requests reuse this panel rather than
repeating AppKit's file-service handshake. Each request resets the file/folder
mode, extension filter, title, and starting directory, and one callback-owned
lease prevents another picker from reconfiguring it before selection completes.
Preparation runs once per process and never presents a dialog, selects a path,
or accesses vault content. Presentation failures remain errors, distinct from
cancellation. Other platforms retain Tauri's callback dialogs.
Selection cancellation returns without loading or changing a package. Archive
inspection, executable validation, tool-status inspection, and settings writes
that can probe custom executables run on the blocking pool. In particular,
opening the archive picker never waits for the Git/gh status checks started by
Settings. Version probes use process groups, a five-second deadline, and 64 KiB
output limits on both streams. Private temporary output files avoid waiting for
descendants that retain pipe handles; timeout and oversized output are explicit
failures. The frontend shares one in-flight archive request and exposes loading
state until selection, verification, and catalog refresh finish.

The development Tauri configuration uses separate application data, cache, and
manager-lock locations. The keychain service is derived from the runtime
application identity while preserving the existing production service name, so
even a differently named debug/preview build cannot corrupt production
credential tracking. Local archives live only in ignored `.plugin-dev/` output
and are never Tauri resources or installer inputs.
An enable operation must pass compatibility checks, native download, checksum
verification, atomic installation, isolated runtime loading, exact manifest
matching, capability construction, and activation before enabled state is
committed. A failed enable operation disposes registrations, unloads the
runtime, and removes package code.

Disablement runs even after plugin failures: deactivation and every registered
disposable are attempted, then the runtime is terminated and its downloaded
package, per-plugin download cache, staging content, and atomic-removal backups
are deleted. Plugin settings and generated data use an app-data namespace
separate from the vault. Secure-storage capability is backed by an OS keychain
namespace derived by the host from the plugin ID; plugins cannot select or list
other namespaces. User-authored vault content is never removed with a plugin.

Plugin activation contexts expose capability-specific services instead of a
vault path, application state, Tauri invocation, or encryption keys. A plugin
cannot receive a capability absent from its signed manifest. Enabling alone must
not invoke any workspace mutation. Plugin API version 1 intentionally exposes
command registration, static sidebar views, note events, plugin-scoped
state/settings, optional secure storage, status items, literal source-editor
decorations, typed source-control view models, typed automatic local commit
schedules, bounded Kanban board models and open-tab edits, bounded note-graph
indexes and queries, and explicit user-action services.
Source-control providers contribute host-rendered repository, resource, branch,
remote, history, diff, conflict, operation, and recovery data; they cannot render
HTML or execute Git directly. A provider describes an advanced operation as a
typed plan — the operation, its source, the branch it changes, its risk, and the
bounded paths it expects to touch — and an operation in progress as the typed
operation plus which of continue, skip, and abort are valid for it, so the host
renders controls and confirmations from typed values rather than from provider
wording. A conflict is described as the three recorded sides, each with whether
the index holds it and its exact UTF-8 text when the provider may show one, plus
the chunk model, the editable result, and whether that result is unsaved. Their history is a bounded page with its own index, size,
and whether an adjacent page exists, and their diff content names the comparison
it came from, so the host offers a hunk action only for the working tree and the
index and never for commit history. Opening a file is host-owned: a provider
names a repository-relative path, and the host resolves it inside the open vault
and uses its ordinary file-open flow, so no absolute path is built, shown, or
returned to a plugin.

The separate `automatic-local-commit` permission exposes exactly one activation
capability: registering a typed schedule with an ID, a bounded interval in whole
minutes above zero, a commit message, validated repository-relative include and
exclude path prefixes, an optional commit identity, and an optional request to
push the new commit. That request is accepted only while the plugin also holds
the separate `automatic-git-push` permission. Registration returns a handle that
replaces or removes the schedule, and the runtime applies every register,
update, and unregister transactionally, discarding staged schedules when
activation fails and clearing them when the plugin stops, crashes, or is
disabled. No vault path, project ID, or Git capability is exposed to plugin code
through it, and the schedule itself runs no Git command.

The host owns the timers. One timer exists per plugin, schedule, and current
vault and project; none exists while no workspace is open or while an encrypted
vault is locked or mid-maintenance. Nothing runs when a timer is created: the
first run is one whole interval later. A tick is skipped when the workspace lock
is held, when the app is closing, or when another automatic run is still active,
and timers are cleared and recreated on a schedule update, a vault or project
switch, an unlock, a plugin removal or disablement, shutdown, and unmount. A
run drains uploads and preference writes and flushes every tab through the same
workspace operation used by explicit mutations, then calls one dedicated native
command, refreshes and reindexes after a commit, and always releases the lock.
It never creates a plugin user-action lease and never dispatches a provider
action.

That native command requires both the `git` and `automatic-local-commit`
approved permissions, plus `automatic-git-push` before it accepts a push request.
It revalidates workspace and project identity and reuses the host-owned Git
executable with the same hardening and encryption preflight as the typed
transport. It refuses to act when there is no repository or HEAD, when a merge,
rebase, cherry-pick, revert, sequencer, or conflict is in progress, when anything
is already staged, when the vault is locked or its encryption sweep fails, and
when no change matches the configured prefixes. Eligible paths come from NUL-safe
Git output for changed or deleted tracked files, the new paths of moved files,
and, only when the user opted in through a host-owned option, other untracked
files that are not ignored. Moves come from Git's rename detection on a scratch
copy of the index. Paths are filtered by normalized prefixes where excludes win,
and are staged by name. New hidden files and system files are left for an
explicit commit unless they are an exact move. Before staging it snapshots the
index bytes and metadata, or its safe absence, revalidates HEAD immediately before committing, and
restores that snapshot exactly whenever staging, the commit, or cancellation
stops the run. Restoring is conditional on ownership: every index state the run
produces, the snapshot itself and then each staging batch that lands, is
fingerprinted by SHA-256 digest, size, filesystem identity, and timestamp, read
through one handle that refuses to follow a link and is bounded by the snapshot
ceiling. Rollback rereads the index and writes only while it still matches that
fingerprint, so an index another Git process committed, staged, or replaced in
the meantime is left exactly as that process wrote it and the run reports a
skipped or failed outcome saying the concurrent Git activity was preserved.
Ownership moving with each staging batch is what keeps a failed or cancelled run
from leaving its own partial staging behind.

When push is enabled and the commit lands, the same native operation reads the
current branch's configured upstream and performs one fixed ordinary push with
the selected authentication mode. It never creates an upstream, guesses a
remote, force-pushes, fetches, pulls, checks out, merges, rebases, or starts a
sequencer operation. A detached HEAD or missing upstream keeps the commit local
and reports a skipped push. Authentication and push failures report that the
commit already exists and never roll it back. The result keeps the typed
`committed`, `unchanged`, or `skipped` commit status and adds a typed pushed,
skipped, or failed push outcome where applicable; generated messages never
contain note content or paths. Standing runs register in the same Git operation
registry as typed requests, so plugin disablement and application shutdown
cancel them.
Each provider is addressed by its `(pluginId, providerId)` pair. The activity
rail and vault sidebar render only the typed model with native host controls;
standardized user actions are returned to the owning provider through a
workspace-scoped action lease. A provider that reports an `activeOperationId`
while it is busy also gets a host-rendered cancel control, which returns that
exact ID to the provider as a `cancel-operation` action rather than cancelling
anything itself. That one action bypasses the worker's serialized host-message
queue, so it reaches the provider while the operation it names is still
running; every other action stays serialized. A project-context change is
likewise observed during an in-flight action, so a provider can discard a model
update that belongs to the workspace the user just left. Provider updates
replace the displayed model
live, while unregistering or disabling the provider clears its selection and
returns the sidebar to Files.
The host does not run the provider's initial refresh during vault activation.
It waits until the user opens that source-control view, keeping Git status work
off the vault scan, tab restore, and search-index critical path.

Source-control actions that can mutate the vault take the workspace lock, which
flushes every open note and the tab session before the provider runs, and
refresh the workspace snapshot and search index afterwards. A smaller set —
checkout, create-and-checkout, the two answers that resolve a pending branch
switch, pull, merge, rebase, cherry-pick, revert, and continue, skip, or abort —
can also replace what is on disk, so those additionally reload every open tab
from the refreshed vault. The reconciliation keeps pane layout, tab order,
groups, and each tab's language and view choices, replaces only the bytes,
closes and names the tabs whose paths the refreshed tree no longer has, keeps
tabs that hold a draft, and gives a tab whose content really changed a new editor revision so an editor
history built on the previous branch cannot write those bytes back. Ignored
status is re-read in the same pass.

Restoring one missing or unreadable note from Git is host code in
`plugins/git/restore.rs` and does not need the Git plugin to be enabled. It uses
the closest repository inside the vault and the same hardened transport. The
local lookup reads the blob from `HEAD`. The remote lookup runs only after the
user asks for it: `ls-remote --symref` names the default branch, and a fetch
with an empty refmap downloads that commit without changing any ref or
`FETCH_HEAD`. The result is a preview; `recreate_note` writes it, never replaces
a readable file, and moves an unreadable one to a copy first.

Workspace text reads return
a content version that writes must present unchanged, reusing the canonical
vault boundary and conflict hashes;
network requests require HTTPS and declared hosts; clipboard, notifications, and
processes require separate permissions; processes use platform-qualified exact
absolute executable allowlists, cross-platform process groups, bounded output,
and a timeout.

### Git transport

The approved `git` permission adds one privileged, action-lease-scoped service,
`git.run`, routed from the plugin worker through `hostOperations` and
`src/lib/api` to the native `plugin_git_request` command. Only the
source-control action lease is extended to a bounded ten minutes so it can span
one native Git operation; ordinary commands keep the 30 second lease.

`PluginGitRequest` is a typed discriminated union. Each operation carries exact
structured fields, and `src-tauri/src/plugins/git/transport.rs` maps it to a fixed
argument template. Plugins never supply argument arrays, option flags, or shell
input, and option-like values, control characters, path traversal, absolute or
`.git` paths, pathspec magic, revision syntax in branch names, unsupported URL
schemes, and embedded passwords are all rejected before a process starts.
The trusted transport, automatic commits, clone, GitHub authentication, askpass,
and executable resolution share the native `src-tauri/src/plugins/git/`
namespace. They remain host-owned permission and filesystem boundaries, not
code shipped in the downloadable `denote.git` package.
`restore-from-upstream` maps to one fixed `git restore --source=@{upstream}
--staged --worktree -- <paths>` template. The plugin supplies only bounded
repository-relative tracked paths. The host confirmation names the selected
repository and warns that local tracked changes are replaced; untracked paths
are never included or removed. `discover` and `operation-state` are answered from the filesystem without
running Git at all.

A commit request may carry an optional `authorName` and `authorEmail`. Each is
validated as a bounded, non-empty, control-free value that carries no angle
bracket, so it cannot split Git's `name <email>` identity, and is then applied
as `-c user.name=` and `-c user.email=` immediately before the `commit`
subcommand. Command-line configuration outranks every configuration file, so a
repository cannot replace the identity a user configured, and a request that
omits both leaves the repository-local identity untouched.

Git push porcelain status distinguishes missing remote commits from
authentication, network and remote-policy failures. Recoverable rejections
carry exact remote/branch targets and the saved merge/rebase/fast-forward
preference as typed recovery data. The host's one-pull override stays separate
from persisted settings and confirms rebase risk. Pull flags override local
repository defaults, and a failed pull refreshes conflicts and sequencer state
before publishing its outcome. Successful local commits remain distinct from
failed pushes; no remote recovery or force push starts automatically.

Conflict resolution is gated on the index. Before either a stage or a content
resolution touches the worktree, the transport requires that exact path to have
unmerged index entries, so an ordinary tracked file, an untracked file, or a
folder that merely contains a conflict can never be overwritten. A plan that writes a resolution and then stops before staging it
puts the original file back. `list-conflicts` reports those entries directly,
running `ls-files --unmerged -z`, so a surface reads exact repository-relative
paths and the stages the index actually holds rather than inferring either.

The repository's own state also decides which advanced operations may run. Before
planning, the transport reads the same filesystem markers `operation-state`
reports and refuses a merge, rebase, cherry-pick, or revert while any of them is
already in progress, and refuses a continue, skip, or abort that names an
operation the repository is not running. A rebase is recognised ahead of the
merge head it records for the commit it is replaying, and a cherry-pick or revert
of several commits stays resumable between commits: the command it is replaying
is read from the first instruction of the sequencer's own bounded to-do list, so
a paused sequence is never resumed as the other command, and a list the host
cannot read names nothing rather than a guess. Cancellation keeps the same guarantee as every other mutating
command: a step that reached its process boundary reports its real result, so the
index and the worktree are never left disagreeing, and nothing resumes on its
own.

Hunk staging is structural, not textual. `stage-hunk` and `unstage-hunk` carry
one validated path and one hunk described as four line numbers and an ordered
list of typed lines. The host writes every structural byte of the patch itself —
both file headers, the hunk header, each line prefix, and every newline — so a
request cannot introduce a second file, a second hunk, a rename, a mode change,
or binary content. Line text may end with the single carriage return of a CRLF
ending, which is preserved so a real CRLF diff still applies. Line text that
carries a line terminator, a second or misplaced carriage return, or any other
control character, a header that disagrees with its lines, a hunk that changes nothing,
a missing-newline marker away from the end of its side, and anything beyond the
line, count, and patch-size bounds are all refused before a process starts. The
patch is fed to `apply --cached --no-unsafe-paths --whitespace=nowarn -p1
[--reverse] -` on standard input, from a dedicated writer thread so a payload
larger than the pipe buffer cannot deadlock the child. `--cached` restricts the
change to the index, and Git applies a patch whole or not at all, so a refused,
failed, or cancelled hunk leaves the index and the worktree exactly as they
were. Standard input is a closed handle for every other Git invocation.

`GitExecution` carries the host's encryption preflight result, and the
`discover` inspection reports it alongside `initialized`. That is the only way
encryption state reaches a plugin, and it exists so a surface can withhold an
operation an encrypted vault cannot survive instead of failing after the user
presses the control. The host does not rely on it: an encrypted vault refuses a
content conflict resolution, an untracked stash, and both hunk directions
natively, before any Git command starts, whatever a surface offered.

Every request is scoped to either the vault root or a host-issued project
repository identity. The project-context capability exposes a bounded list of
repository IDs, project IDs, and labels for safe `.git` markers, never inactive
filesystem paths. A Git action lease carries the complete set of project IDs
issued for that vault; `git.run` may target one of them and rejects anything else.
The command layer revalidates the workspace scope and resolves the selected
project identity immediately before execution, so a vault switch, removed
repository, or moved project invalidates the lease. `PluginManager` receives
Tauri's resource directory at startup. Git resolves from exactly one typed
Bundled, System, or Custom source; GitHub CLI resolves from Disabled, Bundled,
System, or Custom. There is no fallback between sources. System resolution
checks fixed platform locations rather than `PATH`; Custom requires an
absolute, canonical regular executable and a successful version probe.
Bundled resolution verifies the build-anchored integrity manifest and selected
executable digest before probing it. Requests carry no executable or mode:
both remain host-owned validated settings.

Path-only schema version 1 settings migrate non-destructively. A non-empty
legacy path becomes Custom; an empty legacy path becomes System, preserving the
previous executable choice. Fresh schema version 2 settings default Git to
Bundled and GitHub CLI to Disabled. The host settings surface reports source,
resolved path, version, validation status, setup guidance, and a native picker.
Generic Git operations never resolve `gh`; only GitHub repository browsing and
`github-https` authentication can reach it.

Every invocation disables the pager, editor, interactive terminal prompts, hooks,
fsmonitor, external diff and textconv, recursive submodules, automatic
maintenance, and every protocol except
HTTPS and SSH. Every remaining configuration key that names a command,
including `core.sshCommand`, `core.askpass`, `core.editor`, `core.gitProxy`,
`sequence.editor`, `diff.external`, and the `gpg` programs, is pinned on the
command line, which outranks every configuration file, so repository
configuration can never win. System configuration is disabled with
`GIT_CONFIG_NOSYSTEM`, and global configuration is not merely unset but pointed
at a host-owned empty file kept beside the empty hooks directory, refused unless
it is a regular file and truncated before use. Removing `GIT_CONFIG_GLOBAL`
would only fall back to `$HOME/.gitconfig` or `$XDG_CONFIG_HOME/git/config`,
either of which could reintroduce a filter or a command-bearing key.

The Git plugin can explicitly opt into **Use system Git settings**, which is its
default. The host reads the selected Git's system configuration and then its
user-global configuration, keeps only bounded values for `user.name`,
`user.email`, `user.signingKey`, `commit.gpgSign`, the `gpg.*` program/format
keys, `credential.helper`, `credential.useHttpPath`, `credential.username`, and
the safe `core.autocrlf`, `core.eol`, `core.ignoreCase`, and
`core.precomposeUnicode` values, then reapplies only the values needed by the
typed operation after the hardening overrides. The later global scope wins for
single-valued settings and an empty higher-precedence credential helper clears
earlier helpers exactly as Git does. Both scopes are optional: a missing or empty
system/global file contributes no settings. The shared reader queries entries
and accepts Git's no-match status only with empty output and diagnostics;
unreadable or malformed files remain explicit errors. Signing detection and
cloning use this same reader. Credential helpers are enabled only for
the `system` authentication mode. GPG programs and signing values are enabled
only for a manual commit whose signing policy requires them. The Signing key
setting can override `user.signingKey`. Signed commits and explicit key
detection evaluate trusted global conditional includes from the selected
repository, then overlay only safe local format, key, signing-default, and email
values. Repository-local executable settings remain forbidden. Automatic and
explicitly unsigned commits never load a signing credential.

Hardening pins every GPG program to an empty value before operation-specific
settings are applied. A signed manual commit therefore always restores one
explicit program after that pin. OpenPGP honors both the modern
`gpg.openpgp.program` setting and the legacy `gpg.program` alias in Git's
original system-to-global order, so the later effective setting wins; otherwise
the format default is resolved (`gpg` for OpenPGP, `ssh-keygen` for SSH signatures,
or `gpgsm` for X.509). Resolution uses absolute entries in the application's PATH
and known installation directories before Git's portable PATH is applied. Both
the format and canonical executable are pinned per signed commit, so Git for
Windows cannot shadow a selected Gpg4win executable. Missing explicitly configured
programs fail without fallback. OpenPGP discovery reads bounded colon-delimited
secret-key metadata, selects one matching usable fingerprint, and refuses
ambiguous keys rather than silently choosing another identity.
When the selected GPG uses Git for Windows' MSYS runtime, an explicit native
`GNUPGHOME` is translated to its MSYS drive/UNC form for detection and signing.
Native Gpg4win retains native paths. This avoids treating a `C:\...` keyring as a
relative folder without changing the selected keyring or the application's
environment.

A signing passphrase never enters plugin code. `SourceControlPanel` passes
it as host-only metadata beside the typed commit action;
`PluginWorkerRuntime` keeps it only in the in-memory action lease and posts the
ordinary commit action to the worker. When the plugin invokes `git.run`,
`hostOperations` attaches the secret directly to the native command. The native
layer validates and zeroizes the received string, writes it to an owner-only
one-shot askpass file, and sets `SSH_ASKPASS` to Denote's early-exit helper with
`SSH_ASKPASS_REQUIRE=force` for that signed commit only. A separate signing
context answers only passphrase/PIN prompts, never GitHub credential prompts.
OpenPGP instead points Git at Denote's early-exit signing bridge, which accepts
only Git's signing argument shape and launches the pinned GPG executable with
batch loopback pinentry. It sends the passphrase as the first line of a private
stdin pipe and then the exact commit bytes, never a password argument or
environment value. Git still receives GPG's signature and status output.
The bridge captures bounded GPG output in private temporary files and forwards
it after GPG exits, so a Windows GPG agent cannot inherit and keep Git's output
pipes open after signing.
The temporary channel is owner-only on Unix and has a protected owner/SYSTEM DACL
on Windows; link reads are refused. Creation rolls back on failure, and operation
teardown overwrites/removes the channel. Existing startup cleanup handles crash
residue. Without a supplied or saved passphrase, the system agent/pinentry remains
in charge. X.509 always uses system pinentry.

Host-only Settings commands detect a signing key and save/delete its optional
passphrase in the existing OS credential store. The identifier binds format,
canonical signing program, key fingerprint and keyring context, or SSH canonical
path and file digest. An SSH file replacement invalidates its saved credential.
Settings revalidates the identifier before saving, serializes saves/deletes with
plugin lifecycle operations, and returns only metadata plus a saved/not-saved
flag. The private `host-git-signing.` namespace is denied by the plugin secret
API, even to a plugin approved for secure storage. The existing credential
journal records cleanup identifiers, never passwords. Explicit credential
cleanup removes these entries; ordinary disablement retains them. A one-shot
passphrase overrides the saved one. Saved credentials are loaded only for the
host-authorized signed commit, not a second commit on a reused plugin action.
Failure never retries an unsigned commit,
and bounded multi-line signing diagnostics retain the reason behind exit 128.
Without a Denote or Git signing key, the resolver selects
`~/.ssh/id_ed25519.pub` when it exists: for SSH format directly, and for an
unset `gpg.format` only after OpenPGP resolution fails. A configured key is never
replaced. `failure_hints.rs` appends one `Fix:` line to a failed Git result's
stderr for recognized identity, signing, rejection, upstream, protection, size,
SSH, authentication, remote, and network messages; signing-only hints apply only
to a signed commit whose output names the signer.
The per-commit sign choice and optional passphrase are consumed by the first
commit host request in the action lease, including commit-before-switch and
commit-and-push. A second request cannot reuse either value. Explicit Always or
per-commit signing still installs the safe default signing program and key when
system Git settings are disabled; turning system imports off no longer disables
an explicit signing request.

Structured diff models remain the plugin boundary. The host serializes them into
a bounded unified patch only for presentation, creates an in-memory read-only
`EditorTab` whose name ends in `.diff`, and renders each file with
`@pierre/diffs/react`. The tab retains the structured model for typed file and
hunk actions; raw patch text is never accepted back as an operation. Transient
diff tabs are excluded from file references, autosave, search/recent tracking,
and persisted pane sessions, and closing one sends the provider's typed
`close-diff` or `close-commit` action.

Every Git child, including the executable probe, also has its inherited
environment stripped. `GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`,
`GIT_COMMITTER_NAME`, `GIT_COMMITTER_EMAIL`, `GIT_AUTHOR_DATE`, and
`GIT_COMMITTER_DATE` are removed with the rest, because Git reads them ahead of
every `user.name` and `user.email` setting, including a command-line override.
`EMAIL` is removed for the same reason: Git falls back to it whenever no
`user.email` is configured, so it can supply an address the user never gave
Denote. An ambient value inherited from whatever launched Denote would otherwise
silently outrank the configured identity and stamp the wrong person, the wrong
address, or the wrong time, onto a commit.
Bundled source builds receive runtime `GIT_EXEC_PATH` and template paths derived
from the signed resource directory rather than their build staging prefix.
MinGit additionally receives its bundled CA bundle and binary directory, which
preserves HTTPS, credential helpers, and OpenSSH without accepting repository
command configuration. Custom and system executables retain the same isolated
Git configuration, askpass, signing, and credential rules.

Git output that a plugin has to parse is delimited so repository text cannot
reshape it. History is read with `-z` under a NUL separated format, which makes
the whole report one flat stream of fields, seven per commit. Git cannot place a
NUL into an author name, a subject, a ref, or a path, so no text read out of a
repository can shift a field or split a record the way a tab or a newline
could.

Git `diff` requests can select the additive `numstat` format; omitted format
retains the existing patch behavior. Native code maps this enum to fixed
`--numstat -z` arguments with the same revision, path, output, cancellation,
and hardening boundaries. The plugin parses exact NUL-delimited paths, including
the two separate names in rename records, without reading file content. Reports
are capped at 5,000 files and invalid or oversized output is refused, not
truncated. Status refresh reads the index and worktree separately; an opened
patch updates only its matching resource group. Untracked, conflicted, or
otherwise unmeasured resources explicitly mark their line counts unknown.

Pull reporting reads fresh full commit IDs before and after the successful
operation and compares those immutable trees, not a cached history selection,
`ORIG_HEAD`, or the dirty worktree. An unborn repository uses Git's matching
SHA-1 or SHA-256 empty tree. A bounded optional file-stat array in the operation
review feeds the host's semantic table and survives ordinary refreshes, but is
cleared on repository or vault switches. A report or refresh failure preserves
the fact that the pull completed, reports the failing follow-up separately, and
never retries the pull.

Repository-local configuration that defines filters, includes, credential
helpers, URL rewrites, protocol overrides, command-bearing `remote` keys, or
executable `core`, `diff`, `merge`, `gpg`, and hook keys is rejected before any
operation runs, and pathspecs are always literal. That inspection reads
configuration the way Git does: a variable written beside its section header on
one line, a quoted subsection, the deprecated dotted section form, and values
continued across lines are all understood, and anything it cannot parse is
treated as unsafe. Comments are resolved before continuations, because Git
discards a comment or a blank line before it ever looks for a trailing
backslash, so neither `; \` nor `# \` can hide the dangerous line that follows
it.

Remote authentication is host-owned. `system` uses the allowlisted system and
user-global credential-helper configuration and is the default; Git terminal
prompts remain disabled, so an unavailable helper fails instead of hanging.
`public` clears the helper, `ssh-agent` uses the pinned SSH client and running
agent, and `github-https` is bound to the address the operation
will really contact. A `github-https` fetch or pull reads the remote's fetch
URLs, and a push reads its push URLs, with `git remote get-url [--push] --all`,
so a separate `pushurl` or a mirror list cannot route a GitHub token to another
host. No credential material is created unless every one of those URLs is an
`https://github.com` URL. That preflight cannot see a remote that is repointed
after it runs, so the askpass answer is bound to Git's own prompt as well: it
parses the target Git quotes there and answers only for an HTTPS URL whose host
is exactly `github.com` or `www.github.com`, and answers an absent, malformed,
non-HTTPS, userinfo-confused, port-bearing, lookalike, or non-GitHub target with
nothing. On Windows, the askpass executable path is converted from the verbatim
path returned by canonicalization to the ordinary drive or UNC form Git for
Windows can launch. The cancellable operation is registered before the GitHub
CLI is reached, so cancelling during credential acquisition stops the
adapter and the Git command never starts, and both the registration and the
secret are released by scope guards on every error, timeout, and cancellation
path. The GitHub adapter captures its output into bounded private temporary
files and polls their size the same way the Git transport does, so it cannot
deadlock on an undrained pipe. Askpass directories a killed process left behind
are removed once, while the plugin manager is constructed, only after the
exclusive manager lock is acquired, and only after symbolic-link and path
validation, so a second Denote that loses the lock cannot delete a live
instance's secret; nothing is swept during ordinary operation.
Diagnostics repeated back from Git or the GitHub CLI are truncated on a
character boundary, so multi-byte output cannot panic an operation out of its
own clean-up.

Cloning and deleting a failed clone are bound to the standardised source-control
action the host confirmed. The renderer's action lease carries the action ID it
was opened for, `null` for a plugin command, and the host operation refuses
anything but `clone` and `clean-failed-clone` respectively, before the native
command runs.

Clone destination selection is a separate host-only native command using the
callback folder picker. It validates an empty, real directory and retains one
opaque selection per plugin, bound to the originating vault. The renderer shows
the destination and sends its token only as host action metadata after the
explicit Clone confirmation; plugin actions and worker messages contain neither
path nor token. `takeHostOperationScope` consumes the lease's selection after one
clone request, and the native registry independently consumes and revalidates it
before starting Git. Missing, wrong-vault, replaced, non-empty, linked, or spent
selections fail before any clone process starts. Release/disable/shutdown remove
tokens only, never destination contents.

The native clone holds read access to its originating vault while Git runs, then
revalidates that scope under write access before opening the completed checkout.
The new snapshot's encryption state is prepared without inheriting the old
vault's key before active-vault state changes. Clone progress and errors render
inside the vault switcher; its Done action becomes Cancel during onboarding,
and close/switch controls stay disabled while selection or execution is pending.
Successful clones load their returned snapshot. Failed clones rescan the
previous vault only when native selection identifies a destination inside it
and the originating vault is still active; an unrelated destination needs no
old-vault rescan.

Operations run in a command process group with a ten minute hard timeout and
output bounded at 8 MiB. Windows Git and GitHub CLI children suppress console
windows, including when the process-group builder adds its own creation flags.
The output bound is enforced while the command runs and again once it has
exited, so output from a command that finishes between two polls fails the
operation instead of being silently truncated, and a truncated conflict stage
can never be written into the worktree.

The operation ID is generated by the host runtime for each invocation and
returned to the plugin as `{ operationId, result }` before the operation
completes, so a concurrent source-control action can cancel a running operation.
Filesystem-only discovery and operation-state requests return before executable
resolution, so an ordinary folder can be identified without Git. Other
operations register their cancellation ID before executable probing and
settings reads, closing the early-cancellation gap.
The native command validates that ID as a canonical UUID and refuses one that is
already live. A plugin can cancel only its own operation. Cancellation during a
mutating command waits for that atomic Git command boundary: the command that
reached its boundary reports its real exit status and output, and the token
stops the next plan step instead, reporting the recoverable operation state
(`MERGE_HEAD`, `CHERRY_PICK_HEAD`, `REVERT_HEAD`, `rebase-merge`,
`rebase-apply`, and sequencer state). Work Git already committed is never rolled
back, so a cancelled conflict resolution is either fully unresolved or fully
resolved with the index and the worktree agreeing, and it stays retryable either
way. Plugin disable, failed enable rollback, disable-all, and application
exit cancel with force, so no live child is ever left behind. Errors carry
command output with absolute host paths and URL passwords redacted. Standard
error is redacted for every operation without exception; standard output is too,
except for the typed `diff` and `show` reads, whose output is returned byte for
byte because it is the content a surface renders and quotes back verbatim in a
hunk request — a redacted diff would stage `<repository>` into the index in
place of a note's real bytes. The `show` template additionally suppresses the
commit header and message with `--format=` and `--no-show-signature`, so that
exact output is the patch alone: a repository that sets `format.pretty` cannot
print a message flush left where a line quoting `diff --git` would parse as
another changed file. `list-history` is bounded by `maxCount` and an optional
`skip`, so paging a log never produces unbounded output.

Encryption is handled entirely by the host. Vault encryption, sealing, and
sweeping skip every `.git` file and directory subtree without deleting it, so
repository metadata stays byte-identical. Disabling encryption is the single
pass that descends into `.git`, and every encrypting pass first recovers
repository metadata an older build encrypted: a `.git` directory whose `HEAD`,
or a `.git` pointer file that itself, carries the Denote encrypted-file magic is
decrypted in place with the active key, whole subtree at a time, nested project
repositories included and symbolic links never followed. The recovery is
non-destructive and repeatable, it leaves recovered metadata out of encryption
for good, and a recovery that cannot be completed fails the operation rather
than leaving half-readable metadata behind. Before a Git
operation, an encrypted vault must be in the `encrypted` phase with an unlocked
key, and a sweep must verify every file; the key is used only for that sweep and
never reaches the plugin or the transport. All repositories receive a host-owned `.git/info/exclude` managed block for
Denote operational files under `.denote`, while explicitly retaining
`.denote/encryption.json` because encrypted clones require it. Encrypted
repositories also receive a managed `.git/info/attributes` block that marks
every tracked path, including the encryption manifest, binary with no text,
diff, or text merge while preserving unrelated user lines. The manifest stays tracked and therefore
versioned, but Git can never line-merge wrapped-key metadata. Encrypted conflicts resolve by choosing a whole
side, because merged plaintext cannot be written into ciphertext. A `stash`
`push` that asks to include untracked files is refused on an encrypted vault
before any Git command runs, because it would remove an untracked
`.denote/encryption.json` from the worktree and leave the ciphertext
unreadable; stashing tracked changes stays available. Repositories
that use `.git` file indirection, such as linked worktrees and submodules,
report a clear limitation instead of being modified.
The additive API version 1 `project-context` capability exposes only the active
explicit or implicit project's opaque ID and vault-relative root plus change events. It provides no
absolute path and no dependency on editor or project-root implementation
objects.

Each explicit plugin command or source-control action lease snapshots both vault
scope and active project identity. Changing project identity invalidates
outstanding leases. Existing
bounded process execution resolves the captured ID through native SQLite,
revalidates that it still belongs to the active vault and names a safe available
directory, and uses that directory as `cwd`. Persistent terminal sessions are
not part of this bounded process API. Separate additive `code-intelligence`,
`tooling`, and `terminal` surfaces own their constrained session contracts.

### Code intelligence

The downloadable `denote.code-intelligence` package owns language/DAP
adaptation in its isolated worker. The SDK defines typed, bounded requests/results shared by all approved code
providers. The host owns CodeMirror completion, safe Markdown hover, signature
help, diagnostics, explicit version-checked formatting, searchable navigation,
and accessible debugger controls. No package implementation is imported by the
core. The sidebar is lazy; disabled plugins cannot start a native session.

`src-tauri/src/plugins/code_commands.rs` owns user approval and per-vault,
stable-project-or-detected-root configuration. Each language's server and
debugger are independently disabled until approved. Native executable hashes,
arguments, initialization options, and launch/attach configurations are never
sent to plugin workers. Starting requires a matching explicit host action.
`code_intelligence.rs` owns framing, ID correlation, bounded queues, cancellation,
process groups and optional host-allocated loopback TCP. DAP terminal/child
launch reverse requests and unsolicited LSP workspace edits are rejected.
Installed tools still run with ordinary OS filesystem/network privileges, so
trusted tools and projects are an explicit approval boundary, not a sandbox.

Workers use virtual vault-relative URIs; the native bridge translates only
protocol path fields and independently checks plugin/vault/project/language
binding. It rejects traversal, metadata, links and reparse points. Files outside
the vault cannot be opened; external debug frames keep names without locations.
Encrypted vaults refuse all native code sessions, including while unlocked:
neither ciphertext is treated as source nor plaintext materialized for tooling.

Host/worker source versions and cancellation signals reject responses after
edits, tab close/replacement, project/vault changes and teardown. Versionless
push diagnostics are conservatively discarded after edits. Process exits clear
derived state and expose recovery without taking down Denote or the independent
language/debugger session. Native teardown precedes awaiting worker requests.
Limits and SDK methods are documented in `docs/plugins.md`.

Source navigation stores zero-based UTF-16 cursor positions alongside each
tab's transient path history, including same-file jumps and already-open targets
in other panes. Core file-open/save barriers and project resolution remain
authoritative; histories rekey on moves and remove trashed paths. Positional
histories retain at most 500 entries and are not persisted in vault content.
The live cursor cache drops closed tabs and clears on vault changes; each editor
initializes its cursor on mount. Current-version successful autosaves and manual
saves send didSave without blocking the core save or misreporting a tooling
notification failure as lost source.

API version 1 intentionally excludes arbitrary host-DOM renderers, embedded
plugin UI, menu injection, and general import/export hooks. Editor actions use command
registrations so every privileged operation remains tied to an explicit,
short-lived user action. New declarative contribution surfaces can be added
compatibly; executable UI surfaces require a new API major and isolation review.
Baseline syntax highlighting is core and never waits for plugin startup. A
future specialized grammar contribution would require a separately approved,
typed, bundled host contract with deterministic disposal and fallback; API
version 1 does not expose editor grammars or runtime grammar downloads.

### External tooling and terminal lifetime

Linter and Compiler are independent downloadable packages using the common
`plugin-sdk/tooling` contract. Their isolated workers parse bounded literal
output only. The host owns configuration, executable approval/hashing,
source-version snapshots, streaming, cancellation, diagnostics, safe fix
previews and editor transactions. Neither package imports the other or receives
an absolute vault root, native process handle, encryption key, or DOM object.
Unix, MSVC, ESLint JSON and Cargo JSON parsers share the SDK's data contracts.

`plugins/tooling_commands.rs` binds each run to plugin, vault, project, language,
configuration and native execution ID. Source hashes are captured before spawn
and revalidated before using diagnostics. `ToolingHost` additionally binds stdin
linting and open-file results to exact in-memory versions. Edits and scope
changes cancel pending work; clean runs replace, rather than append to, earlier
problems. Source markers merge with LSP diagnostics in one CodeMirror lint
extension. Build output keeps stdout/stderr and the real exit status. Unsaved
builds require explicit saved-files consent or the core save/conflict barrier.
Fixes are proposals, previewed and checked again before an undoable Source edit.

`plugins/tooling.rs` owns native process groups and Unix PTYs. It drains both
streams, terminates descendants retaining output descriptors, reaps children,
and joins I/O workers. PTY shutdown enumerates the shell's session so background
interactive job groups are included; the session leader remains unreaped until
cleanup to avoid recycling its PID. Queues and output are bounded and failures
remain observable. Legacy `process.run` now uses this same lifecycle registry
while retaining its 30-second/1-MiB limits and finite-result contract.
`tooling_output.rs` incrementally decodes and redacts streamed chunks without
waiting for newlines; split UTF-8 sequences and incomplete vault-path prefixes
remain buffered rather than becoming corrupted text or leaked absolute roots.
The resolved native configuration reports its matched language profile so
on-save builds do not ignore language-specific approvals. Draft checks use the
whole resolved build subtree, including nested projects.

One native startup reader/writer gate orders startup before vault access.
Disable holds exclusive startup access through native cleanup and state/package
removal, preventing late starts. Vault switches and encryption transitions
quiesce tooling before their exclusive vault operation. The LSP/DAP transport
shares that startup gate. All external processes are refused when an encryption
manifest exists, including for unlocked encrypted vaults. No plaintext tooling
mirror is created.

Ghostty terminal is a declarative worker registration backed by a lazy trusted
host adapter. Ghostty's MIT-licensed VT engine ships as a local WASM asset through
`ghostty-web` 0.4.0, not as a downloaded shell or a plugin-provided renderer.
Build tooling verifies that the embedded WASM exactly matches the package asset
before externalizing it, preserving the JavaScript chunk budget and offline CSP.
Both upstream license notices ship with the application.
macOS/Linux provide PTYs; Windows reports its current shutdown-verification
limitation without launching. Terminal tabs keep their own captured project
when focus moves, but removed/moved projects invalidate affected sessions.
Vault changes, disable and shutdown stop all sessions. The host owns keyboard
escape from terminal focus, reviewed paste, bounded text/search alternatives,
file links and external-link approval. Renderer resources survive sidebar
changes and are disposed with their tabs.

### Structured source viewers

The additive API version 1 `structured-viewer` permission accepts one
declarative viewer per plugin for the fixed JSON/YAML extension set. A
registration contains a namespaced ID, title, lowercase unique extensions, and
one worker-owned parser callback. It contains no React component, HTML, style,
editor object, filesystem path, network handle, write capability, or arbitrary
host action.

For a matching open UTF-8 tab, the host sends only its vault-relative path,
`json` or `yaml` format, and current in-memory source to the registered isolated
worker. The host refuses source above 4 MiB before transfer. The worker returns
one parent-first flat tree of at most 50,000 nodes and 8 MiB, or one bounded
diagnostic. Runtime validation requires a single existing root, unique bounded
IDs, exact parent/depth and child-count relationships, fixed container/scalar
types, bounded display text, and no control or bidirectional formatting
characters. Invalid registration, disclosure, or output terminates the runtime.
Extension ownership is unique across active plugins.

The renderer owns file routing, Raw/Structured controls, virtualization,
disclosures, expansion state, keyboard navigation, focus restoration, status
announcements, and forced-color behavior. Raw reuses the ordinary source editor
and tab content; the plugin cannot write, normalize, reformat, or replace it.
Expansion state is typed transient `EditorTab` state and is excluded from vault
content and restored tab-session JSON. Unregistration clears it. A path-keyed
component instance and monotonic parse request guard prevent state and late
worker responses from crossing files.

`denote.json-yaml-viewer` bundles `yaml` 2.9.1 in its separately downloaded
archive. JSON uses the native parser after the host source bound and reports
available error offsets. YAML uses `parseAllDocuments` with YAML 1.2 core,
strict unique string keys, merge keys off, known YAML 1.1 tags off, no custom
tags, and no conversion to recursive JavaScript objects. The plugin walks the
AST iteratively. Anchors are labels and aliases are terminal references, so
cycles and alias graphs are never recursively expanded. It additionally caps
streams at 100 documents, depth at 128, aliases at 500, and emitted nodes at
50,000. Unsupported tags and exhausted bounds return a diagnostic while Raw
source remains available.

Structured model memory lives only in the mounted host surface. Tab close,
navigation to another file, Raw switching, plugin unregistration, crash,
disable, update, vault switch, and application teardown unmount the surface.
Structured-viewer workers are stopped while no workspace content is available
or an encrypted vault is locked, then restarted from the verified installed
package after unlock. This prevents decrypted source or derived models from
surviving a lock without disabling or deleting the installed plugin.

### Markdown Kanban boards

The additive API version 1 `kanban-board` permission accepts one declarative
provider per plugin. Its registration contains a namespaced ID, title, one to
four lowercase `.md` or `.markdown` filename suffixes, a default filename, and
worker-owned parse and edit callbacks. It contains no React component, HTML,
style, editor object, absolute path, native capability, or general workspace
service. Suffix ownership is unique across active providers.

An optional `sourceFormats` registration opts into the fixed
`denote-kanban-v1` and `obsidian-kanban` formats; format ownership is also unique.
The host sniffs only the first 8 KiB of an already-open `.md` or `.markdown`
tab for an unfenced native marker or explicit Obsidian frontmatter. It does not
give a provider every Markdown file, accept an arbitrary matcher, or expose a
workspace read service. Old registrations without this field stay suffix-only.
The SDK, worker messages, and host independently validate this optional metadata.

For a matching open UTF-8 tab, the host sends the vault-relative path and
current in-memory source to the isolated worker. Source is refused above 4 MiB.
Parse returns either one bounded diagnostic, an initializable state, or one
board containing a display-safe title, at most 128 columns and 5,000 cards,
globally unique bounded IDs, 64 KiB of details per card, and at most 32 extracted
tags and 32 Markdown links per card. The validated model is capped at 8 MiB.
Optional `sourceFormat` identifies native or legacy presentation, and optional
boolean `completed` carries imported checkbox state. Unknown formats and
non-boolean completion values are protocol violations.

Edit sends the same current source plus one closed operation union:
initialize/migrate/rename board; add/rename/delete/move column; or
add/edit/delete/move/set-completed card. The worker returns replacement source and the
corresponding board model. Runtime validation applies the same source and model
bounds to the response before the renderer receives it. A malformed
registration, duplicate suffix, invalid request, invalid model, or mismatched
response type terminates the runtime.

This is a narrow editor write surface rather than `workspace-write`. Enabling a
provider performs no edit. Only a host-rendered control in the matching open tab
can issue an operation. The returned source enters `changeTabContent`, so
ordinary edit recording, autosave debounce, expected-hash conflict handling,
revision history, workspace locks, and encrypted save behavior remain host
owned. The plugin cannot select another file or write while its view is absent.

The renderer owns the Board/Markdown toggle, semantic ordered lists, direct
title/body editing, delete confirmations, and pointer plus keyboard movement on
one grip per item. Space picks up or drops; arrows and Home/End move; Escape
cancels. A successful edit restores focus to the moved grip and announces its
new location. Collapsed details use a five-line visual clamp. Source-line count
provides an immediate overflow signal and rendered scroll height catches wrapped
overflow; both expose a visible **More…** marker. Inline Markdown link buttons
sit above a full-area card-open button, so link activation wins while non-link
space mounts the complete Markdown body in the editor. The title/body editor
session key excludes live field values, so controlled-input updates do not
refocus the first field while typing.

A successful edit installs the returned model immediately while the parent tab
adopts the new source; a later stale parse result is ignored. Switching to
Markdown uses the ordinary exact source editor. The `.kanban.md` and
`.kanban.markdown` compound suffixes also route to that exact source editor when
no provider is active, so disabling the plugin never sends its marker comments
through Rich Markdown conversion.
The same exact-source fallback applies to content-identified ordinary Markdown
boards, even with every plugin disabled.

`denote.kanban` recognizes `.kanban.md` and `.kanban.markdown`. Its portable
format has one versioned board start/end pair. Each column and card has paired
HTML comment markers with a stable ID, followed by an ordinary level-two or
level-three heading. Card details are unchanged Markdown. Initialization appends
the board after existing content. Rename and text edits replace only their
heading or body range; reorder operations splice the original complete marked
range, preserving unknown Markdown byte-for-byte. Disabling or removing the
plugin leaves the file unchanged. Locking an encrypted vault stops the worker
and clears its contribution until unlock.

Legacy parsing recognizes standard Obsidian frontmatter, level-two columns,
top-level task items, completion markers, and trailing settings blocks. Escaped
exports decode one Markdown-escape layer and numeric tab entities for the model,
never on disk. Fenced examples and indented nested tasks are not structural
columns or cards. Each card keeps its full item text in details; its display
title is bounded to 200 characters. Obsidian display settings are not executed.

Only the closed `migrate` operation may edit a legacy board. It creates native
markers with new stable IDs and optional `completed="true"`/`"false"` card
attributes, then retains the original source verbatim in an inert fenced recovery
block. A `legacy-kanban-source:v1` comment records the original final-newline
state so recovery can exclude an added fence separator, including after the
host restores LF, CRLF, or CR line endings. The recovery fence is longer than
every tilde run in the original;
native marker discovery ignores fenced source outside the managed board. Within
a native board, explicit card/column boundaries remain authoritative even while
the user is typing an unfinished Markdown fence. Both native content and recovery
must fit the existing source limit. `set-card-completed` changes only the card
start marker, preserving details and the recovery copy. Other native operations
keep moving complete original slices.

The host's legacy surface disables mutation and drag controls while retaining
read-only detail expansion and link activation. Migration uses an inline
confirmation and the normal expected-path/source guards. A newly read-only tab
or a result that is not a successful native model is rejected before
`changeTabContent`, leaving the source unchanged.

### Text sorter

The `text-sorter` permission registers one provider with a stateless `sort`
callback. `src/plugins/textSorters.ts` builds its bounded view of the vault and
verifies its inbox rewrites; `TextSorterPanel` renders the result. Inbox edits,
filed texts, and task toggles share `updateNoteSource` in `App.tsx`, which waits
for pending saves, writes through an open tab or with the content hash of a
closed note, and stops when the vault, plugin, or note changed meanwhile.

### Calendars and daily notes

The additive API-v1 `calendar` permission registers one namespaced provider with
an isolated `query` callback. Its input is a date-only range of at most 42 days
plus up to 5,000 vault-relative Markdown paths, titles, and leading YAML
frontmatter. Optional numeric creation/modification timestamps and metadata
availability support the additive `dated`, `created`, and `updated` views.
Providers advertise supported views; an older provider remains dated-only.
Activity requests specify an IANA time zone, and results must match the
requested view as well as its date range and note identities.
The host sends no note body, absolute path, encryption key, DOM, or
write service. Metadata is bounded to 8 KiB per note and 2 MiB of document data
overall. Filenames remain discoverable when content indexing is incomplete.

The downloadable `denote.calendar` package owns configurable deterministic
filename mapping and the strict YAML 1.2 date parser. Ordinary notes need no
metadata; configured daily
filenames take precedence over an optional top-level date-only scalar.
`type: daily` marks daily notes independently of their path, while configured
filenames identify legacy daily notes. New files include the type and date
frontmatter; existing files are never annotated automatically. Created and Last
updated exclude both forms of daily notes. Unreadable or ambiguous metadata is
excluded with a notice rather than assumed to identify an ordinary note.
The provider returns contiguous date rows, daily-note paths, known note
references, and notices. Both boundaries validate dates, portable paths, unique
identities, counts, and request/model correspondence. Results are capped at 100
notes per date and 1,000 overall. Malformed output stops the runtime.

`CalendarPanel` owns month/agenda presentation, locale display, date-grid
keyboard behavior, focus, and explicit user actions. Selected dates are
Gregorian strings, never local-midnight instants. UTC arithmetic and explicitly
UTC locale formatting preserve civil dates across DST and time-zone changes;
only Today reads the current local clock. Activity views project filesystem
instants into date keys in the current local time zone; the worker receives that
zone explicitly and the host refreshes it on focus/clock ticks. Late responses
are discarded, including after a view switch. Activity views expose note opening,
not daily-note creation.

`FileNode` and saved `SearchDocument` snapshots expose nullable `createdAt` and
`modifiedAt` milliseconds. Fresh indexed values take precedence over cached
tree timestamps, so the existing post-save index rebuild updates activity views.
Unavailable birth times stay null; first-opened/database-row creation times are
never substituted. Migration 16 adds nullable `note_stats.file_created_at` and
`file_birth_at`. Saves, revision restores, and encryption retain the original
observed creation time and bind it to the resulting file's birth timestamp.
If an external replacement changes that birth timestamp, its filesystem value
is used instead. Existing metadata rekey/delete operations carry/clear these
fields. Encryption-only rewrites preserve modification time. Migration is
additive and idempotent; older binaries can ignore the retained columns.

`plugin_calendar_open_daily_note` is a host-only native command, not a worker
service. It verifies current `calendar` permission, the originating vault scope,
and unlocked encryption state. Under the existing exclusive vault file lock,
`vault::open_or_create_daily_note` validates a portable Markdown path, refuses
internal paths and symlinks, creates missing parent folders, encodes the date
heading at rest, and uses the existing atomic no-replace primitive. A concurrent
or existing file is opened without changing its bytes. Failed operations remove
only newly created empty folders. The renderer holds its normal mutation barrier,
refreshes the vault/index, and opens through ordinary tab navigation without
replacing unsaved content.

Runtime registrations are workspace-scoped. Locking or switching vaults
immediately withdraws the calendar and force-stops its worker; enabled plugins
restart cleanly for unlocked content. Disable/update/crash/teardown removes
contributions and derived models, never Markdown or user folders.

### Advanced task lists

The additive API version 1 `task-list` permission accepts one stateful
declarative provider per plugin. Its registration contains a namespaced ID,
title, incremental `index`, filtered `query`, and source-transforming `toggle`
callback. It contains no React component, DOM/CSS handle, absolute path,
encryption key, native API, general workspace service, or arbitrary write
permission.

The active task view builds snapshots from the same saved UTF-8 Markdown
documents used by search. MDX, PDFs, binary content, and non-Markdown files are
excluded. Input is capped at 5,000 documents, 256 KiB per complete note, and
8 MiB total; a note is skipped whole rather than truncated. Initial `replace`
and later `update` requests are serialized through a workspace/provider
coordinator in chunks of at most 256 documents, 512 KiB, or 512 removed paths.
Switching or locking vaults withdraws the contribution, invalidates the
coordinator, and force-stops the worker before another vault can reuse its
derived index.

`denote.task-lists` parses GFM task-list items locally with Markdown positions,
ignoring YAML frontmatter, fenced code, and indented code. Each task contains a
vault-relative path, display title, one-based source line, task text, checked
state, enclosing top-level heading path, bounded hashtags, and an optional
valid Gregorian `due:YYYY-MM-DD` token. Query filters are closed unions for
status and due state plus bounded tag and path values. Today and the current
IANA time zone come from the host; the worker never reads its own clock.
Models expose at most 1,000 tasks and 256 tags with explicit total/matching
counts, notices, and truncation.

A locator stores the exact source line, heading path, checked state, and
one-based occurrence plus count among identical lines under that heading. Line
numbers are display metadata only. Toggle reparses the current complete source,
requires the duplicate count to remain unchanged, selects that occurrence, and
returns either a typed `missing`, `ambiguous`, or `changed` conflict or a source
of identical length with one checkbox marker changed.

The returned source is still untrusted. Before any editor or filesystem update,
the host verifies that exactly one character differs, that the original line is
the locator line, that the character is its checkbox marker, and that the
replacement is only the requested space or lowercase `x`. A malformed broader
delta is refused without saving. An already-open note changes through
`changeTabContent`, preserving the current buffer and ordinary edit/autosave
queue. A closed note waits for the same per-path save queue, re-reads the note,
uses its encoding and line-ending metadata, and calls `save_note` with the
current content hash and `task toggle` revision reason. Vault generation,
workspace identity, lock state, provider availability, and a note opening
during the closed-note action are checked before mutation.

`TaskListPanel` owns the activity-rail view, labelled native filters, note-open
buttons, native checkboxes, visible focus, loading/error/empty states, and a
polite status region. When a successful toggle leaves the active status filter,
focus moves to the nearest remaining checkbox or back to the Status filter;
conflicts leave the original row focused and unchanged. Disabling or removing
the plugin clears code and the in-memory index but never edits, deletes, or
reformats task Markdown. Recurring syntax is deliberately uninterpreted.

### Advanced authoring

`authoring.ts` adds three separately approved API version 1 features:
`text-styling`, `note-comments`, and `presentation`. A namespaced registration
selects one feature and one pure request handler. Registration, requests, and
results are checked in the worker and host; request keys are closed so private
selection bookmarks, DOM/editor functions, and workspace identities cannot
cross accidentally. Sources are bounded at 4 MiB. Workers receive no general
workspace service, absolute path, encryption key, executable UI, HTML, or CSS.
Content providers cannot share a worker with global clocks. Lock and vault
switch withdraw contributions synchronously and force-stop their workers.

The note surface renders no authoring button row. Each pane registers its Text
style, presentation, comments, and speech openers with the host; command-palette
actions resolve the focused pane's opener and recheck its vault, path, and lock
state instead of clicking DOM controls. Shortcuts and activity-rail actions open
the same dialogs, panels, and presentation mode.
Text styling returns exact ordered source spans and named palette values.
The host verifies every delimiter/text slice and every explicit formatting
delta independently. Rich selections reuse the same conservative source
projection and exact-source undo snapshots as emoji insertion. Source edits use
ordinary CodeMirror transactions. Generic Lexical text nodes render owned
palette tokens, retain portable delimiters on export, and never execute markup.
All foreground/background pairs are checked at 4.5:1 in both themes.
Highlight indexing shares saved bounded task-list/Markdown projections and
reuses unchanged sources. Hash-bound excerpt ranges filter the existing search
worker without rebuilding or retokenizing its database; stale hashes never
match new contents.

Comments use exact quotes, original duplicate counts, and bounded prefix/suffix
contexts rather than a stale line number or nearest-text heuristic. Missing,
changed-count, or indistinguishable matches stay orphaned. Display re-anchoring
is read-only. Bodies never reach the worker. The host owns
`.denote/note-comments.json`, a strict schema-version-1 document with fixed
owner `denote.note-comments` and a relative-note-path mapping. It contains at
most 500 comments and 2 MiB; bodies/quotes are at most 4 KiB.
Paths own records, not copied contents. Rename/move recovery is explicit through
Other notes and reattachment; note deletion retains comments.

The host-owned Note comments rail action reads the bounded sidecar when the
active Markdown note changes and counts only unresolved records at that exact
path. `useNoteCommentCount` retains only the count and error, rejects obsolete
vault/plugin/note reads, and accepts newer dialog snapshots without allowing an
older read to overwrite them. Errors are surfaced rather than treated as zero.
Lock, vault switch, and provider withdrawal immediately hide the old count.
This does not scan note contents, index a vault again, or send comment bodies to
workers. The rail and command palette reuse the focused pane's registered
comments action, including during presentation authoring.

Native sidecar commands run on the blocking pool under active-vault access,
recheck plugin approval and captured workspace scope, refuse links/reparse
points and unsafe paths, and use per-sidecar/per-note locks. The renderer flushes
the active buffer before a write. Native code checks both the current plaintext
note hash and sidecar hash before atomic replacement. Corrupt data, unknown
fields, foreign owners, and unsupported versions are errors, never empty-store
fallbacks. The sidecar uses the existing authenticated file encryption and is
included in enable/unlock/disable sweeps; no plaintext temporary file is made.
It is user-authored vault data, not deletable plugin storage, and must be backed
up separately from application SQLite history.

Presentation workers return a complete source partition, literal `---` or `===`
separator ranges, slide titles, notices, and closed frontmatter defaults.
The host verifies partition coverage, separator lines, and exact permutations
before accepting a reorder; only required missing separator-boundary newlines
may be added. Unknown YAML fields and raw preamble bytes remain unchanged.
Opening YAML frontmatter and fenced code are never split. Reordering an empty
slide to the start of a metadata-free deck adds a boundary newline when needed
so its `---` delimiter cannot become frontmatter.
Metadata uses the existing maintained YAML 1.2 core parser with aliases/custom
tags refused and 64 KiB, 5,000-node, and 64-level bounds. Output is capped at
256 slides and 32 notices. Ordinary note mode never applies the separator rule.

`PresentationEditor` owns source/preview synchronization and uses the same
read-only Markdown renderer, link review, images, code highlighting, callouts,
and optional sandboxed Mermaid binding as notes. `PresentationPlayback` uses
absolute monotonic deadlines, catches up late ticks without accumulated drift,
and resets deadlines on manual navigation. Hidden/blurred windows, inactive
panes, source edits, exit, unmount, or provider withdrawal pause playback.
Full-screen promises, event handlers, timers, and preview resources are owned
by the open deck and are released at teardown.
Where element fullscreen is unavailable, the trusted host uses the public
Tauri window API and a modal focus boundary. `NativeFullscreenHost` serializes
opaque owners, preserves a pre-existing fullscreen window, ignores old-owner
cleanup, cancels pending entry, and keeps failed restoration retryable. Workers
never receive its callbacks or the native window object.

### Sensitive tools

The additive `speech`, `credential-store`, `sync`, and `assistant` permissions expose only
closed declarative `sensitiveTools.register` contributions. SDK and native
validation require an isolated single-permission worker; no workspace, network,
process, clipboard, keychain, or note-event capability can be combined with any
of them.
Workers receive no user content. The trusted host owns all UI and native I/O.
The host derives activity-rail entries from the existing sensitive-tool
registrations and renders non-modal sidebars; it does not add worker sidebar
access or change immutable plugin packages. Speech stays owned by the focused
Markdown editor and is portaled into the shared sidebar. Changing note/pane,
sidebar, vault, or provider unmounts and releases that editor's capture.
The device-local dictation binding defaults to Control-Space and is handled
before editor completion only in an editable Markdown
note or its Speech sidebar, excluding repeats, composition, extra modifiers,
presentation, and modal input. One explicit request starts dictation; the next
stops capture and transcribes locally. Model absence/unsupported platforms stay
visible and never cause a download or later automatic microphone start.
The host validates and normalizes shortcut text before persisting it under
`denote.speech-shortcut.v1`; unmodified keys, malformed chords, and conflicting
core/editor actions are rejected. The same parsed value drives matching,
sidebar copy, and command-palette metadata. Configuration descendants are never
dictation targets, focusing them consumes queued consent, and changes are
disabled during capture. Storage/validation failures are visible and do not
silently replace an active binding. No shortcut or key event goes to workers.
Ready-model requests acquire the microphone in a cancellable next-task action,
after Development StrictMode finishes replaying effects. A second request,
configuration focus, read mode, suspension, or teardown consumes/cancels pending
intent before acquisition; cleanup never automatically restarts a recording.
The host snapshots an exact current selection at capture/import. Missing,
ambiguous, or changed snapshots append at the current note's end instead of
guessing a replacement; the review states that destination. Paragraph separation
preserves existing bytes and line endings, and final editor/native writes retain
their ordinary source/hash fences.

The assistant is bound to the open, unlocked vault. Its native side in
`src-tauri/src/sensitive/assistant/` owns retrieval, provider connections,
consent, sealed storage, and the checks on suggested changes; the renderer shows
`AssistantPanel` and keeps the conversation in `AssistantSession`, so an answer
continues while another sidebar is open and ends with the vault. An accepted
edit or new note goes through the native revision path with a hash check, and a
move goes through the ordinary move and rename so links are rewritten. See
[assistant.md](assistant.md).

Whole-app sync is the app-wide sensitive tool. `sync` is not a content
permission, so its worker keeps running while the open vault is locked, and
`usePlugins` and `PluginWorkerRuntime` publish its registration regardless of
the current vault. The renderer shows `SyncPanel` in the sidebar, or in a dialog
from the Welcome and locked-vault screens when no sidebar exists, and
`useSyncBridge` pushes the portable preference allowlist and applies
`denote://sync-applied` (preferences, open-vault refresh through the external
change path, and settings-reload restarts of affected plugins). Every worker
stop, including an orderly disable or update, calls `stop_sensitive_tools` so a
running cycle is cancelled. Without external storage, the engine's own TLS
server (`sync/local/`) serves the encrypted store to devices paired by QR code
on the local network. The engine lives in the platform-neutral
`denote-core` crate (`src-tauri/core/src/sync/`); the desktop commands and the
Git transport live in `src-tauri/src/sync/`. The protocol, scope, and command
contract are in [sync.md](sync.md).

`denote-core` (`src-tauri/core/`) holds the code the desktop application shares
with [denote-android](https://github.com/denote-io/denote-android): the
application metadata database (`db`), vault cryptography (`crypto`), the shared
models and error type, vault path safety, locking, and trash primitives
(`vault_fs`), and the sync engine with its folder, WebDAV, S3-compatible, and
Google Drive transports. It has no Tauri, plugin-host, keychain, or Git
dependency. A host supplies those through `SyncEnvironment`: the desktop
implementation in `src-tauri/src/sync/commands.rs` adds the Git transport,
which needs the host's Git executable. `AppState`, which ties the database path
to app lock and the open vault, stays in the desktop crate.

`src-tauri/src/sensitive/` fences operations by enabled permission, canonical
active vault, unlock state, and opaque session/operation identity. Native
credential keys use zeroizing ownership, monotonic and wall-clock expiry,
generation invalidation, and owner-specific cleanup. The independently encrypted
container in `vault/credentials.rs` never uses note/history/index writers.
Credential table copies resolve only the typed service/username/secret field
inside native code and return no copied value. HTTP(S) service links reject
embedded credentials and unsafe addresses. Their external-link approval is
one-time, is removed on credential lock/unmount, never persists a credential
domain, and redacts destination/native error details from failure diagnostics.
Its fixed-format authenticated header, Argon2id parameters, nonce generation,
closed schema, padding, conflict checks, backup/import, and separately
authenticated export are described in [the security design](phase-6-security.md).

Speech capture is a same-origin audio worklet started only by an explicit
microphone action. Private in-memory PCM becomes a canonical 16 kHz mono WAV.
Native note/audio commits preserve source offsets and line endings, use ordinary
vault encryption, and recover from host-private SQLite operation records rather
than trusting vault-supplied deletion instructions. Uncertain recovery preserves
files and exposes an explicit keep-files/clear-metadata action.

Approved immutable NeMo-Speech.cpp CPU archives and the Nemotron 3.5 GGUF are
streamed, size/hash verified, and reverified before loading. Native libraries
run only in a disposable Denote helper process with cleared environment,
anonymous audio/result pipes, bounded I/O/deadlines, and Unix core dumps disabled.
The separate `denote-speech-worker` executable has no GUI startup path; the
desktop executable cannot dispatch inference. macOS embeds an independently
signed helper under `Contents/Helpers/`. Only that helper has the
library-validation exception required for NVIDIA's verified native libraries.
The main app and credential-store process retain library validation, and only
the main app has the audio-input entitlement. Tauri signs the nested helper
first; final application notarization covers the containing bundle.
Cancellation kills and reaps its exact process. Disabled last-provider cleanup
removes native code; public model weights have separate cleanup. Installed
third-party code and OS services remain explicit trust dependencies, not a
claim that process separation defeats a compromised OS.

### Time tracking

The additive API version 1 `time-tracking` contract lives in
`src/timeTracking.ts` of the plugin SDK. A separately downloaded worker
registers one typed request handler; it receives only an opaque vault scope,
host-sampled continuous time, and explicit note-metadata/timer operations.
The `denote.time-tracking` package's `src/timeTracking.ts` owns the bounded,
serialized, versioned state machine and auditable corrections in plugin-scoped
storage.
One running or paused session spans vault switches without revealing foreign
note metadata. No implementation is bundled with the desktop application.

`src/plugins/useTimeTracking.ts` uses the shared
`useContinuousClockRequests.ts` coordinator for native samples and worker requests
one at a time per plugin, rechecks every 30 seconds and on focus/visibility,
and discards stale vault/provider generations. `TimeTrackingPanel` and core
command-palette/status/rail adapters own all controls. The one-second readout
is presentation only; persisted duration always comes from native samples.
Daily/weekly summaries intersect actual running segments with local civil
boundaries, including daylight-saving days; weeks start Monday.

`src-tauri/src/plugins/time_tracking.rs` uses macOS `mach_continuous_time`,
Linux `CLOCK_BOOTTIME`, or Windows
[`GetTickCount64`](https://learn.microsoft.com/en-us/windows/win32/api/sysinfoapi/nf-sysinfoapi-gettickcount64).
Each includes suspend time independently of the wall clock. Boot identities
come from `kern.bootsessionuuid`, the Linux kernel boot ID, or Windows
`SystemBootEnvironmentInformation`'s boot GUID. The Windows adapter uses the
verified [32-byte Windows 8+ layout](https://www.geoffchappell.com/studies/windows/km/ntoskrnl/inc/api/ntexapi/system_boot_environment_information.htm);
failure is explicit, never a guessed wall-clock fallback. Boot identities are
hashed separately per plugin and do not expose machine identifiers.

Application restart during the same boot continues the saved checkpoint.
System reboot or continuous-clock regression pauses at the last saved duration
and records a recovery notice. Explicit disable/disable-all/data cleanup first
confirm, then write an authoritative clock cutoff even when a vault is locked.
The package applies that cutoff before recovery and keeps a barrier against
queued pre-disable mutations. Updates, settings reloads, and ordinary shutdown
retain the running checkpoint.

Stopped-session corrections require a revision and reason and preserve exact
before/after values. Corrected duration is attributed from the corrected start,
replacing pause details. A single value stores at most 500 sessions, 512 segments
and 32 corrections per session, with space reserved below native storage limits
for checkpoints/stops. CSV/JSON exports contain current-vault records and audit
history. CSV formula-like cells are neutralized without altering JSON values.
Native exports validate bounds and recheck permission, vault, and encryption
state after an asynchronous save dialog before an atomic write. Session
metadata and exports are outside vault encryption; the UI and guide state this.

The additive `clocks` contract in the SDK's `src/clocks.ts` provides a
separate global model without a vault scope or document. Time tracking 0.2.0
registers both providers; `ClockPanel` composes Timer, Countdowns, Alarm, and the
existing Notes panel. The plugin-owned `clocks.v1` store contains one stopwatch,
32 countdowns, 32 alarms, native duration anchors, revision/occurrence identities,
and bounded delivery state. Models are capped at 128 KiB. Empty queries do not
create storage or issue notifications.

`useClocks` shares request serialization and generation guards with note
tracking. Its one-second heartbeat samples near deadlines, after wall-clock
drift, on focus/visibility, and at 30-second checkpoints. Duration modes use
continuous time; alarms intentionally use civil schedules. The shared SDK
`civilTime.ts` preserves Reminders' time-zone/DST resolution and recurrence
rules. Daily alarms skip nonexistent future civil occurrences. Five-minute
snooze is an explicit instant override. A closed or sleeping application cannot
issue an alarm; the next available host check catches it up.

Clocks-enabled metadata-only workers survive vault switch/lock, while note
requests and returned note metadata remain vault/unlock guarded. Clocks cannot
be combined with structured-viewer, kanban-board, task-list, note-graph,
calendar, diagram-renderer, or code-intelligence capabilities. SDK and native
manifest validation enforce this boundary. Old note-only workers retain their
content-scoped lifecycle. Confirmed disablement samples one native cutoff and
writes both applicable `TIME_TRACKING_STOP_KEY` and `CLOCKS_STOP_KEY` markers
before unloading. Clocks apply their marker before recovery, pause the
stopwatch, cancel countdowns, disable alarms, and reject older queued actions.

Notification dispatch requires `notifications`; requesting native sound also
requires `clocks`. The host persists `sending` before dispatch and correlates
completion by provider generation, kind, ID, and occurrence. More than five
overdue alerts use one system summary without removing individual banners.
Interrupted dispatch becomes an explicit uncertain failure on restart rather
than an automatic duplicate. OS acceptance is not proof of delivery.
`ClockSound` creates WebAudio only after a gesture, repeats a local tone while
unmuted alerts ring, and disposes oscillators, intervals, and contexts.
`ClockBanners` keeps dismiss/snooze/sound actions available while locked without
revealing note metadata. Clock names and schedules are outside vault encryption.

The frozen Welcome `plugins-v5` inventory adds only the time-tracking exercise.
Earlier inventories/marker bytes, edited files, and previously deleted samples
remain unchanged. Locked additions wait for unlock and are written encrypted.

### Reminders

The additive API version 1 `reminders` permission accepts one declarative
provider per plugin and requires the separate `notifications` permission. Its
registration contains a namespaced ID, title, bounded default snooze interval,
target parser, vault-scoped query, and typed mutation callback. The worker
receives no DOM, Tauri object, absolute vault path, encryption key, timer, or
native notification API. The native notification permission is checked again
for every host delivery request.

Each vault row owns a random durable `plugin_scope_id`. It is exposed to the
renderer as opaque `pluginScopeId` and crosses only the reminders protocol, so
plugin storage can partition records without receiving `vaultPath` or a
reusable SQLite row ID. Migration 17 backfills existing vaults with distinct
random scopes and preserves the scope when a known vault is reopened. Deleting
a known-vault row cannot cause a later vault to inherit its reminder records.

`denote.reminders` stores one versioned value per opaque scope in the existing
plugin storage namespace. A vault is capped at 128 reminders and the serialized
value is kept below the native 256 KiB per-value ceiling. Corrupt or oversized
state fails visibly. Clearing plugin data removes every scope; ordinary
disablement preserves state. Storage schema version 3 migrates version-1 rows by
adding recurrence, snooze, completion, and dismissal fields, and migrates
version-2 rows by adding completion and dismissal fields. A target can be
standalone or contain only a vault-relative note path, display filename, target
kind, and optional source line. Heading and task body text is used for the
transient chooser but is not copied into plugin storage.

A schedule is either a wall-clock civil `YYYY-MM-DDTHH:mm` plus IANA zone or an
absolute snooze override plus its display zone. The worker resolves wall-clock
times from independently sampled zone offsets, chooses the earlier instant when
a fall-back hour repeats, and rejects a spring-forward gap. Recurrence retains
the base schedule and adds a bounded interval in minutes, hours, days, weeks,
months, or years. Minute/hour recurrence advances exact elapsed instants.
Day/week/month/year recurrence advances civil time; month/year arithmetic clamps
to the last valid day, and a local time inside a spring-forward gap skips that
occurrence. Models expose the derived epoch only as scheduling data; changing
the machine's current zone does not rewrite the stored civil intent.

The renderer owns one reminder scheduler across all active providers. It
requeries on activation, vault change, focus/visibility return, and every 30
seconds; timers are wake-up hints rather than the source of truth, so long
future delays, sleep, throttling, and clock changes cannot overflow a single
`setTimeout`. Every query and mutation is serialized by
`(workspaceScope, pluginId, providerId)` and guarded by a generation captured
before each await. Disablement or a vault switch invalidates follow-up writes.
Delivery IDs additionally prevent duplicate in-process attempts.

Before native dispatch, the worker persists `delivering` and increments the
attempt count. Accepted dispatch becomes `notified`; a command error becomes
`failed` with a bounded written message and manual retry. A worker or app crash
can therefore cause at most one duplicate request: a `delivering` record older
than two minutes returns to `scheduled` during the next query. Automatic
delivery processes only scheduled due records; failed records retry only after
an explicit action. More than five overdue records use one summary system
notification while each record remains individually actionable in the panel.
Create and update mutations replace the complete title, optional target,
schedule, and recurrence transactionally. Snooze overrides only the current
occurrence. Dismiss moves any reminder or series into the Dismissed archive;
restore reactivates it, advancing an overdue recurring series or returning an
overdue one-time reminder to attention. Complete moves a one-time reminder into
Completed. Completing a recurring reminder creates a bounded completed snapshot
with a host-issued ID and advances the live series. Advance skips a recurring
occurrence without recording completion. Remove permanently deletes any stage.
Copy is host-owned form state: it prefills a new create mutation and never
duplicates a stored ID or archived state.

Tauri's desktop notification backend has no portable action buttons, click
callback, or native future schedule. The host therefore uses immediate
best-effort native notifications and keeps the Reminders panel authoritative
for edit, optional **Open note**, **Snooze**, next occurrence, deletion,
dismissal, completion, restore, copy, and retry. Completed and dismissed rows
never contribute to attention counts or banners. The scheduler records one
in-memory bump per
`(workspace, provider, reminder, dueAt)`, displays at most three persistent
host-rendered banners, and publishes the attention count to the activity rail.
Closing a banner does not mutate the reminder. A successful dispatch means the
platform accepted the request, not that Focus, Do Not Disturb, lock-screen
policy, or notification-center settings displayed it. Disabling removes the
contribution, interval, banners, and badge immediately; an already submitted OS
notification cannot be recalled portably.

### Note graphs

The additive API version 1 `note-graph` permission accepts one stateful
declarative provider per plugin. Its registration contains a namespaced ID,
title, an `index` callback, and a `query` callback. It contains no React
component, HTML, CSS, editor object, absolute path, native capability, network
handle, or write service.

While the graph view is active, the host builds a local graph snapshot from the
same bounded vault documents used by search. Each document sent to the worker contains only its
vault-relative path, display title, current saved source, and normalized tags.
MDX, binary content, PDFs, non-Markdown files, and anything in a dot folder are
excluded, even while search includes dot entries. Transfer is
capped at 5,000 documents, 256 KiB per source, and 8 MiB of source in total;
the active note takes priority when the cap is reached. Index work is split into
requests of at most 256 documents and 512 KiB of source so accepted worker
operations remain below their timeout; removal-only batches carry at most 512
paths. The request also reports skipped or truncated input.

The first request for a provider or workspace is `replace`; later requests are
`update` deltas containing only changed documents and removed paths. The host
compares source, title, and tags, then serializes requests through the existing
worker message queue. A failed delta leaves the previous snapshot current and is
retried rather than being reported as indexed. Vault changes force replacement.
A workspace/provider-scoped host coordinator owns that queue and last completed
snapshot independently from mounted React surfaces. Switching between the
sidebar and full graph tab, or temporarily opening a note over the graph tab,
therefore reuses the completed worker index and cannot interleave partial
replacement chunks from separate panels.

Queries contain only a global/local scope, optional active vault-relative path,
optional folder and tag filters, `all` / `only` / `connected` orphan selection,
and local depth 1–3. The returned model is capped at 500 unique note nodes and
2,000 unique directed edges. Every edge must reference returned nodes; paths and
IDs must be unique and display-safe; counts, distances, orphan state, active
identity, notices, and truncation are validated independently in both worker and
host. Invalid registration, request, or output terminates the runtime.

The renderer owns the activity-rail entry, labelled filters, Global/Local and
graph/list controls, deterministic radial layout, zoom, keyboard list,
announcements, and host file opening. The SVG plot is presentation-only and
hidden from assistive technology; the searchable list exposes the same notes
with one roving Tab stop, Arrow/Home/End movement, and native button activation.
No graph model can name an absolute path or navigate outside the current vault.

Each mounted visual graph reconciles the declarative model into a host-only
mutable force state. Surviving node positions and velocities remain through
filter/model updates; new nodes use deterministic local-ring or global
golden-angle seeds. Directed edges become deduplicated physical springs.
Per-frame work is bounded by nodes, edges, and local spatial-grid pairs rather
than all node pairs. When any notes are linked, linked notes repel more strongly
than unlinked ones, so the linked cluster spreads out and unlinked notes pack
toward the edge. Center/ring attraction, spring distance, collision,
repulsion, damping, cooling, and view-bound forces cannot modify the provider
model or vault.

Note titles render in their own layer above every dot and ignore the pointer; a
transparent target in the note's group keeps the title clickable. Titles are
placed by priority (selected note, open note, then most connected), and any
title that would overlap one already placed is left out.

Pointer capture converts client coordinates through the SVG's letterboxed
640×520 viewBox and current center zoom. A dragged node is fixed to that graph
coordinate while the solver continues, so its neighbors follow; movement above
the click threshold suppresses file opening. Release reheats a short settling
phase. The solver publishes at a bounded frame cadence and stops when its energy
cools. With `prefers-reduced-motion`, bounded steps are applied synchronously on
model/drag changes and no post-action animation continues. The semantic note
list remains the equivalent non-spatial navigation surface.

The sidebar contributes an explicit host action that creates or focuses one
`note-graph` transient `EditorTab` per provider. Its host-only metadata contains
the plugin/provider IDs and the current Local anchor. The virtual path is never
resolved as a vault file. Like transient diff tabs, graph tabs are excluded from
autosave, file references, search/recent statistics, and persisted tab sessions,
while ordinary tab reordering, grouping, pane movement, docking, and close
behavior continue to apply. The full tab renders the same bounded provider and
snapshot in the editor pane. Choosing a node updates its Local anchor and opens
or focuses the note through the host's new-tab flow, leaving the graph tab open.

`denote.note-graph` keeps its parsed note map only in the isolated worker.
Replace parses every supplied note; update reparses only supplied changes and
removes named paths. Inline links plus full, collapsed, and shortcut reference
links use first-definition-wins semantics. Relative and root-relative targets
are percent-decoded and resolved against the current indexed path set with exact
case first and an unambiguous case-fold fallback. External schemes, images,
fragment-only targets, vault escapes, malformed encoding, and self-links are
ignored. Existing raw targets are resolved at query time, so adding or removing
a note can connect or disconnect unchanged source without reparsing it.

Global queries rank bounded output by connection count. Local queries use an
undirected breadth-first neighborhood of the active note and rank by distance
before connection count. Incoming and outgoing counts and orphan status are
computed across the complete bounded index before presentation filters and
output limits are applied. Resolution is cached between queries and rebuilt only
after an index change, with at most 100,000 resolved links retained for degree,
adjacency, and filtering work. Exhausting that analysis budget is explicit.

Note-graph workers are stopped while no workspace content is available or an
encrypted vault is locked, then restarted from the verified installed package
after unlock. A vault switch or lock withdraws the contribution and
force-terminates the graph worker instead of queueing deactivation behind an
index operation; an enabled plugin then starts cleanly for the current
workspace. Closing the sidebar or graph tab releases that host model; plugin
disable/update/removal/crash and application teardown release the worker index
and every derived layout. The capability exposes no edit operation, so enabling,
using, disabling, or removing it cannot change Markdown.

### Sandboxed diagram renderers

The additive API version 1 `diagram-renderer` permission accepts one declarative
registration per plugin: namespaced ID, title, and lowercase fence languages.
The manifest must separately declare one `dist/` renderer entrypoint distinct
from the worker entrypoint. Package validation, preparation, persisted state,
startup recovery, and every read independently path-check and SHA-256-check
both executables. A registration without permission or a declared module,
duplicate language ownership, malformed output, or post-install modification
terminates and removes the plugin.

All plugin worker and diagram-renderer entrypoints are individually limited
to 10 MiB during packaging, native installation, startup validation, hashing,
and runtime reads. Compressed and expanded packages retain their separate
25 MiB total limits.

The activation entrypoint remains in the ordinary DOM-free plugin worker and
registers metadata only. It does not import Mermaid. When a matching fenced
block needs rendering, the host reads the separately verified module and loads
it once into a `sandbox="allow-scripts"` iframe without `allow-same-origin`. The
fixed bootstrap accepts no plugin HTML. Its exact source SHA-256 is allowlisted
by both the application and frame CSP, so the same static inline module works
in Vite development and packaged builds without `unsafe-inline`. The frame
allows only that bootstrap, the short-lived Blob-URL renderer module, and inline diagram
styles; it denies image, font, connection, object, base, and form sources. The
verified module has a 30-second initialization bound and is reused for serial
renders only within that editor scope. One thousand requests may wait, because a
page can show hundreds of formulas. Each
diagram keeps a separate five-second watchdog; timeout or cancellation destroys
the sandbox before another request can use it. Tab close destroys its scope's
sandbox immediately, including while initialization is still pending.

`denote.mermaid` 0.3.0 bundles exactly Pele 1.12.0 in the downloaded renderer
package and retains its Denote 0.5.2 minimum. Pele has no runtime dependencies;
Mermaid.js, its parsers/layout engines, plugin-local DOMPurify, and KaTeX leave
the current plugin graph. The independent host sanitizer uses DOMPurify
3.4.18. Older archives retain their immutable bytes, licenses, and source
provenance.

Pele renders synchronously inside the same opaque iframe and existing
initialization, queue, cancellation, and five-second watchdog boundaries.
Options explicitly disable links and images, omit custom icon/math resolvers,
preserve source direction with `autoDirection: false`, and set the existing
source, edge, and SVG limits. IDs use the existing deterministic source/theme
seed. Math stays literal TeX, matching the prior strict renderer; no foreign
objects or separate typesetter are introduced.
Preflight accepts YAML frontmatter only when it contains a bounded scalar
`title` and optional Gantt `displayMode: compact`; nested configuration,
unknown keys, tags, anchors, and aliases are rejected. Init directives, links,
callbacks, HTML labels, images/icons/custom shapes, external or scriptable
protocols, and custom style directives are rejected. The existing detector-family
allowlist is retained; new upstream diagram families are not enabled
automatically, and internal info/error diagrams remain unsupported.
Pele targets Mermaid 12.1 syntax rather than full Mermaid.js 12.2 compatibility.
It uses its own layout, so positions, spacing, and edge paths can differ.
Denote's base palette is supplied as private sandbox-local CSS variables.
Before removing styles, the renderer snapshots computed presentation attributes,
including gradient-stop colors and rounded corners, and normalizes quoted local
paint references to `url(#id)`. A theme-colored background rectangle keeps
dark-theme labels readable when exported onto a light page. Exported SVG therefore needs
no application CSS or unresolved variables. Chart palettes keep percentage-label contrast in both
themes; high contrast uses system colors.

The sandbox returns only a bounded result union. Errors contain a fixed code,
bounded message, and optional positive line/column. Success contains SVG,
diagram type, and an 80-character accessible name derived only from explicit
`%% denote:title:` metadata or the generic label. The host validates the union,
then a separate DOMPurify instance applies an explicit SVG tag/attribute
allowlist and removes links, images, use references, foreign objects, scripts,
animation, event handlers, URL-bearing attributes, and unsafe CSS. It also caps
the sanitized tree at 10,000 elements and 2 MiB. Only this sanitized value may
enter the cache, clipboard, or native export command.

Display uses a second `sandbox=""` scriptless iframe with its own no-network
CSP, preventing plugin or generated CSS from reaching the host document. The
figure, controls, focus, announcements, source editor, copy, export, themes, and
errors are host React. Source stays in the existing Lexical code node and is
never sent back as transformed Markdown.

Source is capped at 32 KiB, 1,000 lines, 4 KiB per line, 500 statements, and
300 edges. Successful derived content uses a 32-entry/16-MiB LRU scoped to open
editor tabs; failures are neither retried nor cached. Tab close clears its
scope. Vault switch clears all derived output. Locking an encrypted vault stops
diagram workers and clears contributions; disable, update, removal, crash, and
teardown destroy sandboxes, module references, listeners, queued work, and
caches before ordinary fenced-code rendering resumes.

The native plugin manager embeds only `plugins/catalog.json`. Plugin
artifacts remain separate GitHub Release assets and are downloaded over HTTPS after
approval. The native core verifies the catalog size and SHA-256 digest before
extracting a gzip-compressed tar archive. Extraction rejects absolute paths,
parent traversal, symlinks, hard links, and special files. The packaged manifest
must match the catalog ID, version, API version, and permission payload. A
same-filesystem rename commits the staged package atomically.

### Bundled tool supply chain

`bundled-tools.lock.json` is the immutable release input for Git 2.55.0, Git for
Windows MinGit 2.55.0.5, and GitHub CLI 2.99.0. It pins source tags and commits,
archive and detached-signature URLs, redirect hosts, exact sizes and SHA-256
digests, signature or SLSA attestation identities, executable and license paths,
corresponding source, notices, and SPDX SBOM digests for Linux x64, macOS x64
and ARM64, and Windows x64.

`scripts/bundled-tools.mjs` performs bounded HTTPS downloads without `latest`,
retries transient download failures within four attempts from the original
locked URL without relaxing redirect, size, or digest checks,
validates signed tag metadata or GitHub artifact attestations, rejects unsafe
tar/ZIP paths and entry types, enforces expanded-size limits, builds upstream
Git with deterministic locale/time inputs on Linux and macOS. Apple builds
discard inherited `SDKROOT` while resolving the active SDK and clang through
absolute `/usr/bin/xcrun --sdk macosx`, preserving an intentional
`DEVELOPER_DIR`. No SDK version is pinned: the selected Xcode installation on
the build host supplies its active `macosx` SDK. The resolved SDK must be an
existing directory and clang must be an existing file; both are then passed
explicitly as `SDKROOT` and `CC` to configure and make so a stale launcher
environment cannot select or poison the toolchain. It installs MinGit on
Windows, normalizes permissions, checks the expected tree, and version-probes
both programs. It then stores each target tool tree as a deterministic
gzip-compressed release asset, preserving Git's symlink aliases instead of
expanding each built-in into another multi-megabyte copy. The installer receives
only the target integrity manifest and legal material. That manifest pins exact
release-asset URLs, archive and executable bytes, and redirect hosts. `build.rs`
anchors its digest into the native binary; preparation rejects combined tool
assets above 96 MiB.
After exhausting transient failures for a canonical GitHub release URL,
preparation may resolve the identical locked asset through the official API.
Non-redirecting release metadata is capped at 1 MiB and must match the exact
repository, tag, asset name, original browser URL, uploaded state, size, and
published digest when present. Only the matching repository's numeric asset
endpoint is accepted; bounded retries, approved redirects, byte size, SHA-256,
and subsequent signature/attestation checks remain mandatory. Permanent or
integrity failures never use this transport recovery. API failure remains a
failure, not an unverified mirror or a changed immutable origin.
GitHub metadata and asset API credentials are sent only to
`https://api.github.com`, never a browser download URL or redirected CDN.
Preparation prefers `GH_TOKEN`, then `GITHUB_TOKEN`, then the `github.com`
credential stored by GitHub CLI, and uses anonymous access only when none is
available.

Inspecting settings does not download a Bundled tool: it reports the locked
version and `not downloaded` status. When and only when Bundled mode is selected
and an action first requires that tool, the native resolver follows the signed
HTTPS redirect allowlist, enforces the exact download size, verifies SHA-256,
checks every archive entry and link target against the expected tool root,
enforces entry and expanded-size bounds, and extracts to a random app-data
staging directory. It then verifies and probes the executable, writes a
completion marker, deletes the downloaded archive, and atomically renames the
result into a digest-addressed cache. System, Custom, and Disabled never enter
the downloader. An interrupted or corrupted cache is reported explicitly and
never causes fallback.

Release jobs prepare the target assets and metadata before Tauri packaging.
Non-macOS builds pass Tauri's `--no-sign` option only while updater provisioning
is disabled. macOS preserves configured Apple signing or selects complete
ad-hoc signing independently of updater provisioning; the final app is signed
before DMG/updater creation. Enabled updater builds generate the required
Minisign signatures. Apple Developer ID signing/notarization and Windows
Authenticode credentials remain unconfigured by default. The jobs still
smoke-test tools from the
installed Debian package, mounted DMG, or administrative MSI image, publish
checksums, notices, SPDX SBOMs, the exact Git corresponding-source archive and
signature, the on-demand target tool archives, and GitHub build-provenance and
SBOM attestations. Release checksums enumerate
only the package files that publication uploads. The public checksum file uses
their release-asset filenames, while the attestation input keeps one subject per
SHA-256 digest because GitHub rejects repeated digests in a single statement. Installed-package
smoke tests assert that tool archives are absent from the installer. The Tauri
bundler adds a prebuilt GStreamer plugin for `asset://` media to every DEB and
RPM; Denote builds without the asset protocol and never loads it, and the Linux
job verifies the packaged file against the pin in
`scripts/linux-gstreamer-plugin.mjs` and publishes its notice and SBOM. The build
checks out this release helper from the workflow commit separately from the
immutable release source, so a manual retry can repair release infrastructure
without moving an existing tag. Its explicit SLSA predicate records both the
workflow ref and commit that performed the retry and the immutable release tag
and source commit that produced the artifacts.

Downloaded entrypoints are read only for transaction-prepared or enabled
plugins and passed to a Vite-emitted module worker as a data-URL module. The typed
worker bootstrap blocks ambient network, nested-worker, broadcast, and browser
storage globals before importing the self-contained plugin bundle, then exposes a
bound private `MessagePort`. The worker shares the application origin but has no
DOM or direct Tauri bindings; the CSP denies direct network connections, and the
host terminates the worker on invalid protocol messages or timeouts. When a
request timer fires late because the page was paused, for example during sleep,
the plugin gets five more seconds to answer before the request fails. Messages are
scoped to the plugin ID by the host, so plugin code cannot choose the ID used for
native storage or keychain calls.
Activation bundles resolve conditional package exports with the `worker`
condition, preventing a dependency from selecting a browser-only DOM build.
Separately declared diagram-renderer bundles retain browser resolution for
their reviewed opaque iframe runtime.
Command and source-control contributions require the plugin ID prefix, remain
staged until activation succeeds, and disappear when the worker terminates.
Source-control model updates use the original registration handle and do not
re-register the provider.

The additive API version 1 `emoji-picker` capability accepts one bounded
declarative picker per plugin. The SDK and runtime both validate field shapes,
IDs, labels, Unicode graphemes, variants, settings-key references, entry counts,
and total bytes. Registration is staged until activation succeeds and is
withdrawn immediately when deactivation or failure starts. Delayed messages from
a replaced worker cannot register contributions in its successor.

The host owns emoji indexing, search, shortcode context, toolbar/palette
commands, keyboard handling, and editor transactions. The plugin receives no
query, surrounding text, selection, file identity, editor object, or insertion
callback. The permission grants no native workspace, network, filesystem, or
encryption-key access. Rich Lexical and source CodeMirror adapters capture
selection and document identity and insert complete Unicode sequences only on
explicit acceptance, using ordinary undo history. Code and composition contexts
suppress automatic suggestions.

Emoji suggestions publish only to their own surface; the workspace subscribes
to the picker-open boolean, not individual matches or keyboard highlights. The
local prefix index is prepared during browser idle time after a contribution
becomes available, or synchronously on first use if the picker is opened sooner.
Common words stop adding postings after their first eight matches. Picker
filtering is independent of favorites, tone, and keyboard selection; only the
visible page resolves variants. Dataset-membership validation is cached by
installed entries, so preference writes never rescan the full catalog.

Ordinary editor changes perform only selection bookkeeping and a bounded
shortcode-prefix check. Until a candidate or emoji surface exists, they skip
emoji host calls, focus/DOM inspection, permission checks, lookup, and settings
work. When no enabled plugin has the `note-events` permission, the workspace also
skips building tab snapshots and broadcasting note events entirely. Focus events
establish the active editor rather than rediscovering it on each character.
Dismissal and insertion return to this idle path. Exact-source history indexes
snapshot lengths first, avoiding full-note string hashing for ordinary appends;
editor line-ending detection and history allocation run once per editor rather
than once per render.

Rich emoji insertion reuses the reference analysis tree only when its source
matches exactly. Translated or masked content still parses independently.
Selection mapping reuses that tree, repeated entities decode once per projection,
and the resulting document is still parsed to confirm the intended visible-text
change. An exact-source insertion bypasses the normal serialization repair pass
while refreshing TOC and thematic-break snapshots for later edits and undo/redo.

Recent/favorite Unicode strings and the chosen skin tone use three declared
plugin setting keys. Preference writes validate dataset membership, serialize
per plugin, merge the current settings, and guard runtime/workspace identity.
Settings mutations invalidate queued writes and wait for issued writes before
reset, disablement, or cleanup. These host-owned preference updates do not
restart the worker. Explicit settings changes still use the ordinary restart
flow. No emoji implementation or dataset is imported into the desktop bundle.

Plugin state lives in `plugins/state.json` under application data. Package code
lives under `plugins/packages/<plugin-id>/<version>/`; transient downloads use
application cache. Startup removes orphaned downloads and packages for disabled,
unknown, missing, or incompatible plugins. Settings and generated state are
namespaced separately and retained by default when code is disabled. Credential
keys are tracked only to support explicit cleanup; credential values live in
the operating-system keychain. A separate `plugins/credentials.json` write-ahead
journal preserves cleanup discovery if the main state file is corrupt. State
updates use copy-on-write atomic persistence, and a process-lifetime file lock
plus the single-instance plugin prevents concurrent writers.

Approved permission records and the artifact/catalog identities last accepted
by the user remain as inert metadata after code is disabled or removed. They are
consulted only for enabled plugins to mark an independently changed catalog entry
update-available and qualify it for the explicit **Update all** flow. Disabled
plugins never report an update; recovery removes their stale update flags without
discarding approval metadata. Runtime authorization still requires the plugin to
be enabled. For enabled plugins, native state also records the installed
manifest. Startup validates that manifest, its approved
permissions, and the recorded entrypoint digest against the versioned package,
then continues running it under those installed permissions when a newer catalog
entry appears. Bulk update captures the eligible list, stops one old runtime,
stages the new version beside it, starts the new runtime under the latest full
manifest permissions, and commits the replacement before pruning superseded
code. Rollback removes only the staged version and restarts the installed
runtime. Failure of one is reported without selecting or mutating another.

The catalog is compiled into the desktop release. Catalog additions, update
metadata, and revocations therefore require an application update in API version
1. A changed catalog entry marks the plugin update-available but does not disable
or delete a valid installed version. The latest package substitutes for it only
after **Review and update** or **Update all** completes. Disabled packages,
tampered packages, incompatible installed versions, and explicitly revoked
installed versions are still removed during recovery.
Catalog updates are independent per plugin. `npm run update:plugin` changes only
one plugin's catalog entry, atomically, refuses different bytes for a version
already in the catalog, and never bumps a version or publishes anything. Each
plugin repository's CI rebuilds its published version and compares it byte for
byte with the release asset. Catalog `provenance.sourceCommit` identifies source
provenance, not an archive-bearing commit, so no binary Git object is required.

Deleted entries move to `.denote/trash` inside the vault. The sidebar restore
action returns them to their original path, choosing a non-conflicting restored
name when necessary. Empty Trash permanently removes both hidden files and
their plugin-free metadata after explicit confirmation.

## Vault encryption

Encryption is a vault-level, optional state. Denote generates a random 256-bit
data key and stores only wrapped copies in `.denote/encryption.json`. The
password wrapper uses Argon2id with a per-vault salt. Ten high-entropy,
one-time recovery codes each have an independent salt and wrapped copy of the
same data key. Successfully using a recovery code removes its slot from the
manifest before the vault is unlocked.

File contents use chunked XChaCha20-Poly1305. New files use 4 MB chunks to reduce
allocation, AEAD, and write-call overhead; existing 1 MB chunk files remain
readable. Every chunk has a nonce derived from a random per-file prefix and its
chunk index, and
authenticates the file header and index as additional data. Streaming
transforms use the same atomic replacement path as ordinary saves, so large
files do not need to fit in memory. Existing version-one whole-file ciphertext
remains readable.

The manifest records `encrypting`, `encrypted`, or `decrypting`. Each file and
history row is transformed atomically and checked before work is repeated, so
an interrupted operation resumes after password or recovery-code unlock.
The manifest is removed only after every encrypted file and history record has
been decrypted. Denote Trash is encrypted with the rest of the vault; only the
manifest and internal lock files remain plaintext control data.

The unwrapped data key lives only in zeroizing native memory while the vault is
unlocked. Search, previews, history, saves, and attachments cross the native
boundary as plaintext only after unlock. Tabs, history previews, replace
previews, and the in-memory search index are cleared when the vault locks.
Unlock, explicit lock, and application exit also sweep files created externally
while Denote was not actively writing.

Paths are intentionally not encrypted. Filenames, folder structure, file sizes,
timestamps, trash paths, counters, bookmarks, customized tag labels/colors, and
other non-content metadata remain observable. The application-data SQLite file
is not a password vault: revision contents are encrypted, but operational
metadata is not. Encryption also does not protect plaintext already exposed to
another process while the vault is unlocked.

SQLite connections enable secure deletion. Completing initial encryption
checkpoints and truncates the WAL, then vacuums the metadata database so prior
plaintext revision rows are not left in active database pages. This cannot
erase independent backups, filesystem snapshots, journal history, or storage
device remnants created before encryption was enabled.

## SQLite metadata

The application-data database stores:

- known vaults and the most recently opened vault;
- per-note open, edit, and save counters and timestamps;
- each vault's persisted rich-text/source preference;
- an optional vault-relative Markdown path that overrides the root
  `.denote.md` welcome convention;
- serialized file-tree caches for previously opened vaults;
- each vault's restore-tabs preference and validated serialized pane, layout,
  size, tab, and group session;
- bookmarks, per-folder pins, and explicit sibling ordering;
- per-vault tag color overrides keyed by normalized tag;
- the previous 10 distinct saved contents per note, encrypted when vault
  encryption is enabled;
- trash records used by restore;
- stable explicit/implicit project and workspace IDs and vault-relative paths,
  including unavailable roots and children;
- one random durable plugin-storage scope per known vault, never derived from
  its path or reusable SQLite row ID;
- per-vault Git-project-suggestion dismissal.

Schema changes are tracked in `schema_migrations`. Markdown remains authoritative
if the metadata database is removed.

Tree ordering is evaluated independently for each parent folder: pinned entries
come first, then explicit custom positions, then the folders-first/name fallback.
The up/down controls reorder only inside the selected entry's pinned or unpinned
section, so ordinary entries cannot move above pins accidentally.
Dotfile visibility is a global renderer `localStorage` preference that defaults
to visible, with an optional device-local override per vault path. Available
code project and workspace roots always show their dot entries and the folders
that lead to them. The iterative visible-row and expansion helpers omit dot
entries and dot-folder subtrees only while rendering; the native tree and stored expansion
paths remain unchanged.

The vault switcher reads the 50 most recently opened rows from SQLite and opens
them by trusted database ID rather than accepting a new arbitrary path from the
frontend. Missing folders remain visible but disabled. Switching uses the same
save/attachment flush barrier as closing the application, clears the prior
vault's tabs and search index, seals an unlocked encrypted source vault before
discarding its key, and then either opens the target workspace or its password
screen.
Installed bundles register the `denote` custom scheme through Tauri's deep-link
plugin. The single-instance plugin is registered first and forwards Windows and
Linux launches into the running process; macOS delivers the same URL event.
The renderer subscribes only after initial vault restoration, serializes
startup and runtime links, and sends each complete URI to Rust. Rust accepts
only a query-free, fragment-free `denote:///` URL containing an existing regular
local file, converts percent encoding natively, and matches the most-specific
available known-vault root. The frontend receives only that trusted vault ID and
vault-relative file path, then uses the ordinary save, switch, encryption, and
pending-file flow. If no known root contains the file, Rust opens the native
folder picker at the target's parent and requires the selected canonical folder
to contain the target before registering and opening it; cancellation does not
change vaults.
The built-in guide is always included in this list and labeled separately.
User vaults can be removed from SQLite only, or moved to the operating system
Trash before their metadata is deleted. The current vault, built-in guide,
filesystem and mount roots, shallow system paths, the home folder,
symlinks/reparse points, and ancestors of Denote's application-data directory
are rejected as deletion targets.

A full vault scan serializes the ordered file tree into SQLite. Known-vault open
commands deserialize that cache, overlay current bookmark/pin/order metadata,
and return immediately. The frontend releases the switch barrier without
waiting for content indexing, then performs a generation-guarded full disk scan
and bounded search-index reconciliation in the background. Missing or invalid caches fall back to a
full scan once and are replaced. Pending filesystem recovery operations also
force a full scan before a cached tree can be used.

Welcome target resolution does not depend on the cached tree. Rust checks the
root `.denote.md` path directly and returns the explicit and effective paths in
the workspace snapshot. An explicit Markdown-file choice wins, followed by
`.denote.md`, then the built-in vault's legacy `Welcome.md`; other vaults have no
automatic target. The frontend opens that target only when no saved tab session
or requested cross-vault file is being restored. Read or parse errors use the
ordinary editor error surfaces and do not block the vault or fall through to a
lower-priority target.

Full tree, search-document, editable-document, and global filename scans run on
Tauri blocking workers after capturing the active vault/key, so they do not hold
the global workspace guard or the native UI thread. Each full tree scan reserves
a per-vault generation in SQLite and updates the cache only if that generation
is still current, preventing an older concurrent scan from replacing newer
results.

Individual note, PDF, and image reads, note saves, edit tracking, and last-vault
restoration also use asynchronous commands backed by the blocking pool. A
JavaScript invoke promise alone does not move a synchronous Rust handler off the
UI dispatcher. File commands capture the expected vault identity before queueing,
then acquire the workspace access guard inside the worker and reject a switched
vault before touching its files. The guard and zeroizing key remain alive through
the operation, preserving save, switch, and encryption boundaries. Last-vault
restoration retains its exclusive guard on the worker. Real MockRuntime IPC tests
hold that guard from another thread and enforce a dispatch-responsiveness budget.

Rename, trash, and restore operations are recorded in a recovery journal before
the filesystem move. Opening or refreshing a vault reconciles any operation
interrupted between the move and metadata commit.
Renames and moves rekey an explicit welcome path transactionally. Moving that
path or an ancestor to Denote Trash clears the override.
Denote directory rename and move operations similarly rekey equal and descendant
project/workspace paths without replacing their IDs. Trash deletes affected
project/workspace metadata transactionally. Restore does not recreate those
records directly; a restored direct child of a still-marked workspace is later
discovered as a new implicit project.

## Search

Rust scans regular files up to 10 MB and returns normalized search documents.
Dot entries are skipped at any depth, so `.obsidian` and similar folders use no
budget. The explicit search filter passes `include_hidden`, which admits them
except `.git` and `.denote`. Vault-wide replace and cross-vault filename
discovery always skip them. Link rewriting reads other dot folders, such as
`.github`, but not `.git` or `.obsidian`. Binary content is indexed in its
Base64 representation. Unreadable files are
reported and skipped individually; the automatic index stops at a 64 MB
aggregate content budget.
PDFs are excluded from this generic content index and from editable-document
replace batches. Filename discovery in the command palette still finds them,
while the active PDF toolbar owns text-layer search.
The inventory lists visible notes first, then other visible files, then
requested dot entries, so large non-note files cannot displace notes from the
budget. Plugin projections receive `visibleNoteBatch`: visible Markdown only,
with the skips and truncation that concern it.
The workspace inventory drives native reads in batches of at most 128 file
paths and roughly 512 KiB of predicted payload; a larger permitted file travels
alone. Initial loading never requires one vault-sized IPC response. Ordinary
saves and known mutations reread only changed paths or affected subtrees,
including both sides of a rename and any link-rewrite results. Targeted reads
query only the relevant SQLite statistics, not the entire vault's statistics.
The remaining global content budget is passed to each native batch.

A dedicated worker builds and queries the in-memory ZBSearch index. ZBSearch provides ranked,
typo-tolerant full-text retrieval; Denote applies metadata filters and a Unicode
substring fallback so mixed-script queries still find local content.
Insertion is split into overlapping chunks of roughly 64 KiB and yields between
batches, including for individual files near the 10 MB search limit. Queries yield
after every 64 KiB scanned, so a newer query can stop an older one. Both yield with a
`MessageChannel` task (`src/lib/yieldTask.ts`): browsers hold nested timers for about
4 ms each, and a microtask would not let the newer request in. Changed
documents replace only their old chunk IDs; unchanged bodies are not tokenized
again, and metadata-only changes do not rebuild their text entries. Mutations
are serialized, superseded queries cancel, and replies contain compact paths,
scores, snippets, and ranges that the host hydrates from its current snapshot
rather than cloning full note bodies back to the UI.

`VaultSearchDocuments` retains unchanged document identities, enforces the
64 MiB budget across deltas, and guards native reads with scope and deletion
revisions. A file removed while a scan is in flight cannot reappear from that
scan. Full external refreshes reconcile the current index rather than recreating
it. Vault lock/switch and unmount release the worker, pending requests, snapshots,
and metadata overrides.

Graph and task-list host projections reuse unchanged per-note records and native
UTF-8 byte counts, and stop normalizing beyond their existing caps. Their
existing provider coordinators still send serialized changed/removed deltas.
Calendar projections likewise reuse per-note metadata; a semantically unchanged
calendar snapshot retains its identity rather than triggering another query.
Created/modified dates still refresh when their actual indexed values change.
No downloadable plugin input contract or release identity changes are needed.

Search requests keep text, a location glob, and visual filter
state separate. `*` includes every indexed document; glob matching without a
slash targets basenames (`*.html`), while path patterns and exact relative paths
match the full vault-relative path. Existing inline filters are merged with the
visual filter model before result scoring and filtering.

Command-F on macOS and Control-F on Windows/Linux are captured before browser or
CodeMirror find handlers and open the find bar; with Shift they set the location
to `*` and focus the search-text field. Search expands each ranked file into one result per exact
content-match range, so every result can select and center its specific term in
the active rich-text or source editor. Metadata-only matches remain single
file-level results. Command-H on macOS and Control-H on Windows/Linux open
replace; the macOS native application menu omits its conflicting default Hide
item.

`FindReplaceBar.tsx` renders through a portal into one DOM node that moves to the
focused pane, so its fields survive a pane change. `lib/replace.ts` matches the
source for both counting and replacing. `lib/editorFind.ts` runs the same query
over the rendered text and pairs the two lists after dropping source matches the
page does not show, such as link targets. Matches are painted with the CSS Custom
Highlight API, which leaves the document, selection, and undo history alone.
Typing never switches a note to Source; moving to a match Rich view cannot show
does. JavaScript cannot interrupt a running regular expression, so
`lib/regexProbe.ts` runs each one in a worker with a three-second limit before the
main thread uses it. Replace and undo both save over an exact content hash.
After saving, the open editor shows the new text in place. When it cannot, the app
opens a new editor for the tab by raising its `editorRevision`.

A pane shows one editor and keeps up to four editors of recent tabs hidden behind
it, so returning to a tab is immediate. `lib/recentEditors.ts` drops one when its
tab closes, its note changes, or the vault changes or locks. Hidden editors do not
render and register no host actions.

The folder context menu scopes search with a vault-relative `<folder>/` prefix,
switches the sidebar to Search, and focuses the search-text field. A trailing
slash is matched as a literal path prefix before wildcard parsing, so valid
folder names containing `*` or `?` cannot broaden the generated scope. The
location remains user-editable.

Command-P on macOS and Control-P on Windows/Linux opens a unified command
palette. The frontend contributes contextual action descriptors with labels,
categories, keywords, disabled state, and shortcut text. The same input also
filters filename results, while a dedicated command switches to a file-only
view. Rust walks up to 25,000 regular files across the 50 trusted SQLite-known
vault roots, skips unavailable vaults, symlinks, and each internal `.denote`
folder, and never reads file contents. Selecting a file uses its trusted vault
ID, runs the ordinary save-and-seal switch barrier, and opens the relative path
after the target vault is ready. If that vault is encrypted, the path remains
pending until unlock. An explicitly selected palette file takes precedence over
restoring that vault's previous tab session.

The macOS native menu uses the same command identifiers as the command palette.
Rust emits menu selections to the frontend, which resolves the current command
descriptor before running it so unavailable actions remain no-ops. The menu
keeps Command-H for Denote replace instead of the conflicting default Hide
action, maps Command-W to closing the active tab, and opens Settings with
Command-comma. Shift-Command-W closes the window through the ordinary safe-exit
barrier.

## Replace

Replace previews are calculated from Markdown source rather than rendered
editor text. Current-file replacement uses the open tab content. Vault-wide
replacement flushes open tabs first, then previews all editable files up to 25
MB, including Base64 binary content.
Each selected file is saved with its preview-time content hash, so files changed
externally after preview fail individually instead of being overwritten.
Successful replacement clears the stale preview, keeps the dialog open, and
announces the number of replaced instances.

## Editing

Core Markdown feature checks first look for the syntax they need. Ordinary
prose, inline links, and reference links without angle syntax do not trigger a
host-side full-document parse on each keystroke. Reference snapshots are lazy:
importing reference nodes or explicitly requesting a source snapshot computes
the latest document, rather than reparsing every edit. An edit drops the previous
snapshot immediately, so deleting a large document does not retain its old tree
while waiting for another snapshot request. Syntax that needs
validation still uses the complete parser and existing safety rules.
Each analysis or serialization operation shares parsed trees for identical
source variants, including masked HTML and restored TOCs. Those caches live only
for that operation, never globally or across an editor's history.

Initial reference, TOC, and thematic-break snapshots share the opening analysis
parser instead of parsing the same document independently. The parser itself is
not retained; later reference snapshots remain lazy and discard their previous
tree on source changes. Presentation observers inspect mutation targets and
changed subtrees: ordinary body typing does not rebuild unrelated heading IDs or
TOC decoration, and image normalization is limited to changed images/subtrees.
Tag presentation tracks only styled final-line tags and walks backward from the
last content block instead of copying every editor child. Code-copy controls
rescan only when code-editor structure is added or removed, not for each syntax
highlighting or body-text mutation.

Serialization prepares the next controlled-render analysis with that operation's
existing parser. Only its string/boolean result crosses the prop update, not a
parser, AST, or source-history cache; mismatched external content is analyzed
normally. Frontmatter and comment-only delimiters no longer trigger unrelated
thematic-break or ordinary-angle scans. Approved TOC comments still undergo the
complete structural validation, and actual HTML, details, angle, and reference
syntax keeps its existing safety checks.

Rich/source eligibility is memoized by content, and stable callback bridges keep
MDXEditor plugin configuration from being rebuilt when only parent callback
identities change. Starting debounced outline analysis does not publish an
unchanged cache entry or force a second workspace render per keystroke.
Project line-number overlays retain a stable settings object, so ordinary edits
do not reconfigure CodeMirror. Error-source normalization runs only when that
file has a diagnostic to match.
Unmount cancels deferred autosave, tab-session, and indexing timers and
invalidates stale background requests; normal window closing still flushes
through the existing safe-exit barrier.

Text styling, comments, presentations, speech, diagram renderers, and decorations
change the editor itself, so a new one rebuilds it. `useEditorPlugins` keeps such a
plugin waiting while the focus is in an editor, because a rebuild drops the caret
and the next keys. It joins when the focus leaves. Removals apply at once.
A rebuilt editor stays in the Rich text or Source mode it was in.

Word counting runs in the existing 200 ms-debounced document-analysis worker,
not during workspace rendering. It consumes `Intl.Segmenter` results one at a
time rather than retaining an array of every segment and its source reference;
the existing 200,000-character counting limit remains. The status bar retains
the last count for the same vault/file while typing, never another vault's
count, and reports an unavailable count if analysis fails. Character counts,
live tab content, dirty state, and save barriers remain synchronous. Link and
heading analysis share one parsed tree inside that worker.

Each active Markdown pane owns an MDXEditor instance with rich editing and a
source fallback.
The upstream Source view publishes both text changes and lifecycle/selection
updates, including normalized Rich exports during a mode switch. Denote accepts
Source callbacks only after a real CodeMirror document transaction, not its own
non-history source synchronization. Unchanged output does not call
`changeTabContent`. Opening, focusing, and view switches therefore cannot dirty
a note or start autosave just because Rich serialization drops whitespace.
`MarkdownParseHistory` reparses only the changed top-level blocks of notes of
16 KiB or more and falls back to a full parse when an edit can affect other
blocks. A few small changes far apart, such as a heading and its table of contents
entry, are reparsed one after the other. `MarkdownBlockCache` exports only the
top-level blocks whose Lexical nodes changed and reuses the saved Markdown of the
others. Both are released with the open note. Long notes paint their first blocks
before the rest is imported; `docs/development.md` lists the safety rules for that.
The leading/trailing-whitespace snapshot refreshes after explicit Source edits,
so a later Rich edit cannot resurrect deliberately deleted spaces or blank lines.

The standard Markdown serialization extension adjusts directive-colon,
character-reference, and equals-sign safety rules through MDXEditor's supported export API.
Only `:::` container directives are parsed, for callouts. Text and leaf
directive syntax is disabled in both directions, so `#:~:text=` fragments,
`key:value`, and `::name` stay literal text.
An ampersand is escaped only when the following text can form a character
reference, not for an ordinary `&cc=` query separator. The ordinary
`mdast-util-to-markdown` root handler still serializes the tree; code, required
escapes, reference nodes, callouts, and source-only fallbacks retain their
existing boundaries.
Equals signs are escaped only for a possible setext underline or adjacent
highlight delimiters, not for an isolated literal or ordinary comparison.
Paragraph-ending space/tab references are restored to literal whitespace while
code, escaped entities, and structural Markdown remain protected.

Rich output is reconciled against the previous serialized/source pair before
TOC marker restoration. The existing bounded source-history baseline supplies
that pair; no extra document-history cache or parser pass is added. Only
non-overlapping whitespace/backslash normalization differences are restored,
so unrelated line endings, spaces, tabs, hard breaks, and explicit escapes
survive an edit elsewhere. Structural extensions retain ownership of markers
and delimiters. Source transactions become the next authoritative baseline,
and deleted content is not reconstructed. The direct `diff` dependency is the
same reviewed version already used by the diff viewer.
Original emphasis, strong, and unordered-list markers are also captured through
public import visitors into Lexical node state. Export visitors delegate the
ordinary format/list conversion, then carry each marker into typed MDAST data.
Adjacent emphasis runs with different source markers remain separate, and new
list items inherit the nearest original sibling's marker. Marker-aware attention
handlers retain the serializer's `attention`/`peek` contract and its delimiter
collision handling. The root wraps the installed list-item handler rather than
replacing GFM task serialization, so checkboxes and nested lists remain intact.
This adds no document parser pass, worker permission, or source metadata file;
Source imports and ordinary Lexical undo/redo retain ownership of explicit edits.

Denote translates GitHub alerts and its compact callout syntax to Markdown
directives for Rich mode only, and back to the form in the note before saving.
Source mode never shows the directives. Pasted Markdown with a callout, and a
callout marker typed on its own line, go through the same translation.
The Rich editor handles Command/Control-Shift-V before WebKit's default paste,
captures the Lexical selection, reads bounded text through the native clipboard
command, and inserts only plain text after the IPC result returns. Its native
context menu exposes the same action beside Undo, Redo, Cut, Copy, Paste, and
Select All. macOS and Windows use the platform predefined edit actions; Linux
uses explicit Lexical and native-clipboard handlers because its predefined
menu actions are unavailable or ineffective under Wayland. Clipboard failures
and stale selections use the ordinary editor error surface. Every custom menu
item receives a runtime-generated ID so panes and nested editors cannot replace
one another's handlers. A root paragraph containing `--` converts to a
thematic-break node when the third dash is typed; the editor inserts and selects
a following paragraph and records the new delimiter as `---` before
serialization.
For `.md`, MDXEditor's HTML/JSX processing remains suppressed so
CommonMark/GFM owns autolinks, indented code, raw HTML, comparisons, hearts, and
placeholders. It never uses generic MDX HTML processing.

GitHub syntax has three parts:

- `src/lib/safeRichHtml.ts` is the only allowlist. It splits HTML into tokens and
  a tree, and rejects a fragment with an unknown tag, attribute, value, or URL
  scheme. `src/components/SafeHtml.tsx` checks stored and pasted HTML with it
  again and renders typed React elements, never an HTML string. Images use the
  ordinary preview path and its remote image consent.
- `src/lib/githubMarkdown.ts` extends the mdast parser and serializer. It groups
  tags with the content between them, so Markdown inside `<div>` or `<kbd>` stays
  editable, and keeps the exact source of tags, comments, escapes, autolinks, and
  blocks that Rich mode shows but does not edit. Unsupported HTML, `$$` blocks
  without a math renderer, and unknown `:::` blocks become source nodes of their own.
- `src/components/GitHubMarkdownNodes.tsx` holds the Lexical nodes and visitors,
  including GFM footnotes. An unknown mdast node would make MDXEditor reject the
  whole note, so every node that the parser adds needs an import visitor, an
  export visitor, and a serializer handler.

Formulas need a renderer for the language `math`. Only then do the editor and its
analysis parse dollar signs:

- `src/lib/mathMarkdown.ts` is the micromark construct and the serializer. Its
  rules were compared with GitHub's Markdown API. Two differences are on purpose:
  `\$` never starts a formula, and TeX keeps its backslashes.
- `src/components/MathFormula.tsx` shows and edits a formula. It waits until the
  formula is near the visible part of the note, then sends the TeX to the
  renderer. Inside a line the TeX starts with `\textstyle`.
- `src/components/FormulaDrawing.tsx` puts the sanitized SVG into the page, not
  into a frame, so that it takes the color of its text. It removes `id`, `class`,
  `role`, `data-*`, and `aria-*`. The `viewBox` gives the size, with 1,000 units
  to one `em`, and the baseline at zero.

`src/lib/githubMarkdown.fixture.md` contains every supported construct. Tests
open it in the real editor, edit another part, and compare the bytes.
Reconciliation with the previous source also restores character references and
the width of table delimiter rows.
`findRichMarkdownBlockers` names unsupported syntax for the toolbar. Only a
blocker with `sourceOnly` locks the note to Source.

Titles in lists come from `src-tauri/src/vault/plain_title.rs`, and the table of
contents from `markdownNodeText` in `src/lib/markdown.ts`. Both must pass
`src/lib/plainTitles.fixture.json`, and both read the HTML tag names from
`src/lib/htmlTagNames.json`.

Reference links use dedicated Lexical link nodes carrying their CommonMark
identifier, label, and reference type. Definition nodes are invisible atomic
blocks that retain the exact source range. A whole-document snapshot resolves
references before tree import, applies first-definition-wins semantics, and
refreshes after Source edits. Rich export keeps a reference while its definition
still supplies the destination, otherwise it safely degrades to an inline link.
Unresolved references import as literal Markdown text.

Generated repository definitions using a self-closing `copilot-ref` destination
are parsed separately from generic HTML. Only the exact tag with unique `kind`,
`target-id`, and `label` attributes is accepted; `kind` must be `repo` and the
target must be HTTP(S). The renderer uses the validated target while the atomic
definition exports its original bytes. Invalid generated targets remain inert,
and Lexical plus the ordinary Denote link pipeline continue to neutralize unsafe
schemes.
`.mdx` and `.jsx` bypass the rich editor and use non-executing JSX-highlighted
source editing.

Exact paired `<!-- toc -->` and `<!-- /toc -->` marker lines are accepted only
around one root link-only list, including nested link-only items. MDXEditor
omits comments from its rich tree, so Denote snapshots list/item order, link
fingerprints, and neighboring block context, then restores only verified marker
boundaries after Rich serialization. The matching rendered root list receives a
stable TOC class and accessible label; thematic breaks receive the shared editor
separator treatment. Snapshots refresh after each edit.
Switching to Source synchronizes the latest marker-preserving Markdown through a
non-history CodeMirror transaction; subsequent Source edits replace or
invalidate the snapshot so explicit marker deletion remains authoritative.
Other HTML comments are invisible nodes that keep their source.

**Sanitize** (`src/lib/sanitizeMarkdown.ts`) edits source offsets outside code,
frontmatter, and markup Rich mode already supports. It decodes character
references, then removes escapes, unpaired emphasis, and HTML, reparsing between
steps because each can turn text into syntax. `useMarkdownSanitizer.ts`
first saves pending edits, then shows the result with `sanitizeAttempt` set on
the tab and no save scheduled. The remounted editor reports whether MDXEditor
imported it; only then is it saved. While an attempt is undecided, `flushTab`
restores the original, so closing, quitting, and Git actions never write it.

Rendered headings receive deterministic Unicode-aware IDs; duplicates add
numeric suffixes. Internal fragment navigation retries while a newly opened
editor renders, highlights the rich heading when available, and otherwise
selects the matching Markdown heading line in CodeMirror source.

MDX parser messages discard their underlying positional cause, so Denote
replays the MDX JSX/Markdown tokenizer against the reported source after masking
accepted HTML comments with offset-preserving whitespace. For remaining inline
invalid names, Denote locates the reported Unicode code point outside code,
HTML, and escaped ranges. A stable CodeMirror StateField receives
diagnostics without remounting the editor. Parse failures temporarily select
source mode without writing the vault-wide preference; the error banner can
scroll, select, and focus the marked position. A reducer stores diagnostics by path,
so late callbacks cannot leak an old file's error into the active view. Tab
switches hide unrelated diagnostics while preserving them for return navigation;
closing, moving, renaming, or trashing files removes or rekeys their entries.
Link-navigation failures use a separate transient alert that fades automatically.

The editor opts into MDXEditor's full-height flex chain so its rich-text wrapper
owns vertical overflow. Source and plain-file CodeMirror instances keep their
own scroll containers. Long files therefore scroll independently of caret
movement while the workspace shell remains fixed.

Lexical's hashtag entity support recognizes the same NFC-normalized Unicode,
slash, underscore, and hyphen syntax as search indexing, but only on a tag-only
final content line. Headings, tables of contents, prose, inline and fenced code,
and escaped hashes remain literal. Hashtag nodes export through the ordinary
text visitor, so visual pills never alter source.
SQLite stores only explicit per-vault color overrides; deterministic palette
colors cover tags without an override. CSS mixes the chosen color into the
current theme surface while retaining normal theme text, keeping dark and light
contrast stable.

Editor display preferences are stored locally and applied immediately. A
clamped 12–24 px CSS custom property sizes rich Markdown, Markdown source,
programming files, plain text, and binary Base64 while leaving workspace chrome
unchanged. Command/Control `+`, `-`, and `0` update the same persisted setting.
Plain text, binary Base64, and MDX source use a shared CodeMirror surface.
Markdown source mode receives the same CodeMirror extensions. A persisted
two/four-space setting configures CodeMirror's tab width, indentation unit, and
Tab command for Markdown source, plain/programming files, and rich fenced code
blocks; CodeMirror's Escape-then-Tab behavior still provides a keyboard exit.
Line numbers, whitespace markers, trailing-whitespace emphasis, and LF/CRLF/CR
widgets are decorations only; document text and save hashes never include them.
Because rendered rich Markdown has no stable one-to-one source-line mapping,
enabling any guide temporarily constrains Markdown editing to source mode.
Disabled rich/source controls remain visible and point back to the display
settings.
For a file whose closest explicit or implicit project root is active, the
frontend applies line numbers through an in-memory display-settings overlay.
Markdown in that project routes directly to the byte-preserving CodeMirror
source editor rather than initializing the rich editor, so opening a code
project cannot normalize callout or other Markdown syntax. The override does
not write the saved display settings or vault Markdown preference, so switching
focus outside the project or unmarking it restores ordinary behavior
immediately. `.mdx` remains independently source-only.
Source files with active project context, plus source files in a vault-root
workspace, receive an in-memory wide-layout class; the file and editor settings
remain unchanged.

The most recent rich-text/source choice remains the fallback for vaults without
a saved preference. Each vault stores one mode in its SQLite row, and every
Markdown file in that vault receives it. A post-initialization realm write
prevents MDXEditor's previous global cell value from leaking across vaults. A
realm observer records only actual user mode changes; initial source mode
required by unsupported syntax or display guides does not overwrite the vault
preference.

Pane layout, tab order, and named groups are frontend session state. The
workspace keeps one to four stable pane IDs, one focused pane, per-pane active
tabs and groups, and normalized resize fractions for horizontal, vertical, grid,
and mirrored asymmetric layouts. Ordinary file navigation flushes and replaces
the focused pane's active tab; Command-T / Control-T and the pane-row plus button
append an explicit placeholder tab that the next file selection fills. Pointer
events and `Alt-Shift-Left/Right` update the same group-contiguous order used by
activation, `Ctrl-Tab`, bulk close ranges, close-next selection, rendering, and
persistence. Moving a tab between panes transfers the live editor state and
clears its previous group assignment. Closing a pane merges its tabs into a
neighbor so unsaved content is not discarded. Collapsed groups keep their active
tab rendered so keyboard focus and tab semantics remain valid.

Pointer tab dragging keeps the existing tab-bar reorder path when another tab
is targeted. Empty tab-strip space appends the live tab to that pane, while
editor-body drops are resolved against the hovered editor rectangle. A center
target moves the live tab into that pane. Edge targets either reuse a sole-tab
source pane or create a pane, then derive horizontal, vertical, asymmetric, or
grid layout from the target pane and drop direction. The visual target overlay
is pointer transparent and uses the same editor rectangle as hit testing.

Real file tabs are serialized to SQLite after a 400 ms debounce and at workspace
barriers. The JSON state includes pane IDs and assignments, layout and resize
fractions, focused pane, per-pane active paths, tab order, group IDs and names,
and collapsed state; placeholders are excluded. Legacy flat tab sessions upgrade
to one pane without a database migration. Restore is enabled by default per
vault, loads at most four panes, 100 tabs, and 50 groups, skips missing files, and
clears malformed or semantically invalid saved state. Explicit cross-vault file
opens bypass restore.
Session metadata failures are surfaced but never block saving note content,
closing tabs, switching vaults, or exiting.

Plain UTF-8 files remain source-only. `src/lib/syntaxLanguages.ts` is the typed
authoritative registry for both source files and rich fenced blocks. Each entry
owns its stable ID, display name, preferred fence identifier, searchable aliases,
explicit extensions or filenames, and bundled asynchronous loader. The registry
covers JavaScript/JSX/TypeScript/TSX, Java, JSP, Go, Rust, Python, C/C++, C#,
Kotlin, Swift, Ruby, PHP, Dart, Lua, R, Scala, Elixir, JSON, XML, HTML, CSS,
Markdown, shell, YAML, TOML, SQL and its packaged dialects, PowerShell, SCSS,
LESS, Dockerfiles, LaTeX, Jinja, Vue, Angular templates, Haskell,
Clojure/ClojureScript, Erlang, OCaml, F#, Fortran, Julia, Perl, Pascal, VB.NET,
Cobol, Puppet, Common Lisp, Terraform/HCL, and Helm templates. React uses the
existing JSX and TSX grammars rather than a separate parser.
CodeMirror's packaged language-data loaders cover the standard entries;
`codemirror-lang-elixir` and `codemirror-lang-hcl` are bundled lazy chunks. JSP
deliberately uses the HTML grammar, so scriptlets stay readable without
introducing an unmaintained parser.
The same registry recognizes auxiliary project files: `go.mod`, `go.sum`,
`go.work`, `go.work.sum`, CMake files, Makefiles, Gradle/Groovy, Protocol
Buffers, `.ini`/`.cfg`/properties files, Cargo/Poetry/uv locks, Visual Studio
solutions, and XML project formats such as `.csproj`, `.props`, and `.targets`.
Small bounded `StreamLanguage` tokenizers cover Go module and Makefile syntax;
the remaining formats reuse packaged XML, TOML, JSON, Python, Groovy, CMake, or
properties grammars. Compound suffixes such as `.cmake.in` are matched
longest-first before ordinary extensions.
Alias and extension lookup records collisions instead of using registry order.
The shared `.pp` extension is therefore intentionally unresolved until the user
chooses Pascal or Puppet. SQL dialect choices include PostgreSQL, MySQL,
MariaDB, MS SQL, PL/SQL, SQLite SQL, and CQL; plain `.sql` remains standard SQL,
while dialect-specific suffixes or an explicit tab override select a dialect.
Diff is deliberately not registered by core because Git diff presentation and
future diff-specific interaction belong to the Git plugin.
Helm has no maintained CodeMirror package, so core supplies a bounded
`StreamLanguage` tokenizer for YAML structure plus `{{ }}` actions, built-in
functions, `.Values`-style variables, and control keywords. `.tpl` files select
it automatically. YAML chart templates remain YAML under Automatic to avoid
misclassifying unrelated `templates/` folders and can use the per-tab Helm
override.

`PlainTextEditor` resolves the filename plus the tab's optional override, clears
the previous language immediately, and asynchronously reconfigures a stable
language compartment. A request counter rejects stale completions, successful or
in-flight loaders are cached, and a failed load removes its cache entry, reports
the error, and leaves plain text available for retry. Grammar effects do not
change CodeMirror documents and therefore cannot enter autosave.

Rich blocks use a Denote-owned catch-all `CodeBlockEditorDescriptor` rather than
MDXEditor's built-in editor and select. The custom editor uses the same theme,
history, indentation, read-only, and language-compartment behavior as source
files. Its searchable ARIA combobox edits a fence language only after explicit
selection; typing, opening, theme changes, and unknown identifiers are
presentation-only. Automatic serializes an empty identifier, Plain text uses
`text`, and the code document is never replaced during a language change.
Copy-button discovery uses the stable Denote code-block wrapper and reads
`EditorView.state.doc`, including virtualized lines.

The focused UTF-8 source tab exposes its effective language in the status bar.
`EditorTab.languageOverride` is frontend-only state: pane moves preserve the live
tab, while navigation, close/reopen, and session restore return to Automatic. It
is absent from tab-session JSON, SQLite, Rust models, file names, save hashes, and
plugin context. Theme changes remain CSS-variable updates and do not remount
either editor. CodeMirror and Lezer perform incremental viewport parsing; Denote
adds no synchronous whole-document highlighting scan.

The existing delayed document-analysis worker also runs
`extractSourceSymbols` for source files when project or vault-workspace context
enables the source outline. The extractor walks normalized text once without a
line-array copy, skips pathological lines over 20 KB, and caps results at 1,000.
Language families use bounded declaration heuristics for functions, methods,
types, modules, resources, and sections; unknown languages return no symbols.
Worker generation checks prevent stale results from crossing tab or language
changes.

The worker also reduces source into at most 500 minimap strokes, choosing one
representative line per proportional bucket and retaining indentation, relative
length, comment tone, and symbol emphasis. It never transfers raw rendered DOM
or forces CodeMirror parsing.

`PlainTextEditor` reports its live CodeMirror viewport through a
requestAnimationFrame-coalesced callback. The source outline sends monotonic
navigation requests back
to the focused editor: symbol requests select and center a line, while code
minimap requests set proportional scroll position. These effects do not change
the document, history, language, or autosave state.

The outline divider stores one global local width through
`src/lib/outlineWidth.ts`, clamped to 180–480px with a 280px default. Pointer
movement is reversed for the right-aligned panel; keyboard resizing and reset
use the same clamping path. At narrow breakpoints the outline and divider become
right-aligned overlays without changing the persisted value.

Markdown source mode registers a highest-precedence Command-K / Control-K
CodeMirror command. It wraps a range as `[selected text]()` or inserts `[]()` at
a caret without opening a dialog. Rich mode uses MDXEditor's link dialog and
prevents toolbar pointer focus from collapsing the active Lexical selection.

After a short edit debounce, a cancellable Web Worker parses the active UTF-8
document into MDAST to collect and deduplicate inline, autolink, and referenced
HTTP(S) destinations without blocking editor keystrokes. The open-all action
passes them sequentially through the same exact-domain/wildcard policy as
ordinary clicks. Encountering an unknown domain stores the remaining queue in
dialog state; approval resumes it and cancellation discards it. Individual
native-open failures are counted and do not stop later trusted URLs.

The activity rail, resizable vault sidebar, divider, and editor are separate CSS
grid columns. Inside the editor, CSS grid areas arrange up to four panes and
semantic separators resize adjacent pane fractions by pointer or keyboard.
Sidebar width is clamped to 210–480px, updates continuously during pointer drag,
supports arrow/Home/End keys through an ARIA separator, and is stored in local
storage.

Command-N / Control-N resolves the selected folder or selected file's parent and
uses the existing validated create command. The file tree exposes the same
parent-resolution logic through a keyboard-operable contextual menu; right-click
on empty tree space targets the vault root.
Visible file-tree rows are flattened iteratively and large trees render a
fixed-height overscanned window immediately, using a bounded fallback viewport
until the sidebar is measured. Logical row indices drive arrow, Home/End, and
cross-window Tab focus without expanding collapsed ancestors. Bulk expansion
skips `.git` and `node_modules` subtrees while retaining folders opened directly;
collapse-all clears every expanded path.

Cross-folder moves resolve a folder or vault-root destination inside the
canonical vault, reject self/descendant folder moves and conflicts, then reuse
the rename recovery journal around one filesystem rename plus transactional
metadata path rekeying. The frontend flushes affected tabs first and rewrites
their paths after the move. Pointer capture plus coordinate hit-testing drives
folder/root drop targets; **Move to folder…** is the keyboard alternative. Folder
rows target themselves, while file rows target their containing folder. The same
resolver drives hover and release. Tree padding and pointer-transparent virtual
spacers resolve against logical row bands using live viewport bounds and scroll
offsets, not a blanket root fallback. Only blank space above or below the complete
logical list targets root. Outside-tree and scrollbar positions are excluded;
same-parent and self/descendant destinations remain no-ops. The hovered row and
destination folder/root share existing drop styling, and source/target row
retention stays bounded during virtualized scrolling. Scrolling or viewport
remeasurement refreshes an active drag from its last pointer position, keeping
feedback aligned without requiring another pointer move.

After a successful rename or move, Rust returns a bounded batch containing only
UTF-8 `.md` and `.markdown` files up to 1 MB each and 32 MB total. A bundled Web
Worker parses those files and rewrites inline links, images, and reference
definitions by resolving against pre-move source paths and recalculating paths
after both source and target moves. MDX is excluded. Updated files use ordinary
hash-checked saves and revision history. Skipped files and truncated scans appear
as non-blocking status limitations, not application errors or proof of broken
links. Failed link writes, worker failures, and lease-release failures remain
errors that identify the completed rename or move. Final status is published
after refresh without masking new errors. None of these outcomes reverts the
completed filesystem move. A dedicated cross-process link-rewrite lease starts
before the filesystem move and remains held through those saves, preventing
another Denote process from interleaving a second topology change.

Moving several entries issues one filesystem move each, releasing the previous
lease first because the next move waits for it. The last lease covers a single
Worker pass that resolves links against all the moves together, so the user is
asked once and each file gets at most one revision. Between two moves another
process could change the vault; hash-checked saves then reject stale rewrites.

Create, trash, and restore commands return the changed file node or trash
record. The frontend updates the tree, Trash view, open tabs, navigation
history, and expanded folders immediately after the filesystem mutation. Rust
updates the cached tree in the same operation, while the slower search rebuild
runs after the workspace lock is released. Vault switches wait for an active
mutation instead of failing with a workspace-busy error.

Each open tab keeps an in-memory path history and cursor. Ordinary navigation
appends after the cursor and truncates its forward branch. Back/forward loads use
the same serialized save barrier as file selection. Rename/move rekeys history
paths, while trash removes invalid entries. Session persistence intentionally
stores only the current tab layout, not transient navigation history.

All CodeMirror surfaces receive one highest-precedence Denote theme extension.
The extension uses CSS semantic tokens, so editable code blocks, Markdown
source, plain files, gutters, selections, active lines, matching brackets, and
syntax tokens update immediately when the root theme changes. Static `pre` and
inline `code` rendering uses the same code-surface tokens. Rich-mode code-copy
buttons are React portals attached to MDXEditor's code wrappers. Editable blocks
copy `EditorView.state.doc`, not virtualized DOM lines, so off-screen content is
included without changing Lexical or Markdown state.

Autosave waits 800 ms after the latest change. Saves are serialized per note;
tab close, vault switch, restore, trash, and application close all wait for the
latest content to reach disk. If a tab cannot reach its file, its draft goes to
the `note_drafts` table in the application database instead, and only then may
the operation continue; it stops if storing the draft fails too. Drafts are
keyed by vault and path, record the hash they started from, are encrypted with
the vault key for an encrypted vault, and are converted when encryption is
turned on or off. Renaming, moving, or deleting a file that has such a draft
still stops until the user settles it. When the vault opens again, a draft whose
file still has the recorded hash is saved normally and any other draft reopens
with its conflict. Removing a vault from the list is refused while its folder
exists and it has drafts. Before changed
content replaces the file, the prior content is committed to SQLite history.
The replacement itself uses a same-directory atomic write.

Window close and application-level quit requests use the same frontend flush
barrier, including macOS Dock Quit and Command-Q.

Each save includes the hash of the version originally read. A mismatched hash
surfaces a conflict rather than overwriting edits from another application or
Denote process. Reloading follows the same rule in reverse: content read from
disk is applied only to a tab that is still clean and still has the hash it had
when the read began. **Keep mine** duplicates the version on disk, then saves
with that version's hash, so a third change in between is refused. A per-note cross-process lock keeps validation and replacement
in one critical section. On Unix systems, extended attributes are copied to the
atomic replacement before commit. On Windows, Denote writes and syncs a sibling
temporary file, then uses `ReplaceFileW` so replacement stays atomic while
preserving ACLs, DOS attributes, and alternate data streams.

## Security

Filesystem operations run through dedicated Tauri commands rather than a broad
frontend filesystem permission. Copying a file path resolves the selected entry
inside the canonical vault boundary before the native clipboard plugin writes
its absolute path. Revealing a file uses the same validated absolute path before
the opener plugin invokes the operating-system file manager. Duplication reads
the bounded plaintext through the vault encryption boundary, creates a
non-conflicting sibling with a fresh encrypted representation when necessary,
and updates the cached tree. Every no-scheme link resolves relative to the current note and
stays inside the vault when it names an existing path or uses an explicit `/`,
`./`, `../`, or `#` target. When that internal lookup fails, a target whose
leading segment is host-like defaults to `https://` and enters the same
external-domain validation and confirmation path as an explicit HTTPS URL.
Hostless local `file:///` links use the associated
desktop application; remote file hosts are rejected.
HTTP(S) schemes are normalized to lowercase and unknown exact domains require
confirmation; trust is local-only and can be exact or wildcard. Mail, telephone,
and custom `scheme://` links use a native validator and opener, with custom
schemes requiring one-time confirmation. `javascript`, `data`, `vbscript`,
`blob`, `about`, and `file` are blocked from that generic URI command. The
content security policy allows local application scripts, the bundled plugin
worker plus verified data-URL plugin modules, and the image sources required for Markdown
previews. It also permits same-origin access to bundled PDF.js CMaps, fonts,
ICC data, WebAssembly decoders, and the emitted PDF worker. The narrow
`wasm-unsafe-eval` source allows WebAssembly compilation without allowing string
evaluation; no external PDF origin is permitted. Encrypted vaults must be
unlocked before
content commands receive a data key, and incomplete encryption state blocks
ordinary content operations until the resumable transformation finishes.

Clipboard content copy sends the current in-memory text through the native
clipboard plugin. Attachment copy reconstructs the current file bytes, including
unsaved edits and original line endings, in a UUID-scoped application-cache
folder and places that path on the OS file-list clipboard. Encrypted vault copies
therefore stage plaintext outside the vault with owner-only Unix permissions.
One application-lifetime clipboard context serializes staging, clipboard update,
and cleanup so concurrent copies cannot delete the file currently advertised by
the clipboard. Replacing the clipboard file removes prior staging folders;
startup and future copies prune entries older than 24 hours. Cache roots reject
symlinks/reparse points before cleanup, and partial failures remove the new
private staging directory.
