# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People who keep a personal or professional knowledge base in plain Markdown and
want a focused desktop editor without giving up direct ownership of their
files.

## Product Purpose

Denote is a local-first Markdown workspace for macOS, Windows, and Linux. It
opens a user-selected folder as a vault, supports rich editing in up to four
independent panes, and keeps navigation, search, metadata, and recovery close to
the writing flow.
Success means users can create, find, edit, connect, and recover notes without
moving their content into a proprietary format or hosted service.

## Positioning

Denote combines an Obsidian-like vault and file workflow with a Typora-like
focused Markdown editing experience. The selected folder remains the source
of truth while optional workspace metadata is stored locally in SQLite.

## Operating Context

Users work with existing or new folders containing arbitrary files. UTF-8
content opens as text, binary content opens as a reversible Base64
representation, and PDFs open in a local read-only document viewer. Notes may
mix any Unicode languages and emoji in the same document.
Users commonly switch among several notes, browse folders, search by content
or metadata, follow links, and recover earlier content after an unwanted edit.

## Capabilities and Constraints

- Tauri desktop application with React and TypeScript.
- macOS, Windows, and Linux support.
- A user-selected local folder is the active vault.
- The vault root and any existing subfolder can independently be marked or
  unmarked as an explicit project root, a multi-project workspace, or both
  through separate folder/root context actions or command-palette commands.
- Each safe, real direct child folder of a workspace is discovered as an
  implicit project. Nested content belongs to that child project, while files
  directly in the workspace container need a separate explicit project root.
  New direct child folders are discovered automatically.
- Explicit and implicit project roots may be nested. The closest available root
  of the focused file is active, so an explicit nested project wins over its
  workspace child ancestor. No focused project file means no active project.
- The active project appears in the status bar. Workspace child projects keep
  stable local identities through Denote rename/move and can be promoted to
  explicit projects. Unmarking a workspace removes only implicit-only children.
- Missing project and workspace folders remain as unavailable local metadata
  until removed through the command palette. Denote Trash clears affected
  project/workspace metadata; restoring a direct child under a still-marked
  workspace discovers it as a new implicit project.
- When an otherwise unmarked vault root safely contains a `.git` file or
  directory, Denote suggests—but never automatically applies—**Mark as
  project**. **No thanks** permanently dismisses the suggestion for that vault;
  manually marking the root as a project or workspace also dismisses it.
- Every installation includes an offline Denote Welcome vault with an editable
  feature tour and task-focused documentation; seeded files are never
  overwritten after creation.
- A vault can provide a root `.denote.md` welcome page or designate another
  Markdown file locally. The page opens when no saved tab session or explicit
  cross-vault file takes priority.
- The Welcome vault includes a one-time, non-destructive `test` folder covering
  Japanese, Russian, mixed scripts, emoji, punctuation, nested paths, links, and
  highlighted source files.
- Releases that add the canonical `examples`, `code`, or `plugins` collections
  add only missing paths once to older Welcome vaults. Existing matching files
  and user-added content are preserved. Each collection has its own versioned
  marker. Locked encrypted Welcome vaults defer additions until unlock, when new
  files are written as ciphertext.
- The Welcome `plugins` collection includes small synthetic examples for every
  user-facing catalog plugin; the developer-only Reference plugin is omitted.
  Opening samples never enables plugins or initializes Git. New example-set
  versions retain earlier markers and do not restore previously applied samples
  that the user deleted.
- Up to 50 recently opened vault folders are available from a quick switcher,
  while the native folder picker adds new vaults.
- Installed desktop builds handle `denote:///absolute/path/to/file` app links.
  Denote opens the most-specific known vault containing the file, or asks which
  containing folder to import as a vault before opening it.
- Previously opened vaults use a cached file tree for immediate switching, then
  refresh disk state and search content in the background. First-time vault
  registration may perform the slower complete scan.
- Denote watches the open vault and picks up files that another application
  creates, renames, moves, removes, or edits. **Refresh vault** in the sidebar
  and returning to Denote do the same on demand. Clean open files reload and
  clean background tabs whose paths disappeared close. The visible tab of a
  deleted note stays open, because it may hold the last copy.
- A draft is never replaced by a refresh. When its file changed outside Denote,
  the tab offers **Compare…**, **Save mine as copy**, **Use disk version**, and
  **Keep mine**, which first copies the version on disk. When the file is gone
  it offers **Recreate file** or **Discard…**. Other tabs, quitting, and vault
  switching keep working: the draft is stored outside the file and returns when
  the vault opens again.
- A missing or unreadable note inside a Git repository can be restored from the
  last local commit or, on request, from the remote's default branch. Denote
  shows the version first and writes only that file. It never pulls, resets, or
  switches branches.
- A stale file-tree row refreshes instead of exposing the operating
  system's missing-file error.
- Non-current user vaults can be removed from the recent list, with a separate
  explicit option to move the folder and all contents to system Trash.
- Every regular file up to 25 MB can be opened. PDFs are read-only; other files
  can be edited.
- Valid UTF-8 content edits as text. Invalid UTF-8 content edits as reversible
  Base64 so unchanged bytes round-trip exactly.
- PDF files open in ordinary tabs and any pane. The bundled local reader
  provides multi-page navigation, 25–400% zoom with an editable exact
  percentage, fit-to-width, fit-to-page, clockwise rotation, selectable text,
  copying, and in-document search when the document exposes a permitted text
  layer.
- Command-F / Control-F focuses PDF search while a PDF is active. Enter and
  Shift-Enter move forward and backward through matches. Command/Control `+`,
  `-`, and `0` zoom or reset the active PDF instead of changing editor text.
- PDF rendering is lazy and bounded to 5,000 pages, 16-megapixel page canvases,
  and four concurrently visible pane readers. Search is available for PDFs up
  to 500 pages; larger PDFs remain readable and report the search limit.
- Empty, unsupported-version, corrupted, password-protected, page-rendering,
  unavailable-text, and search failures stay scoped to the PDF tab and keep the
  rest of the workspace usable.
- Password-protected PDFs use a local retry/cancel prompt. Passwords are never
  stored, logged, transmitted, or reused after the active attempt.
- PDFs are never autosaved, replaced, added to revision history, or included in
  vault-wide replace. Opening, navigating, searching, zooming, rotating, and
  closing a PDF cannot change its bytes.
- PDF.js, its worker, CMaps, standard fonts, ICC data, and image-decoder
  WebAssembly are bundled with Denote. Runtime CDN and external network fallback
  are forbidden. PDF scripting, forms, annotations, signatures, embedded
  attachments, automatic links, and external link activation are disabled.
- Optional Code intelligence connects
  explicitly approved local language servers and debuggers for Rust, Go,
  Python, Java, C/C++, and JavaScript/TypeScript. It never installs tooling,
  starts nothing on enablement, preserves independent language/debug enablement,
  cancels stale document work, and uses core project roots or safe language
  marker detection. Native tools are unavailable in encrypted vaults.
- Optional Linter and Build and compiler run only explicitly configured,
  approved local commands. They share host process, streaming, cancellation,
  and versioned diagnostic contracts. Fixes require a source preview; builds
  require an explicit choice when content is unsaved. Nothing installs tools.
