# Complete feature reference

This page lists every built-in Denote capability. The linked task guides provide
more detail and examples.

## Vaults

- Open any local folder as a vault.
- Switch among known work, music, personal, or other vaults.
- Use `Command-P` / `Ctrl-P` to open a command palette containing contextual
  actions, visible shortcuts, and filenames from all known available vaults.
- Remove non-current vaults from the recent list.
- Optionally move a removed vault folder to operating-system Trash.
- Open the built-in **Denote Welcome** vault at any time.
- Cache known file trees for fast switching, then refresh disk/search state in
  the background.
- Optionally encrypt a vault with a password and ten one-time recovery codes.

## App lock

- Optionally lock the entire app independently of vault encryption.
- Choose an app password, available Touch ID or Windows Hello, or either method.
- Start locked on launch and expose manual locking in the activity rail,
  command palette, and **Settings → Security**.
- Keep inactivity locking disabled by default, with bounded optional intervals.
- Require the current app password for password changes and removal, or native
  confirmation for device-only settings.
- Keep encrypted vaults locked after app unlock until their own authentication.
- Read [App lock](<App lock.md>) for setup, recovery limits, and file-protection
  boundaries.

## Files and folders

- Open and edit every regular file up to 25 MB.
- Edit valid UTF-8 as text.
- Edit invalid UTF-8 or mixed-line-ending files as reversible Base64.
- Preserve LF, CRLF, or CR endings when saving.
- Preview images or switch them to raw Base64 editing.
- Read PDFs locally in ordinary tabs and panes with multi-page navigation,
  editable 25–400% zoom, fit width/page, rotation, text selection/copy, and
  in-document search when a permitted text layer exists.
- Unlock password-protected PDFs through a local retry/cancel prompt without
  storing or transmitting the password.
- Keep PDFs read-only and outside autosave, revision history, vault search
  content indexing, and replace.
- Bound PDF viewing to 5,000 pages and PDF search to 500 pages while lazily
  rendering visible pages.
- Disable PDF scripting, forms, annotations, signatures, embedded attachments,
  OCR, conversion, automatic links, and external link activation.
- Create files with `Command-N` / `Ctrl-N`.
- Create files or folders from toolbar or context-menu actions.
- Rename entries from toolbar or context menu, including changing only letter
  case, such as `YouTube` to `youtube`.
- Delete entries to Denote Trash from toolbar or context menu.
- Restore trashed entries or permanently empty Trash.
- Drag files or folders onto another folder or empty tree space to move them.
- Use **Move to folder…** as the keyboard alternative.
- Select several entries with Shift-click, Command/Ctrl-click, or the keyboard,
  then bookmark, pin, move, or delete them together.
- Pin entries above siblings.
- Reorder pinned and ordinary siblings independently.
- Copy active content, an attachment-ready file, or the absolute file path.
- Duplicate files with a non-conflicting sibling name.
- Bookmark, copy a path, open version history, open in a new tab, or reveal a
  file from its context menu or the focused-file three-dot menu.
- Expand every folder except `.git` and `node_modules` unless opened directly,
  or collapse the complete file tree.
- Expand or collapse one folder from its context menu.
- Hide or show dotfiles and complete dot-folder subtrees in the file tree, for
  every vault or one vault. Code projects always show them.
- Keep `.gitignore` matches visible and interactive with reduced emphasis and an
  accessible ignored indicator. Rules come from the closest code project and do
  not remove files from Denote, search, or project data.
- Update relative Markdown links after file/folder rename or move, asking first
  by default,
  with explicit reporting for skipped or conflicting files.

## Projects and workspaces

- Independently mark or unmark the vault root or an existing folder as an
  explicit project, a multi-project workspace, or both through its context menu
  or the command palette.
- Discover each safe, real direct child folder of a workspace as an implicit
  project, including new child folders added later. Nested content belongs to
  that child; files directly in the workspace container need an applicable
  explicit project root.
- Keep multiple or nested roots; use the closest available root of the focused
  file as the active project, so explicit nested projects win.
- Show the active project in the status bar and announce project changes to
  screen readers. A blank tab or non-project file has no active project.
- Preserve stable local identity and update paths through Denote rename/move.
  Promote an implicit child to explicit without replacing its identity.
- Remove only implicit-only children when unmarking a workspace; preserve
  explicit children.
- Keep missing roots and children as unavailable local metadata until removed
  through the command palette.
- Clear affected project/workspace metadata on trash. Rediscover a restored
  direct child of a still-marked workspace as a new implicit project.
- Suggest marking an otherwise unmarked Git vault root as a project, without
  automatic marking. Accept with **Mark as project**, permanently dismiss with
  **No thanks**, or dismiss by manually marking the root as project/workspace.
