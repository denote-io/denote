# Plugin ecosystem

Denote keeps optional capabilities outside the core application. Each plugin is
developed, tested, versioned, and released in its own repository: plugin ID
`denote.<name>` lives in `denote-io/denote-<name>`, such as
[denote-io/denote-kanban](https://github.com/denote-io/denote-kanban). The
desktop application must not bundle or execute those implementations. It can
load catalog metadata before enablement; executable packages are downloaded,
verified, installed, and loaded only after explicit user approval.

The independent public contract lives in the
[plugin SDK](https://github.com/denote-io/denote-plugin-sdk)
(`@denote/plugin-sdk`), which Denote installs from its release tag. The SDK
also provides the `denote-plugin` command that plugin repositories use to
build, check, package, and develop plugins. The renderer's
`src/plugins/usePlugins.ts` hook orchestrates the plugin lifecycle (catalog
refresh, transactional enable/disable, startup restore, shutdown) against that
contract; `src/plugins/workerRuntime.ts` (`PluginWorkerRuntime`) hosts each
enabled plugin in an isolated worker (`src/plugins/pluginWorker.ts`) and speaks
only typed messages to it. The native `PluginManager` in `src-tauri` is the
security boundary: it owns installation, verification, state persistence, and
transaction recovery. Plugins must not import editor internals or another
plugin. The Git plugin lives in
[denote-io/denote-git](https://github.com/denote-io/denote-git) and the
contract example in
[denote-io/denote-reference](https://github.com/denote-io/denote-reference).
This repository keeps only the shared discovery metadata in
`plugins/catalog.json` and `plugins/bundles.json`; each plugin repository owns
its manifest, guide, tests, releases, and release history.

## Package contract

Every plugin repository contains:

- `plugin.json` with a namespaced ID, semantic version, publisher, license,
  category, Denote/API compatibility, permissions, package paths, optional
  settings schema, and an optional separately verified
  `diagramRenderer.entrypoint`;
- `guide.md` with purpose, permissions, usage, settings, disable behavior, and
  troubleshooting sections available to the catalog before code execution;
- `icon.svg` or another package-relative icon;
- an implementation under `src/` that imports only the plugin SDK and its own
  declared third-party dependencies;
- synthetic tests under `tests/`, separate from packaged source;
- CI and a manual **Release** workflow that publishes `v<version>` with the
  asset `<plugin-id>-<version>.tgz`;
- for plugins first published from `mbianchidev/denote`, a `releases.json`
  history of those versions with their source commits, original asset URLs,
  sizes, and SHA-256 digests. It is not included in executable archives or
  embedded in Denote.

In a plugin repository, `denote-plugin check` validates the manifest, required
guide sections, package metadata, and import boundaries; `--artifacts` also
requires each built `dist/` entrypoint to be self-contained without runtime
imports. In Denote, `npm run check:plugins` validates the embedded catalog,
bundles, and editor import boundary. The reference plugin exercises this
contract without adding a production feature.

## What self-contained means

A plugin's downloadable implementation, assets, manifest, guide, tests, package
metadata, and release history are self-contained in its own repository. Shared
typed contracts stay in the plugin SDK.

Host capability adapters are intentionally not plugin implementation. Generic
renderer surfaces such as the emoji picker, Kanban board, and source-control
panel remain in `src/`, while privileged Git execution remains in
`src-tauri/src/plugins/git/`. Moving those files into a downloadable plugin
would either bundle disabled plugin code into the app or grant plugin workers
DOM/native access that API version 1 deliberately forbids. A future executable
UI or native-extension model would require a new API major, an explicit trust
and signing model, separate build outputs for trusted host code and downloaded
worker code, and equivalent lifecycle, accessibility, rollback, and security
coverage.

## Host lifecycle

The renderer's `usePlugins` hook stores catalog entries in state rather than
executable modules. Fetching or displaying that metadata does not install,
import, or activate plugin code.

Enablement is transactional and orchestrated by `usePlugins`:

1. reject incompatible API or Denote versions before download;
2. download, verify, and atomically install through the native installer;
3. load the isolated runtime and require its manifest to exactly match signed
   catalog metadata;
4. provide only declared capabilities;
5. activate and track every disposable registration;
6. mark the plugin enabled only after activation succeeds.

Content-dependent plugins require an open, unlocked vault before enablement or
update. The host checks again after package preparation and worker startup;
locking during either stage rolls back the attempt. A previous content worker
is not restarted into a locked vault. Metadata-only clocks remain available.

Activation failure runs registered cleanup in reverse order, unloads the
runtime, and removes the downloaded package. Disabling calls the plugin's
deactivation hook, disposes registrations, unloads execution, and deletes the
package even when an earlier cleanup step fails.
Enabling or disabling an unrelated tool must not remount another plugin's
open view. Resource-owning child tools keep their own provider and vault
identity so their cleanup does not discard an active presentation or editor.

The native host downloads HTTPS artifacts into application cache, enforces the
catalog byte count and SHA-256 digest, rejects links and traversal during
extraction, validates the packaged manifest, and atomically moves the verified
package into application data. Failed or interrupted enablement removes staging
content. Disablement terminates the worker before removing package code, its
per-plugin cached archive, staging content, and atomic-removal backups.

Development builds add one explicit local source without changing this
production downloader. `npm run dev` in a plugin repository builds and watches
that plugin into an ignored `.plugin-dev/<plugin-id>.tgz`. The isolated Denote
Development app can select that archive in Settings. Native code reads and hashes the bytes,
constructs an untrusted process-local entry, and feeds them through the same
validation, extraction, permission approval, worker activation, rollback, and
disable cleanup. Release builds do not compile the local adapter and never show
the picker.

The development archive picker opens independently of executable status checks.
Dialog results are awaited asynchronously; archive verification and any
executable checks run outside the UI thread. On macOS, archive, executable, and
clone-folder panel construction is deferred to the main dispatch queue instead
of running inside the event-loop observer. Git/gh version probes stop after
five seconds or 64 KiB per output stream and report the failure rather than
blocking Settings indefinitely. One in-flight load is shared across repeated
requests, with visible progress and a retryable state after cancellation or an
invalid archive. These scheduling changes do not skip verification or approve
permissions automatically.

The Settings dialog contains the searchable, category-grouped plugin manager.
It shows catalog metadata, requested permissions, status, in-app guides,
declarative settings, enable/disable controls, and explicit data or credential
cleanup. Search matches a plugin's name, description, ID, publisher, and
category. Each catalog entry is a native disclosure, collapsed by default to its
name and current status; opening it reveals the remaining information and
actions, while entries with errors open automatically. Permissions must be
approved before download. Structured permission objects are persisted and
compared with the current manifest. An update keeps the permissions the user
approved before: the review lists them as already approved, apart from the new
ones, and only a permission or scope beyond the approval needs approval again.

A guide belongs to its plugin's package, and the catalog holds no copy of it.
Opening **Permissions and guide** calls the native `read_plugin_guide` command,
which reads the manifest's `documentation` file from the package on disk. That is
always the installed version's guide, also offline, in safe mode, and while an
update is available. It never starts the plugin. A local development archive shows
its own guide before it is enabled. A guide that is missing, larger than 1 MiB,
not UTF-8, or a link shows an error in its place, and the plugin keeps working.
Without a package on disk, which includes disabled plugins, the panel offers
**Read the guide on GitHub** instead: the guide in the plugin's repository at the
release tag that the catalog pins, opened through the external-link review.
Denote itself makes no request for it.

Guides are parsed as data into a fixed host-rendered Markdown subset. Headings,
paragraphs, lists, emphasis, inline/fenced code, quotes, and separators are
supported; raw HTML is shown as code and links are non-navigating labels.
Plugin documentation never injects markup or bypasses the host's external-link
review.
Only enabled plugins show update availability. Previously approved but disabled
plugins show **Disabled**, with no update notice, and remain stopped on startup,
automatic updates, and **Update all**, including in Denote Development.
**Enable** explicitly approves starting a disabled package at its current version.
Prior approval metadata remains after package code is disabled or removed; it
does not grant runtime access. It exists so an explicit **Update all** can select
only enabled, previously approved plugins, show one confirmation, and re-accept
each latest complete permission payload. Every selected plugin still uses its own
prepare, verified activation, commit, rollback, busy state, and error path.
The valid installed version remains available until the replacement commits, and
rollback removes only the staged replacement before restarting the installed
runtime. Updating one plugin never prepares, downloads, starts, or changes
another.
An **Automatically update plugins** toggle in the same panel, off by default
and persisted locally, lets Denote apply this same per-plugin update sequence
without a confirmation prompt for enabled plugins whose next version asks for
nothing beyond the approved permissions. A plugin whose next version asks for a
new permission, host, or executable is never touched by the automatic path; it keeps showing
as update-available until the user reviews it through **Update all** or its
own **Review and update** action. Automatic updates and **Update all** share a
compact update strip; **Disable all plugins** is separated into the recovery
footer below the catalog.
When the focused file has an active explicit or implicit project, Settings also
shows a non-blocking **Code tooling** recommendation. Git, Terminal, Language
server, Linter, Compiler, and Code navigation roles report unavailable,
disabled, or enabled catalog status. Recommendations never download or enable a
plugin, and missing, disabled, or failed plugins do not affect core project
behavior.

The manager also provides **Disable all plugins** as a recovery action. Plugin
workers start after the core editor is usable, activation is time-limited, and a
worker crash automatically terminates that runtime and restarts it without
disabling the plugin. After three restarts within a minute, or a failed restart,
the plugin stays enabled but stopped until Denote reopens. A runtime protocol or
permission violation still disables the plugin and removes its package.
Registrations, updates, and errors that arrive while Denote is already stopping a
plugin, for example to update it, are stale and are ignored.
A plugin that is too busy to confirm the stop within five seconds is terminated
once its running host operation ends, and the update, disable, or reload goes on.
Time spent in host operations such as Git does not count against a plugin's reply
limit; a request still fails after ten minutes in total.
Renderer reload, shutdown, and disable-all recover or cancel native preparation
transactions before another plugin can start.

Starting a new application process with `--safe-mode` pauses plugin execution
without changing persisted enablement or deleting approved packages. The native
manager refuses entrypoint reads, package preparation/commit, executable probes,
and runtime capabilities. The renderer waits for this native startup policy
before restoring workers and also blocks explicit and automatic activation.
Host-only namespace metadata and clock samples remain available for recovery
and timer-stop journals; this does not authorize content access or execution.
Disablement and explicit data/credential cleanup stay available. Restarting
without the flag restores the normal verified startup path.

Catalog version changes never execute an old package under new metadata. Denote
keeps the installed manifest and approved permissions bound to the old package,
marks the latest catalog entry update-available, and substitutes the new package
only after explicit approval and successful activation.

The native state records both the catalog artifact digest and the exact
entrypoint digest. Startup and execution recheck those values, so changing
executable bytes without a matching catalog update disables and removes the
package. A process-wide file lock and Denote's single-instance guard prevent
multiple application processes from writing plugin state concurrently.

Downloaded JavaScript runs inside a dedicated, Vite-emitted module worker. Before
the verified data-URL entrypoint is imported, the typed worker bootstrap removes
ambient network, worker, broadcast, and browser-storage globals. The worker has no
DOM or Tauri API object; its private `MessagePort` exposes only approved services,
plugin-scoped state, keychain access, and registered contributions. A crash
terminates the worker, discards the work in flight, and restarts it from the
installed package. A host request the worker cannot validate fails on its own with
`request-rejected`; the worker keeps running. Enabled workers also restart from
verified installed packages when Denote starts.
Activation bundles resolve conditional package exports with the `worker`
condition, so dependencies cannot silently select browser-only DOM
implementations. Separately declared diagram-renderer bundles retain browser
resolution for their reviewed opaque iframe.

Host messages reach a plugin one at a time, so activation, commands, note
events, and source-control actions never interleave. Two message kinds are
exempt. A `cancel-operation` source-control action runs concurrently, because
the operation it names is exactly what would otherwise be holding the queue; it
still carries its own request ID and its own host-validated action lease, so
correlation, lease checks, and failure reporting are those of any other action,
and a provider must expect its `runAction` to be re-entered for that one action.
A project-context change is delivered while an action is still in flight, so a
provider can invalidate a model update belonging to the workspace the user just
left; messages received after it still wait for it, so nothing else becomes
concurrent.

## Security and data boundaries

- Plugins receive no raw vault path or editor implementation object.
- An approved additive API version 1 `project-context` capability provides only
  the active explicit or implicit project's stable opaque ID and vault-relative
  root, with change events. It exposes no absolute filesystem path or project
  implementation object.
- A change event also carries `workspaceChanged`, which reports that the host
  switched to a different vault. It is reported even when the project context
  is null before and after the switch, because two vaults reach the same
  vault-scoped identity and a provider would otherwise keep showing a
  repository the user has left. The vault itself is never identified: the host
  compares the workspace internally and only the flag crosses the boundary.
- Plugin API version 1 exposes command registration, static sidebar views,
  note lifecycle events, plugin-scoped settings/state, OS keychain storage, and
  explicit-command-action capabilities for versioned workspace text,
  allowlisted HTTPS, clipboard access, notifications, platform-qualified
  allowlisted process groups, and the typed hardened Git transport. The
  separately bounded `kanban-board` surface can transform only the matching
  already-open tab after a host-rendered board action. The separately bounded
  `task-list` surface receives saved Markdown snapshots and may propose only one
  checkbox-marker change after a host-rendered task action; the host validates
  that delta and owns the save. The separately bounded
  `note-graph` surface receives local Markdown snapshots and returns declarative
  graph models without general workspace or editor access. Static
  status items and literal source-editor
  decorations use disposable contribution handles like commands and sidebars.
  Privileged action leases expire when the command settles, the worker starts
  deactivating, or the active vault changes.
- Secure-storage access is plugin-scoped. The host-provided API exposes no
  plugin ID argument, preventing a plugin from selecting another namespace.
- macOS uses Keychain Services, Windows uses Credential Manager, and Linux uses
  Secret Service through explicit `keyring-core` platform stores. The Linux
  libdbus store retains the same service/username search attributes and default
  collection as the earlier zbus store. Initialization failures remain errors;
  there is no memory-only or plaintext credential fallback.
- Keychain account identifiers are SHA-256-derived from the plugin ID and key,
  preventing delimiter collisions between plugin namespaces. Cleanup keys and
  in-progress writes also live in a separate atomic credential journal so a
  corrupt general state file does not strand known secrets.
- General plugin service secrets must use the OS-backed keychain implementation, never manifests,
  settings, logs, caches, packages, or telemetry.
- The isolated `speech`, `credential-store`, `sync`, and `assistant` contracts
  register host-rendered tools only. They cannot be combined with other permissions.
  Downloaded code never receives audio, transcripts, entries, passwords, keys,
  device handles, clipboard values, synced data, sync credentials, the sync
  passphrase, notes, questions, or answers. Microphone, model download, reveal, copy, and export each
  require their own explicit host action.
  Their existing registrations also produce host-owned activity-rail entries
  and non-modal sidebars. This is not a worker `sidebar` registration and does
  not broaden either isolated permission. Speech supports explicit Control-Space
  dictation in the active editable Markdown note, retains review-before-insertion,
  and appends safely when there is no exact current insertion range. Credential
  rows expose native field-specific copy actions and reviewed HTTP(S) service
  links without persisting service addresses or logging them.
- The credential tool is a separate user-authored vault document model, not
  general plugin secure storage: all fields in `.denote/credentials.dncred`
  use independent authenticated encryption and a memory-hard master-password
  KDF. Plugin data/credential cleanup must never delete or decrypt it.
- Whole-app sync (see [below](#whole-app-sync)) is app-wide rather than
  vault-bound: the tool stays available across vault switches and while the
  open vault is locked, and only the trusted host reads, encrypts, transfers, or
  writes synced data.
- Speech's public model weights are reusable derived assets; its optional
  native runtime code is removed when the last speech provider is disabled.
  Whole-vault encryption protects saved audio. Ordinary relative audio links
  and accepted transcript text remain after removal.
- Enabling a plugin cannot mutate vault content. General workspace writes exist
  only in command action context; Kanban source replacement exists only after a
  host-rendered operation in the matching open tab. Task-list writes exist only
  after a host-rendered checkbox action and must change exactly one verified
  `[ ]`, `[x]`, or `[X]` marker. The host validates the
  current plugin permission before every read, write, network, clipboard,
  notification, process, or Kanban operation.
- Plugin command leases capture project identity as well as vault scope. Existing
  bounded process execution resolves and validates that captured project again,
  then runs with its current root as the working directory. Unmarking, switching
  projects, moving to another vault, or making the root unavailable prevents a
  stale lease from selecting a directory.
- Disabled plugins have no executable package left locally. User-authored
  content is never deleted as part of disablement.
- Plugin state is limited to 256 keys, 256 KiB per value, and 2 MiB total.
  Declarative settings are capped at 256 KiB and revalidated against current
  types, choices, defaults, and numeric ranges.
- Settings exports contain their schema version. Imports run every declared
  one-version migration before current validation, and the UI also supports
  reset-to-default behavior.
- Settings schemas are numbered from 1. A plugin that adds its first settings in
  an update needs no migration: Denote starts from the defaults.
- Plugins never receive the unwrapped vault encryption key.

### API version 1 contribution surfaces

API version 1 supports commands, static sidebar views, status items, literal
source-editor decorations, note lifecycle events, settings/state, and optional
secure storage. It also supports bounded declarative emoji, structured-viewer,
`kanban-board`, task-list, text-styling, note-comments, presentation, calendar, reminders, time-tracking, clocks, note-graph, and diagram-renderer
registrations. Approved plugins
may also observe `project-context`. Sensitive
workspace, network, clipboard, notification, and process operations otherwise
exist only inside an explicit command action. The reminders surface is the
single notification exception: the host, not plugin code, dispatches a due
record that the user explicitly created through host-rendered controls.

Arbitrary host-DOM renderer code, embedded plugin webviews, custom React
components, menu injection, and general import/export hooks are deliberately
not approved surfaces in API version 1. The diagram renderer exception is a
separately declared executable that runs only in a fixed opaque sandbox and
returns bounded data for independent host sanitization; it cannot inject UI.
Editor actions are exposed as commands so they inherit
the same user-action lease and permission checks. Adding a new surface requires a
typed declarative contract, deterministic disposal, accessibility behavior,
security review, and an additive SDK release; executable UI injection requires a
new API major and a separately documented isolation model.
Core source and fenced-code syntax highlighting is available before plugins
start and does not use a plugin capability. Specialized future grammars would
need a separately approved typed contribution contract and bundled package;
plugins cannot inject parsers or download executable grammar code through API
version 1.
The additive `code-intelligence`, `tooling`, and `terminal` contracts below own
their separately approved sessions. They do not give plugin workers a process
handle or turn bounded `process.run` into a persistent shell.

### AI assistant

The optional `denote.ai-assistant` plugin from
[denote-io/denote-ai-assistant](https://github.com/denote-io/denote-ai-assistant)
declares only the isolated `assistant` permission and registers one tool with
`feature: "assistant"`. The trusted host owns the panel, retrieval, providers,
keys, and every write. The [assistant reference](assistant.md) describes the
providers, consent, storage, and security boundaries.

### Whole-app sync

The optional `denote.sync` plugin from
[denote-io/denote-sync](https://github.com/denote-io/denote-sync) declares only
the isolated `sync` permission and calls
`context.capabilities.sensitiveTools.register({ id: "denote.sync.tool", title: "Sync", feature: "sync" })`.
That registration is the whole worker contract: there is no request handler,
settings surface, network, storage, or workspace capability. The SDK and the
host refuse a manifest that combines `sync` with any other permission and a
registration whose feature was not approved.

The trusted host owns everything else. `src-tauri/core/src/sync/` owns enrollment,
backends, credentials, encryption, scanning, merging, scheduling, and file
application; the renderer owns the host-rendered **Sync** panel
(`src/components/SyncPanel.tsx`) and the preference bridge. The
[sync reference](sync.md) defines the scope, remote format, cryptography,
merge rules, native commands, payloads, and events; its
[renderer integration](sync.md#renderer-integration) section describes the
panel, preference push and apply, tree refresh, and plugin reloads.

Security boundaries:

- Stored data is always end-to-end encrypted. External storage needs a sync
  passphrase: the panel requires at least 12 characters and confirmation when creating
  storage and warns that a lost passphrase makes remote data unrecoverable.
- Local sync without external storage, and phones paired by QR code, use a TLS
  server in the trusted host. It accepts only devices that redeemed a one-time
  code, only from local addresses, and stops with the plugin, on app lock, and
  in safe mode. See
  [Local sync and pairing](sync.md#local-sync-and-pairing).
- Secrets travel only from renderer to host and are never returned. The pairing
  code is the exception: it is shown to be scanned, works once, and expires. The panel
  keeps them in password inputs, reads them once on submit, and clears them
  immediately, on failure, and on unmount. Storage credentials and a remembered
  passphrase live only in the operating-system keychain.
- Sync works whichever vault is open and does not require unlocking an
  encrypted vault, but app lock, safe mode, a disabled, crashed, or updating
  plugin, and `stop_sensitive_tools` stop it. Disabling keeps the
  configuration; **Disconnect** removes local configuration, index, and
  keychain entries and never deletes local files or external storage.
- Received preferences are limited to the portable allowlist; trust, network
  consent, update, and automation preferences stay local. Plugin settings and
  state are applied through validated settings import followed by an ordinary
  worker restart. Plugins enabled elsewhere are only suggestions linking to
  plugin settings: sync never downloads, approves, or enables a plugin.

### Code intelligence and native protocol sessions

The SDK's `src/codeIntelligence.ts` exports the shared registration,
request, result, diagnostic, edit, navigation, debugger, and validation contracts.
`capabilities.codeIntelligence.register({ id, title, languages, run })` registers
declarative adapter metadata and one worker handler. Other approved integrations
can use these host-facing contracts without importing another plugin package.
There is no executable UI, editor object, filesystem root, socket, or process
handle in the SDK.

`run(request, { transport, signal })` receives a captured scope, optional
versioned source document, operation, cursor/query, and a typed debugger action.
Positions/ranges are zero-based UTF-16. Operations cover document open/change/
save/close, explicit start/stop/restart, bounded polls, language features, and
debug actions. Results contain literal data only: capability names, diagnostics,
single-document edits, contextual locations, completion items, Markdown help,
signatures, and bounded debug models.

The transport exposes `start`, `request`, `notify`, `poll`, `respond`, `stop`,
and `cancel`. Starting is legal only under the corresponding explicit host
start/launch/attach action. Every request is rechecked against the captured
operation; passive completion cannot evaluate or launch a debugger. Watch
expressions, breakpoint conditions/logpoints, and exception filters remain
bound to the exact host action. Native calls also bind plugin, vault, project
identity/root, language, and session ID. Executables, launch/attach settings,
hashes, and ports remain host-owned. Debugger restart uses approved configuration,
and disconnect never terminates an independently attached target.

`denote://vault/<encoded-relative-path>` is the only worker protocol file
identity. The native bridge translates protocol path fields at the boundary,
rejects metadata paths, escapes, links/reparse points, and foreign scopes, and
converts safe replies back. External debug frame locations are removed while
their frame names remain inspectable. General external navigation is refused.
Enabling registers surfaces but cannot start a tool or edit source. The host
applies only explicit, current-version, non-overlapping open-document edits with
normal undo/autosave; server-requested workspace edits are rejected.

User approval stores exact executable/argument configuration in application
metadata, separately from Markdown. Installed native tools have ordinary OS
privileges, not the worker sandbox; approval must therefore cover trusted tools
and projects. The chosen executable's hash is rechecked at start. Interpreters
and their installed script/jar arguments are explicit user configuration.
Nothing installs tools. Native code tools are refused for encrypted vaults;
there is no plaintext mirror.

`src-tauri/src/plugins/code_intelligence.rs` owns strict byte-count framing,
bounded queues, response correlation, cancellation, process groups, loopback
connections, and teardown. `code_commands.rs` owns approval and scope
revalidation. Limits are 8 MiB/frame, 8 KiB/header/log line, 256 queued events/
2 MiB, 32 pending requests/session, 12 sessions, and 30 seconds/request.
The frontend additionally caps source at 4 MiB, results at 500, logs at 200, and
pending worker requests at 64, including cancelled handlers until they settle.
A provider that ignores cancellation for five seconds fails and is torn down;
cancellation cannot accumulate unbounded tombstones or free unlimited handler
capacity. Code messages are independently cancellable and
may execute concurrently; provider generation/version guards discard stale
results. Project/vault changes and disable/crash/update/shutdown cancel requests
and clean up child groups/connections before worker teardown completes.

The first implementation is the separately downloadable
`denote.code-intelligence` package from
[denote-io/denote-code-intelligence](https://github.com/denote-io/denote-code-intelligence).
Its guide documents rust-analyzer, gopls, python-lsp-server, Eclipse JDT LS,
clangd, TypeScript tooling, and maintained
optional DAP adapters.

Content-oriented capabilities remain unavailable while an encrypted vault is
locked. Plugins must use host APIs rather than reading decrypted temporary
files. A Git plugin therefore stages ciphertext only, tracks
`.denote/encryption.json` as binary, and passes the host encryption preflight
before committing.

### Linters, builds, and interactive terminals

The SDK's `src/tooling.ts` defines the common registration, captured
document version, execution ID, diagnostic, fix proposal, parser, and validation
contracts. Linter and Compiler independently import that SDK, never one another.
`capabilities.tooling.register({ id, title, kind, formats, parse })` accepts one
`linter` or `build` provider per plugin. `parse` receives bounded stdout/stderr,
vault-relative source paths and versions, the captured project/root, and a run
ID. The host checks returned run/file/version associations independently.
Supported parsers are Unix, MSVC, ESLint JSON, and Cargo JSON. Column units are
configured and translated to editor UTF-16 positions by the host.
Finite command output is streamed before a newline or process exit. Incremental
UTF-8 decoding and path redaction retain split characters and vault-path prefixes
between reads; ESLint fix text stays outside generic path redaction.

The worker cannot select an executable or start a process. Native
`tooling_commands.rs` owns per-vault/project/language configuration, explicit
approval, executable SHA-256 checks, safe path resolution, source hashes and
current-scope validation. An All languages profile is the fallback only when a
specific profile has never been configured. Commands use argument arrays, not
implicit shell expansion; `%FILE%` is relative to the approved working directory.
Automatic save/change triggers require their own approved configuration.
Unconfigured projects inherit an approved vault-wide automatic profile; a saved
project profile overrides it, including explicit disablement.
After-save builds select the saved document's language-specific profile before
falling back to All languages, and keep their run bound to the actual approved
profile. Saved-content consent covers every open draft inside the build root,
including files owned by nested project roots.
On-edit linting requires stdin, and never materializes a plaintext temp file.

`ToolingHost` owns run identity, cancellation, streamed output, Problems filters,
source markers/gutters/hover, and current-version navigation. A clean run clears
earlier diagnostics. Edits invalidate open-file results immediately; native hash
checks reject changed saved files at completion, during bounded refresh, and
before navigation or fixes. A failed exit is a failed run, even if parsing
returns no diagnostics. Builds with unsaved files require **Save all and build**
through the ordinary conflict barrier or explicit **Run on saved files**.
Saved-file diagnostics never decorate an unsaved draft.

Only a linter may return fix proposals. The host requires an editable open
source, displays Before/After, and rechecks run identity, document version,
source text, saved-file hash and read-only state before an undoable transaction.
Known direct-write linter flags are refused; tools and project configuration
remain trusted native code, not a filesystem sandbox.

`capabilities.terminal.register({ id, title })` is metadata only. The host's
lazy Ghostty adapter uses `ghostty-web` 0.4.0 and byte-verified bundled
`ghostty-vt.wasm`, with no runtime CDN or tool download. Upstream MIT notices
ship as assets. PTYs currently support macOS/Linux; Windows reports the
unverified process-tree shutdown limitation and cannot start a terminal.
Tabs retain their starting project when focus changes. File links resolve
within that starting root; external links use Denote's approval policy.
Native job shutdown covers interactive process groups, not just the shell PID.
Closing a running tab, switching vaults, changing shell setup and quitting warn
before termination. Disabling remains the explicit force-stop recovery action.

`tooling.rs` owns process groups, PTYs, bounded queues, input ordering, exit
status and teardown for these integrations and legacy bounded process actions.
Startup takes shared native-tool access before vault access. Disable, vault
switch and encryption transitions take exclusive startup access and terminate
sessions before removing packages or changing content boundaries. Encrypted
vaults refuse all external processes even while unlocked; no decrypted mirror
or encryption material crosses this boundary. LSP/DAP startup shares this gate.

Limits are 12 external-tool sessions, eight terminal tabs, 5,000 source files,
4 MiB per source/64 MiB total, 8 MiB diagnostic output, 64 KiB per output line,
1,000 diagnostics, 1-600 seconds per finite run, and 2-500 terminal rows/columns.
Terminal output/input queues are bounded; overflow stops the process with a
visible failure instead of silently dropping unrendered output. Displayed
scrollback is 2,000 lines with a separate bounded text alternative. Disabling,
worker failure, vault changes and shutdown cancel pending starts as well as
already-running processes, and clear derived output without deleting user files.
Source snapshots omit ignored dependency/build trees unless a source is explicitly
open, so generated dependencies do not consume the project's source budget.

### Local emoji picker

The additive API version 1 `emoji-picker` permission exposes only
`context.capabilities.emojiPicker.register(picker)`. It returns a disposable
handle and accepts one picker per plugin: a namespaced ID, title, local entries,
an autocomplete boolean, and three declared settings-key references. Entries
contain a stable ID, accessible name, category, search keywords, ASCII
shortcodes without colons, a complete Unicode emoji grapheme, and standardized
variants with optional skin-tone numbers 1 through 5.

The worker and host reject malformed fields, duplicate IDs, undeclared or
incorrectly typed settings, non-emoji insertion values, more than 5,000 entries,
more than 30 variants per entry, and serialized data above 2 MiB. Each emoji
sequence is limited to 64 UTF-16 units and one grapheme; each keyword/shortcode
list has at most 32 values. There is no HTML, script, renderer component,
arbitrary shortcut, document read/write function, or plugin action callback.

The host supplies the toolbar action, command entry, Command/Control-Shift-E,
search, bounded results, selection/focus management, code-aware shortcode
suggestions, and undoable insertion in editable Markdown Rich and Source modes.
Suggestions require explicit acceptance and do not trigger during composition
or in code. Locking a vault, entering maintenance/read mode, switching the
editor, or unregistering the contribution invalidates its insertion target.
Typed text, searches, and note content never cross into the worker.

The `settingsKeys.recents` and `settingsKeys.favorites` properties must name
string settings whose defaults are `"[]"`; `settingsKeys.tone` names a numeric
setting with bounds 0 through 5. The host stores bounded JSON arrays of Unicode
strings (32 recents, 128 favorites) and a skin-tone number there, outside
Markdown. Only entries in the installed dataset can be selected. Invalid
imported preferences report reset guidance. Preference writes are serialized
and coordinated with settings/reset/disable operations, without restarting the
worker on every insertion. Explicit settings changes retain the normal
reactivation flow.

`denote.emoji-picker` is independently installed, disabled by default, and asks
only for this permission. Its dataset and license notices ship in its verified
archive, never in application resources. Disabling it removes hooks, UI, and
code without changing notes; retained settings have the usual explicit cleanup
controls.

### Structured source viewer

The additive API version 1 `structured-viewer` permission accepts one
namespaced registration per plugin for `.json`, `.yaml`, and `.yml`. The
registration declares only its ID, title, extensions, and a parser callback
that runs inside the existing isolated plugin worker. The callback receives the
matching tab's vault-relative path, fixed format, and current UTF-8 source. It
cannot receive an editor object, render markup, call native APIs, or mutate the
tab.

The host caps source transfer at 4 MiB and accepts only a parent-first
declarative tree with one root, at most 50,000 nodes and 8 MiB, fixed
container/scalar types, unique bounded IDs, exact parent/depth/child counts, and
bounded display-safe labels, previews, anchors, notices, or one parse error.
Malformed registration or output is a runtime protocol violation. Active
viewers cannot claim the same extension.

Denote owns the Raw/Structured controls, tree and disclosure semantics,
virtualization, bounded Expand all, Collapse all, roving keyboard focus,
announcements, and per-tab transient expansion state. Raw is the ordinary
source editor and remains complete for parse errors and limits. No structured
action can save, reformat, or rewrite content. Viewer workers stop while an
encrypted vault is locked and restart after unlock; tab close, navigation,
disable, crash, update, removal, and teardown release host models and
registrations.

`denote.json-yaml-viewer` is the first implementation. It requests no workspace,
network, process, clipboard, notification, or secure-storage permission. Its
bundled `yaml` 2.9.1 parser uses strict YAML 1.2 core with merge keys, known YAML
1.1 tags, and custom tags disabled. It traverses parser nodes iteratively and
shows aliases as terminal references, with separate 100-document, 128-level,
500-alias, and 50,000-node limits.

### Markdown Kanban boards

The additive API version 1 `kanban-board` permission accepts one namespaced
provider per plugin. A registration declares a title, one to four lowercase
Markdown filename suffixes, a default filename, and worker-owned parse and edit
callbacks. Active providers cannot claim the same suffix.
Optional `sourceFormats` may name only `denote-kanban-v1` or `obsidian-kanban`;
active providers cannot share a format either. This opt-in permits host detection
in the first 8 KiB of an already-open ordinary Markdown file. It never grants
general note access or an arbitrary content matcher. Old providers stay
suffix-only.

For a matching open UTF-8 tab, the host sends only its vault-relative path and
current in-memory source. Parse returns a bounded declarative board model:
one title, at most 128 columns and 5,000 cards, unique bounded IDs, card titles,
up to 64 KiB of card details, and bounded extracted tags and Markdown links.
Optional `sourceFormat` and boolean card `completed` identify legacy presentation
and checkbox state. Edit receives that same source plus one fixed operation to
initialize, migrate, or rename a board, add/rename/delete/move a column, or
add/edit/delete/move/set-completed a card. It
returns replacement source and the corresponding validated model. Source and
model are each bounded before they cross the worker boundary; malformed
registrations or results sent to the host are runtime protocol violations. Titles
are limited to 200 characters. The host shortens a longer card title and puts the
full text at the top of the card details; it refuses longer board and column titles.
A refused edit leaves the source unchanged.

The capability is an editor-specific write surface, not general
`workspace-write`. Enabling cannot change content. Only a host-rendered board
control can issue an edit, and the returned source updates the already-open tab
through its normal edit, autosave, revision-history, encryption, and conflict
boundaries. The plugin receives no editor object, DOM, absolute vault path,
native API, arbitrary workspace read/write service, or action lease.

Denote owns path routing, Board/Markdown controls, semantic lists and headings,
direct title/body editing, deletion confirmation, drag-and-drop, keyboard
pickup/move/drop on the same grips, note link activation, focus restoration,
five-line collapsed detail previews with explicit overflow, inline link
activation above the card-open target, announcements, and read-only behavior. The
Markdown source remains the complete fallback for malformed or oversized
boards. Provider workers stop while an encrypted vault is locked and restart
after unlock; disable, crash, update, removal, and teardown unregister the
surface without changing board files.

`denote.kanban` uses `.kanban.md` and `.kanban.markdown`. A versioned board is
delimited by explicit HTML comments. Columns and cards use paired markers with
stable IDs plus ordinary level-two and level-three headings. Card details remain
ordinary Markdown. Initialization appends the managed block after existing
content. Reordering moves an original marked slice byte-for-byte, so unknown
Markdown inside it and all content outside the board remain unchanged.

Kanban 0.1.4 requires Denote 0.8.2. It also reads Obsidian boards and escaped
exports unchanged in legacy mode, without requiring a compound filename suffix.
Legacy parsing and source repair for an explicit migration belong to the
downloaded plugin, not the host. The only permitted legacy edit is `migrate`.
That operation preserves card order, checked states, links, tags, dates, and
full item text, creates native markers, and retains the exact original source
and settings in an inert fenced recovery block. Recovery content counts toward
the same 4 MiB source limit; settings are never executed or applied as preferences.
Native imported checkboxes use optional card-marker completion attributes.
The host owns migration confirmation, read-only expansion, stale/read-mode result
rejection, and lossless Markdown fallback after disablement.

### Advanced authoring

Three independent optional packages use the additive API version 1 authoring
contract: `denote.text-styling`, `denote.note-comments`, and
`denote.presentations`. Each requests only its matching `text-styling`,
`note-comments`, or `presentation` permission. `capabilities.authoring.register`
accepts namespaced metadata, a feature, and a pure request callback, never
executable UI or general filesystem access. A registration cannot claim a
different permission or share a content worker with global clocks.
Closed request keys and bounded validated results prevent private host editor
bookmarks from being sent to downloaded code.

Text styling parses portable `=red=text=red=` highlights and
`=blue:text=text=blue:text=` foreground extensions, using only five named
colors. The host owns palettes, Rich/Source controls, exact selection updates,
source visibility, undo, search filtering, and excerpt navigation. Formatting
must change only the explicit range; every other source byte is independently
preserved. Highlight search uses saved bounded snapshots and content-hash-bound
ranges, not another full-text index.

Comments request quote anchors or read-only re-anchoring, never note edits.
The host owns create/edit/resolve/delete/reattach workflows and the encrypted
vault sidecar `.denote/note-comments.json`. Bodies are not sent to workers.
Strict schema version/owner, bounded records, note and sidecar hash checks,
atomic replacement, and source-generation guards preserve concurrent edits.
Comments belong to exact relative paths; Other notes provides explicit
rename/move recovery. Missing or ambiguous text stays orphaned. Disabling or
clearing plugin-generated data never deletes this user-authored sidecar.
Backups must include it and, when encrypted, `.denote/encryption.json`.
The host also owns the neutral sidebar badge for the active note's open
comments. It reuses the native sidecar boundary and existing dialog action;
neither the count nor the badge requires a new worker capability or package pin.

Presentations parse ordinary Markdown into exact slide ranges only after
Open as presentation. Exact standalone `---` and `===` delimit slides outside
opening YAML frontmatter and fenced code. Normal notes retain thematic breaks
and Setext headings. The host
owns source/preview, safe Markdown rendering, overview/reorder controls,
full-screen keyboard handling, and autoplay. Reordering is a checked source
permutation, not whole-document serialization. YAML core metadata validates
known values while retaining unknown fields unchanged. Host timers use absolute
deadlines, pause on hidden/inactive/closed content, and never enter workers.
Source, renderer scopes, full-screen ownership, timers, listeners, and derived
models are released on close, lock/switch, disable/update/crash, and shutdown.

See [the user guide](user-guide/docs/Optional%20plugins.md#advanced-authoring)
for exact syntax, frontmatter fields, limits, ownership, and backup behavior,
and [development](development.md#advanced-authoring-plugin-development) for
real-worker and native regression commands.

### Text sorter

The optional `denote.text-sorter` plugin lives in
[denote-io/denote-text-sorter](https://github.com/denote-io/denote-text-sorter).
The additive API version 1 `text-sorter` permission exposes only
`context.capabilities.textSorter.register(provider)`. One provider registers its
namespaced ID, a title, the vault-relative path of its inbox note, and a `sort`
callback. Each call receives the inbox source, up to 5,000 Markdown paths with
titles and the first 4 KiB of text (2 MiB overall), up to 2,000 folder paths,
and at most one edit: `capture`, `assign`, `remove`, or `arrange`. It returns the
inbox source and the texts in display order, each with a category, a
sub-category, the matched words, and an optional destination.

The host owns the panel and every write. Without an edit the source must come
back unchanged. For an edit the host compares the lines before and after, and
refuses a result that loses, changes, or invents text. A destination must be a
known note, or a new note in a known folder; the host files a text only after an
explicit action and never replaces a note. It writes the destination before it
removes the text from the inbox, so a failure can leave a copy but not lose the
text. The worker gets no general workspace, network, process, or clipboard access.

### Calendar and daily notes

The additive API version 1 `calendar` permission exposes only
`context.capabilities.calendar.register(provider)`. One provider registers its
namespaced ID, title, and a query callback. Optional `views` advertise `dated`,
`created`, and `updated`; dated is required, and legacy providers remain
dated-only. It receives a date-only range and a
bounded snapshot of relative Markdown paths, titles, leading frontmatter,
metadata availability, and nullable filesystem creation/modification timestamps:
at most 42 dates, 5,000 documents, 8 KiB of metadata per document, and 2 MiB of
document data. Note bodies and absolute vault paths are not supplied.

Models contain contiguous dates, safe daily-note destinations, and known note
references. The worker and host independently validate the range, request/model
correspondence (including the selected view), unique paths, and at most 100 notes per date / 1,000 overall.
Limits and invalid optional date metadata produce visible notices.

`denote.calendar` maps configurable daily folders and `YYYY`, `MM`, `DD` filename
tokens, and optionally reads strict YAML 1.2 `date: YYYY-MM-DD` scalars in other
notes. Explicit `type: daily` notes remain daily after moving or renaming;
configured filenames recognize legacy daily notes. Both activity views exclude
daily notes, use filesystem timestamps projected into the request's time zone,
and omit missing dates or unclassifiable metadata with notices. Date-only daily
identities are never interpreted as timestamps. It requests no general workspace,
network, process, clipboard, or credential service.

The host owns month/agenda UI, localized date labels, keyboard navigation,
selection, and create/open actions. Only an explicit host action can reach the
native daily-note command. That command rechecks permission, vault scope,
encryption, paths, and links, then atomically creates a missing Markdown file
without replacing an existing file. The worker cannot invoke it.
New daily files contain `type: daily` and their date in frontmatter; existing
files are never rewritten. Creation dates survive native atomic saves/revision
restores in ordinary host metadata, and encryption-only rewrites preserve
modification dates. Opening an activity result never creates or edits a note.

Calendar workers and models are withdrawn on vault switch/lock and discarded on
disable/update/crash. Enabled workers restart for the current unlocked vault.
Disabling deletes package code and archives but never dates, notes, or folders.

### Local time tracking

The additive API version 1 `time-tracking` permission exposes only
`context.capabilities.timeTracking.register(provider)`. A provider registers a
namespaced ID, title, and serialized request handler. Only one time-tracking
provider may be registered across enabled plugins. Requests carry a
host-issued opaque vault scope, a native continuous-clock sample, and optionally
one closed start/pause/resume/stop/correct operation. Starting supplies only the
active Markdown note's relative path, tags, project identity/root, and optional
description. No note body, absolute path, DOM, filesystem, process, network, or
timer API is exposed.

Models contain at most 500 sessions with bounded running segments and
before/after correction histories. Worker and host validate registration,
requests, records, state transitions, one active session, and serialized size.
The host withdraws providers and stale responses on vault switch/lock and
deterministically unregisters them on teardown.

The host owns accessible rail/status/command-palette controls, native
continuous-clock samples, 30-second checkpoints, focus/wake catch-up, summaries,
correction forms, and explicit CSV/JSON save dialogs. Native clocks include
sleep and ignore wall-clock adjustments. A per-plugin hashed boot identity
allows recovery across ordinary app restarts; a changed boot pauses at the
last checkpoint instead of substituting wall-clock duration.

The `denote.time-tracking` package from
[denote-io/denote-time-tracking](https://github.com/denote-io/denote-time-tracking)
owns the session state machine and persistence. Its single versioned
plugin-storage value enforces one running or paused session
across vaults. A query for another vault returns no foreign note metadata.
Corrections require a matching revision, a reason, and a valid stopped interval;
prior values remain immutable. Storage reserves room for stop/recovery writes.
Sessions are application metadata, not encrypted vault files.

Explicit disablement, disable-all, and data cleanup first confirm stopping
timers, then persist a host clock cutoff under `TIME_TRACKING_STOP_KEY` before
removing execution. The worker applies that cutoff before recovery, including
after disablement while locked. A persisted barrier rejects pre-disable queued
mutations. Updates, settings reloads, and ordinary shutdown do not stop a timer.
Only explicit data cleanup deletes history.

Exports refresh the current-vault snapshot, preserve audit data, and neutralize
formula-like CSV cells. Native export rechecks permission, vault, and unlock
state after the asynchronous save dialog and atomically writes a bounded text
file. The plugin cannot choose a destination or call this export adapter.

### Global clocks

The additive API version 1 `clocks` permission exposes only
`context.capabilities.clocks.register(provider)` and also requires
`notifications`. Each plugin may register one namespaced provider with a title
and typed request handler. A request carries a host continuous-clock sample
and an optional closed stopwatch, countdown, alarm, or delivery mutation, never
a document or vault identifier. Native `plugin_clock_sample` checks the enabled
grant and reuses the per-plugin hashed boot identity.

The host and worker validate requests and models, including one standalone
stopwatch, at most 32 countdowns of up to seven days, at most 32 alarms, bounded
names/errors, civil date/time and IANA zones, native clock anchors, revisions,
occurrences, and a 128 KiB serialized-model limit. Alarm editing requires a
matching revision. Delivery and row actions carry occurrence identities so
stale responses cannot acknowledge a later alarm.

Clock providers are global. Their workers remain available on vault switch and
lock, but any paired time-tracking provider remains guarded by the current
unlocked vault. A manifest cannot combine `clocks` with `structured-viewer`,
`kanban-board`, `task-list`, `note-graph`, `calendar`, `diagram-renderer`, or
`code-intelligence`; SDK and native checks reject those content-retention
combinations. The host never grants DOM access, a worker timer, or a direct
notification service.

The time tracking repository's `src/clocks.ts` owns persistent clock state.
Continuous duration recovery follows note tracking's same-boot/reboot rules. Civil alarm
scheduling uses the SDK helpers also used by Reminders, including earlier-DST
ambiguity resolution, gap rejection, and daily recurrence that skips gaps.
Snooze is five minutes from the current instant. Confirmed disablement writes
`CLOCKS_STOP_KEY` before unloading, pauses the stopwatch, cancels countdowns,
and disables alarms. Re-enabling requires explicit resume/restart/enable
actions; it never adds disabled time.

The host owns Timer, Countdowns, Alarm, Notes, global banners, adaptive deadline
checks, OS notifications, and optional gesture-enabled repeating sound.
System sound additionally requires `clocks`; OS notification acceptance does
not guarantee delivery. No background daemon schedules alerts while Denote is
closed. Catch-up retains all visible occurrences and batches a large backlog.
Delivery first persists `sending`; failures and interrupted dispatch remain
explicitly retryable without automatic duplicate notifications. Dismiss and
snooze are authoritative host controls, including while locked. Stopping sound
mutes current occurrences only. All clock metadata is outside vault encryption.

### Local reminders

The additive API version 1 `reminders` permission exposes only
`context.capabilities.reminders.register(provider)` and requires the same
manifest to request `notifications`. One provider registers a namespaced ID,
title, default snooze minutes, a bounded active-document target parser, and
vault-scoped query/mutation callbacks. The provider never receives an absolute
vault path, DOM handle, timer, or native notification service.

Target requests contain either no document or one current UTF-8 Markdown note
capped at 256 KiB. Models always include a standalone target and return at most
512 total choices across standalone, note, heading, and task targets. Stored
reminder models are
capped at 128 rows and use a host-issued random opaque vault scope. The plugin
may persist names, optional relative note links, generic target kinds/lines,
civil schedules, bounded recurrence, snooze overrides, delivery states, and
bounded errors plus completed/dismissed lifecycle timestamps in its existing
isolated storage namespace. It must not copy heading or task body text into
storage.

The host owns the rail control, form, list, minute rechecks, focus/wake catch-up,
native notifications, generation guards, overdue-summary bound, optional note
opening, in-app banners, numbered badge, and lifecycle teardown. Mutations are
closed typed transitions for create, update, snooze, dismiss, complete, restore,
advance, remove, delivery start, accepted dispatch, and failed dispatch. Copy
prefills create state in the host and is available from every lifecycle view.
Native notification failure stays in the model for manual retry. Desktop
notifications provide no portable action buttons or click event, so edit,
snooze, lifecycle/series actions, retry, and optional open-note actions remain
host-rendered.

Wall-clock schedules keep a strict local civil time plus IANA zone. Providers
must choose one documented occurrence for an ambiguous fall-back time and
refuse or explicitly adjust a spring-forward gap; `denote.reminders` chooses the
earlier occurrence and refuses the gap. Snooze uses a future instant. Disable,
update, crash, vault change, and application teardown withdraw schedules before
another workspace can receive a stale mutation. Disabling preserves plugin
storage; explicit data cleanup removes reminder records.

### Note graph

The additive API version 1 `note-graph` permission exposes only
`context.capabilities.noteGraph.register(provider)`. One provider per plugin
registers a namespaced ID, title, an `index` callback, and a `query` callback.
It cannot provide markup, styles, an editor object, a renderer callback, an
absolute vault path, a native API, or a general workspace service.

When the graph view opens, the host sends an initial `replace` index request and
later `update` deltas while that view remains active.
Each bounded document contains only a vault-relative Markdown path, display
title, current source, and normalized tags. Updates carry only changed documents
and removed paths plus the current skipped/truncated status. Requests are capped
at 256 documents, 512 KiB of source, and 512 removed paths. The complete host
snapshot is capped at 5,000 notes, 256 KiB per note, and 8 MiB total source,
then sent as one `replace` request followed by ordered `update` batches. The
active saved note takes priority when the input cap is reached.
A host coordinator persists one completed snapshot and serialized operation
queue per workspace/provider, so sidebar and full-tab mounts share the same
index instead of racing or rebuilding it.

A query chooses global or local scope, an optional active note, folder and tag
filters, orphan selection, and local depth 1–3. The worker returns at most 500
nodes and 2,000 directed edges, total/matching counts, incoming and outgoing
counts, local distance, active identity, bounded notices, and an explicit
truncation flag. Both sides validate every request and model; edges must refer
only to unique returned nodes. Malformed registration, messages, or output
terminate the runtime.

Denote owns the activity-rail entry, filter controls, stable radial plot, zoom,
equivalent searchable keyboard list, status announcements, and file navigation.
The visual SVG is hidden from assistive technology because the list exposes the
same notes and actions with one roving Tab stop, Arrow/Home/End movement, and
native button activation. A provider returns only vault-relative paths, and the
host opens them through its ordinary current-vault flow.

The host turns that bounded model into a force-directed visual layout. Dragging
pins one node under the pointer while bounded springs, collision, local
repulsion, and center/ring forces move the surrounding constellation. Release
settles and cools; no position is returned to the plugin or written to a note.
The solver preserves surviving positions across model changes, uses no
all-pairs force pass, and respects reduced motion with synchronous spatial
updates instead of continuing animation.

The compact sidebar can open one host-owned transient graph tab for the same
provider. The tab stores only provider identity and its current Local anchor,
uses no plugin markup, is excluded from vault/session persistence, and keeps
ordinary tab ordering, grouping, pane movement, docking, and close behavior.
Selecting a node from the full canvas opens or focuses an ordinary note tab
without replacing the graph and updates the graph tab's Local anchor.

`denote.note-graph` parses inline and reference Markdown links in the isolated
worker. It ignores images, external schemes, fragment-only links, malformed
percent encoding, vault escapes, and self-links. Relative, root-relative,
extensionless, exact-case, and uniquely case-folded targets resolve against the
current bounded note set. Update requests reparse only changed notes; queries
resolve stored targets against the current path set, so a newly added or removed
note can change connections without reparsing unchanged source.
Resolved paths, degrees, and adjacency are cached between filter queries and
invalidated by index changes. At most 100,000 resolved links enter that cache;
later links are omitted with an explicit bounded notice.

The plugin requests no commands, note events, workspace reads/writes, network,
process, clipboard, notification, or credential permission. Its complete graph
state is local, transient, and derived. Closing the view releases the host
model. Locking or switching the vault immediately withdraws and force-terminates
the stateful worker rather than waiting behind a queued index operation; an
enabled plugin restarts empty for the current workspace. Disabling/updating/
removing the plugin, a worker crash, or application teardown also releases the
worker index. No operation can edit or delete Markdown.

### Sandboxed diagram renderer

The additive API version 1 `diagram-renderer` permission accepts one
registration per plugin for lowercase fenced-code languages. The registration
contains only a namespaced ID, title, and languages. It returns a disposable
handle. It contains no render function, HTML, CSS, React component, editor
object, path, source, callback, or native capability.

A requesting manifest must also declare one
`diagramRenderer.entrypoint` under `dist/`, separate from the activation
entrypoint. Build, archive, native package, preparation, state, startup, and
read validation treat both files as independently bounded executable inputs
with separate SHA-256 digests. The renderer file is unavailable before a
matching prepared or enabled permission and is deleted with the package.

Every plugin's worker and optional diagram-renderer entrypoints are each
limited to 10 MiB. Packaging and native installation, startup validation,
hashing, and runtime reads enforce that bound; compressed and expanded
packages remain limited to 25 MiB in total. A package requiring the larger
entrypoint allowance must require Denote 0.5.2 or newer.

The host loads the renderer once per active editor scope into an opaque
`sandbox="allow-scripts"` iframe with a fixed SHA-256-authorized inline
bootstrap and no network, image, font, storage, nested worker, Tauri, or
parent-origin access. The verified module has a 30-second initialization bound
and is never shared across tabs; each serial `renderDiagram(request)` call has
its own five-second watchdog and
returns only the SDK's bounded success or error union. The host independently sanitizes successful SVG, owns all
rendering UI and actions, and displays the result in a second scriptless
sandbox. Invalid protocol or unsafe output removes the plugin; a source parse
error remains local to its block.

A renderer for the language `math` also draws the formulas in a line of text. Its
SVG needs a `viewBox` with 1,000 units to one `em` and the baseline at `y = 0`,
and should use `currentColor`. Denote starts the TeX of a formula inside a line
with `\textstyle`.

`denote.mermaid` requests only this permission and registers only `mermaid`.
Version 0.3.0 pins Pele 1.12.0, whose synchronous renderer has no runtime
dependencies. Pele implementation does not enter the desktop bundle. The generic
host SVG sanitizer separately pins DOMPurify. Source preflight and fixed options
reject configuration
directives, HTML labels, links/callbacks, custom styles, images/icons, resources,
and unsafe protocols. Simple YAML frontmatter permits only a bounded title and
Gantt `displayMode: compact`; nested configuration, tags, anchors, aliases, and
unknown keys are rejected. Pele's links and images are explicitly disabled;
custom icon and math resolvers are not supplied. Math remains literal TeX, as
in the previous strict renderer. The existing detector-family allowlist stays
fixed; new upstream families and internal info/error diagrams are not enabled.
Pele targets Mermaid 12.1 syntax and uses different layouts, while preserving
explicit source directions. Theme variables, gradient stops, and local paint
references are resolved to standalone SVG attributes before host sanitization.
Supported diagrams stay within fixed source, line,
statement, edge, time, queue, element, SVG, and cache limits.

`denote.math` registers only `math` with this permission; its LaTeX commands use
separate permissions outside the renderer. Version 0.2.0 pins MathJax 4.1.3 and its TeX font, and returns formulas as SVG paths;
only characters that the font lacks become SVG text in a system font. Commands
that add links, HTML, styles, or images, or that load more code, are not
available.

The host keeps exact fenced source in the ordinary Markdown node. Theme changes
cancel stale output and rerender. Source, copy, and export controls are native
buttons with accessible names and visible focus. Parse errors include location
when available and reveal the source editor. Tab close, vault switch, encrypted
lock, unregistration, crash, update, disable, removal, and teardown clear
derived SVG, queues, caches, sandboxes, and listeners without changing
Markdown.

### Git transport

Trusted native Git transport and its automatic-commit, clone, GitHub
authentication, askpass, and executable-resolution helpers live together in
`src-tauri/src/plugins/git/`. This is host-owned security code, not part of the
downloadable `denote.git` package from
[denote-io/denote-git](https://github.com/denote-io/denote-git).

The approved `git` permission adds a `git` capability to the user-action
context. It is privileged, so it exists only inside an explicit command or
source-control action lease. Only the source-control lease is extended to a
bounded ten minutes; ordinary commands keep the 30 second lease.

`git.run(request, target?)` returns a `PluginGitOperation` handle,
`{ operationId, result }`, rather than a bare promise. The host generates the
operation ID and hands it back before the operation completes, so a plugin can
store it and call `git.cancel(operationId)` from a concurrent source-control
action while the first operation is still running. The host validates every
operation ID and refuses one that is already live. An invocation carries the
request plus an optional host-issued project target and nothing else: there is no
raw argument, flag, environment value, executable path, or arbitrary filesystem
path. The action lease lists every project ID currently issued for the vault, and
the host rejects any target outside that set. A user
who needs another executable selects it through host-owned settings. Git uses
exactly one of Bundled, System, or Custom; GitHub CLI uses Disabled, Bundled,
System, or Custom. There is no fallback. Custom paths must be absolute,
canonical, regular files that pass the tool's version probe. Bundled metadata is resolved under Tauri's signed resource directory and checked
against the build-anchored integrity manifest. The archive itself is downloaded
only when Bundled mode is selected and a Git or GitHub-specific operation first
needs it. System, Custom, and Disabled never use the downloader.

Host-rendered source control may attach an OpenPGP or SSH passphrase to a manual
commit action as host-only metadata. It is not part of
`PluginSourceControlAction`, `PluginGitRequest`, any worker message, settings,
storage, or logs. The native host consumes it through a private one-shot
`SSH_ASKPASS` channel or GPG loopback stdin bridge only when the fixed commit plan is signed. The host also
consumes the per-commit signing override on that first commit request, so a
reusable action lease cannot sign a second commit with either value.

Host Settings can separately persist a passphrase for a detected key in the OS
credential store. The `host-git-signing.` namespace is reserved and unavailable
through plugin secret APIs; no new plugin capability exposes saved passwords.
The existing cleanup journal tracks identifiers only, and **Clear credentials**
removes saved signing entries. A saved entry is bound to signing format, program,
and key identity, including SSH file content. Host save/delete commands are
serialized with enable/disable operations, and stale key selections cannot save
under a different identity.
Pending Git settings do not make key detection unusable. The host offers
**Save settings and detect signing key**, waits for the normal settings save and
runtime refresh, then invokes detection with the persisted configuration. Save
failures and repository changes stop the continuation.

Beyond `run` and `cancel`, the Git capability exposes three host-owned
operations that are not Git commands: `listGitHubRepositories`, `cloneVault`,
and `cleanFailedClone`. Each one requires the same approved `git` permission and
the same user-action lease as a Git command. `listGitHubRepositories` and
`cloneVault` both reach the network, so both return `{ operationId, result }`
exactly as `git.run` does: the ID is published before the work is awaited, and
`git.cancel(operationId)` stops a browse or a clone while it is still running.
Cloning and deleting a failed clone additionally require the lease to belong to
the standardised source-control action the host confirmed, `clone` and
`clean-failed-clone`; a plugin command carries no source-control action at all,
and any other action ID is refused before any clone or cleanup command runs.
Folder selection is a separate host-only action and never runs a plugin command.

`PluginGitRequest` is a typed discriminated union covering discovery, status,
unmerged-path listing, operation-state detection, initialize, stage, unstage,
hunk stage and unstage, restore from the current upstream, commit, branch and remote listing, history, diff, fetch,
pull, push, remote add/set/remove, branch create/checkout/rename/delete,
remote-branch rename/delete, stash,
merge, rebase, cherry-pick, revert, continue/skip/abort, conflict-stage reads,
conflict resolution, clone, and cancel. `fetch`, `pull`, `push`, and `clone` additionally carry an `authMode` of
`system`, `public`, `ssh-agent`, or `github-https`; only the mode crosses the boundary,
never a credential. Every operation names exact structured fields; there is no argument
array, option flag, or shell input, and the native host maps each operation to a
fixed argument template. A commit may carry an optional `authorName` and
`authorEmail`; the host validates each as a bounded, non-empty, control-free,
bracket-free value and applies it as a highest-precedence command-line
configuration override placed before the `commit` subcommand, so repository
configuration cannot replace the identity a user configured. Omitting both keeps
whatever safe repository-local identity the repository already has.
`PluginGitResult` returns the operation ID, exit code,
standard output, standard error, and whether the operation was cancelled.
Normal pushes request Git's porcelain status. Git 0.10.0/Denote 0.9.0 recognize
only fetch-first/non-fast-forward rejections as missing remote commits, not
authentication, network, or protected-branch failures. An additive failed
recovery `remoteSync` record contains the exact remote, remote branch, local
branch, reason, and saved pull strategy. The host renders the recovery above
the section tabs, permits a one-pull strategy override, and confirms rebase as
history rewriting. A captured local branch is rechecked before execution.
Explicit pull flags override repository pull defaults and suppress merge-editor
prompts. No rejection triggers an automatic fetch, pull, push retry, or force
push. A failed merge/rebase pull refreshes operation/conflict state immediately
and exposes the existing resolve/continue/skip/abort workflow.
Conflict resolution requires the path to be genuinely unmerged in the index, so
it can never overwrite an ordinary tracked or untracked file, and a resolution
that is written but not staged is rolled back. `list-conflicts` runs
`ls-files --unmerged -z`, so a surface reads the exact repository-relative paths
and the stages the index holds for each rather than inferring them. The host
also refuses a merge, rebase, cherry-pick, or revert while any of those is
already in progress, and refuses a continue, skip, or abort that names an
operation the repository is not running, both decided from the repository's own
state rather than from anything a plugin reported.

`stage-hunk` and `unstage-hunk` carry one validated repository-relative path and
one structured hunk: the four line numbers and an ordered list of lines, each a
kind of `context`, `addition`, or `deletion` plus its text and an optional
missing-final-newline marker. No patch text ever crosses the boundary. The host
reconstructs a bounded unified patch for that exact path, writing every
structural byte itself — both file headers, the hunk header, each line prefix,
and every newline — and runs the fixed template
`apply --cached --no-unsafe-paths --whitespace=nowarn -p1 [--reverse] -` with
the patch on standard input. It refuses a line that carries a line terminator or
any other control character, a hunk whose header disagrees with its lines, a
hunk that changes nothing, a missing-newline marker anywhere but at the end of
its side, a line over 8 KiB, more than 5000 lines, a patch over 1 MiB, and any
path the existing path validation rejects. A line may end with one carriage
return, because that is how Git reports a CRLF file, and it is written back into
the patch unchanged; a second one, or one anywhere else in the line, is refused
as a control character. An encrypted vault refuses both directions natively,
because Git tracks ciphertext there and a hunk of it is not a change Denote can
apply. `--cached` means only the index can
change, and Git applies a patch whole or not at all, so a rejected, failed, or
cancelled hunk leaves the index exactly as it was and never touches the working
tree.

`list-history` reads one bounded page: `maxCount` between 1 and 1000, an
optional `skip` up to 100000, an optional validated revision, and an optional
validated repository-relative path. Its report is one flat NUL separated stream
of seven fields per commit, so no author name, subject, ref, or path can shift a
field or split a record. `diff` names one of four comparisons — the working
tree, the index, one commit, or a range — and every revision is validated before
it reaches Git. The commit comparison runs `show` with the commit header and
message suppressed, so the report is the patch alone: a repository that sets
`format.pretty` cannot print a message flush left where a line quoting
`diff --git` would read as another changed file. A merge has no ordinary
one-parent patch, so a surface reads it as the range against its first parent
rather than parsing Git's combined diff.

The optional `diff.format` enum accepts `patch` (the default) or `numstat`.
Numstat uses fixed `--numstat -z` arguments and returns per-file additions,
deletions, binary markers, and unquoted paths without patch content. It shares
the same validated targets, path rules, exact-output handling, and 8 MiB native
output ceiling. The Git plugin and host validate file-stat reports up to 5,000
entries; incomplete or larger reports fail explicitly.

Source-control resources may set `lineCountsKnown: false` when statistics are
unavailable. The Git provider reads staged and unstaged statistics independently
on refresh rather than deriving every row from one opened patch. An operation
review may include a bounded `files` array for a completed pull's exact
before/after commit comparison. This is host-rendered data only, never markup or
a new write capability. Git plugin 0.8.0 requires Denote 0.7.1 for these additive
API version 1 fields.

The host presents a loaded diff as a transient read-only `.diff` editor tab.
`@pierre/diffs/react` renders the host-serialized patch, while file and hunk
buttons continue to send the original typed action IDs and indexes. The
temporary tab is host state, never plugin markup or a vault file, and is omitted
from autosave, indexing, recent files, and tab-session persistence.

`discover` reports `initialized` and `encrypted`. The encryption flag is thehost's own preflight result, so a surface can rule out an operation an encrypted
vault cannot survive — stashing untracked files, which would remove the vault's
encryption manifest, and staging by hunk, which has no plaintext lines to choose
between — before it offers it, rather than failing after the user presses the
control. The host refuses all three itself in any case.

Requests are scoped to the vault root or one of the host-issued project
repository identities exposed by `projectContext.getRepositories()`, and vault
scope works without a marked project. Filesystem-only discovery and
operation-state requests do not resolve Git. Other requests register
cancellation before executable probing. The host resolves and pins the exact
selected Git source, refuses `PATH` lookup for System resolution, disables hooks, filters,
pagers, editors, prompts, submodule recursion, and
every protocol except HTTPS and SSH, pins every command-bearing configuration
key on the command line so repository configuration cannot win, replaces the
user's global configuration with a host-owned empty file so nothing in `$HOME`
can reintroduce a filter or a command. When the plugin's host-owned
`useSystemGitSettings` setting is true, the host reads the selected Git's system
configuration and then its user-global configuration, preserving Git's
precedence and credential-helper reset semantics, and reapplies only bounded
allowlisted identity, credential-helper, line-ending, and GPG signing values
after those hardening pins. Missing or empty system/global configuration is
allowed; malformed or unreadable configuration still fails explicitly.
Credential helpers are restored only for `system`
authentication, and GPG programs only for signed manual commits. System pinentry
remains available unless a saved or one-shot passphrase is supplied. The host still rejects dangerous repository-local
configuration before running. Operations use process groups, suppress console
windows on Windows, bound output at 8 MiB and fail rather than truncate, enforce
a ten minute hard timeout, and use a native per-plugin cancellation registry
that is also cleared on disable, failed enable rollback, disable-all, and
shutdown. Errors redact absolute host paths and URL passwords, as does the
standard output of every operation except the typed `diff` and `show` reads:
those return Git's bytes unchanged, because a surface renders them as content
and quotes them back in a hunk request.
For OpenPGP signing, both the modern `gpg.openpgp.program` setting and the
legacy `gpg.program` alias retain Git's system-to-global order, so a configured
Windows Gpg4win installation is not replaced by Git for Windows' bundled GPG.
When system Git settings are active, the host settings surface helps users to
verify those program values and `user.signingKey` before relying on a system
GPG key, because separate Windows GPG installations may use separate keyrings.
The host resolves and pins the executable before portable Git adjusts PATH,
detects an unambiguous OpenPGP key when no override exists, and offers the
effective key plus cross-platform discovery commands in **Signing credentials**.

### Remote authentication

`system` restores the allowlisted credential helpers from the selected Git's
system and user-global configuration and is the default. `public` and
`ssh-agent` need nothing beyond the hardened invocation: prompts are already
disabled, so an unconfigured agent fails with Git's own error rather than
waiting for input. `github-https` is served by a host-owned GitHub adapter.
The host resolves the GitHub CLI from fixed platform locations or the reserved
`githubExecutablePath` setting, requires an absolute, canonical, regular file
that answers `gh version`, and runs it with a stripped environment that removes
every ambient GitHub and Git token variable. `gh repo list` is asked for exactly
five fields, and each entry is dropped unless its name, HTTPS URL, SSH URL, and
default branch pass the same bounds the Git transport already enforces, so a
plugin receives only `nameWithOwner`, an HTTPS URL, an SSH URL, a default
branch, and a private flag.

The host registers the cancellable operation before it reads anything, so
cancelling during credential acquisition stops the GitHub CLI and the Git
command never starts. Registration and credential material are both released by
scope guards, so every error, timeout, and cancellation path unregisters the
operation and deletes the secret. The adapter captures `gh` output into bounded
private temporary files and polls their size, exactly as the Git transport does,
so a flood of output is refused at 1 MiB instead of deadlocking on an undrained
pipe. Askpass directories a killed process left behind are removed once, while
the plugin manager is being constructed, after the exclusive manager lock has
been acquired and after symbolic-link and path validation; a second Denote that
loses that lock never touches the material the live instance is authenticating
with, and nothing is swept during ordinary operation.

A token is read with `gh auth token` inside the native host, held in a zeroizing
buffer, and written to a private owner-only file in a fresh directory beside the
other host-owned Git support files. Git reaches it through `GIT_ASKPASS`
pointing at Denote's own executable in an early-exit askpass mode, selected by a
private environment marker that is stripped from every other child. The token
therefore never appears in an argument vector, a URL, `.git/config`, Git output,
a log line, or any plugin message, and the file is overwritten and removed when
the operation succeeds, fails, times out, or is cancelled. A `github-https`
operation is refused unless every URL it will actually contact really is an
`https://github.com` URL. For `fetch`, `pull`, and `push` those URLs are read
from repository configuration first, for the direction the operation uses: a
push reads `git remote get-url --push --all`, so a remote carrying a separate
`pushurl`, or several mirror URLs, cannot route a GitHub token to another host.
No credential material is created at all unless that check passes. The prompt
itself is the final authority: the askpass answer parses the target Git quoted
in its own prompt and answers only when that target is an HTTPS URL whose host
is exactly `github.com` or `www.github.com`. An absent, malformed, non-HTTPS,
userinfo-confused, port-bearing, lookalike, or non-GitHub target is answered
with nothing, so a remote repointed after the preflight and before the prompt
gets Git's own authentication error rather than the token. An
unsupported or unconfigured mode produces an actionable error and never falls
back to an interactive prompt. On Windows, the askpass executable path is
converted from the verbatim path returned by canonicalization to the ordinary
drive or UNC form Git for Windows can launch.

The mode itself is a host-persisted plugin setting rather than plugin state. The
source-control panel reports the configured mode read-only and points at
Settings, so what is on screen is always the mode the next remote operation will
use.

### Cloning a vault

`cloneVault` is presented by the host in the Switch vault dialog and is the one
operation that creates a whole vault, so the host owns
every part of it. A plugin supplies a URL, an authentication mode, and an
optional branch; it never supplies, learns, or influences a destination.
**Choose folder** opens the host's callback-based native chooser separately
from **Clone**. Cancellation returns no selection and runs no Git. The host
displays the selected path and enables Clone only once a URL and destination
exist; the explicit confirmation names both.

Native code retains at most one pending destination per plugin, bound to the
originating vault and an opaque token. Only the token enters host-only action
lease metadata; neither the path nor token reaches plugin code. The clone
request consumes that token once and revalidates the chosen folder as a real,
empty directory, refusing links and reparse points. Closing onboarding,
replacing a selection, disabling the plugin, and shutdown discard pending
tokens without deleting any folder. The clone runs through the same hardened Git with a
fixed template that disables submodules, local object sharing, and hard links,
and the standard protocol pins still allow only HTTPS and SSH.

Before anything is registered, the checkout is validated: `.git` must be an
ordinary directory, repository-local configuration must pass the same dangerous
key inspection, no symbolic link may resolve outside the folder, Denote's
`.denote/locks` and `.denote/trash` control paths must not arrive as tracked
content, and `HEAD`, the origin URL, the current branch, the remote default
branch, and the upstream are read back. Only then does the host seal the
previous vault, register the clone, and hand a workspace snapshot to its own
renderer. The snapshot never crosses the plugin boundary, and an encrypted clone
opens locked, so the normal password and recovery screen appears before any
content.
The clone dialog shows the provider's progress, cancellation control, operation
review, and recovery errors. It cannot be dismissed mid-operation. A completed
clone whose vault could not be opened is reported as such, with its files left
intact; an ordinary failed clone leaves the previous vault active. It is
refreshed only if the destination was inside that still-active vault.

A clone that fails leaves the destination exactly as it is and returns an opaque
host-owned clean-up token instead of a path. The panel offers Retry and
"Clean incomplete clone"; the clean-up needs its own dangerous confirmation, is
bound to that one canonical destination, revalidates that the folder is still
the failed clone and is not a live vault, deletes nothing else, and cannot be
spent twice. Nothing is ever cleaned automatically, and disabling the plugin
drops its tokens along with its running processes.

Vault encryption, sealing, and sweeping skip `.git` entirely, so repository
metadata is never encrypted or deleted. Disabling encryption is the one pass
that descends into `.git`, and an encrypting pass first recovers any repository
an older build encrypted: a `.git` directory whose `HEAD`, or a `.git` pointer
file that itself, carries Denote ciphertext is decrypted in place with the
active key, nested project repositories included, and is then left out of
encryption for good. A recovery that cannot be completed fails the operation
instead of leaving half-readable metadata behind. Encrypted vaults must be
unlocked, in the `encrypted` phase, and pass a full sweep before Git runs; the
vault key is never exposed to a plugin. Encrypted repositories get host-owned
managed blocks in `.git/info/attributes` and `.git/info/exclude`, so Git treats
content as binary and never writes conflict markers into ciphertext. The
`.denote/encryption.json` manifest is tracked like any other file and is covered
by the same rules, so Git can never line-merge wrapped-key metadata. Conflicts
in an encrypted vault are resolved by choosing a whole side. A `stash` `push`
with `includeUntracked` is refused on an encrypted vault before any Git command
runs, because it would remove an untracked `.denote/encryption.json` from the
worktree; stashing tracked changes still works. Repositories that
use `.git` file indirection, such as linked worktrees and submodules, report a
clear limitation rather than being modified.

### Automatic local commits

The approved `automatic-local-commit` permission adds one activation capability,
`automaticLocalCommit`. It is not a Git capability: a plugin registers a typed
schedule with an ID, a whole-minute interval above zero and bounded at a day, a
commit message, validated repository-relative include and exclude path prefixes,
an optional commit identity, and an optional request to push the new commit, and
receives a handle that replaces or removes it. A push request also requires the
separate approved `automatic-git-push` permission. The worker validates every
field before the registration leaves it, and the host validates the message
again and refuses anything a plugin sent without going through the capability.
Registering, replacing, and removing a schedule are applied transactionally,
staged schedules are discarded when activation fails, and every schedule
disappears the moment the plugin stops, crashes, or is disabled. Plugin code
receives no vault path, no project ID, and no Git handle through it, and
registering runs no Git command.

The host owns the timers and the commit. One timer exists per plugin, schedule,
and current vault and project, and only while a workspace is open and an
encrypted vault is unlocked and stable. Nothing runs when a timer is created:
the first run is one whole interval later, so enabling, unlocking, or switching
vault or project starts a fresh interval. A tick is skipped when the workspace
lock is held, when the window is closing, or when another automatic run is still
in flight, and a skipped tick is dropped rather than queued. Timers are cleared
and recreated on a schedule update, a vault or project switch, a lock or
maintenance phase, plugin removal, disablement, shutdown, and unmount.

A run drains uploads and preference writes and flushes every tab through the
same workspace operation explicit mutations use, so a commit matches what the
user sees, then calls one dedicated native command and always releases the lock.
It creates no plugin action lease and dispatches no provider action, so plugin
code never runs on a timer.

The native command requires both the `git` and `automatic-local-commit`
approved permissions, plus `automatic-git-push` before accepting a push request.
It revalidates vault scope and project identity, and reuses the host-owned
executable, the hardening, and the encryption preflight of the typed transport.
It refuses to act without a repository or a commit on `HEAD`,
during a merge, rebase, cherry-pick, revert, or sequencer, with an unresolved
conflict, with anything already staged, and when the vault is locked or its
sweep cannot verify a file. Eligible paths come from NUL-safe Git output for
changed or deleted tracked files, and for untracked files that no ignore rule
covers. A moved or renamed file is committed under its new path. Git's own rename
detection finds it, run against a scratch copy of the index, and the old path must
be eligible in the same run. Every other new file is committed only when the
request sets `includeNewFiles`, which comes from the host-owned, device-local **Commit new files automatically**
option. It is off by default, a plugin cannot set it, and turning it on needs a
confirmation that explains the publishing risk. With it off, a run that finds
only new files reports `skipped` and says so. Paths are filtered by normalized
prefixes where an empty include list means everything and excludes always win.
Changes are staged with `git add -u --`, and new files by name with
`git add --`. A nested repository is never added. A new hidden file or folder,
`Thumbs.db`, and `desktop.ini` are added only as an exact, unedited move, because
an unattended push could publish something like `.env`; the user commits those once
by hand. In an encrypted vault only an unedited move is recognized, since Git
cannot compare ciphertext. The index is snapshotted, bytes and metadata or its
safe absence, before staging and restored exactly when staging,
the commit, or cancellation stops the run, but only while the index on disk is
still the one Denote's own staging produced. Each index state Denote writes is
fingerprinted by digest, size, filesystem identity, and timestamp through a
single bounded, link-refusing read, and rollback rechecks that fingerprint
first: an index another Git process took over is left exactly as that process
wrote it, and the run reports that the concurrent Git activity was preserved.
`HEAD` is confirmed again immediately before committing so external Git activity
cannot be raced. If the separately approved push option is enabled and a new
commit lands, the same run reads the current branch's existing upstream and
performs one ordinary push with the configured authentication mode. It never
creates an upstream, guesses a remote, force-pushes, fetches, pulls, checks out,
merges, rebases, reverts, or starts a sequencer operation. A detached HEAD,
missing upstream, cancellation, authentication failure, or rejected push keeps
the new commit local and reports that exact partial outcome. The result is a
typed `committed`, `unchanged`, or `skipped` commit status plus a typed push
outcome where applicable, and no generated message contains note content or
paths. Standing runs join the same cancellation registry as typed requests, so
disabling the plugin or closing Denote stops them.

The reference plugin is the end-to-end fixture. Its independently downloadable
archive is a GitHub Release asset of
[denote-io/denote-reference](https://github.com/denote-io/denote-reference),
staged locally by `npm run fetch:plugins` only in ignored `.plugin-artifacts/`;
only catalog metadata enters the desktop bundle.

`denote.git`, the Git vault versioning plugin, is the first production catalog
entry and the `git` role candidate in the Code tooling bundle. It requests
commands, status, source control, project context, Git,
`automatic-local-commit`, and `automatic-git-push`, and requests no generic
network, process, or workspace-write permission. Its current increment registers
one source-control provider, one status item, refresh and initialize commands,
and, when its interval setting is above zero, one automatic local commit
schedule. It supports refresh,
initialize, stage, unstage, commit of staged changes, remote operations,
cloning, branch work, staging by hunk, paged commit history with its commit
diffs, working-tree and index diffs, scheduled local commits of changed, deleted and opted-in new files,
reviewed merge, rebase, cherry-pick and revert, detection and resumption of an
interrupted operation, and three-way conflict resolution. The plugin merges the
three recorded sides itself with a deterministic bounded line-based merge, so no
conflict marker is ever read back out of the working tree, and it offers whole
recorded sides only for binary or encrypted content, which it never decodes or
replaces with plaintext.

The provider's view model carries the page it read rather than the size of the
log: a page index, a page size, and whether an earlier or later page exists,
which it learns by reading one commit beyond the page and never showing it. It
also carries the comparison its diff content came from, so a surface offers a
hunk action only for the working tree and the index, never for a commit. A
selected commit survives a refresh only while the page still lists it, and a
commit is named by the hash of its own content, so its diff is never read twice.
Opening a file is host-owned: the provider reports repository-relative paths,
and the host resolves one inside the open vault and uses its ordinary file-open
flow, so no absolute path is ever built, shown, or returned to a plugin.

Changing a plugin's settings reloads its runtime, because settings are read
during activation. The package, the approved permissions, and the enablement
record are untouched, so a schedule or a setting takes effect without
reinstalling the plugin.

## Publication and governance

`denote-plugin pack` writes normalized tar metadata and uses a pinned JavaScript
gzip implementation. Archives must reproduce the same complete bytes across Node
runtimes and operating systems; matching only the extracted contents is
insufficient. Changing the compiler, compressor, or their settings changes
archive bytes and requires a new plugin version. This build-time compressor is
not included in the application or plugin runtime.

The initial catalog is first-party only. A plugin artifact is publishable when:

- its source is contained in its own `denote-io/denote-<name>` repository;
- manifest, guide, package, type, import-boundary, and artifact checks pass;
- the plugin repository's tests and Denote's frontend and native tests pass,
  the latter on macOS, Windows, and Linux;
- automated JavaScript and Rust audits report no unresolved high-severity
  vulnerability;
- its archive is built reproducibly from the tagged source by the plugin
  repository's **Release** workflow and published as `<plugin-id>-<version>.tgz`
  under its `v<version>` release, with no archive committed to Git;
- its catalog entry records that release URL, the archive's byte size, SHA-256
  digest, and manifest, and the source commit;
- requested permissions are minimal and accurately explained in the guide;
- accessibility, privacy, failure, disablement, and data-cleanup behavior are
  reviewed by a Denote maintainer.

`@denote/plugin-sdk` follows semantic versioning. Additive compatible changes
retain the API major version. Breaking context, manifest, lifecycle, or
capability changes increment `compatibility.apiVersion`, document migration,
and keep the prior host contract for a stated deprecation window before removal.

### Definition of done for every plugin

Apply these gates to each actual catalog version, not just the shared host or
a representative package:

- Disabled by default; initial code download and execution follow explicit
  enablement and permission approval. Automatic updates need their separate
  opt-in and cannot broaden permissions.
- Activation alone never changes user-authored vault content.
- Every operation uses only declared, currently approved host capabilities.
- Locked and encrypted states have explicit behavior; unavailable operations
  explain why, and no encryption material crosses the plugin boundary.
- Failures remain actionable, with retry, rollback, disable and recovery
  controls appropriate to the operation.
- Complete keyboard operation, accessible names, focus, status and errors are
  verified for management and active feature surfaces.
- The exact package has its versioned in-app guide; declarative settings exist
  only for meaningful configuration.
- Builds, behavioral tests, lifecycle, compatibility, integrity, dependency,
  accessibility and documentation gates pass.
- Disablement unregisters contributions, terminates execution, releases owned
  resources and removes downloaded executable packages and caches.
- Removal preserves user-authored notes, annotations, audio and credential
  documents. Explicit data cleanup remains separate from executable removal.

The staged native lifecycle gate checks every current archive, including
default state, denied unapproved installation, repeated enable/disable,
failed-update rollback and byte-exact user-data retention. The catalog-driven
browser journey uses every real compiled worker, explicit keyboard approval,
failed-install recovery, active surface accessibility and worker termination.
These checks do not replace the manual screen-reader, platform installation
and encrypted-state qualification required for a release candidate.

### API 1 freeze and deprecation policy

The public API 1 baseline is the compiler-emitted declaration set in
`api/v1/` of the plugin SDK repository. Its `npm run check:api`, run by SDK
CI, compares the complete exported types, function signatures and
literal constants against that baseline. Internal implementation or comment
changes do not require a new baseline. A changed declaration fails explicitly;
the checker never rewrites the baseline during ordinary validation.

API 1 remains supported throughout Denote 1.x. A deprecated API may gain a
documented replacement, but cannot be removed or change meaning during that
release line. Breaking changes require a new API major, a migration guide and a
Denote major release after the full 1.x support window. No existing permission
may silently gain broader access.

Compatibility bounds are semantic versions compared with the running Denote
version. `minimumDenoteVersion` is inclusive and `maximumDenoteVersion` is
exclusive. Prerelease versions sort before their release, so a plugin that
requires `1.0.0` does not run on `1.0.0-rc.1`. Catalog API 1 plugins declare a
`2.0.0` maximum or none, so every 1.x host accepts them. Denote never downloads
an incompatible catalog entry. An installed package that becomes incompatible
is disabled and removed at startup; its approvals and settings remain for a
compatible reinstall.

From the v1.0 release candidate until v1.0.0, only release-blocking fixes are
accepted. New capabilities, permission expansion and unrelated refactors are
not candidate fixes. The freeze does not imply that manual accessibility,
platform-installation or other readiness gates have passed.

After review, an intentionally compatible future addition can update the
baseline with `npm run check:api -- --update-baseline` in the SDK repository; review its
generated declaration diff, compatibility tests and migration documentation.
Never regenerate the baseline merely to hide an unexpected failure or to admit
a breaking API 1 change. Compiler upgrades also require declaration-diff review.
The SDK package version, API major and application version remain independent.

A vulnerable or compromised artifact is removed from its hosting ref when
possible, recorded in the plugin issue, and marked with a catalog revocation
reason and timestamp. Revoked versions are disabled and removed before code
execution.
Installed packages with missing recorded metadata, failed integrity checks,
incompatible installed manifests, or revocations for that installed version are
disabled and deleted at startup. Third-party publishers remain out of scope
until publisher signing and a remotely enforceable revocation channel are
designed and reviewed.

The version 1 catalog is embedded in each Denote release. New listings,
available-version metadata, and revocations therefore arrive with an application
update. Moving unchanged bytes to another trusted URL, such as from a Denote
release to the plugin repository release, does not mark a plugin update
available; a changed archive digest or permission set does.
**Review and update** or **Update all** downloads the new artifact, repeats
permission approval, and keeps the installed package as the rollback target
until the new runtime commits. An opt-in **Automatically update plugins**
toggle applies the same download, verify, and commit sequence in the
background, but only for a previously approved plugin whose latest catalog
entry requests nothing beyond the permissions it already holds. Any update that
adds a permission or widens its scope is never applied
automatically; it still requires explicit review through **Update all** or
that plugin's own **Review and update** action.

Plugin archives must not be committed to this repository or a plugin
repository; `.plugin-artifacts/` and `.plugin-dev/` are ignored. Published
versions are immutable. A plugin repository never republishes different bytes
at an existing version, its CI checks that the published version still rebuilds
byte for byte, and neither its tooling nor Denote's bumps a version
automatically. Authors explicitly bump only the plugin that changed.

The catalog accepts only a plugin's own release asset,
`https://github.com/denote-io/denote-<name>/releases/download/v<version>/<plugin-id>-<version>.tgz`,
whose tag matches the manifest version. The native validator also accepts the
earlier `mbianchidev/denote` release and commit-addressed raw URLs, so
previously installed plugins keep validating. Downloads follow only bounded
HTTPS redirects across approved GitHub hosts.

Catalog `provenance.sourceCommit` identifies the source that built an archive.
The versions current when plugins moved to their own repositories were
republished unchanged as plugin repository releases, with the same size,
SHA-256 digest, manifest, and guide, and keep the `mbianchidev/denote` commit
that built them. Later versions record the release tag commit in the plugin
repository. Eighteen of those twenty archives rebuild byte for byte from their
plugin repositories; Emoji picker 0.1.3 and Mermaid 0.3.0 were built against an
earlier SDK revision, and their CI exempts only those exact versions. Each plugin
repository's `releases.json` keeps the history of versions published from
`mbianchidev/denote`.

To publish a version, bump `plugin.json` and `package.json` in the plugin
repository, merge with CI passing, and run its **Release** workflow. Then run
`npm run update:plugin -- <plugin-id> <version>` in Denote. It resolves the
release tag commit, downloads the asset, reads its manifest, checks its guide, and
atomically rewrites only that plugin's catalog entry with the URL, size,
SHA-256 digest, and tag commit. It refuses different bytes for a version
already in the catalog. Updating `denote.git` cannot rewrite `denote.reference`
or another plugin. Review `plugins/bundles.json`, then run `check:plugins` and
`check:plugin-downloads`.

`check:plugins` type checks Denote's `scripts/*.ts` and validates the catalog
offline: the SDK schema without its `guide` field, the trusted Denote publisher,
a manifest repository of
`https://github.com/mbianchidev/denote`, `https://github.com/denote-io/denote`,
or the plugin's own repository, the exact plugin repository release URL, and a
40-character source commit. It also validates `plugins/bundles.json` and
rejects a `src/` import of any `@denote/plugin-*` package other than the SDK.
`check:plugin-downloads` downloads every catalog archive and verifies its size,
SHA-256 digest, and manifest against the catalog, and that its guide is complete:
UTF-8, at most 1 MiB, and with every required section. `fetch:plugins`
applies the same verification and stages each archive as
`.plugin-artifacts/<plugin-id>-<version>.tgz`, with its files under
`.plugin-artifacts/<plugin-id>/`, for tests, benchmarks, and the staged native
lifecycle gate.

Denote releases neither rehost plugin archives nor rewrite catalog URLs. The
release validation job runs `fetch:plugins` before its tests, then
`check:plugins`. Platform jobs never consume plugin archives, and installer
smoke checks reject any embedded plugin `.tgz`. A failed release is not a reason
to change existing plugin versions or checksums. There is no downloader
fallback to a branch, a different package, or an unverified archive.

Plugins do not receive telemetry APIs by default. Any future telemetry
capability must be separately permissioned, disclosed in the guide, honor
Denote's global privacy settings, avoid note content and secrets, and remain off
until the user opts in.

Plugin proposals use `.github/ISSUE_TEMPLATE/plugin.yml`. The host API, SDK,
catalog, and native installer require maintainer review; each plugin repository
owns its manifest, guide, tests, immutable releases, migrations, and support
lifecycle.

Curated bundles live in `plugins/bundles.json`. They can reference
stable categories and explicit plugin IDs for discovery, but never trigger
download or enablement.