- Optional Ghostty terminal uses a bundled terminal engine and approved local
  shells on macOS and Linux. Windows reports its PTY limitation without
  launching a shell. Tabs keep their captured project roots, offer keyboard
  input, resize, search and reviewed links, and warn before closing running
  jobs. Vault switches, disable and shutdown terminate sessions.
- Starting with `--safe-mode` preserves core editing while pausing plugin
  workers, native capabilities, installation and updates. Approved settings and
  enablement remain intact. Explicit package/data/credential recovery stays
  available, and restarting without the flag restores verified plugin startup.
- Baseline source syntax highlighting uses one filename-driven core
  CodeMirror language registry. Its bundled baseline covers JavaScript, JSX,
  TypeScript, TSX, Java, JSP, Go, Rust, Python, C/C++, C#, Kotlin, Swift, Ruby,
  PHP, Dart, Lua, R, Scala, Elixir, JSON, XML, HTML, CSS, Markdown, shell, YAML,
  TOML, SQL, PowerShell, SCSS, LESS, Dockerfiles, Go module/workspace files,
  CMake, Makefiles, Gradle/Groovy, Protocol Buffers, properties/INI/CFG files,
  Visual Studio solutions, common XML project manifests, LaTeX, Jinja, Vue,
  Angular templates, Haskell, Clojure/ClojureScript, Erlang, OCaml, F#,
  Fortran, Julia, Perl, Pascal, VB.NET, Cobol, Puppet, Common Lisp,
  Terraform/HCL, Helm templates, and common SQL dialects.
- Images retain their visual preview and can switch to raw editing.
- Remote HTTP/HTTPS images are blocked until **Load remote images** is explicitly
  enabled in Settings. Local images remain available. Revocation applies to
  active views and persists across restart without changing note source.
- Rich Markdown editing is the default in every pane.
- Opening, focusing, and switching Rich/Source views do not edit or autosave
  a note. Original trailing spaces, tabs, and blank lines stay in its source.
  Explicit Source whitespace edits remain authoritative after returning to Rich.
  Rich serialization does not add directive escapes to `mailto:` destinations
  or unnecessary escapes to ordinary URI query separators; required Markdown
  escapes and literal backslashes in code remain intact.
  Rich edits also retain untouched per-line spaces, tabs, hard-break spelling,
  and line endings. A literal `=` stays unescaped unless it would form a real
  heading underline or highlight delimiter; typed trailing spaces after
  punctuation remain literal spaces, not character references.
  Existing italic and bold delimiter choices (`_` / `*`, `__` / `**`) and
  unordered-list markers (`-`, `+`, `*`) remain intact. Newly continued list
  items inherit the surrounding marker rather than normalizing the list.
- Full, collapsed, and shortcut Markdown reference links render and remain
  editable in Rich mode. Definitions stay invisible and retain their exact
  source formatting and ordering.
- `.md` files treat ordinary angle-bracket comparisons and placeholders as
  Markdown text rather than MDX JSX. `.mdx` and `.jsx` remain non-executing,
  JSX-highlighted source files.
- Canonical `<!-- toc -->` / `<!-- /toc -->` blocks containing link-only
  Markdown lists render as tables of contents in Rich mode while
  retaining their generator markers through Rich and Source edits. Other
  comments are hidden in Rich mode and kept in the source.
- Rich mode shows the Markdown and HTML that GitHub renders: text tags, aligned
  blocks, tables, pictures, sized images, named anchors, description lists,
  formatted summaries, footnotes, alerts, autolinks, and reference images.
  Opening a note or editing another part never rewrites them.
- Tags, attributes, and URL schemes are allowlisted. Scripts, event handlers,
  `style`, `iframe`, and forms never run or render. Remote images in HTML follow
  the same opt-in setting as Markdown images.
- Syntax that Rich mode does not support appears as source for that part only.
  A note opens in Source as a whole only when Rich mode cannot read it.
- With an enabled plugin that draws the language `math`, Rich mode shows
  `$x$`, `` $`x`$ ``, `$$x$$`, and `math` code blocks as formulas, by GitHub's
  rules for dollar signs. Without one, they stay readable source. Prices such as
  `$5 and $10` are never math. Opening a note never rewrites a formula.
- Titles in lists are the first heading without Markdown or HTML markers, by the
  same rule as the table of contents.
- A note with unsupported syntax offers **Sanitize**. It runs only on
  request, removes stray escapes, character references, unpaired
  emphasis markers, and unsupported text-level HTML outside code
  and frontmatter, and saves only when Rich mode imports the result. Otherwise
  the result stays unsaved until the user keeps, edits, or resets it. Syntax
  whose removal would lose content is left in place.
- Markdown thematic breaks render as consistent full-width document separators.
- In Rich mode, typing a third dash after `--` converts that paragraph to a
  thematic break and leaves the caret in a new paragraph.
- In Rich mode, typing `- [ ] ` or `- [x] ` creates an unchecked or checked
  task-list item immediately instead of escaping the brackets as ordinary
  bullet text. This standard Markdown behavior does not depend on an optional
  plugin.
- Rich edits keep safe literal punctuation such as isolated `~`, `&`, and
  comparison-operator sequences without adding backslashes or numeric character
  references. Safe single boundary spaces typed around an ampersand remain
  ordinary spaces; code and meaningful Markdown whitespace stay protected.
  Escaping remains where removing it would change Markdown
  meaning, such as a real line-leading blockquote.
- Command-Shift-V on macOS and Control-Shift-V on Windows and Linux paste
  clipboard text without carrying rich formatting into the note. The Rich
  editor context menu exposes the same **Paste without formatting** action.
- Long rich-text and source documents scroll inside the editor without moving
  the caret to reveal later content.
- A tag-only final line renders its hashtags as colored pills in rich mode.
  Each normalized tag has one stable default or user-selected color within its
  vault.
- Each vault keeps one rich-text or source-mode choice across all Markdown files
  and restores it after app restarts unless file safety or display guides require
  source mode.
- File navigation replaces the active tab by default. Explicit blank tabs come
  from Command-T / Control-T or the tab-row plus button and can be reordered by
  pointer or keyboard.
- Tabs can be organized into named collapsible groups. Their context menu can
  close all, other, left, or right tabs, and move tabs between groups or panes.
- Each tab maintains an independent back/forward file-navigation history. New
  navigation after going back truncates that tab's forward branch.
- The editor supports one to four independently focusable and resizable panes.
  Two-pane layouts can be horizontal or vertical; three panes support equal and
  mirrored asymmetric layouts; four panes support grid, horizontal, and
  vertical layouts.
- Dragging a tab over a pane exposes center and edge docking targets. Center or
  empty tab-strip drops move the tab into that pane; edge drops create or
  rearrange the valid pane layout without requiring a separate layout control.
- Tabs retain unsaved edits when moved between panes or when a pane is closed
  into a neighboring pane. Search, commands, links, history, and file actions
  follow the focused pane.
- Each vault restores its pane layout and sizes plus its last real file tabs,
  pane assignments, order, group membership, group names, collapse state,
  focused pane, and active files by default. This setting is optional per vault;
  temporary blank tabs are never persisted.
- Autosave is available and keeps the previous 10 changed revisions by
  default.
- SQLite stores local workspace metadata, including open, edit, and save
  counters, bookmarks, recent activity, ordering, tag color overrides, trash
  records, revision history, stable project/workspace identities and paths, and
  Git-suggestion dismissal. These records never alter vault or project files.