- Store project/workspace roots and suggestion dismissal only in app-data
  SQLite, never in vault content.

## Tabs, groups, and panes

- File selection navigates in the active tab.
- Create a blank tab with `Command-T` / `Ctrl-T` or the rightmost plus button.
- Switch with `Ctrl-Tab` / `Ctrl-Shift-Tab`.
- Close with `Command-W` / `Ctrl-W`.
- Reorder tabs by pointer drag or `Alt/Option-Shift-Left/Right`.
- Create named groups from a tab context menu.
- Move tabs into or out of groups.
- Rename groups and collapse or expand group headers.
- Close all tabs, all other tabs, or every tab to the left/right from a tab
  context menu.
- Reopen the last session's files, order, groups, collapsed state, and active
  file by default.
- Disable session restore per vault in **Editor settings**.
- Navigate backward and forward through each tab's independent file history.
- Open up to four independently focusable and resizable panes.
- Use horizontal, vertical, grid, and mirrored or rotated asymmetric layouts.
- Drag tabs onto pane centers or edges to move, split, and rearrange the
  workspace without a separate layout control.
- Move live tabs between panes without losing unsaved edits.
- Close a pane by merging its tabs into a neighbor.
- Scope file selection, links, search, commands, history, and toolbar actions to
  the focused pane.
- Restore the pane layout, resize fractions, assignments, focus, and per-pane
  active files with the tab session.

## Markdown and source editing

- Use rich Markdown editing or source mode independently in each pane.
- Switch an individual file between default write mode and non-editable read
  mode.
- Keep one rich/source preference for every Markdown file in each vault.
- Set a persistent editor font size from 12 to 24 px.
- Choose two- or four-space Tab indentation for every source/code editor.
- Increase, decrease, or reset editor text with Command/Control `+`, `-`, or `0`.
- Create links with `Command-K` / `Ctrl-K`: rich mode keeps selected anchor text
  in its dialog; source mode inserts Markdown syntax directly.
- Autosave after editing.
- Keep the previous ten changed revisions.
- Render headings, emphasis, lists, task lists, quotes, tables, thematic breaks,
  frontmatter, links, images, code, and callouts.
- In Rich mode, typing `- [ ] ` or `- [x] ` creates an unchecked or checked
  task-list item immediately. Denote keeps standard task Markdown instead of
  escaping the brackets as ordinary bullet text, whether or not Advanced task
  lists is enabled.
- Rich edits preserve safe literal `~`, `&`, and comparison-operator sequences
  without introducing backslashes or numeric character references. Denote
  retains an escape only when removing it would change Markdown meaning, such
  as a real line-leading blockquote.
- Treat angle-bracket comparisons, hearts, and placeholders in `.md` as standard
  Markdown text; keep `.mdx` and `.jsx` as non-executing JSX-highlighted source.
- Show the Markdown and HTML that GitHub renders, including footnotes, aligned
  blocks, tables, images with sizes, and text tags such as `<kbd>`. Untouched
  syntax stays the same in the source.
- Show syntax that Rich view does not support as source, without moving the rest
  of the note to Source.
- Clean up stray backslashes and unsupported HTML tags with
  **Sanitize**, which saves only a result Rich view can read.
- Render canonical `<!-- toc -->` / `<!-- /toc -->` link lists as tables of
  contents and preserve their generator markers across Rich and Source edits.
- Render safe `<details>` / `<summary>` disclosure blocks with Markdown content
  and formatted summaries.
- Render GitHub alerts and `>![info]`, `>![warning]`, and `>![danger]` as callout
  boxes.
- List notes by their first heading without its formatting.
- Copy rich-mode fenced code blocks from their inline **Copy** button.
- Highlight supported programming and markup files from one built-in filename
  and extension registry.
- Show the effective source language in the status bar and apply a non-persistent
  per-tab Automatic, Plain text, or explicit language override without changing
  the file.
- Highlight source files and rich fences for JavaScript, JSX, TypeScript, TSX,
  Java, JSP, Go, Rust, Python, C/C++, C#, Kotlin, Swift, Ruby, PHP, Dart, Lua,
  R, Scala, Elixir, JSON, XML, HTML, CSS, Markdown, shell, YAML, TOML, SQL,
  PowerShell, SCSS, LESS, and Dockerfiles. JSP uses HTML highlighting.
- Highlight `go.mod`, `go.sum`, `go.work`, `go.work.sum`, CMake files,
  Makefiles, Gradle/Groovy, Protocol Buffers, properties/INI/CFG files,
  Cargo/Poetry/uv locks, Visual Studio solutions, `.csproj`-family XML project
  manifests, and other documented project filenames.
