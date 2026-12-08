# Development

## Prerequisites

Install the [Tauri v2 prerequisites](https://v2.tauri.app/start/prerequisites/)
for your operating system, Node.js 26.12.1 (pinned in `.node-version`), and stable
Rust. CI, Pages, and release jobs use the same Node pin. Other supported Node.js
versions are declared in `package.json`. `npm ci` also needs Git and network
access to GitHub: the plugin SDK is installed from
[denote-io/denote-plugin-sdk](https://github.com/denote-io/denote-plugin-sdk)
at the release tag locked in `package-lock.json`.

## Run Denote

```bash
npm ci --ignore-scripts
npm run prepare:pdf-assets
npm run prepare:bundled-tools
npm run verify:bundled-tools
npm run dev:desktop
```

The root `package.json` also records npm's dependency lifecycle policy:
`esbuild@0.28.2` is pin-approved for its platform-binary postinstall check, while
the optional `fsevents` native rebuild is denied. Review any new warning with
`npm install-scripts ls`; do not approve a new package or version without
inspecting its published script and lockfile provenance.

The root `undici@8.12.3` override patches jsdom's test-only HTTP transport.

`prepare:pdf-assets` verifies the installed Apache-2.0 `pdfjs-dist` package and
copies its local CMaps, standard fonts, ICC profile, image-decoder WebAssembly,
and license files into ignored `public/pdfjs-assets/`. It excludes QuickJS
evaluation assets, rejects links and non-regular entries, and enforces an 8 MB
aggregate ceiling. `npm run dev` and `npm run build` run it automatically.
Never commit the generated directory or replace these URLs with a CDN.

`dev:desktop` uses the separate `dev.mbianchi.denote.development` application
identity, so development vault state, plugin packages, process locks, and
keychain entries cannot collide with an installed Denote release.

The `denote:///` app-link scheme belongs to installed desktop bundles. Use a
URL-encoded absolute file path, such as
`denote:///Users/example/Notes/linked%20note.md`; the Vite development server
alone is not an operating-system scheme handler.

The public website at [denote.synctune.it](https://denote.synctune.it) lives in
[denote-io/denote.synctune.it](https://github.com/denote-io/denote.synctune.it).
Its build reads this repository's `plugins/catalog.json` and
`release-assets.json` from `main` and rebuilds daily, so keep the release
contract's `downloads` entries compatible with it. After adopting a new plugin,
add its icon there.

## Validate changes

```bash
npm run fetch:plugins
npm test
npm run check:plugins
npm run verify:bundled-tools
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo test --manifest-path src-tauri/Cargo.toml
cargo check --manifest-path src-tauri/Cargo.toml
```

`fetch:plugins` needs network access. It downloads every catalog archive,
verifies its size, SHA-256 digest, `plugin.json`, and guide against the catalog,
and stages it in ignored `.plugin-artifacts/` for tests, benchmarks, and native
checks that exercise released plugin bundles. Staged archives that still match
the catalog are reused, and tests or benchmarks that find a released bundle
missing stage it with the same verification. `check:plugins` type checks
`scripts/*.ts` and validates the catalog offline; see
[Adopt a plugin release](#adopt-a-plugin-release).

### Release-hardening checks

Install the reviewed [Gitleaks 8.30.1 release](https://github.com/gitleaks/gitleaks/releases/tag/v8.30.1)
for local secret scanning and verify its published archive checksum before
execution. CI uses a read-only token to retrieve the exact Linux archive by tag,
removes that token from the environment, and verifies the pinned SHA-256 before
execution. Checkout credentials are not retained.

```bash
npm run check:secrets
npm run build
npm run fetch:plugins
npm exec --no -- playwright test benchmarks/accessibility.perf.ts benchmarks/pluginLifecycle.perf.ts
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib plugins::failure_mode_tests
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib \
  staged_catalog_packages_complete_native_lifecycle -- --ignored
```

[v1.0.0 release qualification](release-qualification.md) maps each roadmap
gate to these checks, the per-plugin encrypted-vault contract, the external
connection inventory, and the manual platform checklist. `failure_mode_tests`
covers incompatible versions, corrupted archives, interrupted
install/update/removal residue, and rollback without a previous package. The
plugin lifecycle browser gate also repeats enable/disable for representative
plugins and fails if a worker, message port, closure, map, promise, listener,
or DOM node survives the cycles. Its heap budget is coarser because V8
compiled code and bounded browser performance buffers legitimately grow.

The history scan redacts matched values completely. `.gitleaksignore` contains
only individually reviewed historical fingerprints for synthetic PDF bytes,
public signing-key hashes/identifiers, and ARIA shortcut strings. It does not
exclude whole source or test directories. Investigate every new finding; never
add a credential to the baseline or treat missing scanner execution as success.

The plugin SDK repository's `npm run check:api` compares the complete API 1
declaration surface with its versioned baseline. See
[API 1 freeze and deprecation policy](plugins.md#api-1-freeze-and-deprecation-policy)
before intentionally updating that baseline.

The browser accessibility gate checks core editing, Editor/Security settings,
all catalog cards, permission review, guides and settings, keyboard recovery,
and native-startup safe-mode behavior in dark and light/compact layouts. It
retains axe's complete results, including checks that need human review.
Passing automation is not screen-reader or native-webview certification.
The catalog-wide lifecycle journey starts every released worker through
keyboard permission approval, recovers a failed installation, checks every
available activity-rail surface in dark and light, confirms clock shutdown,
and verifies worker termination without note, annotation, or audio changes.
It loads the bundles staged by `fetch:plugins`. Its native IPC is synthetic; the
separate staged native gate verifies the real archives, installation and
filesystem cleanup on each CI platform.
Before qualifying a release candidate, separately record VoiceOver on macOS,
NVDA on Windows, Orca on Linux, 200% zoom/text scaling, forced colors, focus
visibility/obscuration, and the populated feature surfaces not covered by the
automated journeys.

The staged native lifecycle gate verifies every archive staged by
`fetch:plugins` against its catalog size and digest, then uses the isolated
debug-only local adapter to exercise repeated enable/disable, update, rollback
and retry without publishing assets or changing the production downloader. It
also checks default-disabled state, denied unapproved installation, retained
plugin metadata, and exact note/comment/audio/credential-canary bytes after
each transition. CI runs it on all three platforms.
The separate `published_catalog_downloads_complete_native_lifecycle` test
downloads every catalog URL through the production downloader and requires
network access. Run it explicitly with `--ignored`.

For manual installation and update qualification, use disposable test profiles
and synthetic vaults on each supported OS. Check real installer upgrade/removal,
failed and interrupted signed updates, restart recovery, encrypted lock/unlock,
and user-data preservation. Unit tests and a renderer smoke cannot stand in for
these checks.

An unpublished review build is not permission to tag, publish, push `main`, or
pre-bump the application. Follow **Preview a local plugin build on macOS**
below for the isolated Development bundle and local plugin archives. A
candidate is not release-qualified until the roadmap prerequisites and every
manual gate have evidence; only release-blocking fixes may enter its freeze.

App-lock checks use synthetic data and never request a real biometric prompt:

```bash
npx vitest run src/components/AppLockBoundary.test.tsx \
  src/components/AppLockSettings.test.tsx src/lib/useAppInactivityLock.test.tsx \
  src/components/EditorSettingsDialog.test.tsx src/App.test.tsx
cargo test --manifest-path src-tauri/Cargo.toml --locked app_lock:: --lib
npx tsc --noEmit -p tsconfig.benchmarks.json
npm exec --no -- playwright test benchmarks/appLock.perf.ts
```

The browser check requires the ordinary production build. It verifies that no
vault or note is read before authorization, cancellation and wrong passwords
leave the app locked, private editors disappear on manual lock, and either
enabled method can restore the workspace. Native tests also exercise the real
Tauri plugin-IPC route, key removal, ciphertext sealing, owned clipboard cleanup,
configuration rejection, password changes, rate limits, and a 100 ms locked
dispatch bound while authentication state is contended.

For a hardware check, use the isolated Development application. Explicitly
enable Touch ID or Windows Hello in **Settings → Security**, cancel once, then
authenticate and verify that app lock does not bypass vault encryption.
Windows native unlock requires the desktop consent interop API, documented for
Windows build 22000 and later; earlier or unconfigured systems report
unavailability and keep the app-password option. No associated domain, account,
server, or downloadable plugin is required.

Cargo defaults to two native test threads through `.cargo/config.toml`. Git
integration fixtures launch real process groups; CPU-count parallelism can
starve executable probes and cancellation handshakes before their deadlines.
The application's five-second version checks and output limits stay unchanged.
An explicit `RUST_TEST_THREADS` value or `--test-threads` argument still takes
precedence. The inherited-output regression checks a descendant's completion
marker instead of imposing a separate two-second scheduling threshold.

Vitest uses isolated forks with at most two concurrent workers, leaving one CPU
available on smaller machines. This bounds cold `jsdom` startup pressure instead
of scaling expensive environments to every available CPU. Each file still gets
a fresh process, DOM, and module state; test and hook deadlines and unhandled-error
reporting remain unchanged. Do not disable isolation or ignore unhandled errors
to make a run pass.

On a heavily loaded machine, run the same suite with one worker:

```bash
VITEST_MAX_WORKERS=1 npm test
```

The App integration suite preloads the real Markdown editor and formatted-diff
modules with module-scope imports. Keep cold module transformation in test
collection, outside timed hooks and UI interactions. Production loading remains
lazy, and tests retain their normal interaction deadlines.

The emoji pane regressions keep history/focus isolation and delayed preference
writes in separate real-editor cases. Await insertion and undo/redo transactions
through async `act`, and scope emoji-button queries to the picker dialog rather
than both editor toolbars. Keep the normal five-second deadline and no retries.

PDF-focused checks are:

```bash
npx vitest run \
  src/lib/pdf.test.ts \
  src/lib/pdfRenderer.node.test.ts \
  src/components/PdfReader.test.tsx \
  src/components/FileActionsMenu.test.tsx \
  src/App.test.tsx
cargo test --manifest-path src-tauri/Cargo.toml \
  reads_pdfs_byte_exactly_and_refuses_every_save_path
```

`src/test/pdfFixtures.ts` generates small deterministic synthetic PDFs for
multi-page text, rotated pages, image-only pages, malformed data, password
protection, and large lazy documents. Do not replace them with personal,
customer, production, or downloaded documents. The Node renderer contract uses
PDF.js's legacy Node build only to validate bytes and errors in tests; the
desktop application bundles the modern browser build and module worker.

Core typing and memory-allocation regressions use synthetic documents and real
editor transactions:

```bash
npx vitest run \
  src/components/MarkdownEditor.performance.test.tsx \
  src/components/MarkdownEditor.test.tsx \
  src/components/PlainTextEditor.test.tsx \
  src/lib/documentStatistics.test.ts \
  src/lib/markdown.test.ts \
  src/App.test.tsx
```

These checks enforce parser-call budgets and streaming word segmentation rather
than hardware-dependent wall-clock thresholds. No optional plugin is required.
Opening a document must share the original parse with its reference, TOC, and
thematic-break snapshots. Ordinary paragraph edits must not rescan the entire
page for headings, TOCs, tags, or image dimensions.
Frontmatter/TOC/reference notes retain separate controlled Rich/Source work
budgets: two Rich edits may require at most four full-note trees rather than ten;
two Source edits may require at most two rather than six. Comment
delimiters are not ordinary HTML angles, and frontmatter is not a thematic-break
candidate. Actual TOC and HTML safety validation remains mandatory.
The editor benchmark also opens and types in a synthetic note of about 33,000
words and 226,000 characters. Its budgets are 5 seconds to open, and a 250 ms p95
and 500 ms maximum per keystroke in Rich and Source.
Markdown coverage also checks that opening, focus, and Rich/Source switches do
not publish edits or start autosave, including trailing spaces/tabs and LF, CRLF,
and CR input. Explicit Source whitespace removal must survive later Rich edits.
Keep `mailto:` destinations and query separators unescaped while preserving
required directive/entity escapes and literal backslashes in code.
Rich-edit regressions also compare byte-exact per-line trailing spaces, tabs,
hard-break spelling, line endings, and literal equals signs, including repeated
edits, Source round trips, and explicit Source whitespace deletion. The browser
authoring gate checks the saved native-IPC payload with optional authoring
plugins enabled, not just the rendered text.
Rich input waits for the intended paragraph and uses a native click and
keyboard events; a visible editor shell alone does not mean its document has
finished loading. Selection-only preparation can retry within the existing
five-second budget until the exact phrase stays selected after painting, using
the same frame synchronization as the editor responsiveness checks. Typing and
document mutations are never retried.
Caret-at-end preparation uses the shared `placeRichCaretAtEnd` browser helper to
verify that focus and the collapsed selection remain inside the intended text
after painting before the one-time keyboard mutation.
Marker coverage includes underscore italics/strong text, adjacent and nested
mixed delimiters, all three unordered-list markers, task lists, explicit Source
marker changes, and real keyboard continuation of each bullet style.

Production-browser responsiveness has a separate measured regression gate:

```bash
npm exec --no -- playwright install chromium
npm run benchmark:editor
```

The command type-checks the benchmark harness, builds the production application,
and runs headless Chromium against that build. Fixtures contain only generated
synthetic data: 3,000 file-tree entries, a 180-section typing note, a 500-section
reading note, and a 2,500-line source file. Only native IPC is mocked; the real
App, editors, save scheduling, lazy modules, and document worker still run.
Typed characters must reach the saved document, and unexpected native commands
or application error alerts fail the run.

Rich input-to-paint latency must remain below 250 ms at the 95th percentile;
Markdown Source and plain source retain a 150 ms limit. No input sample may
reach 500 ms. Rich's limit is calibrated to the standard Linux runner, not a
developer laptop; the independent parser/DOM budgets guard algorithmic
regressions on faster hardware too. Large-page opening must remain
below 2,500 ms cold and 1,500 ms warm, including shared-runner scheduling margin.
Each input sample waits for two animation
frames. The opening clock starts from the real click event and ends in the
browser after content appears and two frames, excluding Playwright's selector
and actionability round trips. Tests run serially with no retries so competing
benchmark browsers cannot contaminate timings or hide a regression.
Whole-DOM tracing is disabled during measurements because it changes input and
render timings; collect a separate `--trace on` run only for functional diagnosis.
Results and failure screenshots stay in ignored `.performance-artifacts/`.

The same browser command also measures a 20,000-note synthetic vault below the
existing content budget. It requires a real search worker, bounded native read
requests covering the complete inventory, unchanged Rich input-to-paint limits,
and exactly one saved-file read after editing one note. The final note must
remain searchable. A second gate updates graph, task-list, and calendar
projections over 20,000 source records: only one graph/task document may change,
every unchanged bounded projection must retain its object identity, and the
combined warm projection pass must finish below 200 ms.

Deterministic index and scope checks run with:

```bash
npx vitest run src/lib/search.test.ts src/lib/searchDocuments.test.ts \
  src/lib/searchWorker.test.ts src/plugins/noteGraphs.test.ts \
  src/plugins/taskLists.test.ts src/plugins/calendars.test.ts src/App.test.tsx
```

These checks count actual ZBSearch chunk insertions/removals, exercise worker
failure/recovery and teardown, reject stale deletion snapshots, and retain the
64 MiB global budget across changed-path reads. Native scoped-reader tests cover
subtree deduplication, traversal/internal-path refusal, and small remaining
budgets. No real vault content is used.

CI runs the browser gate once on Linux, reusing its existing frontend build
instead of building again, and uploads evidence on failure. After an existing
local build, use `npx tsc --noEmit -p tsconfig.benchmarks.json` followed by
`npm exec --no -- playwright test` to avoid a duplicate build.

Native responsiveness is covered independently on every desktop platform:

```bash
cargo test --manifest-path src-tauri/Cargo.toml --locked \
  editor_file_ipc_dispatch_stays_responsive -- --nocapture
```

This regression invokes the real registered Tauri commands through MockRuntime
IPC while another thread holds a synthetic vault access lock. Reads, PDF and
image delivery, saves, edit tracking, refresh, last-vault restoration, content
index/replace/link scans, and global filename discovery must
return control to the dispatcher within 100 ms, even when I/O cannot proceed.
After releasing the lock, responses and saved bytes must still be correct.
The budget measures UI dispatch, not total disk or encryption completion time.

Windows MSVC tests also need Common Controls v6 before the test harness starts;
linking Tauri's mock-window API otherwise exits with
`STATUS_ENTRYPOINT_NOT_FOUND` (`0xc0000139`). `src-tauri/build.rs` links
`windows-app-manifest.xml` for every package artifact, including library unit
tests, instead of relying on Tauri's bins-only resource directive. The XML
matches the pinned `tauri-build` 2.6.3 default; icons, version resources, runtime
pins, and the existing manifest's lack of a UAC override are preserved.
Cargo's `rustc-link-arg-tests` alone does not cover library unit tests. See
[tauri-apps/tauri#13419](https://github.com/tauri-apps/tauri/issues/13419)
and [tauri-apps/tauri#14580](https://github.com/tauri-apps/tauri/issues/14580).
Compare this manifest with upstream when re-evaluating the coordinated runtime
pin, and keep the Windows renderer/shutdown smoke gate.

Validate the plugin catalog, bundles, script types, and editor import boundary
separately with:

```bash
npm run check:plugins
```

Host-side Git status and pull-report checks are:

```bash
npx vitest run \
  src/plugins/gitRequests.test.ts src/plugins/runtimeMessages.test.ts \
  src/plugins/hostOperations.test.ts src/plugins/workerRuntimeLease.test.ts \
  src/components/SourceControlPanel.test.tsx \
  src/components/CloneOnboarding.test.tsx src/components/VaultSwitcherDialog.test.tsx
cargo test --manifest-path src-tauri/Cargo.toml plugins::git::
cargo test --manifest-path src-tauri/Cargo.toml --test git_signing
```

The Git plugin's own tests, including porcelain rejections, preference-aware
recovery, stale branch guards and failed pull conflict state, live in
[denote-io/denote-git](https://github.com/denote-io/denote-git). Native
synthetic-origin tests here cover rejected automatic pushes and both real
merge/rebase conflict resolution through the production typed transport. Every
origin, note, commit and identity is invented; local transport remains
test-only.

Clone tests use local synthetic bare repositories. Folder selection alone must
leave the directory empty; only the host-bound explicit clone may populate it.
Keep cancellation, one-shot destination tokens, scope changes, changed/non-empty
folders, link replacement, visible failure state, and saved-note handoff covered.

The native read-only cancellation regression waits for a synthetic descendant
to start and keeps it behind a test-owned gate until cancellation. It checks
the descendant's process state after cleanup; a zombie has terminated even if
the operating system has not reaped it yet. Do not replace this synchronization
with a fixed-duration sleep or infer process cleanup only from a missing marker.

The signing integration tests require Git, GnuPG (including `gpgconf`), and
OpenSSH `ssh-keygen`. They generate encrypted synthetic keys in temporary
keyrings, exercise Denote's early-exit OpenPGP/SSH helpers, verify the resulting
commits, and reject a wrong password without creating an unsigned commit.
They never read, import, or modify a developer's own keys. Windows searches the
ordinary Git for Windows and GnuPG installation directories as well as PATH.

Bundled tool preparation accepts an explicit release target:

```bash
npm run prepare:bundled-tools -- --target aarch64-apple-darwin
npm run verify:bundled-tools -- --target aarch64-apple-darwin
```

Apple target preparation resolves both the active macOS SDK and clang with
absolute `/usr/bin/xcrun --sdk macosx`. It ignores an inherited `SDKROOT`,
preserves `DEVELOPER_DIR` when selecting a specific Xcode installation, and
does not pin an SDK version: local builds and `macos-latest` use the `macosx`
SDK exposed by their selected Xcode. Preparation fails before configure when
xcrun fails, the SDK result is not an existing directory, or the clang result
is not an existing file. Reproduce the stale launcher environment check with:

```bash
SDKROOT=/removed/macos-sdk \
  npm run prepare:bundled-tools -- --target aarch64-apple-darwin
npm run verify:bundled-tools -- --target aarch64-apple-darwin
```

The immutable inputs live in `bundled-tools.lock.json`. Preparation never
resolves `latest`; it verifies bounded downloads, release provenance, archive
paths, the installed tree, executable permissions, and exact Git/gh versions.
Archive and detached-signature downloads retry HTTP 408, 429, 500, 502, 503,
and 504, timeouts, and transient connection failures up to four total attempts,
with 1, 2, and 4 second backoff. Each attempt has one 60 second deadline across
its redirects and body read and restarts from the original locked URL, discarding
interrupted response bytes. Retry warnings preserve the failure and attempt
count. Permanent HTTP/TLS failures, disallowed redirects, and size or SHA-256
violations fail immediately; retries never change the pinned artifact or bypass
integrity checks.
If all four attempts fail transiently for a canonical GitHub release URL,
preparation logs the failure and resolves that same repository, tag, and asset
through the official GitHub API. Release metadata is bounded to 1 MiB, cannot
redirect, and must match the exact locked browser URL, filename, uploaded state,
size, and published digest when present. Only that repository's numeric asset
endpoint is accepted. Its download retains the same four-attempt deadline,
redirect allowlist, locked size/SHA-256 checks, and subsequent signature or
attestation verification. Metadata or API failures remain fatal; this is not a
mirror, version fallback, or a change to any immutable origin.
GitHub API metadata and asset requests use `GH_TOKEN` or `GITHUB_TOKEN` when
present, otherwise they reuse the token stored by `gh auth login` for
`github.com`. Without a token, preparation uses the anonymous API limit.
Credentials are sent only to `https://api.github.com`, never the browser
download URL or a redirected asset CDN.
The generated `src-tauri/resources/tools/` and
`src-tauri/target/bundled-tools/` trees are ignored and must not be committed.
The resource tree contains only the anchored integrity manifest and legal
material. The target tree contains the Git and gh release archives. Denote
downloads the matching published archive only for Bundled mode, then extracts it
atomically into application data on first required use.

Git's source build passes `QUIET_CARGO=+` to Make. The recursive recipe prefix
keeps Make's jobserver descriptors open for its nested Cargo invocation; clearing
`MAKEFLAGS` or hiding warnings would lose that concurrency contract. The
synthetic Make fixture in `npm run test:bundled-tools` checks inherited jobserver
handles. Git identity tests explicitly disable `core.autocrlf` only in their
temporary repositories, preventing Windows conversion notices without changing
production Git configuration or note line-ending preservation.

Each optional plugin lives in its own repository: plugin ID `denote.<name>` is
developed, tested, versioned, and released in `denote-io/denote-<name>`, such as
[denote-io/denote-kanban](https://github.com/denote-io/denote-kanban). That
repository owns the manifest, guide, icon, package metadata, source, tests, CI,
and **Release** workflow, plus the `releases.json` history of versions first
published from this repository. Plugin source may import
`@denote/plugin-sdk`, its own files, and declared third-party packages. It must
not import Denote's `src/`, `@tauri-apps/*`, or another plugin package.
[denote-io/denote-reference](https://github.com/denote-io/denote-reference) is
the contract example; it is not bundled into the Denote application.

This repository keeps only the catalog and bundle metadata in
`plugins/catalog.json` and `plugins/bundles.json`, and `check:plugins` rejects a
`src/` import of any `@denote/plugin-*` package other than the SDK. The public
contract is the [plugin SDK](https://github.com/denote-io/denote-plugin-sdk),
installed from its release tag; native Git transport, automatic commits, clone,
authentication, and executable resolution belong to the trusted host under
`src-tauri/src/plugins/git/`, never to a downloadable package.

Plugin repositories use the SDK's `denote-plugin` command. Scaffold a new
plugin repository with:

```bash
npx --package github:denote-io/denote-plugin-sdk#v0.1.1 \
  denote-plugin create denote-example denote.example "Example plugin"
```

The scaffold contains the manifest, required guide sections, icon, activation
entrypoint, test, TypeScript and Vitest configuration, and CI and release
workflows. In a plugin repository, `npm test` runs its tests, `npm run check`
validates the manifest, guide, package metadata, and import boundaries, and
`npm run package` builds and verifies the reproducible archive in its ignored
`.plugin-artifacts/`. A plugin enters the Denote catalog only through
[Adopt a plugin release](#adopt-a-plugin-release).

For local development, run `npm ci` and then `npm run dev` in the plugin
repository. The watcher rebuilds the ignored `.plugin-dev/<plugin-id>.tgz` on
every change; `npm run dev -- --once` builds it once. Run `npm run dev:desktop`
here, open **Settings → Plugins**, and choose **Load local plugin archive**.
Local archives are available only in the isolated development app, are labeled
untrusted, and still pass package bounds, path, manifest, permission,
extraction, entrypoint-integrity, worker-isolation, rollback, and cleanup
checks. Disable the plugin before loading its rebuilt archive.
The native picker does not wait for Git/gh status probes. Selecting an archive
starts background verification with a visible loading state; repeated requests
share the same picker, and cancelling leaves the catalog unchanged. Tool version
checks have a five-second deadline, so a broken custom executable cannot hang
the settings UI.
On macOS, file/folder selection uses the main dispatch queue instead of
constructing AppKit panels inside the event-loop observer. The native file
panel is prepared and retained once after the main window finishes loading,
without showing a dialog. Later requests reset and reuse it, with a callback-owned
lease preventing overlapping dialogs. Debug builds log panel preparation and
presentation times without filenames or paths, so picker latency can be
distinguished from later file verification.

`denote-plugin build` resolves activation entrypoints' conditional package
exports with the `worker` condition because downloaded plugin code runs in a
DOM-free module worker. Dependencies that publish separate browser and worker
builds must select their worker-safe export. Diagram-renderer entrypoints retain
browser resolution for their separately sandboxed iframe runtime.

`denote-plugin check` rejects executable `bin` entries in plugin packages.
Denote's CI installs dependencies with lifecycle scripts disabled, audits
JavaScript and Rust dependencies, and rejects new high-severity dependency
vulnerabilities.

The additive `diagram-renderer` capability uses two self-contained build
outputs. `plugin.json` declares the normal worker `entrypoint` and a distinct
`diagramRenderer.entrypoint`; source paths mirror them under `src/`. The worker
entrypoint registers metadata only. The renderer entrypoint runs only in the
host's opaque no-network sandbox after enablement and must export
`renderDiagram(request)`. Both outputs are package-relative, independently
bounded to 10 MiB, included in the deterministic archive, and independently
hashed by the native installer. `denote-plugin build` builds both files, and
`denote-plugin check --artifacts` requires them to have no runtime imports.

The 10 MiB per-entrypoint limit applies to every plugin's activation worker and
optional diagram renderer. Packaging, native installation, startup validation,
hashing, and runtime reads enforce the same limit. Compressed and expanded
packages remain bounded to 25 MiB in total. Plugins requiring the larger
entrypoint allowance must declare a minimum Denote version of 0.5.2.

The host-side `src/plugins/diagramSandboxBootstrap.js` is imported as raw text
and inserted as a static inline module in the opaque renderer frame. Its exact
SHA-256 must match `DIAGRAM_SANDBOX_BOOTSTRAP_HASH` and the hash in
`src-tauri/tauri.conf.json`; the unit test rejects drift. This avoids
cross-origin Vite module loading in development without permitting arbitrary
inline script. The bootstrap imports the verified renderer source through a
short-lived Blob URL rather than synchronously base64-encoding the multi-megabyte
bundle on the application UI thread.

For Mermaid changes, run:

```bash
npm audit --audit-level=low
npm ls pele dompurify
npm run fetch:plugins
npx vitest run \
  src/plugins/diagramRenderers.test.ts \
  src/plugins/runtimeMessages.test.ts \
  src/plugins/workerRuntime.test.ts \
  src/plugins/usePlugins.test.tsx \
  src/components/MermaidMarkdownEditor.test.tsx \
  src/lib/welcomeSamples.test.ts
npx tsc --noEmit -p tsconfig.benchmarks.json
npm run build
npm exec --no -- playwright test benchmarks/mermaid.perf.ts
cargo test --manifest-path src-tauri/Cargo.toml diagram_renderer
```

Plugin source, tests, and releases live in
[denote-io/denote-mermaid](https://github.com/denote-io/denote-mermaid). Mermaid
plugin 0.3.0 uses [Pele 1.12.0](https://github.com/obsidianmd/pele/releases/tag/1.12.0).
Pele's [compatibility contract](https://pele.run/compatibility) targets
Mermaid 12.1 syntax with its own layout, not complete Mermaid.js 12.2 parity.
All 15 original real-parser fixtures passed against Mermaid 12.2.0 and Pele
before replacement. The shared synthetic inventory exercises all 30 existing
detector families; formerly mocked-only invalid specialty examples were
corrected and checked against both parsers before Mermaid.js was removed. The
existing allowlist still rejects additional upstream/internal families. Math
remains literal TeX in both strict-renderer baselines; no separate math resolver
is bundled. The root `pele` development dependency is pinned to the same 1.12.0
release for Welcome-sample syntax checks.

`benchmarks/mermaid.perf.ts` runs the released renderer staged by
`npm run fetch:plugins` through `DiagramRendererHost` and its opaque,
no-network iframe, independent sanitizer, and cancellation path in Light, Dark,
and forced colors. It decodes every
sanitized result as a standalone SVG image, checks local marker/gradient
references and resolved colors, and enforces 4.5:1 chart percentage contrast.
Theme flattening includes gradient stops and rounded corners; a solid
theme-colored backdrop preserves standalone export contrast. Pixel checks
verify that backdrop after decoding the SVG without application CSS. Quoted local
paint references become `url(#id)` without broadening the host sanitizer.

On macOS, exercise the same opaque-frame and standalone-export checks in WebKit
as well as CI's Chromium:

```bash
npm exec --no -- playwright install webkit
npm exec --no -- playwright test benchmarks/mermaid.perf.ts --browser=webkit
```

On macOS, exercise the same opaque-frame and standalone-export checks in WebKit
as well as CI's Chromium:

```bash
npm exec --no -- playwright install webkit
npm exec --no -- playwright test benchmarks/mermaid.perf.ts --browser=webkit
```

The local Vite renderer build measured 299,799 gzip bytes versus 1,611,804 for
the previous Mermaid 12.2 package, using Node's default `gzipSync` on each built
`dist/renderer.js`. These are Denote bundle measurements, not upstream's
advertised 230 kB or a Denote render-speed benchmark. Re-measure after changing
the renderer or toolchain rather than treating those figures as a size budget.
Pele has no runtime dependencies. The current plugin graph removes Mermaid.js
and its plugin-local DOMPurify and KaTeX. Earlier published archives and their
original dependency remediations remain immutable.

The independent host sanitizer uses DOMPurify
[3.4.18](https://github.com/cure53/DOMPurify/releases/tag/3.4.18). It keeps the
[3.4.17](https://github.com/cure53/DOMPurify/releases/tag/3.4.17) fixes for
[GHSA-cg2g-xh64-v4q7](https://github.com/advisories/GHSA-cg2g-xh64-v4q7),
[GHSA-mrv2-3pqr-j5jr](https://github.com/advisories/GHSA-mrv2-3pqr-j5jr), and
[GHSA-c6gr-qvv4-5v3f](https://github.com/advisories/GHSA-c6gr-qvv4-5v3f), and
also fixes a `SAFE_FOR_TEMPLATES` bypass. Mermaid 0.2.9 used 3.4.17. Earlier
published plugin archives retain their immutable bytes and source provenance.
The frontend toolchain pins Vite 8.3.8 with patched Undici 8.12.3. Vite 8.3.7
and later fix [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7).
Plugin repositories pin Vite 8.3.8 with Rolldown 1.2.15 themselves to keep their
archive bytes reproducible; this repository no longer overrides Rolldown. A
change to a plugin's own dependencies or compiler output belongs in its
repository and requires a new plugin version. Never replace a released
version's bytes or provenance.

### Plugin and SDK workflow

A plugin change can span three kinds of repository:

| Repository | Owns |
| --- | --- |
| [denote-io/denote-plugin-sdk](https://github.com/denote-io/denote-plugin-sdk) | API 1 contract, manifest and catalog validation shared with Denote, and the `denote-plugin` command |
| `denote-io/denote-<name>` | One plugin's source, tests, CI, and **Release** workflow |
| This repository | Host implementation, SDK pin, and catalog and bundle metadata |

The numbered steps below run in order. Each kind of change uses only some of
them:

- **Change an existing plugin.** When it uses only capabilities in a published
  Denote release, use steps 4 and 5. Raise its `minimumDenoteVersion` only when
  it starts using a capability from a later published release. If the new version
  requests different permissions, automatic updates skip it and users approve
  it through **Review and update** or **Update all**, so explain the change in
  the plugin guide. After adoption, update its sections in
  [plugins.md](plugins.md), this file, and
  [Optional plugins](<user-guide/docs/Optional plugins.md>) when behavior or
  permissions changed.
- **Change a plugin and the host contract.** When the SDK change adds a
  manifest field, permission, capability, or host operation, use steps 1, 2,
  4, and 5: release the SDK, ship host support in a Denote release, then move
  the plugin to the new SDK tag, raise its `minimumDenoteVersion` to that
  release, and release and adopt it.
- **Change a plugin and SDK tooling or helpers.** When the change is in the
  `denote-plugin` command or in SDK helpers compiled into the plugin bundle,
  and the host is unchanged, use steps 1, 4, and 5. In the plugin repository,
  move to the new tag with
  `npm install github:denote-io/denote-plugin-sdk#v<version>`.
- **Change only the SDK.** Use step 1. Nothing else changes: this repository
  and every plugin keep their pinned tag. Move this repository (step 2) when its
  validation, contracts, or host need the change; `check:plugins` then
  revalidates every catalog entry with the new SDK, so a stricter validator
  reports existing entries it would reject. Move a plugin only when it needs
  the change, as a new plugin version (steps 4 and 5).
- **Add a plugin.** Use steps 3 to 5, or every step when it needs new host
  support.

Moving a plugin to another SDK tag always changes its archive bytes, because
the archived `package.json` records the SDK version. Develop SDK and plugin
changes together with a linked local SDK checkout, described after the steps,
before releasing the SDK.

1. **Release the SDK.** In the SDK repository, make the change and run
   `npm run check`. If public declarations change, review the
   [API 1 freeze and deprecation policy](plugins.md#api-1-freeze-and-deprecation-policy)
   before recording them with `npm run check:api -- --update-baseline`. Bump
   `version` in `package.json`, update the tag in its README examples, run
   `npm run build` to regenerate `dist/`, and merge with CI passing. Tag the
   merge commit and publish the release:

   ```bash
   gh release create v0.2.0 -R denote-io/denote-plugin-sdk \
     --target <merge-commit> --title "Denote plugin SDK 0.2.0" --generate-notes
   ```

2. **Support it in Denote.** Move this repository to the new SDK when plugins
   need a new manifest field, permission, capability, or host operation:
   `check:plugins` validates catalog manifests with the pinned SDK, and the
   frontend uses its contracts.

   ```bash
   npm install github:denote-io/denote-plugin-sdk#v0.2.0
   ```

   Implement and test the host side, including native manifest validation in
   `src-tauri/src/plugins/`, in the same pull request. Plugins can rely on it
   only after a Denote release ships it.

3. **Create the plugin repository.** Plugin ID `denote.<name>` lives in
   `denote-io/denote-<name>`. Scaffold with the SDK release the plugin needs;
   the scaffold pins that tag and records the repository in its manifest:

   ```bash
   npx --package github:denote-io/denote-plugin-sdk#v0.2.0 \
     denote-plugin create denote-example denote.example "Example plugin"
   cd denote-example
   npm install
   git init -b main && git add -A && git commit -m "Scaffold the Example plugin"
   gh repo create denote-io/denote-example --public --source . --push
   ```

   The scaffold has no lockfile; `npm install` creates the
   `package-lock.json` that its CI's `npm ci` requires.

   Set `compatibility.minimumDenoteVersion` in `plugin.json` to the earliest
   published Denote release that provides every capability the plugin uses,
   raising the scaffold's `0.1.0` when it needs a later capability. Denote
   compares it with its own application version, which feature branches keep
   at the latest published release, so an unreleased minimum makes the plugin
   incompatible in development builds and tests. Develop it in
   **Denote Development** as described above.

4. **Release the plugin.** Bump `version` in both `plugin.json` and
   `package.json` in the same pull request as a change to the archive: plugin
   CI rebuilds it and fails when the current version is already published with
   different bytes. Changes outside the archive, such as the README, tests, or
   CI, need no bump, and later changes before the next release keep the
   already bumped version. Merge with CI passing, and run the **Release**
   workflow once the Denote release named by its minimum is published. It
   publishes `denote.example-<version>.tgz` as the `v<version>` release asset.

   ```bash
   gh workflow run release.yml -R denote-io/denote-example
   ```

5. **Adopt the release here.** Follow
   [Adopt a plugin release](#adopt-a-plugin-release). A new plugin also needs:
   - its roles in `plugins/bundles.json`, when it fills one;
   - its contract section in [plugins.md](plugins.md), a development section in
     this file, and its section in
     [Optional plugins](<user-guide/docs/Optional plugins.md>);
   - its icon in [denote-io/denote.synctune.it](https://github.com/denote-io/denote.synctune.it);
   - a row in the plugins table of the
     [organization profile](https://github.com/denote-io/.github/blob/main/profile/README.md).

   Adoption does not bump the application version. The application compiles
   `plugins/catalog.json` in, so users are offered the adopted version with
   the next Denote release.

To try an unreleased SDK change, link a local checkout without editing
`package.json`, either in a plugin repository or here:

```bash
(cd ../denote-plugin-sdk && npm ci && npm run build)
npm install --no-save --ignore-scripts ../denote-plugin-sdk
```

`npm run build` refreshes the `dist/` entry that Node.js and Playwright load.
`npm ci` restores the pinned SDK.

### Adopt a plugin release

Plugin versions are built, verified, and published by their own repositories.
Each plugin repository's CI type checks, tests, runs `denote-plugin check`,
builds a reproducible archive, and checks that the published version still
rebuilds byte for byte. Its manual **Release** workflow publishes `v<version>`
with the asset `<plugin-id>-<version>.tgz`. Bump the version in that
repository's `plugin.json` and `package.json`; a published version is never
rebuilt with different bytes.

After the release is public, adopt it here:

```bash
npm run update:plugin -- denote.example 0.2.0
npm run check:plugins
npm run check:plugin-downloads
```

`update:plugin` resolves the `v<version>` tag commit in the plugin repository,
downloads the release asset through the bounded GitHub downloader, reads
`plugin.json` and the guide from the archive, and atomically rewrites only that
plugin's catalog entry with the asset URL, size, SHA-256 digest, and tag commit
as `provenance.sourceCommit`. A new plugin ID is appended. It refuses different
bytes for a version already in the catalog and never bumps a version. Review
`plugins/bundles.json` for new or changed roles, add a new plugin's icon in
[denote-io/denote.synctune.it](https://github.com/denote-io/denote.synctune.it), and commit only the metadata here; never commit an archive. Adopting a plugin
release does not bump the application version.

`check:plugins` type checks `scripts/*.ts` and validates offline that every
catalog entry passes the SDK schema, uses the trusted Denote publisher, names
`https://github.com/mbianchidev/denote`, `https://github.com/denote-io/denote`,
or the plugin's own repository as its manifest repository, points exactly at
its plugin repository release asset, and records a 40-character source commit.
It also validates `plugins/bundles.json` and rejects a `src/` import of any
`@denote/plugin-*` package other than the SDK.

`check:plugin-downloads` downloads every catalog archive over HTTPS from
approved GitHub hosts and verifies its size, SHA-256 digest, and that its
`plugin.json` and guide equal the catalog entry. `fetch:plugins` applies the
same checks, then stages each archive as
`.plugin-artifacts/<plugin-id>-<version>.tgz` and its files under
`.plugin-artifacts/<plugin-id>/`, such as
`.plugin-artifacts/denote.linter/dist/index.js`. `.plugin-artifacts/` is ignored
by Git.

Catalog `provenance.sourceCommit` identifies the source that built an archive.
The versions current when plugins moved to their own repositories were
republished unchanged as plugin repository releases, with the same size,
SHA-256, manifest, and guide; they keep the `mbianchidev/denote` commit that
built them. Later versions record the release tag commit in the plugin
repository. Each plugin repository keeps the `releases.json` history of
versions published from this repository. Nineteen of the twenty-one current
archives rebuild byte for byte from their plugin repositories; Emoji picker
0.1.3 and Mermaid 0.3.0 were built against an earlier SDK revision, and their
CI exempts only those exact versions.

Native download/install, enablement commit, disable/reinstall, and update
rollback smoke checks use temporary application data and a synthetic previous
version:

```bash
cargo test --manifest-path src-tauri/Cargo.toml plugins::download_tests::published_catalog_downloads_complete_native_lifecycle -- --ignored --exact
npm run fetch:plugins
cargo test --manifest-path src-tauri/Cargo.toml plugins::download_tests::staged_catalog_packages_complete_native_lifecycle -- --ignored --exact
```

The published check requires network access and exercises the production native
downloader and integrity boundaries. The staged check loads the archives from
`fetch:plugins` through the debug-only local adapter. Neither activates renderer
workers.

### Emoji plugin development

Plugin source, tests, and releases live in
[denote-io/denote-emoji-picker](https://github.com/denote-io/denote-emoji-picker);
load its `npm run dev` archive in the isolated development app. The plugin owns
the bundled dataset and manifest; the SDK's `emoji-picker` contract and host
editor adapters own validation and interaction. Do not import its dataset into `src/` or grant workspace/network
permissions to implement insertion.

Targeted coverage includes `src/plugins/emojiPickers.test.ts`,
`src/plugins/workerRuntime.test.ts`, `src/plugins/usePlugins.test.tsx`, emoji
editor/component tests, and native `plugins::emoji_tests`. Keep all note text and paths synthetic. Exercise Rich
and both source-editor paths, composition, code exclusion, Unicode variants,
undo/redo, focus restoration, and runtime/locked-vault changes.
Performance regressions assert that suggestion navigation does not rerender the
workspace, only 48 visible results resolve variants, repeated preference writes
reuse dataset membership, and rich insertions reuse current Markdown analysis.
These are deterministic work-count checks rather than machine-dependent timing
limits. Keep the `:sm` path synchronous; do not hide expensive work behind a
typing debounce.
Ordinary-typing regressions compare enabled and disabled plugins in Rich and
both Source paths, require identical parser counts and no emoji host calls, and
repeat after an insertion. To print synthetic timing diagnostics alongside
these work counts, use
`DENOTE_PROFILE_EMOJI=1 npx vitest run src/components/EmojiPicker.editors.test.tsx -t "keeps ordinary typing off"`.
Those jsdom timings include the editor and test environment; they are not
end-to-end desktop latency guarantees.
Core regressions additionally require zero full-note parses for ordinary prose,
including with the emoji plugin disabled, one workspace render per settled edit,
and cancellation of deferred work when the app unmounts. Delimiter fast paths
are covered alongside the full Markdown, HTML, reference, TOC, and code tests;
never replace those safety parsers with a permissive fallback.
App-level regressions also require note-event bookkeeping to remain completely
off the edit path when no enabled plugin requests `note-events`, and Git
refreshes to wait until the source-control view opens and rerun whenever it is
reopened.

The package guide documents dataset provenance and regeneration; license notices must be included in the archive's
guide, not just an unpackaged source file.

### JSON and YAML viewer development

Plugin source, tests, and releases live in
[denote-io/denote-json-yaml-viewer](https://github.com/denote-io/denote-json-yaml-viewer).
The plugin requests only `structured-viewer`; parser code and `yaml` stay inside
the plugin package,
while `src/components/StructuredDataViewer.tsx` and the runtime protocol remain
generic host-owned API-v1 surfaces.

Run focused coverage with:

```bash
npx vitest run \
  src/plugins/structuredViewers.test.ts \
  src/plugins/structuredViewers.path.test.ts \
  src/plugins/workerRuntime.test.ts \
  src/plugins/usePlugins.test.tsx \
  src/components/StructuredDataViewer.test.tsx
```

Fixtures must be minimal and synthetic. Cover JSON/YAML scalar and container
types, empty values, duplicate keys, comments and line endings in Raw source,
multi-document streams, anchors, aliases, recursive aliases, alias/depth/node
limits, unsupported tags, malformed locations, stale requests, virtualization,
keyboard focus, pane/tab isolation, lock/unlock, repeated lifecycle operations,
and disable/re-enable cleanup.

### Kanban board development

Plugin source, tests, and releases live in
[denote-io/denote-kanban](https://github.com/denote-io/denote-kanban). The plugin
requests only `kanban-board`. Representation-specific parsing and source
splicing stay in that repository's `src/board.ts`;
`src/components/KanbanBoardEditor.tsx`, path
routing, autosave, links, focus, and the runtime protocol remain generic
host-owned API-v1 surfaces.

Run focused coverage with:

```bash
npx vitest run \
  src/plugins/kanbanBoards.test.ts \
  src/lib/editorRouting.test.ts \
  src/plugins/runtimeMessages.test.ts \
  src/plugins/workerRuntime.test.ts \
  src/plugins/usePlugins.test.tsx \
  src/components/KanbanBoardEditor.test.tsx \
  src/App.test.tsx
```

Use only synthetic board content. Cover initialization after existing Markdown,
LF/CRLF handling, malformed and duplicate markers, source/model/card limits,
note links and tags, add/edit/delete/move operations, byte-preserving reorder,
stale worker responses, lock/unlock, disable/re-enable, exact Markdown fallback,
pointer drag, every keyboard move alternative, announcements, and focus after
move or deletion.
Also cover ordinary `.md` discovery through explicit optional format metadata,
standard and escaped Obsidian sources, encoded indentation, fenced examples,
long titles with full details, completion state, read-only detail expansion,
confirmation/cancellation, migration with exact-source recovery, recovery fence
collisions, output-size refusal, and in-flight source/read-mode changes.
Format ownership must be unique, released on stop, and preserved through the
actual isolated worker bridge. Old suffix-only registrations must still work.

### Note graph development

Plugin source, tests, and releases live in
[denote-io/denote-note-graph](https://github.com/denote-io/denote-note-graph).
The plugin requests only `note-graph`. Markdown link parsing, the transient note
map, incremental update handling, target resolution, graph traversal, filtering,
and ranking stay in that repository. `src/components/NoteGraphPanel.tsx`,
bounded snapshot construction, activity-rail integration, file opening, focus,
and the runtime protocol remain generic host-owned API-v1 surfaces.

Run focused coverage with:

```bash
npx vitest run \
  src/plugins/noteGraphCoordinator.test.ts \
  src/plugins/noteGraphs.test.ts \
  src/plugins/runtimeMessages.test.ts \
  src/plugins/workerRuntime.test.ts \
  src/plugins/usePlugins.test.tsx \
  src/components/ActivityRail.test.tsx \
  src/components/NoteGraphPanel.test.tsx \
  src/App.test.tsx
```

Use only synthetic Markdown. Cover inline and full/collapsed/shortcut reference
links, legacy destinations with bare spaces, fragments, percent encoding,
root-relative and extensionless paths, ambiguous case, external schemes,
malformed source, path additions/removals, changed-note-only reparsing,
incoming/outgoing counts, orphans, global/local depth, every filter, node/edge
limits, stale requests, lock/unlock, disable/re-enable, visual selection, the
roving keyboard list, announcements, host-owned navigation, sidebar-to-tab
launch, transient-session exclusion, graph-tab pane movement, and opening notes
without replacing the graph. Force-layout coverage must prove deterministic
seeding, surviving-position preservation, bounded spatial-grid work, connected
response to dragging, pointer coordinate conversion through zoom/letterboxing,
click-versus-drag behavior, release settling, and reduced-motion behavior
without machine-timing assertions.

### Calendar plugin development

Plugin source, tests, and releases live in
[denote-io/denote-calendar](https://github.com/denote-io/denote-calendar).
Calendar targets Denote 0.6.0 and requests only the `calendar` capability.
Filename mapping, settings interpretation, and YAML date parsing belong to the
plugin; the host owns its UI, bounded snapshots, worker protocol, and the native
no-replace file creation adapter. Calendar 0.2.0 and later advertise Created and
Last updated views. Cover both explicit `type: daily` markers and
legacy filenames, unknown timestamps, filesystem-date changes, stale tree data,
time-zone projection, and older dated-only providers. Native migration 16
retains filesystem creation times across atomic note replacements without using
the note-statistics row's creation/opened timestamps as file dates.

```bash
npx vitest run \
  src/lib/calendar.test.ts \
  src/plugins/calendars.test.ts \
  src/components/CalendarPanel.test.tsx \
  src/plugins/runtimeMessages.test.ts \
  src/plugins/workerRuntime.test.ts \
  src/plugins/usePlugins.test.tsx \
  src/components/ActivityRail.test.tsx \
  src/App.test.tsx
cargo test --manifest-path src-tauri/Cargo.toml calendar
```

Exercise leap dates, month/year boundaries, different `TZ` values, localized
labels, keyboard focus, optional/invalid metadata, configured paths, truncation,
stale results, disablement, vault switching and locking, encrypted creation, and
existing-file byte preservation with synthetic fixtures only. On constrained
machines, use Vitest `--maxWorkers=1` and Cargo `--jobs 2` rather than increasing
timeouts or changing application behavior.

### Reminders plugin development

Plugin source, tests, and releases live in
[denote-io/denote-reminders](https://github.com/denote-io/denote-reminders).
Reminders targets Denote 0.7.1 and requests both `reminders` and
`notifications`; registration must fail when either approval is absent. Plugin code owns optional Markdown target parsing,
civil-time/DST and recurrence resolution, storage migration, vault-scoped
storage, quotas, and typed state transitions. The host owns the activity-rail
panel, edit form, banner stack, numbered badge, 30-second wall-clock rechecks,
focus catch-up, generation guards, native notification dispatch, and teardown.

```bash
npx vitest run \
  src/plugins/runtimeMessages.test.ts \
  src/plugins/workerRuntime.test.ts \
  src/plugins/usePlugins.test.tsx \
  src/plugins/useReminderScheduler.test.tsx \
  src/components/ReminderPanel.test.tsx \
  src/components/ReminderBanners.test.tsx \
  src/components/ActivityRail.test.tsx \
  src/App.test.tsx
cargo test --manifest-path src-tauri/Cargo.toml \
  vault_plugin_scopes_are_stable_and_distinct
cargo test --manifest-path src-tauri/Cargo.toml \
  plugin_v3_adds_only_reminders_and_never_restores_it
```

Cover fall-back ambiguity, spring-forward gaps, system-zone changes, long future
dates, sleep/focus catch-up, overdue summary bounds, stale workspace or disabled
provider races, persisted `delivering` recovery, notification failures, manual
retry, snooze, dismiss, storage corruption/quota, encrypted-vault disclosure,
forced colors, focus, standalone and synthetic note/heading/task targets,
editing, every-N recurrence, short-month and leap-day clamping, recurring DST
gaps, exact minute/hour intervals, stable repeat-control layout, series
advancement, Active/Completed/Dismissed filtering, archival restore/permanent
delete, recurring completion snapshots, copying from every stage, banner bounds,
and badge counts. Native dispatch success only means the operating system
accepted the request; do not test Focus or notification-center policy as
delivery success.

### Code intelligence plugin development

Plugin source, tests, and releases live in
[denote-io/denote-code-intelligence](https://github.com/denote-io/denote-code-intelligence).
The package requests `code-intelligence`, `project-context`, and `sidebar`. It
contains adapter metadata/protocol handling, not UI or native process
implementations. Install tools yourself and explicitly
approve them in the host; tests use synthetic Node protocol servers and never
run a developer's real language/debug configuration.

```bash
npx vitest run \
  src/plugins/codeHost.test.ts src/plugins/codeIntelligence.test.ts \
  src/plugins/runtimeMessages.test.ts src/plugins/workerRuntime.test.ts \
  src/plugins/hostOperations.test.ts src/plugins/usePlugins.test.tsx \
  src/lib/codeTools.test.ts src/lib/codeEditor.test.tsx src/lib/tabs.test.ts \
  src/components/CodeToolPanel.test.tsx src/components/PluginGuide.test.tsx \
  src/components/PlainTextEditor.test.tsx src/App.test.tsx
cargo test --manifest-path src-tauri/Cargo.toml plugins::code_
cargo test --manifest-path src-tauri/Cargo.toml plugin_v4_preserves
```

The native tests require the existing Node development prerequisite. Cover
byte-count framing, headers/JSON bounds, response IDs, cancellation, source
versions, folder markers/core project precedence, virtual URI/path translation,
foreign plugin/vault/project/language rejection, executable reapproval, process
groups and loopback teardown, DAP launch/configuration ordering, empty control
responses, optional capabilities, suspended reference lifetimes, synthetic
source edits, keyboard navigation and formatting, encrypted refusal and shutdown.

The frozen `plugins-v4` Welcome inventory adds only the code intelligence
exercise; previous markers/inventories and deleted examples stay untouched. No
tool executable or plugin archive belongs in Git or a desktop installer.

### Linter, build and terminal plugin development

The independent packages are `denote.linter`, `denote.compiler`, and
`denote.terminal`, developed in
[denote-io/denote-linter](https://github.com/denote-io/denote-linter),
[denote-io/denote-compiler](https://github.com/denote-io/denote-compiler), and
[denote-io/denote-terminal](https://github.com/denote-io/denote-terminal). Their
workers register typed host surfaces only; compiler and linter share SDK
diagnostics, not package implementation. Commands remain
unconfigured until explicit executable/argument approval. Native tooling is
refused for every encrypted vault, including while unlocked.

```bash
npm exec --no -- vitest run \
  src/plugins/toolingHost.test.ts src/plugins/terminalHost.test.ts \
  src/plugins/toolingRuntime.test.ts src/lib/codeEditor.test.tsx
cargo test --manifest-path src-tauri/Cargo.toml tooling --lib
npm run build
npm run fetch:plugins
npm exec --no -- playwright test benchmarks/tooling.perf.ts
```

The browser gate runs the released worker bundles staged by `fetch:plugins` and
the bundled Ghostty WASM against synthetic native IPC. It exercises approval without execution, source
markers/gutters, reviewed fixes, clean-run replacement, explicit unsaved-build
handling, failed saves, streamed output, cancellation, failure status, Unicode,
keyboard focus escape, terminal search/copy, close confirmation and unsupported
Windows PTYs. Native tests separately launch actual process groups and PTYs,
including inherited output, background job groups, stale starts, encrypted
refusal and the startup/transition gate. Browser mocks alone do not prove native
process cleanup. The existing native Git suite covers cancellation, branch
switching, failure and conflict recoverability.

`ghostty-web` 0.4.0 has no runtime dependencies or install script. Its
423,045-byte Ghostty WASM is verified byte-for-byte against the package asset
before build-time externalization. Both MIT notices ship locally, including
`docs/licenses/ghostty.txt`; runtime CDN fallback is forbidden. PTYs support
macOS/Linux. Windows reports that process-tree shutdown is not yet verified,
and must not silently fall back to another terminal engine or launch a shell.
Finite build/lint commands remain available on Windows through process groups.

Source snapshots exclude ignored dependency/build trees unless a file is
explicitly open. Saved-file fix offsets account for CRLF normalization; fix
proposals retain their original replacement text across native path translation.
Automatic runs inherit an approved vault profile only for unconfigured projects;
explicit project profiles, including disabled ones, override it.
The requirement audit also covers language-specific on-save builds, unsaved
nested-project files inside a parent build root, and partial compiler output
before a newline or exit. The shared output adapter preserves UTF-8 and path
redaction across every possible split in a synthetic output line.

The frozen `plugins-v8` inventory adds only the three tooling exercises.
Earlier inventories and marker bytes remain unchanged; existing files are
preserved, locked vaults defer, unlocked additions use ciphertext, and deleted
v8 examples are not restored. Keep the application at the latest published
version; only the release script bumps it.

For an unpublished local handoff, run `npm run dev -- --once` in each plugin
repository and follow **Preview a local plugin build on macOS**. Load the
ignored `.plugin-dev/<plugin-id>.tgz` files through Denote Development's local
archive picker. Neither the development nor production DMG embeds plugin
archives, and production downloads never fall back to local files.

### Time tracking plugin development

Plugin source, tests, and releases live in
[denote-io/denote-time-tracking](https://github.com/denote-io/denote-time-tracking).
Since 0.2.0, the plugin requests `time-tracking`, `clocks`, and `notifications`;
its worker owns note sessions, correction history, and the standalone stopwatch,
countdowns, and alarms. The host owns UI, native clock samples, scheduling,
notification dispatch, gesture-enabled sound, and explicit exports.

```bash
npx vitest run \
  src/plugins/runtimeMessages.test.ts src/plugins/workerRuntime.test.ts \
  src/plugins/usePlugins.test.tsx src/plugins/useTimeTracking.test.tsx src/plugins/useClocks.test.tsx \
  src/lib/clockSound.test.ts src/components/ClockPanel.test.tsx src/components/ClockBanners.test.tsx \
  src/components/TimeTrackingPanel.test.tsx src/components/ActivityRail.test.tsx \
  src/App.test.tsx
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib plugins::time_tracking::tests
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib plugin_v5_
```

Use synthetic notes, project IDs, scopes, clock samples, and histories. Cover
one active timer across vaults, pause exclusion, sleep/wake and wall-clock
changes, same-boot restart, reboot recovery without guessing, stale requests,
locked disablement, cancelled confirmation, immutable revisioned corrections,
CSV formula safety, midnight/daylight-saving summary bounds, atomic storage
failures, and native export authorization/bounds.
Also cover independent simultaneous clocks without an active note, countdown
pause/resume/restart and limits, civil alarms and DST, revision/occurrence races,
notification batching/failure/retry, interrupted dispatch, locked banner actions,
sound gesture/cleanup, and writing both disable cutoffs before unloading.
Mock sound and system notifications; never ring real alarms during tests.

macOS uses `mach_continuous_time`, Linux uses `CLOCK_BOOTTIME`, and Windows uses
`GetTickCount64` plus the 32-byte boot-environment GUID query. These require no
new dependency or Tauri-family upgrade. Native clock tests run on all desktop
CI platforms. A clock/boot-identity failure must stay visible; never substitute
wall-clock duration.

The Welcome `plugins-v5` inventory contains only `plugins/Time tracking.md`.
Keep earlier inventories/markers and edited/deleted examples unchanged.

### Advanced authoring plugin development

Phase 5 adds independent `denote.text-styling`, `denote.note-comments`, and
`denote.presentations` packages targeting Denote 0.11.0, developed in
[denote-io/denote-text-styling](https://github.com/denote-io/denote-text-styling),
[denote-io/denote-note-comments](https://github.com/denote-io/denote-note-comments),
and [denote-io/denote-presentations](https://github.com/denote-io/denote-presentations).
Presentations accepts standard `---` slide separators alongside `===` since
0.1.1. Feature branches retain the latest published application version; the
approved authoring capabilities also gate compatibility in local previews.
Their shared additive contract is the SDK's `src/authoring.ts`; downloaded
implementations stay outside the renderer.

```bash
npx vitest run \
  src/components/AdvancedAuthoring.test.tsx src/components/AuthoringMarkdownEditor.test.tsx \
  src/components/NoteCommentsPanel.test.tsx src/components/PresentationEditor.test.tsx \
  src/plugins/useHighlightIndex.test.tsx src/lib/authoring.test.ts \
  src/lib/presentationPlayback.test.ts src/lib/nativeFullscreen.test.ts src/lib/search.test.ts \
  src/plugins/runtimeMessages.test.ts src/plugins/workerRuntime.test.ts src/plugins/usePlugins.test.tsx
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib note_comments
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib plugin_v6_
npx tsc --noEmit -p tsconfig.benchmarks.json
npm run build
npm run fetch:plugins
npm exec --no -- playwright test benchmarks/authoring.perf.ts
```

The production-browser gate loads the three released worker entrypoints staged
by `fetch:plugins` and mocks only native IPC with invented notes. It exercises exact Rich formatting,
sidecar anchoring and ambiguous-orphan recovery, source preservation, real
full-screen keyboard navigation, autoplay, and return to ordinary notes.
Unit checks measure every palette pair against 4.5:1, absolute late-tick
deadlines, source/sidecar conflicts, malformed YAML, ownership, unknown fields,
symlink refusal, encryption sweeps, and lock/switch disposal. Never send private
selection bookmarks or editor functions across the worker boundary.

Plugin repositories enforce source import boundaries with
`denote-plugin check`; `denote-plugin check --artifacts` also requires
self-contained built entrypoints without runtime imports.

The pinned Wry 0.55.1 enables WebKit element fullscreen only behind its optional
[`fullscreen` feature](https://github.com/tauri-apps/wry/blob/wry-v0.55.1/src/wkwebview/mod.rs#L386-L388),
which Denote's runtime graph does not enable. Presentation therefore uses DOM
fullscreen where supported and a public Tauri window-fullscreen lease plus a
native modal focus boundary otherwise. It restores the prior window state,
serializes owners, ignores obsolete cleanup, and handles cancelled entry.
`core:window:allow-set-fullscreen` applies only to the trusted main webview;
no native API or lease reaches a plugin. No private WebKit API, runtime-family
version, or Windows pin is changed.

Welcome `plugins-v6` adds only `Text styling.md`, `Note comments.md`, and
`Presentation.md`. Keep every earlier marker and inventory unchanged. Existing
paths and user edits are preserved; deleted applied samples are never restored.
Encrypted vaults receive only ciphertext after unlock.

### Sensitive plugin development

Phase 6 adds isolated `denote.speech` and `denote.credential-store` packages,
developed in
[denote-io/denote-speech](https://github.com/denote-io/denote-speech) and
[denote-io/denote-credential-store](https://github.com/denote-io/denote-credential-store).
Keep the application at its latest published version; plugin releases are
separate. Read
[the threat model and cryptographic design](phase-6-security.md) before
changing these boundaries. The pre-implementation design review on 2026-10-27
reported no blocking vulnerabilities; that is not an independent production
certification or a guarantee against OS-owned plaintext copies.

```bash
npx vitest run \
  src/components/CredentialStorePanel.test.tsx src/components/SpeechPanel.test.tsx \
  src/lib/speech.test.ts src/lib/speechCapture.test.ts src/lib/speechShortcut.test.ts src/lib/shortcuts.test.ts \
  src/components/AuthoringMarkdownEditor.test.tsx src/components/PresentationEditor.test.tsx
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib
npx tsc --noEmit -p tsconfig.benchmarks.json
npm run build
npm run fetch:plugins
npm exec --no -- playwright test benchmarks/authoring.perf.ts benchmarks/sensitive.perf.ts
```

The browser journey uses the released workers staged by `fetch:plugins`, editor
transactions, keyboard navigation, and the real capture worklet with Chromium's synthetic microphone
and muted output. Only native IPC is mocked. It verifies portable WAV links,
review-before-insertion, masked credentials, fresh export authentication, exact
source preservation, and removal. Native tests independently verify ciphertext
and tampering, private file permissions, locks/conflicts, whole-vault sweeps,
recovery ownership, and preservation of notes/decks/comments/audio/credentials.
Canary scans use invented values and include generated database/temp files.
The sensitive sidebar journeys additionally cover both rail entries,
Control-Space start/stop in Rich without a pre-positioned caret, exact Rich
selection replacement, microphone-track teardown when switching panels, and
credential table create/copy/link/delete actions. Service-link review must not
persist a credential domain. Component regressions cover pending model checks,
late permission/flush results, source-change append behavior, and refusal to
record in read mode or after another dialog takes over.

Windows CI additionally provisions a disposable, unprivileged synthetic account
and an explicitly readable fixture under Public Documents. A readable control
file proves the second identity can access that location; the private export
must reject it while empty, during writing, and after close. Owner read handles
are also denied until the write handle closes. The dedicated native account
test is explicitly ignored in ordinary local runs and invoked by CI with its
fixture environment. Account, files, and environment values are removed in
`finally`; desktop builds never provision accounts. Private transfers fail
closed when the filesystem cannot enforce private mode bits or persistent ACLs.

Run actual model inference only with explicit download approval:

```bash
npm run test:speech-model -- --approve-download --engine-dir /absolute/private/model-cache
```

The runner generates mock speech locally using macOS Samantha, Windows
System.Speech, or Linux `espeak-ng`; it never opens a microphone or reads notes.
It normalizes a private temporary WAV, invokes the real native downloader and
isolated helper, requires recognition of the generated word `synthetic` plus
word timing data, and removes its generated audio afterward. Omit `--engine-dir`
to remove the model/runtime cache too. `--executable <current-build>` reuses a
freshly built **speech-helper** binary, not the desktop executable; otherwise
the runner prepares a debug helper with two Cargo workers. No test corpus or
model weight is committed.

CI reuses its existing macOS/Windows/Linux matrix and runs this approximately
750 MB-per-platform smoke only when native speech, its shared build inputs, or
the workflow changes; incomplete/manual selection runs it conservatively.
Windows reuses its packaged release helper. Linux installs the offline
generator only for this gate. Other changes retain normal checks without these
downloads. Existing triggers, required checks, fail-fast, benchmark isolation,
runtime pins, and release consumers are unchanged. Extra Linux/Windows runtime
cost has not been measured locally; the approved macOS download/inference
smoke completed successfully on 2026-10-27.

`src-tauri/Info.plist` declares the microphone purpose, and
`src-tauri/Entitlements.plist` grants only audio-input access to a signed main
app. The CSP adds only same-origin/blob media, not remote audio connections.
The native engine uses verified platform archives and `libloading`; Windows ZIP support uses maintained
`zip` 9 with only deflate enabled, not the updater's disabled legacy ZIP feature.
No Tauri/Wry family member changes. A platform unable to load its optional
library reports unavailable inference rather than weakening main-app runtime
security.

`npm run prepare:speech-helper -- --debug` builds the separate
`denote-speech-worker` workspace package. Tauri's development/build hooks run
this automatically with the matching target and profile. Generated helper
binaries remain in ignored `src-tauri/resources/speech/`, never Git or a plugin
archive. Windows/Linux bundle the helper as a host resource. macOS embeds its
independently signed app under `Contents/Helpers/`; only this helper has the
library-validation exception needed for NVIDIA's pinned libraries, and it has
no microphone entitlement. The main/credential process keeps library validation.
This is necessary: real inference failed in a hardened main executable without
that exception, despite succeeding in an unsigned build.

The helper's small Tauri bundle config reuses the configured Developer ID
identity or certificate import. Local builds use ad-hoc hardened signing.
The helper is not notarized separately, so its nested-code build emits Tauri's
expected missing-notarization-credentials warning. Notarize the containing
application once with the normal release credentials. Never fix a model-load
failure by granting the library-validation exception to the main app.

The helper's working directory is its reverified runtime library directory,
not the model cache or a vault. The pinned GGML loader searches the executable
directory and current directory for backend libraries; changing `PATH` or
trusting an arbitrary DLL directory is not a substitute. Application failure
messages use fixed stages and numeric native status codes. The desktop reports
the child exit status and always discards engine stderr. Only Rust test builds
inherit helper stderr for the explicitly generated, synthetic-audio platform
smoke.
The verified library stays loaded until its bounded one-shot helper exits.
The pinned [GGML backend
registry](https://github.com/ggml-org/llama.cpp/blob/bd4f514db14d87fded667787a7a963bfbaa98e89/ggml/src/ggml-backend-reg.cpp)
explicitly warns that backend code cannot be safely unloaded while backend
threads/resources remain. Release recognizer/result handles normally, but do
not call `FreeLibrary`/`dlclose` on that code mid-process. The OS reclaims it on
helper exit, including cancellation.
If the Windows synthetic smoke fails, the runner compares the same generated
WAV with the already verified NVIDIA CLI in offline and streaming mode, using
explicit local model paths. It prints only selected crash-event module/code/
offset fields and preserves the original failing status. These test-only
reference probes neither enable a production CLI fallback nor download another
model or capture a microphone.

The SQLite `pending_speech_attachments` table contains only native operation
identities, paths, and hashes, never audio or transcript text. Vault-supplied
JSON is not recovery authority. Interrupted uncertain saves keep files; the
explicit **Keep unfinished audio** action clears only their derived recovery
records. The independent credential container never enters this table.

Welcome `plugins-v7` adds only `Speech.md` and `Credential store.md`. Earlier
markers, deleted applied samples, existing bytes, encryption deferral, and
explicit opt-in remain unchanged. For an unpublished plugin handoff, run
`npm run dev -- --once` in each plugin repository and follow **Preview a local
plugin build on macOS** below. Do not add local downloads to the production runtime or include model/plugin
archives in either installer.

Device-dependent microphone permission, installed voices, screen-reader use,
clipboard history, sleep/resume, and configured code-signing behavior still need
actual platform sign-off before release. Browser mocks do not establish those
guarantees. Record missing or unsupported capabilities instead of marking an
untested platform successful.

### Sync plugin development

Whole-app sync pairs the isolated `denote.sync` plugin from
[denote-io/denote-sync](https://github.com/denote-io/denote-sync) with
host-owned code in this repository. Read [the sync reference](sync.md) before
changing the protocol, scope, commands, or payloads; the renderer and the Rust
host must change together. The plugin worker only registers
`denote.sync.tool`, so plugin releases rarely need host changes.

The `sync` permission first ships in SDK 0.2.0. Renderer pieces:

- `src/lib/sync.ts` and `src/lib/api.ts`: payload types, validators, and command
  and event wrappers that must match [Command payloads](sync.md#command-payloads);
- `src/components/SyncPanel.tsx`: the host-rendered panel and dialog;
- `src/lib/syncPreferences.ts` and `src/lib/useSyncBridge.ts`: the preference
  allowlist, debounced pushes, and `denote://sync-applied` handling. A new
  portable preference needs its key in `SYNC_PREFERENCE_KEYS`, the same key in
  the host allowlist and [the scope matrix](sync.md#scope-matrix), a
  `notifySyncPreferenceChanged` call after its writer stores it, and live-state
  handling in `App.tsx`. Never add device layout, trust, network consent, update,
  or automation preferences.

```bash
npx vitest run \
  src/components/SyncPanel.test.tsx src/lib/syncPreferences.test.ts src/lib/api.test.ts \
  src/plugins/usePlugins.test.tsx src/plugins/workerRuntime.test.ts \
  src/components/PluginSettingsPanel.test.tsx src/components/ActivityRail.test.tsx
cargo test --manifest-path src-tauri/Cargo.toml --locked --lib sync
npx tsc --noEmit
```

Tests use invented device names, paths, and passphrases and mock only native
IPC. They cover setup validation for every backend, that secrets are cleared
after submit and failure, unlock, conflicts, vault mapping, device removal,
disconnect confirmation, the app-wide tool across vault locks and switches,
synced plugin reloads that skip the sync plugin, the permission label, and the
preference push and apply boundary.

For a manual end-to-end check, run `npm run dev -- --once` in the plugin
repository and follow **Preview a local plugin build on macOS** below with two
development profiles. A shared local folder is the quickest backend. For S3,
point a disposable MinIO or SeaweedFS container at a scratch bucket with
path-style addressing; for WebDAV, any disposable server works. Never test
against real vaults or real cloud credentials, and delete scratch remotes
afterwards. Check that a second device can join, map, merge, and skip vaults,
that conflicting edits produce `.sync-conflict-` copies, that preferences and
plugin settings arrive without echoing back, and that app lock, safe mode,
disable, and **Disconnect** stop sync without deleting local or remote data.

`docs/user-guide/docs/Sync.md` is part of the Welcome vault inventory, so it
also needs a seed entry in `src-tauri/src/default_vault.rs`.

## Frontend bundle limits

`npm run build` uses entry-aware Rolldown groups and rejects main-thread
JavaScript chunks above 500,000 bytes after minification. The warning limit is
not raised. Markdown editing and formatted Git diffs load only when opened;
PDF rendering already has a lazy entrypoint. Loading or failing one editor
leaves the surrounding workspace available.

Large Shiki grammar JSON is emitted unchanged as local hashed assets instead
of JavaScript strings. The build validates the literal-data format without
executing package code and fails if it changes. Grammar imports await those
assets and reject HTTP or JSON errors. The optional Oniguruma engine uses a
local `.wasm` asset instead of a Base64 JavaScript module. Neither path uses a
CDN or removes languages. `@pierre/highlights` inlines its WebAssembly as one
Base64 module larger than the budget. The build verifies that string
byte-for-byte against the package's `highlights.wasm`, emits that file as a
local hashed asset, and fetches it before the lazily loaded highlighter
compiles it, rejecting HTTP errors. Any other loader shape fails the build.
PDF.js's separately loaded, prebuilt worker remains
one upstream module, not a main-thread chunk.
`dist/.vite/manifest.json` records static and lazy imports.

The frontend bundle integration tests run real in-memory Vite builds with a
file-local 30-second timeout so full-suite worker contention does not exhaust
the ordinary five-second deadline. Other test deadlines and byte limits stay
unchanged.

```bash
npx vitest run scripts/frontend-bundle.test.ts \
  src/components/ErrorBoundary.test.tsx \
  src/components/SourceControlDiffEditor.test.tsx src/App.test.tsx
npx tsc --noEmit -p tsconfig.node.json
```

## Dependency update boundaries

Plugin dependencies are managed in each plugin repository, not here. The plugin
SDK is a `github:denote-io/denote-plugin-sdk#v<version>` dependency; update it
to a new SDK release tag deliberately, as in
[Plugin and SDK workflow](#plugin-and-sdk-workflow). It changes the host
contract and catalog
validation; published plugin archives keep the SDK version they were built with.
Cargo backports in `src-tauri/vendor/` are reached only
through `[patch.crates-io]`, never as application workspace members, so
Dependabot reads their manifests as read-only path sources and skips the
patched crates. Do not exclude `vendor/**` from the Cargo update: Cargo must
load those manifests to resolve the graph, and the exclusion makes every Cargo
update fail. Do not make the backports application workspace members either:
Dependabot would then rewrite their reviewed requirements. Keep existing catalog
entries and archive digests unchanged when updating host-only dependencies.

After changing an override, use `npm update <package> --package-lock-only` and
verify `npm ls <package>` before committing; a lockfile-only install can
otherwise retain an older overridden transitive version.

The npm `@tauri-apps/*` packages and Cargo Tauri, Tao, Wry, WebView2, and
URLPattern families remain manual updates under **Re-evaluate the Windows
runtime pin** below. Do not accept a partial npm or Cargo runtime upgrade.
These automation boundaries do not replace the JavaScript and source-aware
Rust audits; any security fix crossing them still requires the documented
compatibility or plugin-release procedure.

Keep the published v0.9.0 DOMPurify remediation from issue #130: canonical
DOMPurify 3.4.18, source-map-js 1.2.2, and Undici 8.12.3 remain security
overrides. The root development dependencies `yaml` 2.9.1 and `pele` 1.12.0 are
exact pins for Welcome-sample syntax checks.
The host-only frontend updates use Lexical 0.53.0, @mdxeditor/editor 4.5.0,
@pierre/diffs 1.6.4, lucide-react 1.74.0, mdast-util-to-markdown 2.2.3,
PDF.js 6.5.438, zbsearch 4.0.4, @types/node 26.6.6,
@vitejs/plugin-react 6.3.0, Playwright 1.65.1, user-event 14.6.12,
jsdom 31.0.1, and Vitest 5.1.0. Autocomplete 6.20.4 remains unchanged; no
Tauri-family upgrade is implied. jsdom 31 resolves unitless computed
`line-height` to pixels, as browsers do, so style assertions compare the
resolved pixel value.

After a dependency update, inspect `npm ls pele dompurify`, run
`npm audit --audit-level=low`, the affected tests and full suite,
`fetch:plugins`, `check:plugins`, and `npm run build`. Check native/CI gates and
the macOS DMG handoff as usual.

## Rust dependency audits and Linux backports

Run `node scripts/audit-rust-dependencies.mjs`. Windows releases temporarily pin
Tauri 2.11.6, tauri-build/codegen/macros 2.6.3, runtime 2.11.3,
runtime-wry 2.11.4, Tao 0.35.3, and Wry 0.55.1. The npm Tauri API 2.11.1 and
CLI 2.11.5 use the matching runtime minor. Tauri 2.12, including
`tauri-utils` 2.10, opens a blank Windows webview and leaves the process alive
after its last window closes. Do not float this runtime family until the
packaged Windows renderer smoke gate passes. Desktop packaging rejects a
mismatched API minor. No vulnerability advisory is ignored.

The 2026-10-24 security refresh updates ctutils, Quinn, Rustls,
rustls-webpki, webpki-root-certs, and Tokio to compatible patched releases, and
replaces yanked clipboard-win 5.4.1 with 5.4.3. No vulnerability-level findings
remain in that audit.

The 2026-11-09 refresh updates `rusqlite` to 0.41.1 and `libsqlite3-sys` to
0.39.1, which bundles SQLite 3.54.1 and fixes
[RUSTSEC-2026-0459](https://rustsec.org/advisories/RUSTSEC-2026-0459).
Only those two lockfile records change; the Windows-safe Tauri family stays
unchanged. The [rusqlite 0.41 release](https://github.com/rusqlite/rusqlite/releases/tag/v0.41.0)
documents the bundled SQLite fix and API changes.

The 2026-11-15 refresh updates `quinn-udp` to 0.5.16 for
[RUSTSEC-2026-0538](https://rustsec.org/advisories/RUSTSEC-2026-0538) and
`rustix` to 1.1.6 for the unsound
[RUSTSEC-2026-0486](https://rustsec.org/advisories/RUSTSEC-2026-0486). Only
those two lockfile records change; both still accept the existing
`windows-sys` selections, and the Windows-safe Tauri family stays unchanged.

The 2026-11-20 refresh updates `rusqlite` to 0.43.0 and `libsqlite3-sys` to
0.40.0, which fix several use-after-free bugs and reject empty or comment-only
SQL ([0.42](https://github.com/rusqlite/rusqlite/releases/tag/v0.42.0),
[0.43](https://github.com/rusqlite/rusqlite/releases/tag/v0.43.0)). `uuid`,
`libloading`, `zip`, `ignore`, `flate2`, `sysinfo`, and `xattr` take
compatible patch or minor updates. `windows-future` stays at 0.3.2:
`windows` 0.62.2, the newest release, returns `windows-future` 0.3 operation
types, so `windows-future` 0.100.0 alone does not compile. Dependabot ignores
its minor and major updates; move it only with a matching `windows` release.

The lockfile keeps `quinn-proto` at 0.11.19 to fix the advisories published on
2026-10-12:
[RUSTSEC-2026-0338](https://rustsec.org/advisories/RUSTSEC-2026-0338),
[RUSTSEC-2026-0340](https://rustsec.org/advisories/RUSTSEC-2026-0340), and
[RUSTSEC-2026-0343](https://rustsec.org/advisories/RUSTSEC-2026-0343).
This networking patch preserves the existing Windows/Tauri dependency graph.

Compatible lockfile patches also fix:

- `ctutils` 0.4.5:
  [RUSTSEC-2026-0385](https://rustsec.org/advisories/RUSTSEC-2026-0385).
- `rustls-webpki` 0.103.16:
  [RUSTSEC-2026-0382](https://rustsec.org/advisories/RUSTSEC-2026-0382).
- `webpki-root-certs` 1.0.11:
  [RUSTSEC-2026-0383](https://rustsec.org/advisories/RUSTSEC-2026-0383).
- `tokio` 1.54.1:
  [RUSTSEC-2026-0386](https://rustsec.org/advisories/RUSTSEC-2026-0386).

These updates preserve the complete pinned Tauri, Tao, Wry, WebView2, and
URL-pattern package records.

The 2026-10-14 Rustls advisories
[RUSTSEC-2026-0346](https://rustsec.org/advisories/RUSTSEC-2026-0346),
[RUSTSEC-2026-0347](https://rustsec.org/advisories/RUSTSEC-2026-0347),
[RUSTSEC-2026-0348](https://rustsec.org/advisories/RUSTSEC-2026-0348), and
[RUSTSEC-2026-0349](https://rustsec.org/advisories/RUSTSEC-2026-0349) require
`rustls` 0.23.46 or newer; the lockfile now pins that patched version.
`tauri-plugin-updater` disables its default `zip` feature to remove `zip`
4.6.1 and the advisories published on 2026-10-17:
[RUSTSEC-2026-0367](https://rustsec.org/advisories/RUSTSEC-2026-0367),
[RUSTSEC-2026-0368](https://rustsec.org/advisories/RUSTSEC-2026-0368), and
[RUSTSEC-2026-0369](https://rustsec.org/advisories/RUSTSEC-2026-0369).
That feature only extracts legacy Tauri v1 Windows ZIP and AppImage archives.
Denote publishes raw `-setup.exe`, `.msi`, `.AppImage`, DEB, and RPM updater
artifacts; macOS `.app.tar.gz` extraction does not depend on the feature. Keep
only `rustls-tls` and `system-proxy` enabled. Do not restore the default features
or add an unrelated ZIP dependency to mask its audit findings.

[RUSTSEC-2026-0543](https://rustsec.org/advisories/RUSTSEC-2026-0543) marks
every `chrono` release unmaintained. Denote uses `jiff` and the standard
library instead, and `trash` 5.4.0 replaces its own `chrono` dependency with
`jiff`. Stored RFC 3339 timestamps keep the existing `+00:00` suffix and 0-,
3-, 6-, or 9-digit fractions because SQL orders them as text. `chrono` still
appears in both lockfiles only because `serde_with`, required by the pinned
`tauri-utils`, names it through disabled weak features; Cargo locks such
optional dependencies
([rust-lang/cargo#10801](https://github.com/rust-lang/cargo/issues/10801)).
The audit ignores that one advisory only after `cargo tree --workspace
--all-features --target all --edges all --invert chrono` proves neither
workspace compiles `chrono`, and it prints the exception. If anything compiles
`chrono` again, the advisory stays denied.

Seven source packages in `src-tauri/vendor/` carry narrowly scoped compatibility
backports through `[patch.crates-io]`; their original package names and versions
remain unchanged. The application workspace excludes `vendor`, and its only
members are the application and `speech-worker`. The source-aware audit
rejects a backport listed as an application workspace member. The workspace
defaults to the application only, so ordinary
desktop builds do not acquire a macOS or Windows GTK build requirement. Its
`target` tree is excluded so staged bundled Git source remains an independent
Cargo package. Do not list `.` in `workspace.members`: Cargo includes the root
package automatically, and an explicit root member overrides descendant
exclusions. The separate `speech-worker` member is built explicitly by its
preparation hook, not added to the default application test/build selection.
The source-aware audit permits only its exact reviewed local `0.1.0` manifest
alongside the application and named backports; it rejects a helper from a
registry, Git URL, different path/version, or duplicate package.

`src-tauri/Cargo.lock` is authoritative for the application.
`src-tauri/vendor/Cargo.toml` is a separate test-only workspace whose members
are exactly the seven backports, with the same patches and its own reviewed
`src-tauri/vendor/Cargo.lock`. Cargo resolves dev-dependencies only for
workspace members, so that lockfile owns the regression-test graph, such as
`criterion` and `trybuild`, which never ships in the application. It was seeded
from the application lockfile, and every shared package keeps the application's
version. Run backport tests through the test workspace:

```bash
cargo test --manifest-path src-tauri/vendor/Cargo.toml --target-dir src-tauri/target --locked --package urlpattern
node scripts/test-gtk-backports.mjs
```

The source-aware audit verifies the test workspace members and registry
sources, requires its Tauri, Tao, Wry, and WebView2 records to match versions
the application ships, and audits its lockfile too. When the Windows runtime
pin changes, move the same family in both lockfiles. Redundant lockfiles from
the original Tauri plugin archives stay omitted because they retain unrelated,
stale dependency graphs. The audit rejects reintroducing a per-crate vendor
lockfile and continues to audit every resolved vendor package's original
registry identity.

Keep the vendored manifests on their reviewed dependency API lines. In
particular, GLib/GTK macros use Syn 2, and the opener build script uses
`schemars` 0.8 because pinned `tauri-plugin` 2.6.3 accepts its `RootSchema`,
not the incompatible `Schema` returned by `schemars` 1. Updating these
dependencies independently of their vendored source is not a compatibility
backport.

These backports and the maintained credential-store replacement remove all
nine unmaintained dependencies from the GTK, URLPattern, and D-Bus graph.
The published GLib version-based warning remains visible below.

The GLib and GLib-macro regression suites use maintained `trybuild` 1.0.122
instead of `trybuild2`, whose TOML parser is unmaintained
([RUSTSEC-2026-0374](https://rustsec.org/advisories/RUSTSEC-2026-0374)).
The same 29 invalid clone expressions and four unit-return forms remain covered
by checked-in compiler-diagnostic fixtures; the unit-return fixture denies
warnings. This is a test-tool migration only, not a change to the GLib runtime.
CI uses current stable Rust, so a new compiler release can change diagnostic
text. Rust 1.100 required re-blessing the three GLib subclass Send/Sync
fixtures with `TRYBUILD=overwrite`; the E0277 errors and primary call sites
are unchanged, and only rustc's supporting note spans moved.
- GLib 0.18.5 applies the two-line
  [upstream iterator fix](https://github.com/gtk-rs/gtk-rs-core/pull/1343):
  the variadic C out-argument is a mutable pointer passed through `&mut p`,
  not an immutable reference. Optimized iterator tests cover `next`, `nth`,
  `last`, `next_back`, and `nth_back`, including mixed-direction iteration,
  empty strings, and synthetic Unicode.
- GLib macros 0.18.5 and GTK3 macros 0.18.2 use the maintained
  [`proc-macro-error3` 3.1.1](https://github.com/gamma0987/proc-macro-error3)
  implementation with explicit Syn 2 support. Both the original crate and
  `proc-macro-error2` are unmaintained; do not replace one with the other.
  This removes `proc-macro-error` and
  [RUSTSEC-2024-0370](https://rustsec.org/advisories/RUSTSEC-2024-0370)
  from the resolved dependency graph without changing macro interfaces.
- URLPattern 0.3.0 backports the upstream
  [ICU identifier-property replacement](https://github.com/denoland/rust-urlpattern/pull/67).
  It uses Unicode `ID_Start` and `ID_Continue`, not the different Rust
  `XID_*` properties, and preserves URLPattern's `$`, `_`, and joiner rules.
  This removes all five unmaintained `unic-*` crates. Tests cover the current
  Unicode middle-dot continuation rule, invalid identifier characters, and
  the package's existing URLPattern conformance cases.
- Tauri opener 2.5.5 and single-instance 2.4.5 migrate only their Linux D-Bus
  adapters to maintained [zbus 6.0.0](https://github.com/z-galaxy/zbus/releases/tag/zbus-6.0.0).
  Its wire types, derives, and names replace the unmaintained standalone
  `zvariant`, `zvariant_derive`, and `zbus_names` crates:
  [RUSTSEC-2026-0370](https://rustsec.org/advisories/RUSTSEC-2026-0370),
  [RUSTSEC-2026-0371](https://rustsec.org/advisories/RUSTSEC-2026-0371), and
  [RUSTSEC-2026-0372](https://rustsec.org/advisories/RUSTSEC-2026-0372).
  The adapters follow the
  [upstream migration guide](https://z-galaxy.github.io/zbus/upgrading-to-6.html):
  they use asynchronous proxies on Tauri's persistent Tokio runtime rather
  than the removed blocking API. Scoped workers prevent nested-runtime panics,
  and single-instance ownership remains active between calls and is released
  at shutdown. Registration and secondary-activation failures are returned
  instead of silently dropping the launch.
- Tauri notification 2.4.0 selects `notify-rust`'s maintained `d` (libdbus)
  backend instead of its default zbus 5 backend. Linux delivery runs on a
  blocking worker and logs errors. The macOS and Windows notification
  implementations and native dependency versions remain unchanged.

The host uses `keyring-core` with explicit platform stores instead of the
all-in-one `keyring` facade. macOS and Windows keep the same native stores;
Linux uses maintained
[`dbus-secret-service-keyring-store` 1.0.1](https://docs.rs/dbus-secret-service-keyring-store/1.0.1/).
It uses encrypted Secret Service sessions, the same `service` and `username`
attributes, and the same default collection as the previous zbus store.
Existing service names, account hashes, and cleanup journals are unchanged.
Initialization remains lazy and failures are reported, without an unencrypted
or memory-only fallback.

The original registry archives were verified against the pre-backport
`Cargo.lock` SHA-256 checksums before extraction. Each package retains its
upstream license, copyright notices, and `.cargo_vcs_info.json`; these identify
the original source, not the additional Denote changes.

| Package | Original archive SHA-256 |
| --- | --- |
| `glib` 0.18.5 | `233daaf6e83ae6a12a52055f568f9d7cf4671dabb78ff9560ab6da230ce00ee5` |
| `glib-macros` 0.18.5 | `0bb0228f477c0900c880fd78c8759b95c7636dbd7842707f49e132378aa2acdc` |
| `gtk3-macros` 0.18.2 | `52ff3c5b21f14f0736fed6dcfc0bfb4225ebf5725f3c0209edeec181e4d73e9d` |
| `tauri-plugin-notification` 2.4.0 | `ad2fd40946aef810c4be9fd33a2d1b9b397cb79042b2d21c81a0a8f204354fd1` |
| `tauri-plugin-opener` 2.5.5 | `60d60366174b745b4ef5824b8bbc1c457fd08f0ce101ff643c0a49181a9f4e91` |
| `tauri-plugin-single-instance` 2.4.5 | `db817fe9295e19b7d8357e900af31edb93703dd9fb6de524b007b47b6afc63b0` |
| `urlpattern` 0.3.0 | `70acd30e3aa1450bc2eece896ce2ad0d178e9c079493819301573dae3c37ba6d` |

Raw `cargo audit --file src-tauri/Cargo.lock` skips local path packages.
The source-aware audit script verifies that the resolver uses exactly these
seven local names, versions, and manifest paths, with only Denote selected by
default. It rejects unreviewed non-registry dependency sources, audits the
actual registry graph, then audits a standard-input projection containing the
backports' original registry identities and archive checksums. It never edits
`Cargo.lock`. This prevents vendoring from silently hiding an advisory.
Both passes fetch the advisory database and crates.io registry metadata. The
published-baseline pass must not use `--no-fetch`: in `cargo-audit` 0.22.2 that
also prevents downloading missing index records for the seven local packages.
Yanked versions and unmaintained crates fail either pass.

`cargo-audit` 0.22.2 can print failed index downloads or missing crate/version
lookups but still exit zero. The wrapper preserves its diagnostics and also
fails on error or non-summary warning output, process-launch failures,
termination, or timeout. The ordinary allowed-advisory summary remains visible;
the GLib warning below is not ignored. A cold Cargo index must fetch the
published metadata successfully rather than relying on an already warm cache.
Synthetic success/failure coverage runs with
`npx vitest run scripts/audit-rust-dependencies.test.mjs`, including zero-exit
registry errors, unavailable metadata, yanked-version rejection, and the retained
GLib advisory.

The 2026-11-10 advisory refresh reported
[RUSTSEC-2026-0474](https://rustsec.org/advisories/RUSTSEC-2026-0474),
[RUSTSEC-2026-0476](https://rustsec.org/advisories/RUSTSEC-2026-0476), and
[RUSTSEC-2026-0477](https://rustsec.org/advisories/RUSTSEC-2026-0477)
against the locked OpenSSL 0.10.78 binding. The lockfile now uses
[OpenSSL 0.10.82](https://github.com/rust-openssl/rust-openssl/blob/openssl-v0.10.82/openssl/CHANGELOG.md)
and its required `openssl-sys` 0.9.118. This compatible patch retains the
upstream UTF-8 validation and key-wrap buffer fixes without changing the Tauri
runtime family, application version, or local backports. Both audit passes
must remain clean apart from the explicitly retained GLib baseline below.

The published-baseline scan still reports
[RUSTSEC-2024-0429](https://rustsec.org/advisories/RUSTSEC-2024-0429) because
its version-based rule marks GLib 0.18.5 affected even with the source fix.
This warning remains visible: it is not ignored, renamed, or hidden with a
fabricated version. A successful audit exit alone is not proof that this bug
is fixed. The release-mode regression tests must pass. The audit includes all
platforms in the lockfile, so macOS and Windows also report this Linux dependency.
CI rejects any unmaintained-crate or yanked-version warning in every scan,
apart from the guarded lockfile-only `chrono` exception above.

Run the backport checks with:

```bash
node scripts/test-gtk-backports.mjs
cargo test --manifest-path src-tauri/vendor/Cargo.toml --target-dir src-tauri/target --locked --package urlpattern
DENOTE_TEST_DBUS=1 dbus-run-session -- cargo test --manifest-path src-tauri/vendor/Cargo.toml \
  --target-dir src-tauri/target --locked \
  --package tauri-plugin-opener --package tauri-plugin-single-instance \
  --package tauri-plugin-notification --lib linux_backport
```

The GTK checks require native GLib development libraries. D-Bus tests require
Linux and `dbus-run-session`; they use synthetic services on a private bus, never
a user's desktop bus or real credentials. These checks run in Linux CI and
release validation alongside the ordinary all-platform desktop tests and
Windows renderer smoke. Historical tags without backports retain their
original release checks.

The complete GLib library unit suite runs unfiltered in debug mode. The separate
optimized gate retains all iterator safety tests and the `IntoStrV` fixture.
That fixture checks the null terminator through the underlying allocation
pointer, not
`slice.get_unchecked(slice.len())`: the callback's Rust slice intentionally
excludes the allocated terminator. This follows the
[upstream GLib 0.22.10 fixture](https://github.com/gtk-rs/gtk-rs-core/blob/0.22.10/glib/src/collections/strv.rs)
without changing production code or the pinned 0.18.5 identity. Coverage includes
empty, short, and stack/heap-boundary inputs for slices, vectors, owned `StrV`,
`String`, and `GString`, plus the fixed-array adapter. The owned-string cases
exercise their actual vectors rather than accidentally reusing the string-slice
array. Length, null termination, and every returned string remain asserted.

The local GLib source explicitly spells its previously elided return lifetimes
and removes unnecessary trait-object type parentheses without changing borrowing
semantics or upstream package identity. CI and release validation compile that
library with `unused_parens` and `mismatched_lifetime_syntaxes` denied.
`scripts/test-gtk-backports.mjs` also denies compiler warnings across the GLib
and macro suites and checks the original GTK3 macro library. Numeric fixtures
use `MAX`; extension-trait getters put `must_use` on trait declarations, not
trait implementations; the subclass fixture exercises its extension method;
and unused GTK3 parser fields are removed without changing error spans.

The driver copies the exact two GLib source packages into an excluded temporary
workspace under `src-tauri/target/`, with only their two required patches.
It seeds that workspace from the authoritative lockfile, resolves offline, and
rejects any local identity or registry dependency version absent from the
reviewed application graph before running tests with the derived lock frozen.
Nested `trybuild` projects therefore do not inherit unrelated GTK3, Tauri, or
URLPattern patches. Production keeps all seven patches and its original
resolver; no Cargo or compiler diagnostics are filtered. Generated source
copies are cleaned up, while a dedicated GTK target cache remains reusable.
Source copies stay outside that cache so `trybuild` retains the original
relative diagnostic paths and unchanged golden files.
These checks preserve the full debug suite, macro fixtures, subclass
compile-fail/pass fixtures, and optimized iterator/string-vector regressions.
The full library suite also keeps ownership of the synthetic main context
while its cross-thread `spawn_from_within` fixture runs, retains the caller's
context reference, and joins the worker before teardown. It asserts that a
non-`Send` future executes on the context-owning thread. This prevents a
detached worker from creating or dropping thread-local futures on the wrong
thread; no production executor code changes. The
[GLib 0.22.10 fixture](https://github.com/gtk-rs/gtk-rs-core/blob/0.22.10/glib/src/main_context_futures.rs#L789-L808)
likewise joins its worker and exercises a non-`Send` value.
Keep backports limited to the documented fixes, retain upstream attribution,
and remove them only when compatible upstream releases replace the patched
sources. Do not replace source fixes with advisory suppression.

### Vendored-library availability check

**TODO/FIXME: every agent must re-check upstream fixes at the start of every
Denote development session, before editing files, including non-Rust tasks.**
Inspect the current vendor inventory rather than assuming it still contains
only the packages above. Check official crate releases, upstream release
notes and issue/PR trackers, and RustSec for each package. Record the date,
versions examined, exact evidence links, and whether a compatible upstream
release can replace the local source. Report a compatible fix explicitly.

Last vendored-library check: **2026-12-08**.
Rechecked all seven vendor directories and `[patch.crates-io]` entries before
fixing rendering, search, link, and Kanban problems. The official sparse-registry
records still list GLib and GLib macros 0.22.11, GTK3 macros 0.19.0, URLPattern
0.6.0, notification 2.8.1, opener 2.7.3, single-instance 2.5.5, Tauri 2.13.0,
`tauri-utils` 2.11.0, Wry 0.58.2, Tao 0.38.0, and notify-rust 4.19.0. The stable
plugins still require Tauri `^2.12` and zbus 5. The
[single-instance](https://github.com/tauri-apps/plugins-workspace/pull/3759),
[notification](https://github.com/tauri-apps/plugins-workspace/pull/3792), and
[opener](https://github.com/tauri-apps/plugins-workspace/pull/3725) migrations
and the [shared issue](https://github.com/tauri-apps/plugins-workspace/issues/3716)
remain open. The
[RustSec snapshot](https://github.com/RustSec/advisory-db/tree/c12b32d91533e8987f841fbe08cb8b77da0058fb/crates)
still lists RUSTSEC-2024-0429 for GLib and RUSTSEC-2024-0419 for GTK3 macros. No
compatible upstream fix replaces any backport.

Earlier vendored-library check: **2026-11-29** (afternoon).
Rechecked all seven vendor directories and `[patch.crates-io]` entries before
repairing the Dependabot frontend bundle budget. The official sparse-registry
records list the same local/current stable pairs as the morning check, and
Tauri 2.11.6 / 2.13.0, `tauri-utils` 2.9.3 / 2.11.0, Wry 0.55.1 / 0.58.2, Tao
0.35.3 / 0.38.0, and notify-rust 4.18.2 / 4.19.0 are unchanged. The stable
plugins still require Tauri `^2.12` and zbus 5; the
[single-instance](https://github.com/tauri-apps/plugins-workspace/pull/3759),
[notification](https://github.com/tauri-apps/plugins-workspace/pull/3792), and
[opener](https://github.com/tauri-apps/plugins-workspace/pull/3725) migrations
and the [shared issue](https://github.com/tauri-apps/plugins-workspace/issues/3716)
remain open. [Tauri 2.13.0](https://github.com/tauri-apps/tauri/releases/tag/tauri-v2.13.0)
is still the newest release. The
[RustSec snapshot](https://github.com/RustSec/advisory-db/tree/3eebb903ba6c43f60c57dc0e15fa61eef06231d1/crates)
is unchanged and still lists GLib's RUSTSEC-2024-0429. No compatible upstream
fix replaces any backport.

Earlier vendored-library check: **2026-11-29** (morning).
Rechecked all seven vendor directories and `[patch.crates-io]` entries. The
official sparse-registry stable versions remain GLib 0.18.5 / 0.22.11, GLib
macros 0.18.5 / 0.22.11, GTK3 macros 0.18.2 / 0.19.0, URLPattern 0.3.0 /
0.6.0, notification 2.4.0 / 2.8.1, opener 2.5.5 / 2.7.3, and single-instance
2.4.5 / 2.5.5. The newly published
[Tauri 2.13.0](https://github.com/tauri-apps/tauri/releases/tag/tauri-v2.13.0),
[Wry 0.58.2](https://github.com/tauri-apps/wry/releases/tag/wry-v0.58.2), and
[Tao 0.38.0](https://github.com/tauri-apps/tao/releases/tag/tao-v0.38.0)
family now uses GTK 0.19 / GLib 0.22; `tauri-utils` 2.11.0 requires URLPattern
`^0.6`. These are published replacement candidates for the GLib, GLib-macros,
GTK3-macros, and URLPattern backports only as a coordinated runtime migration.
The current pinned Tauri 2.11 graph still uses GTK 0.18 and `tauri-utils` 2.9.3,
which requires URLPattern `^0.3`; no backport was removed. The candidate family
has not passed Denote's packaged Windows renderer and shutdown smoke gate.

The current stable Tauri plugins remain incompatible with the pinned graph:
notification 2.8.1, opener 2.7.3, and single-instance 2.5.5 require Tauri
`^2.12` and still use zbus 5. Their
[single-instance migration](https://github.com/tauri-apps/plugins-workspace/pull/3759),
[notification migration](https://github.com/tauri-apps/plugins-workspace/pull/3792),
[opener migration](https://github.com/tauri-apps/plugins-workspace/pull/3725),
and [shared migration issue](https://github.com/tauri-apps/plugins-workspace/issues/3716)
remain open and unreleased. Compatible
[notify-rust 4.19.0](https://github.com/hoodie/notify-rust/releases/tag/v4.19.0)
remains a candidate for the notification backend, subject to source-aware,
optimized regression, and all-platform validation.

The [current RustSec snapshot](https://github.com/RustSec/advisory-db/tree/3eebb903ba6c43f60c57dc0e15fa61eef06231d1/crates)
still reports GLib's RUSTSEC-2024-0429 for the pinned 0.18.5 (the advisory
affects 0.15 through versions before 0.20); GTK3 macros' RUSTSEC-2024-0419 is
withdrawn. The current advisory database also retains
RUSTSEC-2024-0370 for `proc-macro-error`, RUSTSEC-2026-0370 for `zvariant`,
RUSTSEC-2026-0371 for `zbus_names`, and RUSTSEC-2026-0372 for
`zvariant_derive`. No replacement was adopted without the required
source-aware audit, optimized regression tests, and all-platform checks.

Earlier vendored-library check: **2026-11-21** (evening).
Rechecked all seven vendor directories and `[patch.crates-io]` entries before
documenting the plugin and SDK workflow across repositories. The official
sparse-registry records still list GLib 0.18.5 / 0.22.11, GLib macros
0.18.5 / 0.22.11, GTK3 macros 0.18.2 / 0.19.0, URLPattern 0.3.0 / 0.6.0,
notification 2.4.0 / 2.8.1, opener 2.5.5 / 2.7.3, single-instance
2.4.5 / 2.5.5, and notify-rust 4.18.2 / 4.19.0 as the local/current stable
pairs; the plugins' 3.0.0 alpha releases are not stable candidates. The
[single-instance migration](https://github.com/tauri-apps/plugins-workspace/pull/3759),
[notification zbus 6 update](https://github.com/tauri-apps/plugins-workspace/pull/3792),
and [migration issue](https://github.com/tauri-apps/plugins-workspace/issues/3716)
remain open and unreleased. No opener zbus 6 migration exists; the open
[opener change](https://github.com/tauri-apps/plugins-workspace/pull/3725)
keeps zbus 5.9. The plugins' `v2` branch still requires Tauri 2.12,
`tauri-utils` 2.10, and zbus 5.9. The
[0.18 branch](https://github.com/gtk-rs/gtk-rs-core/commits/0.18) is still at
its 2023-12-30 head, and every `tauri-utils` 2.9 release still requires
URLPattern `^0.3`. Tauri 2.12.7, Wry 0.57.3, and Tao 0.37.3 still require GTK
0.18; the [Tao GTK 0.19 migration](https://github.com/tauri-apps/tao/pull/1332)
is merged but unreleased, and the [Wry change](https://github.com/tauri-apps/wry/pull/1843)
and [Tauri change](https://github.com/tauri-apps/tauri/pull/16170) are open
drafts. The [RustSec snapshot](https://github.com/RustSec/advisory-db/tree/55e1c3dfbd834237a05bbbf7b50ba3b5be27b662/crates)
adds only an unrelated advisory; GLib's RUSTSEC-2024-0429 and GTK3 macros'
RUSTSEC-2024-0419 are unchanged. No compatible upstream fix replaces any
backport; notify-rust 4.19.0 remains the only compatible candidate.

Earlier vendored-library check: **2026-11-21**.
Rechecked all seven vendor directories and `[patch.crates-io]` entries before
migrating the plugins and the plugin SDK to the denote-io organization; the
vendor root also holds only the test-only workspace `Cargo.toml` and
`Cargo.lock`. The official sparse-registry records for every vendored crate and
notify-rust publish nothing since 2026-11-15, so GLib 0.18.5 / 0.22.11, GLib
macros 0.18.5 / 0.22.11, GTK3 macros 0.18.2 / 0.19.0, URLPattern 0.3.0 / 0.6.0,
notification 2.4.0 / 2.8.1, opener 2.5.5 / 2.7.3, single-instance
2.4.5 / 2.5.5, and notify-rust 4.18.2 / 4.19.0 remain the local/current stable
pairs; notify-rust 4.19.0 remains the only compatible candidate. The
[single-instance migration](https://github.com/tauri-apps/plugins-workspace/pull/3759),
[notification zbus 6 update](https://github.com/tauri-apps/plugins-workspace/pull/3792),
and [migration issue](https://github.com/tauri-apps/plugins-workspace/issues/3716)
remain open and unreleased; the single-instance request now reports that it
drops `unixexec:` session-bus support, the opener migration is not yet opened,
and the plugins' `v2` branch still requires Tauri 2.12. The
[0.18 branch](https://github.com/gtk-rs/gtk-rs-core/commits/0.18) is still at
its 2023-12-30 head, and Tauri utils 2.9.3 still requires URLPattern `^0.3`.
The [Tao GTK 0.19 migration](https://github.com/tauri-apps/tao/pull/1332)
merged after Tao 0.37.3 and is unreleased; Tao 0.37.3, Wry 0.57.3, and Tauri
2.12.7 still require GTK 0.18, and the matching
[Wry change](https://github.com/tauri-apps/wry/pull/1843) and
[Tauri change](https://github.com/tauri-apps/tauri/pull/16170) are open drafts.
The [RustSec snapshot](https://github.com/RustSec/advisory-db/tree/f291af9b1cc0d21dfcea1709d6b037963cef262b/crates)
is unchanged since the previous check. No compatible upstream fix replaces any
backport.

Earlier vendored-library check: **2026-11-20** (afternoon).
Rechecked all seven vendor directories and `[patch.crates-io]` entries before
consolidating the Dependabot npm and Cargo updates. The official sparse-registry
records for every vendored crate and notify-rust publish nothing after the
local/current stable pairs below; notify-rust 4.19.0 remains the only compatible
candidate. The [single-instance migration](https://github.com/tauri-apps/plugins-workspace/pull/3759),
[migration issue](https://github.com/tauri-apps/plugins-workspace/issues/3716),
and new [notification zbus 6 update](https://github.com/tauri-apps/plugins-workspace/pull/3792)
are open and unreleased; the plugins' `v2` branch still requires Tauri 2.12.
The [0.18 branch](https://github.com/gtk-rs/gtk-rs-core/commits/0.18) is still
at its 2023-12-30 head. The
[RustSec snapshot](https://github.com/RustSec/advisory-db/tree/f291af9b1cc0d21dfcea1709d6b037963cef262b/crates)
adds only unrelated advisories since the morning check. Tauri 2.12.7, Wry
0.57.3, and Tao 0.37.3 still require GTK 0.18; the
[Tao GTK 0.19 migration](https://github.com/tauri-apps/tao/pull/1332) is merged
but unreleased, and the matching Wry and Tauri changes are open drafts. No
compatible upstream fix replaces any backport.

Earlier vendored-library check: **2026-11-20** (morning).
Rechecked all seven vendor directories and `[patch.crates-io]` entries before
repairing Dependabot's Cargo workspace. The official sparse-registry records
for every vendored crate and notify-rust are unchanged since 2026-11-17, so
the reviewed local/current stable pairs below still apply. The
[GLib 0.22.11 release](https://github.com/gtk-rs/gtk-rs-core/releases/tag/0.22.11)
is still the newest, the
[0.18 branch](https://github.com/gtk-rs/gtk-rs-core/commits/0.18) is still at
its 2023-12-30 head, and the
[single-instance migration](https://github.com/tauri-apps/plugins-workspace/pull/3759)
and [migration issue](https://github.com/tauri-apps/plugins-workspace/issues/3716)
remain open. The
[RustSec snapshot](https://github.com/RustSec/advisory-db/tree/074ea9a7ed619f511b5b7374c7a97e98d1e98be4/crates)
adds no advisory for a vendored crate or its reviewed macro-error, Unicode, or
D-Bus dependencies. It marks the application's direct `chrono` dependency
unmaintained in
[RUSTSEC-2026-0543](https://rustsec.org/advisories/RUSTSEC-2026-0543), which
the same change removes. No compatible upstream fix replaces any backport; the
notify-rust 4.19.0 candidate below is unchanged.

Previous vendored-library check: **2026-11-17**.
Rechecked all seven vendor directories and `[patch.crates-io]` entries before
listing every catalog plugin on the public website. Fresh official
sparse-registry records confirm GLib 0.18.5 / 0.22.11, GLib macros
0.18.5 / 0.22.11, GTK3 macros 0.18.2 / 0.19.0, URLPattern 0.3.0 / 0.6.0,
notification 2.4.0 / 2.8.1, opener 2.5.5 / 2.7.3, single-instance
2.4.5 / 2.5.5, and notify-rust 4.18.2 / 4.19.0 as the reviewed local/current
stable pairs. No upstream release appeared since 2026-11-15: the newest remain
[GLib 0.22.11 and GLib macros 0.22.11](https://github.com/gtk-rs/gtk-rs-core/releases/tag/0.22.11),
which require the GLib 0.22 stack, and the
[0.18 branch](https://github.com/gtk-rs/gtk-rs-core/commits/0.18) is unchanged
since 2023-12-30. The
[single-instance migration](https://github.com/tauri-apps/plugins-workspace/pull/3759)
and [migration issue](https://github.com/tauri-apps/plugins-workspace/issues/3716)
remain open. The
[RustSec snapshot](https://github.com/RustSec/advisory-db/tree/02e2517f457a359fc6d3440ea4560c8ea188fee8/crates)
adds only an unrelated `actix-http` advisory since the previous check.
No new compatible upstream fix was found for any vendored library; the
notify-rust 4.19.0 candidate below is unchanged.
Official registry records, release notes, the
linked upstream backport and D-Bus migration requests, and that RustSec
snapshot confirm the constraints below; it adds no advisory for a vendored crate.
**A compatible notification-backend candidate
is now published:** notify-rust 4.19.0 replaces its default zbus 5 backend with
zbus 6, satisfies notification 2.4.0's `^4.11` requirement, and retains the
same Rust 1.89 minimum as 4.18.2. Removing the notification backport still
requires the source-aware audit, Linux delivery regressions, and all-platform
checks. The notification backport remains in place. The other six backports
have no compatible published replacement: newer GTK/GLib types do
not match GTK 0.18, Tauri utils 2.9.3 still requires URLPattern `^0.3`, and
newer opener/single-instance plugins require Tauri `^2.12` while retaining
zbus 5. The reviewed
source fixes, visible GLib advisory, and Windows-safe runtime pins remain
unchanged.
The plugin requirements were checked in the official sparse records for
[notification](https://index.crates.io/ta/ur/tauri-plugin-notification),
[opener](https://index.crates.io/ta/ur/tauri-plugin-opener), and
[single-instance](https://index.crates.io/ta/ur/tauri-plugin-single-instance).
Published versions and dependency requirements were read from the
[official sparse registry](https://index.crates.io/config.json), including the
[compatible GLib records](https://index.crates.io/gl/ib/glib),
[macro records](https://index.crates.io/gl/ib/glib-macros),
[GTK3 macro records](https://index.crates.io/gt/k3/gtk3-macros), and
[URLPattern records](https://index.crates.io/ur/lp/urlpattern). Earlier checks
found that the [crates.io API](https://crates.io/data-access) returned HTTP 403.
Release notes, linked upstream fixes and backport requests, and
the [official RustSec advisory sources](https://github.com/RustSec/advisory-db/tree/main/crates)
were checked directly. Compatible versions are unchanged; current stable
releases are listed below. RustSec has no direct entries
for GLib macros, URLPattern, or the three Tauri plugins, so their affected
macro-error, Unicode, and D-Bus dependencies were checked explicitly against
the advisories below. The three plugins also publish 3.0.0-alpha.3,
which requires Tauri 3, so it is not a compatible replacement. The combined
[zbus 6 plugin update](https://github.com/tauri-apps/plugins-workspace/pull/3722)
was closed without merging. The
[single-instance migration](https://github.com/tauri-apps/plugins-workspace/pull/3759)
remains open and unreleased. The earlier
[notify-rust update](https://github.com/hoodie/notify-rust/pull/294) was closed;
the [replacement migration](https://github.com/hoodie/notify-rust/pull/297)
merged on 2026-11-08 and shipped in
[notify-rust 4.19.0](https://github.com/hoodie/notify-rust/releases/tag/v4.19.0).
The latest `trybuild2` 1.3.0 additionally depends on
unmaintained `basic-toml`
([RUSTSEC-2026-0374](https://rustsec.org/advisories/RUSTSEC-2026-0374));
the local regression tooling uses maintained `trybuild` instead, with equivalent
positive and negative fixtures rather than a warning suppression.
GLib 0.22.10 also provides the worker-join/non-`Send` fixture pattern linked
above; the local test retains explicit context ownership and teardown ordering
without changing the pinned GLib runtime.

[GLib 0.18.5](https://crates.io/crates/glib/0.18.5) remains the last
published compatible GLib release; the
[0.18 backport request](https://github.com/gtk-rs/gtk-rs-core/pull/2009)
and [later request](https://github.com/gtk-rs/gtk-rs-core/pull/2022) were closed
without merging. The current
[GLib 0.22.11 release](https://github.com/gtk-rs/gtk-rs-core/releases/tag/0.22.11)
and [GLib macros 0.22.11](https://crates.io/crates/glib-macros/0.22.11) do not
provide replacements compatible with the GTK 0.18 dependency graph.
[GLib macros 0.18.5](https://crates.io/crates/glib-macros/0.18.5) and
[GTK3 macros 0.18.2](https://crates.io/crates/gtk3-macros/0.18.2) still require
the local macro-error replacement.
The [upstream macro-error removal](https://github.com/gtk-rs/gtk-rs-core/pull/1288)
was not backported to those compatible releases. GTK3's own
[maintenance advisory](https://rustsec.org/advisories/RUSTSEC-2024-0419)
was withdrawn on 2026-08-14; that does not fix their `proc-macro-error`
dependency or GLib's retained iterator advisory.
[GTK3 macros 0.19.0](https://github.com/gtk-rs/gtk3-rs/releases/tag/0.19.0)
belongs to the GTK 0.19 / GLib 0.22 stack, not the pinned runtime's GTK 0.18
types. URLPattern 0.4 through the current
[0.6.0 release](https://github.com/denoland/rust-urlpattern/releases/tag/0.6.0)
contain the
[upstream ICU replacement](https://github.com/denoland/rust-urlpattern/pull/67),
but the verified Tauri utils 2.9.3 graph requires
[URLPattern 0.3.0](https://crates.io/crates/urlpattern/0.3.0).
The direct
[GTK3-macros advisory](https://rustsec.org/advisories/RUSTSEC-2024-0419)
is withdrawn; the separate
[macro-error advisory](https://rustsec.org/advisories/RUSTSEC-2024-0370)
and [Unicode advisory](https://rustsec.org/advisories/RUSTSEC-2025-0100)
remain applicable to the original dependency graphs. Neither withdrawal nor
a newer incompatible release removes the need for these local replacements.

Published
[notification 2.8.1](https://crates.io/crates/tauri-plugin-notification/2.8.1),
[opener 2.7.3](https://crates.io/crates/tauri-plugin-opener/2.7.3), and
[single-instance 2.5.5](https://crates.io/crates/tauri-plugin-single-instance/2.5.5)
require Tauri 2.12. All three still require zbus 5 directly; notification
also uses notify-rust `^4.18`, which can now resolve the maintained 4.19.0 backend.
The notification replacement candidate above applies to the compatible 2.4.0
package, not an upgrade to 2.8.1. The
[notification release notes](https://github.com/tauri-apps/plugins-workspace/releases/tag/notification-v2.8.1),
[opener release notes](https://github.com/tauri-apps/plugins-workspace/releases/tag/opener-v2.7.3),
and [single-instance release notes](https://github.com/tauri-apps/plugins-workspace/releases/tag/single-instance-v2.5.5)
do not provide compatible releases removing the D-Bus backports. The notification
and opener patches published on 2026-11-10 fix Android permission completion and
HTML link targets respectively, not the pinned runtime's dependency constraints.
The [upstream migration issue](https://github.com/tauri-apps/plugins-workspace/issues/3716)
is open. [notify-rust 4.18.2](https://crates.io/crates/notify-rust/4.18.2),
retained in the lockfile, still defaults to zbus 5, whereas the newly published
[4.19.0 registry record](https://index.crates.io/no/ti/notify-rust) requires
zbus 6. The existing libdbus backend and maintained Secret Service store above
remain selected locally until that migration is validated. RustSec still marks
the latest standalone
[`zvariant` 5.15.1](https://crates.io/crates/zvariant/5.15.1),
[`zvariant_derive` 5.15.1](https://crates.io/crates/zvariant_derive/5.15.1), and
[`zbus_names` 4.3.5](https://crates.io/crates/zbus_names/4.3.5) unmaintained;
a patch-only bump does not resolve their advisories.

Keep the reviewed backports until a compatible replacement passes the
source-aware audit, optimized GTK regressions, and all-platform validation.
Any required runtime-family change must also follow the Windows pin procedure
below and pass the packaged Windows renderer/shutdown smoke gate. Do not
silently upgrade, remove source fixes, or suppress an advisory.

### Re-evaluate the Windows runtime pin

The exact npm, Cargo manifest, and Cargo lock versions are one coordinated
workaround. Denote 0.7.2 moved to the Tauri 2.12 family; packaged Windows builds
then opened as a uniform black page and kept `denote.exe` alive after the last
window closed. Restoring the complete 0.7.1 Tauri graph fixed both behaviors.
Changing only Wry, only `tauri-utils`, or only the top-level Tauri crate is not a
supported upgrade.

Last upstream check: **2026-11-29**.

The latest stable
[Tauri 2.13.0](https://github.com/tauri-apps/tauri/releases/tag/tauri-v2.13.0),
[Wry 0.58.2](https://github.com/tauri-apps/wry/releases/tag/wry-v0.58.2), and
[Tao 0.38.0](https://github.com/tauri-apps/tao/releases/tag/tao-v0.38.0)
release notes and manifests publish the GTK 0.19 migration, but no release
notes identify a fix for both Denote regressions: a blank Windows renderer and
a process that remains after the last window closes.
[Tauri issue #14846](https://github.com/tauri-apps/tauri/issues/14846) and
[issue #16232](https://github.com/tauri-apps/tauri/issues/16232) remain open
without evidence that both symptoms are fixed. The closed
[Wry issue #1871](https://github.com/tauri-apps/wry/issues/1871) concerns a
Linux WebKitGTK retention issue. Tao's Windows event-loop fixes in 0.38.0 do
not address the blank renderer and orphaned process together. The new family
also changes GTK and URLPattern requirements, so it remains only a candidate
until the complete graph passes Denote's package-equivalent Windows renderer
and shutdown smoke gate. The npm API 2.11.1, CLI 2.11.5, and complete Cargo
runtime family therefore stay at their verified versions.

- The Tauri 2.13.0 family uses GTK 0.19 / GLib 0.22 and
  `tauri-utils` 2.11.0 with URLPattern `^0.6`; the matching
  [Tauri manifest](https://github.com/tauri-apps/tauri/blob/tauri-v2.13.0/crates/tauri/Cargo.toml)
  and [utility manifest](https://github.com/tauri-apps/tauri/blob/tauri-v2.13.0/crates/tauri-utils/Cargo.toml)
  document that graph.
- [Tauri issues](https://github.com/tauri-apps/tauri/issues) had no identified
  Windows blank-webview fix matching this regression.
- [Wry 0.58.2](https://github.com/tauri-apps/wry/releases/tag/wry-v0.58.2)
  release notes cover Android, Linux, and Apple-platform changes, not a fix
  matching both Windows symptoms.
- [Tauri's GTK migration issue](https://github.com/tauri-apps/tauri/issues/16264#issuecomment-6131842560)
  and the merged
  [Tao](https://github.com/tauri-apps/tao/pull/1332),
  [Wry](https://github.com/tauri-apps/wry/pull/1843), and
  [Tauri](https://github.com/tauri-apps/tauri/pull/16170) GTK migrations
  establish the new GTK 0.19 graph, not a fix for Denote's Windows regressions.
- Earlier investigations of
  [Tauri issue #14846](https://github.com/tauri-apps/tauri/issues/14846),
  [Tauri issue #16232](https://github.com/tauri-apps/tauri/issues/16232), and
  [Wry issue #1871](https://github.com/tauri-apps/wry/issues/1871) found separate
  Windows blank-webview or Linux WebKitGTK problems, not a matching fix.

Any agent or contributor considering an upgrade must:

1. Check those official release notes and issue trackers first. Link the exact
   upstream release, issue, or pull request evaluated and update the last-check
   date above; do not assume that `latest` contains a fix.
2. Move the family together: `@tauri-apps/api`, `@tauri-apps/cli`, `tauri`,
   `tauri-build`, `tauri-codegen`, `tauri-macros`, `tauri-runtime`,
   `tauri-runtime-wry`, `tauri-utils`, Tao, Wry, and their WebView2 bindings.
   Use npm and Cargo to regenerate lockfiles; never hand-edit resolved versions.
3. Run the JavaScript and Rust audits, full build/check suite, and all-platform
   CI. The package-equivalent Windows renderer smoke is mandatory: it must show
   Denote's dark UI, reject blank or browser-error frames, close the last window,
   and observe `denote.exe` exit.
4. Remove or relax the exact pins only when the upstream evidence is cited and
   the Windows gate passes. If the candidate fails, restore the known-good graph
   exactly; never weaken, skip, or delete the smoke check to land an upgrade.

The 2026-10-24 migration analysis correctly found that maintained
[GTK 0.19.0](https://crates.io/crates/gtk/0.19.0) uses GLib 0.22 and cannot be
added beside a GTK 0.18 runtime because of incompatible transitive types and
native `links` dependencies. Tauri 2.13.0, Wry 0.58.2, and Tao 0.38.0 now
publish the coordinated GTK 0.19 family; use it only after the full runtime
upgrade and the Windows renderer/shutdown gate pass.

[Tauri 3.0.0-alpha.5](https://github.com/tauri-apps/tauri/releases/tag/tauri-v3.0.0-alpha.5)
requires Rust 1.95, matching version-three runtime/plugins, and native plugin
hooks that can run concurrently and require `Sync`. Its
[Wry runtime manifest](https://github.com/tauri-apps/tauri/blob/tauri-v3.0.0-alpha.5/crates/tauri-runtime-wry/Cargo.toml)
still uses
GTK 0.18 and WebKitGTK 2.0: moving to that alpha alone does not fix the findings.
The stable 2.13 family now provides GTK 0.19, so the alpha is not needed for
that migration. A stable runtime upgrade must still cover Linux menus, dialogs,
clipboard, deep links, single-instance behavior, updater shutdown, and
vault/plugin lifecycles across all platforms. Do not relabel crates or suppress
advisories to bypass this dependency boundary.

[zbus 6](https://github.com/z-galaxy/zbus/issues/2043) merges the deprecated
wire/name crates into `zbus::wire` and `zbus::names`. A direct dependency bump
cannot remove the older graph: the released Tauri opener and single-instance
plugins, notify-rust 4.18.2, secret-service, and zbus-secret-service-keyring-store
still require zbus 5. The coordinated
[Tauri plugin migration](https://github.com/tauri-apps/plugins-workspace/issues/3716)
and [single-instance update](https://github.com/tauri-apps/plugins-workspace/pull/3759)
remain open. The earlier
[combined dependency update](https://github.com/tauri-apps/plugins-workspace/pull/3722)
was closed without merging, as was
[notify-rust's earlier update](https://github.com/hoodie/notify-rust/pull/294).
[Its newer migration](https://github.com/hoodie/notify-rust/pull/297) merged and
shipped in 4.19.0; the compatible notification-backend candidate still needs
the validation documented above.
Until compatible published clients or separately reviewed source backports are
adopted together, keep those warnings visible and preserve the Windows-safe
runtime family.

## GitHub Actions validation

CI runs on pull requests, pushes to `main`, and manual dispatch. The
JavaScript and Rust security audits and macOS, Windows, and Linux validation
remain mandatory within each run. `npm audit --audit-level=high` covers
development dependencies such as Vite and jsdom's Undici as well as runtime
packages. Each platform job runs `npm run fetch:plugins` before `npm test`, then
`check:plugins`, so every catalog archive's size, digest, manifest, and guide is
verified on each run.

The security job caches the pinned `cargo-audit` installation and Cargo
downloads, not the advisory database or audit results. The cache key includes
the tool version and Rust toolchain. Locked installation and the audit still
run on every revision; an audit failure remains a failed check. This tool cache
is saved even when the subsequent audit fails.

Platform jobs restore compatible Cargo caches on every branch but save new
entries only from `main`. This avoids uploading large, PR-scoped caches that
other PRs cannot reuse. Dependency-changing PR reruns may rebuild dependencies
until their changes reach `main`; no tests or checks are skipped on cache hits
or misses.

Windows builds the frontend once through Tauri's `beforeBuildCommand` when
building the renderer smoke binary, before Rust tests consume the generated
assets. macOS and Linux retain their standalone frontend build step.

Windows CI additionally builds the embedded application without installers and
runs:

```powershell
pwsh -NoProfile -File scripts/windows-renderer-smoke.ps1 `
  -AppPath src-tauri/target/release/denote.exe `
  -EvidenceDirectory windows-renderer-smoke
```

The hosted runner launches this at medium integrity, isolates application and
WebView2 data, captures the client area, rejects a uniform blank frame or browser
error page, closes the last window, and requires `denote.exe` to exit. Failure
uploads the screenshot and measured frame evidence.

## Build a desktop bundle

```bash
npm run tauri build
```

### Preview a local plugin build on macOS

The production DMG downloads only the plugin versions published in its catalog.
To test an unpublished plugin build without publishing it or changing the
production downloader, build the separate development application here:

```bash
CI=true APPLE_SIGNING_IDENTITY=- NODE_ENV=development CARGO_BUILD_JOBS=2 \
  npm run tauri build -- --debug --config src-tauri/tauri.dev.conf.json --bundles app,dmg
```

In the plugin repository, such as `denote-io/denote-calendar`, run
`npm ci` and `npm run dev -- --once` to write `.plugin-dev/denote.calendar.tgz`.
Open the DMG in `src-tauri/target/debug/bundle/dmg/`. **Denote Development** uses
its own application identity, state, plugin storage, and keychain namespace.
Choose **Settings → Plugins → Load local plugin archive** and select that
archive.

Both development flags matter: `NODE_ENV=development` retains the frontend's
local-archive control, while `--debug` includes the native development-only
adapter. This bundle is a local preview, not a production release artifact.
The plugin archive remains separate from either DMG.

The explicit `-` identity signs the entire local app ad hoc, binds its
Info.plist/resources, applies the microphone entitlement, and enables the
hardened runtime. Signing the helper alone is insufficient: without a main-app
identity, the CLI can leave only the executable's linker signature, with no
resource seal or microphone entitlement. Verify the retained `.app` with
`codesign --verify --deep --strict`; the main app must have audio-input but
never disable-library-validation, while the helper has only the latter.
Ad-hoc signing is not notarization; use the configured Developer ID workflow
for public release.

To repackage already built matching-profile binaries without recompiling, stage
the helper for that same profile, then run:
`CI=true APPLE_SIGNING_IDENTITY=- npm run tauri -- bundle --debug --config src-tauri/tauri.dev.conf.json --bundles app dmg`.
Omit `--debug` and the development config for a release-profile local bundle.

Validate sensitive browser journeys against this mode too:
`NODE_ENV=development npm run build`, then
`npm exec --no -- playwright test benchmarks/sensitive.perf.ts`.
Development StrictMode replays effect setup/cleanup. An explicit first dictation
request must survive that harmless replay without duplicating microphone access;
actual cancellation, scope changes, and unmount still fence late results and
release resources.

### Provision signed application updates

Application updater signatures are independent from Apple Developer ID
signing/notarization and Windows Authenticode. The checked-in
`src-tauri/updater.json` enables signed stable updates only after a maintainer
has committed the durable Tauri updater public key and separately provisioned
its matching private key and password in GitHub Actions.

1. Generate the key outside the repository on a secured maintainer system:

   ```bash
   npm run tauri signer generate -- -w /secure/backup/denote-updater.key
   ```

2. Back up the private key and its password in durable maintainer-controlled
   storage. Losing the private key prevents existing installations from trusting
   later updates. Never put it in Git, project files, logs, or issue bodies.
3. Base64-encode the complete generated public-key file, including its
   `untrusted comment` line, into `src-tauri/updater.json`. Copy that same
   generated Base64 value into `src-tauri/tauri.release.conf.json` at
   `plugins.updater.pubkey`, set `enabled` to `true`, and review the resulting
   commit. Release validation rejects missing or mismatched copies before
   platform builds start.
4. Configure the repository Actions secrets
   `TAURI_SIGNING_PRIVATE_KEY` and `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` from the
   backed-up values. Prefer the GitHub repository settings UI or an interactive
   `gh secret set` invocation that does not place the password in shell history.
5. Run:

   ```bash
   node scripts/updater-release.mjs status
   npm test
   cargo test --manifest-path src-tauri/Cargo.toml updater::tests
   ```

When disabled, no updater artifacts or `latest.json` are published. macOS
release bundles still receive complete code signatures independently of
updater provisioning; other platforms retain their existing signing policy.
When enabled, release jobs fail before building if either signing secret is
missing, then use `src-tauri/tauri.release.conf.json` as the template for signed
updater artifacts. Never rotate or replace the key without a separately
designed in-application trust migration.
The workflow checks out its release helpers from `github.workflow_sha` and
derives `src-tauri/tauri.workflow.release.conf.json` from the tagged
`updater.json` plus release template. The generated file is ephemeral. This
keeps the updater key and application source tied to the immutable tag while a
reviewed workflow-only fix can retry that tag.

Release packaging passes Tauri's `--no-sign` option only on non-macOS platforms
when updater provisioning is disabled. macOS always signs the complete app.
Before building, `scripts/macos-bundle.mjs configure` checks the effective
base, macOS, and updater-release configurations and existing Apple environment.
It preserves a configured identity or complete certificate pair and otherwise
exports `APPLE_SIGNING_IDENTITY=-` through the Actions environment. Incomplete
certificate credentials fail rather than silently falling back. Any future
Developer ID credentials must be available to this step as well as the build;
do not override only the build with a certificate after selecting the fallback.
The helper comes from the reviewed workflow revision, not the immutable release
source. Tauri signs the final assembled main app, preserving the helper's
separate signature and entitlement, before packaging the DMG and updater
tarball. No post-packaging re-signing or updater-key change is needed.

The existing macOS installer smoke runs on both release architectures and
verifies `codesign --verify --deep --strict`, hardened runtime, exact main/helper
entitlements, and architecture in the mounted read-only DMG and extracted
updater archive. `scripts/macos-bundle.test.mjs` also packages synthetic ARM and
Intel executables through the real pinned Tauri CLI, verifies both container
formats, preserves the helper's bytes and tool metadata, and rejects resource
tampering and the wrong main-app entitlement. Run the focused checks with:

```bash
npm exec --no -- vitest run scripts/macos-bundle.test.mjs \
  scripts/release-workflow.test.mjs scripts/updater-release.test.mjs \
  scripts/release-checksums.test.mjs
```

These macOS packaging fixtures require macOS, Clang, and the installed Tauri
CLI; they never launch an app or use a real vault. Apple Developer ID
signing/notarization and Windows Authenticode remain unconfigured by default.
Ad-hoc signatures seal bundle contents but are not notarization or a Gatekeeper
trust guarantee. The jobs
still prepare and verify on-demand tool assets for each target, assert installed
packages contain metadata but no tool or plugin archive, generate checksums and
SPDX SBOMs, attest bundles and tool assets, and publish Git's corresponding
source archive and signature. Checksum generation
selects only the package formats uploaded for that platform. It keeps every
release-asset filename in the published `SHA256SUMS` file and deduplicates
attestation subjects by SHA-256 digest to satisfy GitHub's
one-subject-per-digest requirement. Build
jobs obtain the checksum helper from the workflow commit while compiling the
requested release tag, so workflow-only fixes can retry an existing immutable
tag. The provenance records the workflow revision and the separately resolved
release tag commit.

### Sign and notarize a macOS build

Unsigned or incompletely signed downloads can make Gatekeeper report that
`Denote.app` is damaged.
Public macOS distribution should use an Apple **Developer ID Application**
certificate and notarization rather than asking users to bypass quarantine.

1. Create a **Developer ID Application** certificate in Apple Developer
   Certificates, IDs & Profiles, install it in the login keychain, and confirm
   its exact identity:

   ```bash
   security find-identity -v -p codesigning
   ```

2. Export the identity for the build:

   ```bash
   export APPLE_SIGNING_IDENTITY="Developer ID Application: Name (TEAMID)"
   ```

3. Configure one notarization credential method. App Store Connect API keys are
   preferred:

   ```bash
   export APPLE_API_ISSUER="issuer-uuid"
   export APPLE_API_KEY="KEYID"
   export APPLE_API_KEY_PATH="/absolute/path/to/AuthKey_KEYID.p8"
   ```

   Apple ID notarization is also supported with `APPLE_ID`,
   `APPLE_PASSWORD` set to an app-specific password, and `APPLE_TEAM_ID`.
   Certificates, private keys, and passwords must remain outside the repository.

4. Build without `--no-sign`:

   ```bash
   CI=true npm run tauri build -- --bundles dmg
   ```

   Tauri signs the app and submits it for notarization when the signing identity
   and notarization variables are available. The current release workflow does
   not provision those credentials, so it falls back to complete ad-hoc
   signatures rather than producing unsigned or linker-only app bundles.

5. Verify the resulting app and disk image:

   ```bash
   codesign --verify --deep --strict --verbose=2 \
     "src-tauri/target/release/bundle/macos/Denote.app"
   spctl --assess --type execute --verbose=4 \
     "src-tauri/target/release/bundle/macos/Denote.app"
   dmg="$(find src-tauri/target/release/bundle/dmg -name '*.dmg' -print -quit)"
   xcrun stapler validate "$dmg"
   ```

For GitHub Actions, export the certificate as a password-protected `.p12`,
store its base64 contents as `APPLE_CERTIFICATE`, store its password as
`APPLE_CERTIFICATE_PASSWORD`, import it into a temporary keychain protected by
`KEYCHAIN_PASSWORD`, and set `APPLE_SIGNING_IDENTITY` to the imported identity
before the Tauri build. Store the App Store Connect values as encrypted secrets
too. Make the credentials available before **Configure macOS bundle signing**
and keep them available for the build and speech-helper preparation. An ad-hoc
local build can use `APPLE_SIGNING_IDENTITY="-"`. This is also the release
fallback, but it does not provide Developer ID trust or notarization.
Do not disable Gatekeeper or remove quarantine to make a signing check pass.

See the official
[Tauri macOS code-signing guide](https://v2.tauri.app/distribute/sign/macos/)
for certificate creation and credential setup.

### macOS deployment-target evidence

The signing repair does not change supported deployment targets. Neither app
configuration overrides Tauri's default `LSMinimumSystemVersion` of 10.13;
that plist alone is insufficient to describe every executable's requirement.
Read-only inspection of the checksum-verified
[v0.14.0 release](https://github.com/mbianchidev/denote/releases/tag/v0.14.0)
produced these Mach-O load-command minima:

| Executable | Intel | Apple Silicon |
| --- | --- | --- |
| `Denote.app/Contents/MacOS/denote` | 10.13 | 11.0 |
| Nested `denote-speech-worker` | 10.12 | 11.0 |
| On-demand Git 2.55.0 and `git-credential-osxkeychain` | 26.0 | 26.0 |
| On-demand GitHub CLI 2.99.0 | 12.0 | 12.0 |

Both app plists require 10.13, so the helper's Intel 10.12 load command does not
lower the base app's floor. ARM's actual 11.0 load command takes precedence over
the default 10.13 plist. Use `otool -l <executable>` to inspect
`LC_VERSION_MIN_MACOSX.version` or `LC_BUILD_VERSION.minos`, not the SDK version.
The inspected DMGs were `Denote_0.14.0_x64.dmg` and
`Denote_0.14.0_aarch64.dmg`; tool inputs were the four corresponding
`denote-tools-<target>-{git,gh}.tar.gz` assets. Their bytes matched the release's
architecture-specific `denote-macos-*-SHA256SUMS.txt` manifests and GitHub asset
digests.

Installers contain tool metadata, not tool archives or executables. The optional
Bundled Git mode therefore has a higher current requirement than the base app:
macOS 26 for those published tool assets. `scripts/bundled-tools.mjs` inherits
the build environment's deployment target instead of pinning one, so a newer
runner can raise this optional-tool requirement. These load commands establish
build floors, not an old-macOS runtime certification. Do not silently raise the
application's support contract or claim every optional feature works on 10.13
from the plist default. Lowering the tool floor needs a separate compatibility
change and new release assets, never replacement of published bytes.

## Extend core syntax highlighting

Built-in languages are declared in `src/lib/syntaxLanguages.ts`. Add or change a
language there rather than creating separate source-file and Markdown maps.
Every entry must define a stable ID, display name, preferred fence identifier,
search aliases, explicit extensions or filenames, and a bundled asynchronous
CodeMirror loader.

Add synthetic table-driven coverage in `src/lib/syntaxLanguages.test.ts`, plus
editor or combobox coverage when behavior changes. Force complete parsing with
`ensureSyntaxTree` before asserting tokens or tree length: `EditorState.create`
only spends a small initial parsing budget and may leave a partial tree.
Update the product, architecture, design, and canonical user guide language
lists together. New grammar dependencies must be direct dependencies,
lazy-loaded, included in
`package-lock.json`, and pass `npm audit`; Denote never downloads grammars at
runtime. Specialized plugin grammar support requires a separately approved typed
host contract and is not part of plugin API version 1.

The canonical Welcome-vault language samples live in `docs/user-guide/code/`.
Keep one tiny invented file for every distinct `CORE_SYNTAX_LANGUAGES`
descriptor, plus representative filename-only rules and the ambiguous `.pp`
case documented in `code/README.md`. `src/lib/welcomeSamples.test.ts` compares
the directory with the live registry. The canonical Mermaid, PDF, JSON, and
YAML files live in `docs/user-guide/examples/`; optional workflow samples live
in `docs/user-guide/plugins/`. The PDF must remain exactly
equal to the deterministic `createPdfFixture` output and contain no actions,
forms, annotations, attachments, or external links.

`src-tauri/src/default_vault.rs` also owns the non-destructive `examples-v1`
addition for older Welcome vaults. Tests must prove exact source inventory,
missing-file addition, existing-file preservation, one-time behavior, symlink
refusal, encrypted deferral, and ciphertext creation after unlock.
The separate `plugins-v1` addition owns only the original Kanban sample.
`plugins-v2` owns the fixed new inventory listed in
`PLUGIN_EXAMPLE_V2_PATHS`: the plugin index and each suitable user-facing
workflow. Do not broaden an applied version's inventory or remove its marker;
future additions need a new version so deleted earlier samples stay deleted.
Neither plugin migration broadens the older `examples-v1` prefix set.
Keep the plugin index, native seed inventory, and synthetic catalog-coverage
test aligned. The Reference SDK fixture is intentionally excluded.

Focused Welcome checks are:

```bash
npx vitest run src/lib/welcomeSamples.test.ts --maxWorkers=1
cargo test --manifest-path src-tauri/Cargo.toml --jobs 2 default_vault::tests -- --test-threads=2
```

Terraform/HCL uses the direct `codemirror-lang-hcl` dependency. Helm has no
maintained package, so its small core stream tokenizer stays in
`src/lib/syntaxLanguages.ts` and must retain synthetic coverage for YAML keys,
template actions, functions, variables, comments, and control blocks.

Source outline declaration heuristics live in `src/lib/sourceOutline.ts`.
Extending a language should add the smallest anchored declaration patterns,
synthetic line-number tests, and no unbounded backtracking. Keep extraction in
the document-analysis worker, preserve the 20 KB line and 1,000-symbol bounds,
cap the proportional code minimap at 500 strokes, and never force a complete
CodeMirror parse for outline generation.

## Prepare a release

Feature and dependency PRs retain the latest published application version.
Only the release command below advances the root npm, Cargo, and Tauri
application versions. Do not run `npm run release -- <next-version>` while
preparing a feature PR: that makes the later release command produce no version
changes. Adopting new plugin releases in the catalog does not require an
application-version bump.

From a clean `main` branch, run the release script with either an unprefixed
semantic version or the matching `v`-prefixed tag:

```bash
./scripts/release.sh 0.3.2
# Equivalent:
./scripts/release.sh v0.3.2
```

The script fetches `origin`, fast-forwards `main`, refuses local-only commits or
an existing release tag, checks updater provisioning, installs dependencies
without lifecycle scripts, and updates `package.json`, `package-lock.json`,
`src-tauri/Cargo.toml`, `src-tauri/Cargo.lock`, and
`src-tauri/tauri.conf.json`. It does not change `plugins/catalog.json`. It then
runs the complete release validation suite, including `npm run fetch:plugins`,
`npm test`, `npm run check:plugins`, and `npm run check:plugin-downloads`. Only
those release files may change. After validation, the script creates an
unsigned `Release v<version>` commit, pushes `main`, then creates and pushes the
matching annotated tag. Both messages are generated automatically as
`Release v<version>` without opening an editor, including when `tag.gpgSign`
enables tag signing. The commit stays unsigned; the tag retains the configured
signing policy.

Release candidates use `rc.N`, for example `./scripts/release.sh 1.0.0-rc.1`.
Windows MSI versions must be numeric, so the release script maps `X.Y.Z-rc.N`
and numeric `X.Y.Z-N` prereleases to the WiX version `X.Y.Z.N` in
`bundle.windows.wix.version` and removes that override for the final `X.Y.Z`.
It ignores build metadata and refuses other prerelease labels before writing
any file. Windows Installer ignores the fourth field when it compares versions,
and Tauri's MSI permits same-version upgrades, so the final release replaces
its candidates. The release workflow marks any version with a prerelease as a
GitHub prerelease, so `releases/latest` and the stable updater channel never
select it; only users who choose **Include beta releases** receive it in the
app. Debian and RPM version ordering places `X.Y.Z-rc.N` after `X.Y.Z`:
`dpkg -i` still installs the final release, but an in-app `rpm -U` update from
a candidate to the same final version is refused. Decide the RPM epoch or
document a manual `rpm -U --oldpackage` reinstall before publishing that final
release.

Tags must use semantic versions and point to a commit on `main`. The release
workflow validates the tag against every version source and builds every
platform before it creates a GitHub Release. Every release dependency install
uses `npm ci --ignore-scripts`.

Non-packaging Linux jobs use `ubuntu-latest`. The Linux release builder alone
stays on `ubuntu-22.04` to preserve the existing glibc/WebKitGTK baseline for
installers and on-demand Git. FUSE remains a packaging-only dependency.
[Tauri's AppImage guidance](https://v2.tauri.app/distribute/appimage/) explains
why a newer build system can raise the required glibc version. Both macOS
release targets already use `macos-latest` with explicit Rust target triples;
their architectures and minimum-OS settings remain unchanged. Use only
[supported runner labels](https://docs.github.com/en/actions/reference/runners/github-hosted-runners),
not invented floating Intel-macOS or ARM-Linux aliases.

The validation job runs `npm run fetch:plugins` before the tests, verifying every
catalog archive's size, SHA-256 digest, manifest, and guide at its plugin
repository release, then runs `check:plugins`. Denote releases do not rehost
plugin archives: the publish job uploads Linux AppImage, Debian, and RPM
packages, macOS Apple Silicon and Intel disk images, Windows MSI and NSIS
installers, and generated release notes. Installer smoke checks continue to
reject embedded plugin `.tgz` files.

If a release run fails, run the current **Release** workflow from `main` and
provide the existing tag. Incomplete draft releases are replaced automatically
after every platform bundle succeeds, including duplicates left by older failed
runs. Restore a deleted tag at its original release commit before retrying.

A plugin download failure in validation means a catalog URL no longer serves
the recorded bytes from its plugin repository release. Re-upload that release
asset with its exact recorded bytes, or adopt a different published version
with `update:plugin` on `main` and include it in a new release tag; never
replace bytes at an existing plugin version. A retry of the same tag uses the same source commit: a code or test fix
must land on `main` and be included in a new release tag. Do not move an
existing tag or publish an incomplete release.

To abandon a failed release, revert the tagged release commit, push the revert,
then remove the tag locally and remotely:

```bash
git revert --no-edit v0.1.1 && git push && git tag -d v0.1.1 && git push origin --delete v0.1.1
```

### Transfer to denote-io

The repository is moving from `mbianchidev/denote` to `denote-io/denote`.
GitHub redirects web, Git, API, and release-download URLs from the old path,
so releases and installed apps keep working across the move:

- The updater, website download buttons, and `scripts/updater-release.mjs`
  accept exactly `mbianchidev/denote` or `denote-io/denote` and reject any
  other owner. Apps released before this change accept only
  `mbianchidev/denote`.
- Keep `repository` in `release-assets.json` and the `src-tauri/updater.json`
  endpoint at `mbianchidev/denote` while apps older than the first release
  containing this change remain supported. `latest.json` asset URLs come from
  that repository. Plugin catalog URLs point at the plugins' own denote-io
  repositories and do not depend on this repository's owner.
- Never create a new repository named `mbianchidev/denote`. It would replace
  GitHub's redirects and break every installed app and link that uses the old
  path.
- GitHub Pages is not redirected. The website therefore moved to
  [denote-io/denote.synctune.it](https://github.com/denote-io/denote.synctune.it) at `https://denote.synctune.it`; this repository
  no longer publishes a Pages site. The website fetches its inputs with Git,
  trying `denote-io/denote` and then `mbianchidev/denote`, so it needs no
  change for the move.