- Denote rename and move operations preserve explicit and implicit project
  identities while updating their paths. Moving a marked folder or its ancestor
  to Denote Trash removes affected project/workspace metadata.
- ZBSearch provides local full-text search with a separate location glob and
  visual filters for tags, filename, path, content, file type, bookmarks, and
  recency.
- Vault indexing reads and retokenizes only changed files after ordinary saves
  or known mutations. Initial loading uses bounded native batches, while search
  building and querying run off the UI thread. Unchanged note metadata is reused
  by calendar, graph, and task-list views; stale vault work is cancelled and
  concurrent deletions cannot be resurrected by an older scan.
- Command-F / Control-F opens a compact find bar in the active editor, filled with
  the selected text. Command-Shift-F / Control-Shift-F opens vault search with
  `*` in the location field and keyboard focus in the search-text field. Every content
  occurrence has its own result and navigates to that exact term. `*` searches
  the vault and patterns such as `*.html` limit results by filename; platform
  replace shortcuts remain distinct.
- Command-P / Control-P opens a unified command palette containing contextual
  application actions and their assigned shortcuts. Typing a filename directly
  retains filename-only search across all known available vaults and switches
  vaults before opening a selected result.
- On macOS, native application menus expose the matching file, search, view,
  pane, and editor actions. Settings opens with Command-comma.
- Find and replace works in the current file, across the vault, or in files whose
  path matches a regular expression. Replacing needs no preview, but a selectable
  one is available. Each replacement can be undone until the bar closes, and
  never over a file that changed since.
- The active file's validated absolute path can be copied to the system
  clipboard from the editor toolbar. Windows paths use their ordinary drive or
  UNC form and never expose the internal `\\?\` canonicalization prefix.
- A per-file read mode disables editing without changing the file or its
  rich/source presentation.
- The active in-memory content or a native attachment-ready file can also be
  copied. Encrypted vault attachments use a temporary plaintext cache file.
- Command-N / Control-N and the file-tree context menu create files or folders
  relative to the current target.
- The vault sidebar width is pointer- and keyboard-resizable and persists across
  launches.
- Files and folders can be pinned above their siblings and manually ordered
  within the pinned or unpinned section of each parent folder.
- Files and folders can move between folders by pointer drag or the
  keyboard-accessible context action. Dropping onto a file or its row area uses
  that file's containing folder; root files and empty root space target the
  vault root. Rename and trash are also available from the file-tree context
  menu.
- Several visible tree entries can be selected by range or one at a time, by
  pointer or keyboard, then bookmarked, pinned, moved, or trashed together.
  Deletion and link updates each ask once per batch. One entry's failure does
  not stop the others; it is reported and the entry stays selected.
- File context menus can duplicate, bookmark, copy the validated path, open
  version history, open in a new tab, and reveal the file in the operating
  system file manager. The focused file exposes the same menu from a three-dot
  control and closes it when focus changes to another file.
- One file-tree control expands every folder except `.git` and `node_modules`,
  which stay collapsed unless opened directly, or collapses the complete tree.
- A folder's context menu exposes **Find in folder** plus **Expand folder** or
  **Collapse folder** for that single subtree, with the same keyboard-operable
  menu behavior.
- Entries whose basename starts with `.`, including complete dot-folder
  subtrees, can be hidden from the file tree globally or for one vault. Folders
  marked as code projects or workspaces always show them. Visibility never
  changes vault data, project metadata, or open tabs.
- Search, vault-wide replace, cross-vault filename search, and plugin note
  indexes leave out dot entries. Search includes them only while **Filters →
  Include dotfiles and folders** is on, and never reads `.git`.
- Files matched by the closest code project's `.gitignore` rules remain visible
  and interactive in the file tree with an accessible, reduced-emphasis ignored
  state; ignore rules never remove files from Denote.
- Renaming or moving a file/folder offers to update relative inline links,
  images, and reference definitions in eligible Markdown files. Denote asks
  first by default; a setting can always or never update them; skipped or conflicting
  rewrites are surfaced.
- No-protocol links first resolve relative to the current file inside the vault.
  Existing vault paths and explicit `/`, `./`, `../`, or `#` targets stay
  internal. An unresolved host-like destination such as
  `github.com/mbianchidev` defaults to HTTPS and follows the ordinary external
  domain policy.
- File and same-file `#heading` fragments navigate to stable rendered heading
  anchors or the matching Markdown source line.
- HTTP(S) links normalize protocol case and require confirmation for unknown
  exact domains. Users can allow one domain or all domains and manage that list
  in Settings.
- The active file can open every unique HTTP(S) link in one queued action that
  pauses at each untrusted domain and resumes after approval.
- Email, telephone, file, and confirmed custom application protocols use the
  operating system handler; dangerous URI schemes remain blocked.
- Command-K / Control-K preserves selected rich text in the link dialog and
  inserts editable Markdown link syntax directly in source mode.
- Persistent editor settings include a 12–24 px font size shared by rich and
  source editors, two- or four-space Tab indentation, line numbers, spaces and
  tabs, exact line-ending style, and trailing whitespace without modifying
  content.
- Command/Control `+`, `-`, and `0` increase, decrease, and reset editor text
  size without changing the surrounding application chrome.
- Display guides visibly disable rich/source controls and explain that guides
  must be turned off before mode switching.
- Files inside an explicit or implicit project temporarily force line numbers.
  Project Markdown uses the byte-preserving source editor so opening a code
  project cannot normalize stored Markdown syntax. Leaving the project or
  removing its governing mark restores the saved line-number setting and vault
  Markdown preference immediately; these constraints never persist as editor
  preferences.
- Source editors use the full pane width when the focused file has project
  context or the vault root is marked as a workspace, while ordinary vault text
  keeps the narrower writing measure.
- The optional outline lists bounded, language-aware source symbols for project
  files. Selecting a symbol moves to its line; a miniature code map below the
  symbols reflects indentation and declaration structure, overlays the live
  viewport, and jumps to any proportional position.
- The Markdown or source outline width is pointer- and keyboard-resizable,
  persists locally, and remains bounded so the editor keeps usable space.
- Syntax highlighting remains available for recognized files in any vault.
  Marking a folder as a project additionally enables project status, forced line
  numbers, byte-preserving project Markdown, and code-tooling recommendations.
  Marking a folder as a workspace discovers each safe direct child as an
  implicit project; root-level files need the same folder marked as a project.
- Markdown parser failures expose line and column details, force a temporary
  source fallback without changing the vault preference, highlight the failing
  line, and provide keyboard-accessible error navigation. Errors remain scoped
  to their file and hide when another file is active; link failures fade
  automatically.
- Code blocks, syntax highlighting, gutters, and selections use complete dark
  and light palettes rather than a fixed editor theme.
- Rich fenced blocks use the same core registry and recognize language names,
  common aliases, and registered extensions. Unknown identifiers remain
  untouched and render as readable plain text.
- The active rich code block exposes a searchable, keyboard-operable language
  combobox with Automatic and Plain text choices. Filtering does not edit the
  fence; an explicit selection changes only its identifier through normal undo.
- Source-only UTF-8 tabs expose their detected language in the status bar and
  accept a transient per-tab override. Automatic returns to filename detection;
  Plain text disables highlighting. Overrides never rename, dirty, save, or
  persist with the file.
- JSP uses the bundled HTML grammar as a safe baseline, leaving Java scriptlets
  readable but uncolored.