- Highlight LaTeX, PostgreSQL, MySQL, MariaDB, MS SQL, PL/SQL, SQLite SQL,
  CQL, Jinja, Vue, Angular templates, Haskell, Clojure/ClojureScript, Erlang,
  OCaml, F#, Fortran, Julia, Perl, Pascal, VB.NET, Cobol, and Puppet. React uses
  JSX or TSX.
- Highlight Common Lisp, Terraform/HCL (`.tf`, `.tfvars`, `.hcl`), and Helm
  `.tpl` files. Offer Helm as a per-tab override for chart YAML templates.
- Keep ambiguous `.pp` files plain under Automatic and allow an explicit Pascal
  or Puppet tab override. Leave diff highlighting to the Git plugin.
- Search code-block languages by name, alias, or extension from a keyboard
  combobox. Keep unknown identifiers until a supported option is explicitly
  selected, and change only the fence identifier through undoable editing.
- Fall back to readable plain text for unknown identifiers, extensions, or
  grammar-load failures.
- Preserve mixed Unicode scripts and emoji in one file.
- Open MDX files and math blocks that Rich view cannot read in locked source
  mode for safety.
- Report Markdown parser line/column details, highlight the failing source
  position, and expose **Navigate to error** without changing the saved mode.

## Tags, links, and navigation

- Extract Unicode hashtags including slash, underscore, and hyphen forms.
- Render a tag-only final line as colored pills in rich mode.
- Assign stable default colors and editable per-vault color overrides.
- Search a tag by selecting its document tag pill.
- Resolve existing no-protocol vault paths and explicit relative targets inside
  Denote, including parent paths such as `../assets/image.svg`.
- Default unresolved host-like destinations such as
  `github.com/mbianchidev` to HTTPS before external-domain confirmation.
- Navigate file and same-file `#heading` anchors in rich or source mode, including
  stable suffixes for duplicate headings.
- Normalize HTTP(S) protocols, confirm unknown domains, and manage exact or
  wildcard domain permissions in Settings.
- Fade link-navigation failures automatically instead of leaving a persistent
  error banner.
- Open every unique HTTP(S) link in the active file from the toolbar or command
  palette, pausing the queue when a domain needs approval.
- Open email, telephone, hostless local file, and confirmed custom application
  protocols through the operating system; block remote file hosts and dangerous
  schemes.
- Navigate headings through the table of contents.

## Search and replace

- Find in the open file with `Command-F` / `Ctrl-F`, starting from the selected
  word, with every match marked.
- Open search with `Command-Shift-F` / `Ctrl-Shift-F` and the whole vault as the
  location.
- Focus the active PDF's local text-layer search instead when a PDF is open.
- Use `*`, exact paths, `*.html`, or path globs to choose where to search.
- Search content with ZBSearch plus Unicode substring fallback.
- See every matching content occurrence as a separate result that opens its exact
  position in the file.
- Open visual filters for tag, filename, path, content, type, bookmark, or
  recency; inline filters remain supported.
- Open the command palette with `Command-P` / `Ctrl-P`.
- Filter commands by title, category, description, or keyword.
- Type a filename directly or enter the file-only palette view; paths, tags, and
  content remain excluded from global filename matching.
- Find and replace in the current file, the vault, or files whose path matches a
  regular expression, with undo and an optional preview.
- Preview selectable replacements across the vault.
- Reject stale replacements when files changed after preview.

## Metadata and recovery

- Store open, edit, and save counts plus timestamps in SQLite.
- Store bookmarks, tags colors, ordering, vault preferences, cached trees, and
  tab sessions locally.
- Use same-directory atomic file replacement.
- Reject autosave when another application changed the file.
- Journal rename, move, trash, and restore operations for crash recovery.
- Preserve Unix extended attributes and Windows file metadata during saves.
- Use the built-in `test` folder for multilingual, Unicode-path, link, move,
  rename, and syntax-highlighting edge cases.

## Appearance and accessibility

- Use persistent Light, Dark, or System appearance. Fresh state defaults to
  Dark; System follows operating-system changes.
- On macOS, use native menus for common file, vault, search, view, pane, and
  editor actions.
- Open Settings with `Command-,` on macOS or `Ctrl-,` on Windows and Linux.
- Open **About Denote** from the activity rail or command palette to inspect the
  packaged version, full Git commit, operating system, architecture, package,
  and update channel.
- Check the configured signed stable update channel automatically after startup
  restoration, then download and verify only a newer artifact matching the
  current platform/package. Prompt with **Restart to update** and install only
  after that user action. Keep a manual retry in About. Unconfigured builds make
  no update request and say why.
- Open a privacy-redacted editable bug draft from About or a persistent error
  banner. Denote never submits it automatically.
- Scale editor text without scaling application chrome.
- Adapt code blocks and syntax colors to the active theme.
- Preserve source and fenced editor instances, selection, undo history, and
  content while themes or presentation-only language state change.