- JSX and TSX provide React syntax; Angular component templates and Vue
  single-file components use their bundled grammars.
- `.pp` remains automatic plain text because both Pascal and Puppet claim it;
  users can select either language as a transient per-tab override.
- Core does not register diff highlighting. Git-owned diff presentation remains
  part of the optional Git plugin.
- Rich-mode fenced code blocks expose a copy action that reads the complete live
  code document rather than only visible lines.
- About Denote exposes the packaged semantic version and immutable Git commit
  hash, operating system, architecture, package type, and update channel from
  both the activity rail and command palette.
- Settings exposes one persistent Light, Dark, or System appearance preference.
  Light and Dark override the operating system. System follows
  `prefers-color-scheme` and reacts to later changes. Fresh and invalid state
  defaults to Dark, and the chosen theme is applied before first paint.
- About Denote and persistent error banners can open an editable GitHub bug
  draft through the existing external-domain approval flow. The draft includes
  build/platform metadata, a stable error code, and a bounded redacted
  diagnostic excerpt, never note contents, absolute or vault-relative paths,
  file and folder names from the open vault, credentials, tokens, or
  arbitrary logs.
- After startup vault restoration, Denote automatically checks the stable update
  channel once and downloads and verifies a newer release. Denote then prompts
  the user to choose **Restart to update**; only that action safely saves open
  work, installs the prepared release, and restarts. About Denote retains a
  user-initiated check for retries. Update downloads require Tauri updater
  signatures, official Denote GitHub Release URLs, a newer semantic version,
  and the exact current platform/package. Builds without a committed updater
  public key report that the channel is not configured and perform no updater
  network request. macOS removes quarantine metadata only from the exact
  verified replacement.
- Vault encryption is optional and encrypts file contents plus saved revision
  contents while leaving paths visible. It uses a password, ten one-time
  recovery codes, and resumable full-vault encryption and decryption.
- App lock is a separate optional core feature, disabled by default. A chosen
  app password, native Touch ID on supported Macs, Windows Hello on supported
  Windows desktops, or either enabled method unlocks it. Linux supports app
  passwords and explicitly reports native-device unlock as unavailable.
- An enabled app lock starts locked before vault restoration or plugin workers
  start. Manual locking saves pending work, stops plugin workers and native
  tools, seals an unlocked encrypted vault, clears its key, and withdraws all
  workspace views. App unlock never unlocks vault encryption.
- Inactivity locking is independently configurable from one to 240 minutes and
  disabled by default. Locking stops terminal jobs; manual locks confirm running
  terminals. Failed file or session saves cancel locking without losing edits.
- Password changes and app-lock removal require the current app password when
  one exists. Device-only settings changes require fresh native authentication.
  A forgotten app password cannot be recovered. App lock does not encrypt
  files, operational metadata, clipboard history, exports, or backups.
- A locked encrypted vault exposes no PDF content. Decrypted PDF bytes,
  renderer workers, page canvases, text layers, search state, and renderer
  caches are released when the tab closes, the vault locks or switches, a file
  is trashed, or Denote exits.
- Disabling vault encryption requires every encrypted file and revision to be
  decrypted successfully first.
- The core application stays minimal. It embeds only plugin catalog metadata;
  executable plugin archives are separate, checksum-pinned GitHub Release
  assets downloaded only after explicit installation.
- Each plugin's source, manifest, guide, tests, and releases live in its own
  `denote-io/denote-<name>` repository; Denote's repository keeps only the
  catalog and bundle metadata. An installed plugin shows the guide from its own
  package. Before installation, Denote shows the description and permissions and
  links to the guide at the pinned release tag. Plugin `.tgz` files are
  immutable release assets of those repositories and never enter commits, Tauri
  resources, or installers.
- Approved plugins may request the additive API version 1 `project-context`
  capability. It exposes only a stable opaque project ID, a vault-relative root,
  and context-change events, never an absolute path or editor implementation.
- Plugin command leases capture the current project identity. Existing bounded
  process execution validates that identity again and uses the current project
  root as its working directory. Standing language-server, debugger and terminal
  sessions use separate typed host surfaces, not unrestricted worker processes.
- **Settings → Plugins** shows a non-blocking **Code tooling** recommendation
  only when the focused file has an active explicit or implicit project. Git,
  Terminal, Language server, Linter, Compiler, and Code navigation roles show
  unavailable, disabled, or enabled status; Denote never downloads or enables
  them automatically, and core project behavior does not depend on plugins.
- Plugin catalog entries are collapsed by default to one keyboard-operable row
  showing only the plugin name and current status. Opening a row reveals its
  description, provenance, permissions, guide, settings, and lifecycle actions;
  entries with an error open automatically. Automatic update controls live in
  a compact update strip, while **Disable all plugins** stays in a separate
  recovery footer below the catalog.
  Disabled plugins show no update badge or update action, including in
  development builds. They remain stopped until the user chooses **Enable**.
- **Update all** appears only when enabled, previously approved plugins have
  available updates. One confirmation lists the affected plugins and re-accepts
  each latest complete permission payload. Each plugin then updates through its own
  transaction and runtime. The installed version remains active and stored
  until the replacement has downloaded, verified, activated, and committed;
  a failed or cancelled update restores that installed version. Unrelated,
  disabled, never-approved, current, or incompatible plugins are untouched.
- Disabling a plugin removes its installed package, cached archive, staging
  content, and removal backups. Catalog metadata remains available for a later
  reinstall; plugin settings and generated data follow their separate cleanup
  controls.
- The independently installable **Emoji picker** plugin is disabled by default.
  Its toolbar action, command-palette entry, and Command/Control-Shift-E open a
  local searchable Unicode picker in editable Markdown Rich and Source modes.
  Names, keywords, categories, and shortcodes find emoji, including standardized
  variants and skin tones. Recent and favorite choices stay in plugin settings
  outside notes. Conservative `:shortcode:` suggestions require an explicit
  selection, dismiss with Escape, and never appear in inline or fenced code.
  Locking a vault or disabling the plugin removes its editor UI; previously
  inserted Unicode remains ordinary portable text. No search, typing, note
  content, or preferences are sent to a network service.
- The independently installable **JSON and YAML viewer** plugin is disabled by
  default. After enablement, `.json`, `.yaml`, and `.yml` files can switch
  between Denote's exact Raw source editor and a host-rendered Structured tree.
  The tree labels keys, indexes, scalar types, aliases, and container types in
  text, keeps the root and first level visible initially, supports per-container
  disclosure plus bounded Collapse all and Expand all, virtualizes long visible
  trees, and keeps expansion state only in the open tab. Parsing runs locally in
  the isolated plugin worker with a YAML 1.2 core schema, no custom tags, merge
  keys, constructors, scripts, or network access, and fixed 4 MiB source,
  100-document, 50,000-node, 128-level, and 500-alias limits. Errors retain Raw
  access and report line/column details when available. Locking a vault stops
  the viewer worker; closing, disabling, crashing, updating, or removing the
  plugin releases its models and never changes file bytes.
- The independently installable **Calendar and daily notes** plugin is disabled
  by default. Its host-rendered month and agenda views show dated Markdown notes,
  existing-note counts, and explicit create/open actions. The daily-note folder
  and filename format are configurable; defaults are `Daily/YYYY-MM-DD.md`.
  Display dates follow the user's locale, while stored date-only Gregorian keys
  and filenames never shift with time-zone or daylight-saving changes. Optional
  top-level YAML `date: YYYY-MM-DD` metadata includes other notes without making
  metadata mandatory. Keyboard navigation, stale-request rejection, vault
  lock/switch teardown, bounded local parsing, and native no-overwrite creation
  preserve the ordinary Markdown workflow. Enablement and calendar navigation
  never create notes; disabling never deletes them.
- Calendar also offers separate **Created** and **Last updated** views of ordinary
  Markdown notes, using filesystem birth/modification times rather than opened
  dates or frontmatter dates. Both exclude explicit `type: daily` notes and
  legacy daily filenames. New daily notes include their type and date in
  frontmatter; existing notes are never annotated automatically. Unknown creation
  dates remain unmarked. Denote preserves observed creation times through atomic
  saves and revision restores, and encryption alone does not mark a note updated.
- The independently installable **Advanced task lists** plugin is disabled by
  default and requests only `task-list`. Its host-rendered activity-rail view
  incrementally indexes standard Markdown checkboxes from bounded local
  snapshots and filters them by open/completed state, hashtag, path fragment,
  and portable `due:YYYY-MM-DD` tokens. Each row shows its note, source line,
  and enclosing heading path; opening a row uses ordinary file navigation.
- Task toggles use native checkboxes and remain keyboard operable with visible
  focus and polite status. Identity combines the exact source line, heading
  path, duplicate occurrence, and duplicate count rather than trusting a stale
  line number. The worker can propose only one marker change, and the host
  independently verifies that every other byte is unchanged. Open notes update
  their current editor buffer; closed notes save with their current content
  hash, encoding, line endings, revision history, and vault-generation guards.
  Changed, missing, or ambiguous tasks report conflicts. Recurrence stays plain
  uninterpreted Markdown.
- The independent **Text highlighting and coloring**, **Note comments**, and
  **Markdown presentation slides** plugins are disabled by default. They use
  separately approved bounded authoring contracts, never executable host UI,
  general filesystem access, or encryption keys. Lock/switch stops their workers
  and withdraws source, selection, anchor, excerpt, slide, and playback state.
- Text styling supports explicit portable `=red=text=red=` highlights and
  `=blue:text=text=blue:text=` foreground colors from a five-name palette.
  Every offered pair meets 4.5:1 in both themes, foreground styles are underlined,
  and names/tooltips preserve non-color cues. Source remains literal.
  Explicit formatting preserves unrelated Markdown and rejects code, metadata,
  nesting, and ambiguous ranges. Highlight search filters saved notes and opens
  exact hash-bound excerpts without retokenizing unchanged search documents.
  It covers every indexed note up to 4 MiB.
- Comments create, edit, resolve/reopen, delete, and manually reattach whole-note
  or exact-range annotations without changing Markdown. Unique quotes re-anchor;
  duplicate counts and exact context disambiguate repeated text. Missing or
  ambiguous anchors stay visibly orphaned. All controls are keyboard operable.
  The host-owned `.denote/note-comments.json` is bounded, versioned,
  conflict-checked, atomic, and encrypted with vault content. It is retained
  after disablement and must be included in vault backups. Exact relative paths
  own comments; rename/move recovery is explicit through Other notes.
  A grey badge on the Note comments sidebar icon counts open comments for the
  active Markdown note, excludes resolved comments, and hides zero. Navigation
  and comment changes update it; viewing comments does not mark them read.
- Presentations split standalone `---` and `===` lines only in explicit
  presentation mode; ordinary notes retain thematic breaks and Setext headings.
  Opening YAML frontmatter and fenced code are not split. Source/preview,
  overview navigation and reorder, full-screen keyboard controls, positive-interval autoplay,
  loop/restart/stop, and written countdown remain host-owned. YAML core
  frontmatter validates closed defaults, preserves unknown fields, and reports
  malformed metadata without rewriting it. Rendering reuses safe note behavior.
  Absolute monotonic deadlines avoid timer drift; hidden/blurred/inactive,
  edited, closed, or withdrawn decks pause and release their resources.
- Optional **Speech, voice notes, and transcription** uses installed local
  voices, explicit microphone actions, visible recording state, accessible
  playback, ordinary WAV/Markdown attachments, and review-before-insertion
  transcripts. Separately approved pinned NVIDIA Nemotron 3.5 model/runtime
  downloads enable local CPU inference. Audio stays in memory or authorized
  vault files, never a transcription staging file or remote service.
  Its activity-rail sidebar works beside Rich and Source. The configurable,
  device-local shortcut defaults to Control-Space and starts
  and finishes local dictation; an exact current selection is preserved and a
  missing/stale position safely appends reviewed text instead.
- The optional **Encrypted credential store** encrypts every entry field in
  `.denote/credentials.dncred` behind an independent master password, including
  in an unencrypted vault. Argon2id and authenticated XChaCha20-Poly1305 protect
  it; unlock failure never resets data. Mask/reveal, native field copies,
  inactivity/focus/scope locks, encrypted backup/import, and separately
  reauthenticated/confirmed plaintext export remain host-owned.
  Its sidebar table provides service/username/secret copy, add/edit/delete,
  and one-time reviewed HTTP(S) service links without persisting their addresses.
  Accessible eye buttons reveal/hide secrets without cramped text controls.
- The optional **AI assistant** answers questions about the open note, a
  selection, chosen files, or the whole vault, with citations that open the
  source. It works offline with a local model, or with an API key or an existing
  Claude or ChatGPT subscription. A remote provider receives nothing until the
  user allows it for that vault. Suggested edits, new notes, and moves are shown
  as a diff and written only when accepted. It has no background or autonomous
  mode. Details are in [assistant.md](assistant.md).
- The optional **Text Sorter** collects short texts in one inbox note and sorts
  them by category and sub-category with BM25, not AI. Categories come from a list
  or from vault folders and notes. The host adds the separators and performs every
  write; a text moves to another note only after an explicit action.
- Sensitive workers register declarative tools only and never receive text,
  audio, entries, passwords, keys, or clipboard contents. Removing code preserves
  notes, decks, audio, accepted transcripts, comments, and encrypted credentials.
  OS memory dumps, clipboard history, screen capture, and compromised devices
  remain explicit limits, not claims of leak-proof protection.
- The independently installable **Time tracking** plugin is disabled by default
  and provides **Timer**, **Countdowns**, **Alarm**, and **Notes** modes. Clocks
  work without an open note: one standalone elapsed timer, up to 32 independent
  countdowns of at most seven days, and up to 32 one-off or daily alarms.
  The plugin receives a host continuous clock and only explicit active-note
  metadata for note sessions. One running or paused note timer exists across
  vaults. Sessions retain relative
  note paths, tags, project snapshots, start/end times, duration, and optional
  descriptions locally, outside vault encryption. Notes are never rewritten.
- Time tracking supports start, pause, resume, stop, daily/weekly summaries,
  note/project/tag grouping, CSV/JSON exports, and reasoned corrections with
  immutable before/after history. Weeks begin Monday in the current local time
  zone; segments split across summary boundaries and paused time is excluded.
- Timer duration includes sleep and application-closed time during the same
  system boot, without trusting wall-clock changes. After a system reboot,
  recovery pauses at the last saved checkpoint and requires review rather than
  fabricating elapsed time. Explicit disablement, disable-all, and data cleanup
  require confirmation and persist a stop cutoff even while the vault is locked.
  Re-enabling never counts time spent disabled.