- Expand project and vault-workspace source editors to the available pane width.
- Show a bounded project source outline of functions and other declarations,
  navigate directly to a symbol line, and use an accessible code minimap with a
  live viewport window to jump anywhere in long files.
- Resize Markdown and source outlines by pointer or keyboard and persist the
  bounded width locally.
- Resize the vault sidebar by pointer or keyboard.
- Show optional line numbers, spaces/tabs, exact line endings, and trailing
  whitespace.
- Keep rich/source buttons visible but disabled while display guides require
  source mode, with guidance for turning guides off.
- Force line numbers for explicit and implicit project files and Source mode for
  project Markdown without changing saved editor settings or the vault Markdown
  preference.
- Operate core workflows with keyboard controls, visible focus, named dialogs,
  menus, tab semantics, and screen-reader status updates.

## Optional plugins

- The optional JSON and YAML viewer opens `.json`, `.yaml`, and `.yml` as a
  host-rendered, virtualized typed tree or the exact Raw source; it provides
  per-container disclosure, first-level Collapse all, bounded Expand all,
  complete arrow/Home/End keyboard navigation, located errors, per-tab transient
  expansion, safe YAML 1.2 core parsing, and fixed source, document, node, depth,
  and alias limits. It is disabled by default, requests only Structured viewer,
  and clears derived state on tab, plugin, vault-lock, crash, update, and
  teardown boundaries without modifying files.
- Approved API version 1 plugins can observe the active explicit or implicit
  project's stable opaque ID and vault-relative root through `project-context`
  change events, without receiving absolute paths or Denote implementation
  objects.
- Plugin command leases capture project identity. Existing bounded process
  execution revalidates it and uses the current project root as `cwd`; persistent
  terminal and language-server APIs remain future work.
- For a focused active explicit or implicit project, Plugins settings recommends
  Git, Terminal, Language server, Linter, Compiler, and Code navigation roles
  with unavailable, disabled, or enabled status. Recommendations never
  auto-download or enable.
- Core project behavior remains independent of missing, disabled, or failed
  plugins.
- The optional Git plugin provides local and timed commits; remotes and
  authenticated GitHub cloning; branch and selected-hunk staging workflows;
  paged history and diffs; and merge, rebase, cherry-pick, revert, and
  three-way conflict recovery. It remains disabled by default, never contacts a
  remote automatically, and removes its executable package when disabled.
- The optional [Whole-app sync](<Sync.md>) plugin replicates enrolled vaults,
  portable preferences, revision history, and plugin data between devices
  through a folder, WebDAV, S3-compatible storage, Google Drive, or a dedicated
  Git repository, end-to-end encrypted with a mandatory sync passphrase. Its
  host-rendered panel works with any vault open, including a locked encrypted
  one; plugin code never receives synced data or secrets.
- The optional Mermaid plugin renders a safe local subset of fenced diagrams in
  Rich view, keeps exact source available, isolates located errors, follows live
  themes and accessibility modes, exports sanitized SVG, and clears all derived
  content on tab, vault-lock, plugin, crash, update, and teardown boundaries.
- The optional Templates plugin inserts note templates with variables and expands
  text snippets.
- The optional Import and export plugin copies notes as HTML, exports them with
  Pandoc, and cleans up Notion exports.
- The optional Proofreading plugin checks style and grammar on the device, with an
  opt-in LanguageTool check.
- The optional [AI assistant](<Optional plugins.md#ai-assistant>) plugin answers
  questions about notes with linked sources and suggests changes that you review
  first, with a local model or your own provider.
- The optional [Text Sorter](<Optional plugins.md#text-sorter>) plugin collects
  short texts in one note and sorts them by category and sub-category, from a list
  or from vault folders and notes, without AI or network access.
- The optional Math plugin shows TeX math in Rich view as formulas, keeps exact
  source, and works without network access.
- The Welcome vault includes a Mermaid note, deterministic synthetic PDF,
  nested JSON and YAML examples, and a `code` folder covering every distinct
  core syntax mode plus filename-only and ambiguous detection cases. Its
  [plugin examples](<../plugins/README.md>) cover every user-facing plugin
  without installing packages or initializing a Git repository.
- Older Welcome vaults receive only missing `examples`, `code`, and new
  `plugins` example sets once; existing paths and earlier markers remain
  untouched, and encrypted copies wait for unlock to receive ciphertext.
- Graph view, Kanban, task enhancements, and reminders remain optional
  downloadable plugins. Comments, highlighting, TTS/dictation, time tracking,
  and colorful text remain
  optional rather than built into the minimal core.

[Back to Welcome](../Welcome.md)

#guide #reference #features