- Countdown expiry and civil-time alarms remain visible until dismissed.
  Alarms retain their IANA time zone, allow five-minute snooze, reject nonexistent
  daylight-saving times, and select the earlier repeated local time. Daily
  alarms advance to the next valid future civil occurrence after dismissal.
  The host catches up after sleep, throttling, and restart; Denote must be
  running to issue alerts. No closed-application alarm daemon is installed.
- **Clocks** and **Notifications** are separate approvals. System delivery and
  sound depend on operating-system settings. Repeating in-app sound needs an
  explicit gesture, including after restart; **Stop sound** mutes only current
  occurrences without dismissing their alerts. Global banners retain dismiss,
  snooze, and sound controls while a vault is locked. Clock names and schedules,
  like session metadata, live outside vault encryption. Confirmed disablement
  pauses the standalone timer, cancels countdowns, and disables alarms.
- The independently installable **Reminders** plugin is disabled by default and
  requests separate Reminders and Notifications approvals. Its host-rendered
  activity-rail view creates standalone reminders or optional links to the
  active Markdown note, a parsed heading, or a standard task item. Existing
  reminders can change name, target, date, time, and recurrence. The worker
  persists reminder names, optional vault-relative links, generic heading/task
  line anchors, delivery state, and schedules under a random opaque per-vault
  scope; it never stores a copied heading or task body and never edits note
  content.
- Wall-clock reminders retain the selected civil `YYYY-MM-DDTHH:mm` value and
  IANA time zone. Repeated daylight-saving times use the earlier occurrence;
  skipped local times are refused instead of silently moving. Snooze is an
  explicit instant offset from the current time. Recurrence supports every N
  minutes, hours, days, weeks, months, or years, clamps short months, and skips
  a recurring civil-time occurrence whose local time does not exist. Minute and
  hour recurrence uses exact elapsed time. The host rechecks at least once
  per minute and on focus, catches up overdue reminders after restart,
  enablement, wake, or returning to a vault, and collapses a large backlog into
  one native system notification while keeping every reminder visible.
- The Reminders panel is the authoritative action surface because portable
  desktop notification buttons and click callbacks are unavailable. It exposes
  written delivery state plus edit, optional **Open note**, **Snooze**,
  completion, next-occurrence, archival dismissal, restore, permanent deletion,
  copy, and retry controls. Active, Completed, and Dismissed views keep lifecycle
  states separate. Completing a recurring occurrence records a completed copy
  and advances the live series. Due reminders also create persistent in-app
  banners and a numbered activity-rail badge with a polite announcement. Native
  notification dispatch is best effort; command failures stay visible and
  retryable. Disabling withdraws the view and cancels host timers and in-flight
  follow-up without deleting records; **Clear data** removes them explicitly.
- The independently installable **Kanban boards** plugin is disabled by default
  and requests only `kanban-board`. Files ending in `.kanban.md` or
  `.kanban.markdown` switch between exact Markdown source and a host-rendered
  Board view. Initialization appends one explicit versioned board block after
  existing Markdown. Columns and cards use standard headings and bounded HTML
  comment markers, while card details remain ordinary Markdown with relative
  note links and hashtags. Reordering moves the original marked block
  byte-for-byte; unrelated content outside the board and unknown content inside
  moved cards or columns is preserved.
- Existing Obsidian Kanban `.md` and `.markdown` files open without renaming,
  including exports with escaped headings, checkboxes, and tab entities.
  Legacy Board view is read-only and never rewrites the source on open.
  **Migrate to native** requires confirmation and preserves column/card order,
  completion, links, tags, dates, and full card text. An inert fenced recovery
  block retains the exact original source and Obsidian settings. Display settings
  are not imported. Migration keeps the same path, uses normal autosave and
  revision history, rejects stale or newly read-only results, and remains within
  the 4 MiB source limit including recovery content.
- Kanban columns and cards can be created, renamed, edited, deleted, and
  reordered. Titles and card details enter editing when clicked, without a
  separate edit icon or focus jumping between fields. A closed card wraps its text and
  takes at most three lines for its title, details, and tags together. Details
  that only repeat the title are not shown. A checkbox appears only for titles
  written as `[ ] Title` or `[x] Title`. New cards go to the top of a column.
  Columns collapse to a vertical title and show five cards by default, with
  **Show more** for the rest. Markdown links in titles and details
  render inline and take click priority over the card-open surface;
  Command-K / Control-K in the card title or details wraps the selection as a
  link; other body
  space or the title opens the complete Markdown. The grip supports pointer
  drag-and-drop plus keyboard pickup with Space, arrow/Home/End movement, Space
  to drop, and Escape to cancel. Moves restore focus to the moved item and use
  polite status announcements.
  Board parsing and edits run in the isolated plugin worker with fixed 4 MiB
  source, 128-column, 5,000-card, and 64 KiB-per-card-detail limits. Card titles
  over 200 characters, such as pasted URLs, are shortened and kept in full in the
  card details. A refused edit changes nothing and leaves the plugin running. The host
  owns forms, lists, focus, links, autosave, revision history, and file writes.
  Locking a vault stops the worker; disabling the plugin leaves board files
  untouched and readable in the exact Markdown source editor.
- Imported native cards expose their completion state as a checkbox backed by
  an optional card-marker attribute. Completion edits change only that marker.
  Existing native cards without it remain checkbox-free. Read-only boards keep
  full detail expansion and links available without mounting an editable form.
- The independently installable **Mermaid diagrams** plugin is disabled by
  default and requests only `diagram-renderer`. It renders fenced `mermaid`
  blocks in Markdown Rich view while the exact fence remains available through
  Source and a block-level source action. The plugin supports Mermaid's public
  C4, flowchart, swimlane, ER, Git graph, Gantt, pie, quadrant, XY,
  requirement, sequence, class, state, journey, timeline, mindmap, Kanban,
  Sankey, packet, radar, block, tree, architecture, event-modeling, Ishikawa,
  Venn, treemap, Wardley, Cynefin, and railroad families; located errors remain
  isolated to one block, and safe rendered SVG can be copied or exported.
- Mermaid code is downloaded only after approval and executes only inside an
  opaque no-network sandbox. Fixed strict configuration disables HTML labels
  and callback binding; frontmatter/config directives, links, callbacks,
  images, icons, external resources, custom styles, and unsafe protocols are
  rejected before render. The host independently allowlist-sanitizes SVG and
  displays it in a scriptless sandbox. Source, render time, complexity, output,
  concurrency, queue, and cache limits fail closed without retries.
- Mermaid diagrams follow live light, dark, high-contrast, forced-colors, and
  reduced-motion state. Each figure uses explicit bounded metadata or the
  generic **Mermaid diagram** name, retains a non-visual source path, and exposes
  keyboard-named source, copy, and export controls. Tab close, vault switch or
  lock, plugin disable/update/removal/crash, and teardown clear every derived
  render and restore ordinary fenced code without changing Markdown.
- The independently installable **Math** plugin is disabled by default and
  draws TeX math as formulas in the same no-network sandbox and with the same
  limits. Separate commands copy a note as LaTeX or send it to the user's own
  LaTeX Editor. Disabling it shows the source of
  each formula again without changing Markdown.
- The independently installable **Templates**, **Import and export**, and
  **Proofreading** plugins are disabled by default and act only when the user runs
  one of their commands. Import and export starts only Pandoc. Proofreading sends
  note text only to LanguageTool, and only after the user turns that check on.
- The independently installable **Note graph** plugin is disabled by default
  and requests `note-graph`, plus `sidebar` and `note-events` for its Backlinks
  view. Its isolated worker incrementally indexes
  standard inline and reference Markdown links from bounded local note
  snapshots. It receives no absolute vault path, editor object, network
  capability, general workspace read/write access, or encryption key.
- A host-rendered activity-rail view switches between a global vault graph and
  an undirected local neighborhood for the active note. Folder, tag, orphan
  status, and one-to-three connection-depth filters update the model without
  changing Markdown. Selecting a visual node or its list row opens that note
  through Denote's ordinary file-navigation flow.
- The compact rail view can open the same graph as a full transient editor tab.
  The graph tab participates in ordinary tab focus, ordering, grouping, pane
  moves, and docking, but is never saved to the vault or restored next launch.
  Opening a node from it opens or focuses an ordinary note tab without replacing
  the graph, and makes that note the tab's later Local anchor.
- The graph uses a bounded deterministic constellation plus an equivalent
  searchable keyboard list with one roving tab stop, Arrow/Home/End movement,
  visible focus, and Enter activation. Input is capped at 5,000 UTF-8 Markdown
  notes, 256 KiB per note, and 8 MiB total, processed in bounded 512 KiB /
  256-note worker requests with at most 512 removals. Connection analysis is
  capped at 100,000 resolved links, and output at 500 nodes and 2,000 edges.
  Changed notes are reparsed individually, path-set changes
  re-resolve existing targets without reparsing unchanged source, and omitted
  input or output is reported.
- The visual constellation is force-directed rather than fixed. Dragging a node
  pins it under the pointer while connected nodes follow through bounded springs
  and nearby nodes make space; releasing it lets the graph settle without
  changing graph data. A click without drag still opens the note. Reduced-motion
  environments apply the same spatial result without animated settling.
- Graph source, parsed links, filters, layout, and derived models remain local
  and in memory. Locking or switching a vault, disabling/updating/removing the
  plugin, a worker crash, and application teardown release them. Disabling or
  removing the plugin leaves every note byte unchanged.
- Development builds use a separate application identity and can explicitly
  load a local `.tgz` from **Settings → Plugins**. Local packages are visibly
  untrusted, pass the ordinary package/runtime safety checks, and are
  unavailable in release builds. The picker does not wait for Git/gh status
  probes, loading/verification progress is visible, and repeated requests never
  stack pickers. Cancelling leaves existing plugins unchanged.
- The optional **Git vault versioning** plugin is the first production catalog
  entry. Its host-rendered view lists the vault root and configured project roots
  that contain a safe `.git` file or directory, keeps one explicitly selected,
  and binds every action to that host-issued repository identity. It performs
  one read-only refresh whenever its Git view opens and supports initialize,
  stage, unstage, commit or commit-and-push of staged changes, and cancellation
  of a running operation. It
  requests no generic network, process, or workspace-write permission. Setting an
  automatic commit interval above zero also enables timed local commits: Denote
  saves open notes first, then commits edits, moves, renames, and deletions
  that match the configured include and exclude prefixes. New files join only after the user
  turns on **Commit new files automatically** and confirms its warning; ignored
  and hidden ones never do. Denote never contacts a remote unless **Push
  automatic commits** is enabled, skips the run when work is already staged or a
  merge is unfinished, creates no commit and shows no status when nothing
  changed, and leaves the index exactly as it was whenever a run does not finish. The opt-in push uses the
  same interval, requires its own approved permission, runs only after a new
  automatic commit, and pushes the current branch to its existing upstream
  without creating one or force-pushing. Its default message is
  `Denote automatic commit {timestamp}`, where the placeholder resolves in the
  current timezone as `yyyy-mm-dd hh:mm`.
- Remote work is explicit and confirmed. The same view adds remotes, changes a
  remote URL, removes a remote, fetches, pulls, and pushes, and clones a
  repository into a new vault. Denote never fetches or pulls on its own.
  User-invoked pull, push, URL-change, remote-removal, and clone actions each ask
  first, naming the exact remote, URL, and branch. The separately approved
  automatic push is the only unattended remote action, and it is an ordinary
  push of the new automatic commit to an existing upstream. Remotes may be
  public HTTPS, an SSH remote served by a running agent, or GitHub over HTTPS,
  where Denote's own GitHub CLI adapter can list your repositories to pick from
  and supplies the credential itself; no token is ever stored in plugin
  settings, written into repository configuration, or shown in a message or
  log, and a credential is only ever offered to the address the operation will
  really contact. The mode is a setting, so the view reports the configured one
  and sends you to Settings to change it.
- The default authentication mode uses the credential helpers and stored
  credentials from the selected Git's system and user-global configuration.
  Public, SSH-agent, and host-owned GitHub CLI modes remain available. The host
  imports only bounded allowlisted identity, credential-helper, line-ending, and
  signing values into its otherwise isolated Git invocation; repository-local
  command configuration remains rejected.
- Official releases publish verified Git and GitHub CLI archives for every
  release target, while installers contain only signed metadata and legal
  notices. Git selects exactly one of Bundled (default), System, or Custom.
  GitHub CLI selects exactly one of Disabled (default), Bundled, System, or
  Custom. Bundled downloads its archive only when selected and first required;
  the other modes never download it. No mode silently falls back, custom paths
  must be absolute and version-probed, and generic Git never requires GitHub
  CLI.
- Plugin executable settings report the selected source, canonical resolved
  path, version, validation result, prerequisite guidance, and a native path
  picker. Existing path-only settings migrate to explicit System or Custom
  modes without changing the executable previously used.
- Manual commits can follow Git's signing default, always sign, or never sign.
  An optional Signing key selects an imported OpenPGP fingerprint or SSH key
  path; leaving it empty uses Git configuration or an unambiguous detected GPG
  key. The selected program is resolved before Git for Windows changes PATH,
  preserving Gpg4win and legacy/modern program precedence.
- **Signing credentials** can explicitly detect the effective format, program,
  and key, and optionally save/delete that key's passphrase in macOS Keychain,
  Windows Credential Manager, or Linux Secret Service. Passphrases never enter
  plugin code, settings exports, logs, or argument lists. Saving is opt-in and
  stays until deleted or credential cleanup is requested. Key-location commands
  cover Windows PowerShell and macOS/Linux. Without saved credentials, existing
  system agents remain available. Automatic commits remain unsigned.
- The manual commit form offers Commit and Commit and push. Its per-commit
  signing control defaults on and can explicitly request an unsigned commit.
  Leaving the message empty uses `Denote manual commit {timestamp}`, with the
  placeholder resolved in the current timezone as `yyyy-mm-dd hh:mm`.
  The password-style **Signing passphrase** appears only while signing is
  requested, overrides a saved OpenPGP/SSH passphrase once, is cleared
  immediately, and never enters the plugin worker. X.509 continues to use
  system pinentry. A signing failure preserves staged work, explains the GPG
  cause behind exit 128, and never silently retries without a signature.
- **Clone repo as vault** lives in the Switch vault dialog beside **Open another
  folder**. **Choose folder** first selects a required empty destination and
  displays its path without starting Git. A separate **Clone** button and
  confirmation start the operation. Progress, cancellation, and errors stay
  visible in that same dialog, which cannot close or switch vaults while the
  operation is pending. Denote clones into the selected folder, checks the result,
  and only then opens it as a vault, so an encrypted clone shows the usual
  unlock screen before any note. Open notes are saved before the clone starts,
  and a clone or a repository browse can be cancelled while it runs. A clone that fails leaves the folder untouched
  and offers Retry, or an explicitly confirmed clean-up that deletes only that
  exact folder. Nothing is ever deleted automatically.
  Failed clones rescan the previous vault only when their destination was
  inside it and that vault is still active.
- Branch work is explicit, reviewed, and never destructive. The always-visible
  selector expands inside the plugin into one searchable local-and-remote list.
  It switches local branches, creates local tracking branches, creates and
  switches when search has no exact result, and provides accessible rename and
  delete controls for local and remote branches. The branch you are on is never
  deleted and nothing switches on its own. Remote rename creates the replacement
  before deleting the old name; partial completion is reported rather than
  hidden. Remote URL management stays on its own Repository tab.
- The daily path stays compact: the selected repository row, branch selector,
  create-and-switch field, pull and push controls, commit message, stage-all,
  unstage-all, and per-file actions are available without opening advanced
  history or branch management. A tracked file, or all tracked changes, can be
  restored from the current upstream only after a dangerous confirmation.
  Untracked files are never removed.
- Git refresh reads additions and deletions for every staged and unstaged file
  independently, without opening a patch. Unknown counts are labeled unavailable,
  not zero; binary and encrypted changes have no text-line counts.
- A successful pull leaves a per-file report in **Last remote operation** with
  added and removed line counts, rename paths, and binary labels. It compares
  the commits immediately before and after the pull, including merge and rebase
  strategies, and explicitly reports when no files changed. A reporting or
  refresh failure does not misrepresent an already-completed pull as failed or
  repeat it.
- The branch control opens one searchable picker. It switches local branches,
  checks out remote branches with a proposed local name, or creates and switches
  to a new branch from any listed local or remote branch. The existing
  save/dirty-worktree review and explicit confirmation still run before checkout.
- Compact source-control actions use icons with accessible names and native
  tooltips. Opening a working-tree, staged, or commit diff creates a read-only
  temporary `.diff` tab in the editor, rendered with `@pierre/diffs`. The tab
  keeps file and hunk stage/unstage controls, is never autosaved or indexed, and
  is omitted from restored tab sessions.
- Plugin activity-rail entries can be pointer-dragged or keyboard-reordered,
  hidden into a disclosed Hidden plugins section, assigned to local groups, and
  collapsed by group. Source-control panels are memoized so editor keystrokes
  do not rerender a large unchanged repository model.
- A switch that would disturb work never runs. Denote re-reads the working tree
  first: unresolved conflicts refuse the checkout outright, and any staged,
  changed, or untracked file produces a review that lists every affected path
  and offers exactly three answers — commit all of them, stash them, or cancel.
  Committing stages exactly the listed paths and commits them with the message
  and identity given. Stashing includes untracked files only in an unencrypted
  vault; while an encrypted vault has untracked files, stashing is unavailable
  and says why. Nothing is ever discarded, and once the commit or the stash has
  succeeded every later problem — a failed checkout, a failed refresh, a
  cancellation, a host refusal, or opening another repository part way through —
  is reported with the same sentence saying where the work was preserved.
- After a successful checkout, merge, rebase, pull, or the actions that resume
  one, Denote reads the vault again and reloads every open tab from disk. Open
  notes were saved before the action started, so nothing typed is lost. Pane
  layout, tab order, groups, and each tab's language and view choices are kept;
  only tabs whose files are not on the new branch are closed, and those are
  named.
- Changes can be staged a hunk at a time. Opening the diff for a changed or
  staged file shows its hunks, and Stage hunk and Unstage hunk apply exactly
  that one hunk of that one file to the index, leaving the file on disk alone.
  Whole-file staging is unchanged. A binary, added, deleted, renamed, or copied
  change is staged as a whole file instead, and says so, as does an encrypted
  vault, whose tracked content is ciphertext with no lines to choose between.
- Commit history is read one bounded page at a time, newest first, with explicit
  refresh and page controls that are offered only when that page exists. A
  surface describes the page it holds rather than the size of the log, because
  nothing counts it. Selecting a commit shows its summary, author, date,
  parents, refs, and the exact diff Git reports for it, including renames,
  previous paths, and binary or encrypted content with no line-level text. A
  merge is shown compared with its first parent and says so. Commit history is
  read-only: no hunk action is offered on it. A diff larger than Denote parses
  is refused with a message rather than shown cut short.
- Opening a file from a source control row or a commit is the host's own
  file-open flow. A provider names a repository-relative path only; the host
  resolves it inside the open vault, opens or focuses it, and reports a file
  that is no longer there. A renamed file opens under the path it has now, a
  deleted file stays reviewable without being openable, and no absolute path is
  ever built or shown.
- Merge, rebase, cherry-pick, and revert are host-rendered and always reviewed
  before they run: the review names the operation, its source, the branch it
  changes, its risk, and the files it is expected to touch. Starting one is
  confirmed, a rebase and every destructive step are confirmed as dangerous,
  and no operation starts on refresh, activation, or restart. Reset and force
  push are not offered at all.
- An interrupted merge, rebase, cherry-pick, or revert is detected from the
  repository itself on every refresh, so it survives a restart. Only the
  controls Git allows are offered: continue stays unavailable while any path is
  unmerged, skip is offered only where Git has one, and abort returns the
  repository to its pre-operation state.
- Conflict resolution reads the three sides Git recorded in the index, never the
  working-tree copy, and merges unencrypted text with a deterministic bounded
  three-way merge: non-overlapping changes combine automatically, and a change
  both sides made differently is chosen between per change or by taking one
  whole side. The merged result is editable, unresolved changes block marking a
  file resolved, and an unsaved result is never discarded silently. Binary and
  encrypted content never exposes line content or accepts plaintext: it offers
  the recorded sides as whole-file choices, and only when the index holds that
  side.
- No cloud account, synchronization service, telemetry, or remote content
  storage is part of the initial product.

## Brand Commitments

The product name is Denote. The interface is dark by default and also provides
a persistent light mode. Its interaction model should feel familiar beside
Obsidian and Typora without copying their branding.

## Evidence on Hand

No customer claims, benchmarks, testimonials, or production assets are
available. Future work must not fabricate them.

## Product Principles

1. Files first: the vault on disk is always the durable source of truth, either
   as directly editable content or explicitly enabled ciphertext.
2. Writing stays central: editing should feel immediate and visually calm.
3. Recovery is routine: autosave, history, and trash prevent avoidable loss.
4. Search is local and fast: useful retrieval does not require a server.
5. Capability is optional: advanced workflows belong in explicitly enabled
   plugins.

## Accessibility & Inclusion

Core workflows must be keyboard operable with visible focus, semantic controls,
accessible names, and screen-reader status updates. Separate folder project and
workspace actions are available with Shift-F10 or the Context Menu key;
whole-vault and unavailable project/workspace roots remain operable through the
command palette. Text handling must preserve full Unicode content and emoji
without language-specific restrictions.
