# Files, tabs, and vaults

## Any regular file

Files up to 25 MB can be opened regardless of extension. Valid UTF-8 opens as
text. Invalid UTF-8 and mixed-line-ending files open as reversible Base64 so
unchanged bytes round-trip exactly. Images provide both a visual preview and a
raw Base64 editor. PDFs open in a separate read-only local viewer.

When the optional JSON and YAML viewer is enabled, UTF-8 `.json`, `.yaml`, and
`.yml` tabs add **Structured** and **Raw**. Structured is a local, bounded typed
tree; Raw is the ordinary source editor and remains complete for malformed,
unsupported, or oversized content. Neither mode switch edits or saves the file.
Expansion state stays with that open tab when it moves between panes and is
cleared when the tab closes or the viewer unregisters.

## Read PDFs

- Open a `.pdf` from the tree, recent files, command palette, restored tabs, or
  either pane.
- Use the previous/next buttons or page-number field to navigate.
- Type an exact zoom percentage from 25% to 400%, use the zoom buttons, or
  choose **Fit width** or **Fit page**.
- Rotate every displayed page clockwise without changing the file.
- Select and copy text when the PDF provides a text layer and permits copying.
- Use the reader search field to highlight matches. Enter moves to the next
  match; Shift-Enter moves to the previous one.
- Press `Command-F` / `Ctrl-F` to focus PDF search. While a PDF is active,
  Command/Control `+`, `-`, and `0` zoom or reset the PDF.

PDF search is limited to 500 pages, while PDFs up to 5,000 pages remain readable
with lazy page rendering. A page without a text layer cannot be selected or
searched; Denote does not perform OCR.

Password-protected PDFs show a local password prompt with retry and cancel.
Denote never stores, logs, or transmits the password. Empty, unsupported,
corrupt, rendering, and search failures stay inside the tab.

PDF viewing never edits or autosaves the file. PDF annotations, signatures,
forms, embedded attachments, OCR, conversion to Markdown, and external link
activation are not supported. All renderer code, fonts, CMaps, and image
decoders are bundled; no PDF is sent to a network service.

## Tabs

- Select a file to open it in the active tab.
- Use `Command-T` / `Ctrl-T` or the small plus button to create a blank tab before
  opening another file.
- Use `Ctrl-Tab` and `Ctrl-Shift-Tab` to switch tabs.
- Use `Command-W` or `Ctrl-W` to close the active tab.
- Drag tabs directly with the pointer to reorder them.
- Use `Alt-Shift-Left/Right` to reorder the focused tab from the keyboard.
- Right-click a tab to create or rename a group, move the tab between groups, or
  panes, or close all/others/left/right.
- Collapse or expand a named group from its group header.
- Use the back and forward arrows to revisit files navigated within the active
  tab. Opening a new file after going back replaces only that forward branch.
- Denote reopens the previous session's panes, layout, sizes, files, pane
  assignments, order, groups, collapsed state, focused pane, and active files by
  default. Disable this per vault in **Editor display settings**.
- Use the editor toolbar to copy content, an attachment-ready file, or the active
  absolute path. On Windows, shown and copied paths use ordinary `C:\folder` or
  `\\server\share` notation, never the internal `\\?\` prefix. Encrypted vault
  attachments use a temporary plaintext cache.
- PDF text is copied through ordinary selection. The toolbar content-copy and
  version-history actions are unavailable because PDFs are read-only; attachment
  and path copy remain available.
- Use the book control to switch the focused file to read mode. The pencil
  control returns to the default write mode.

## Panes

- Drag a tab over a pane body. Drop it on the left, right, top, or bottom target
  to create or rearrange panes, up to four. Drop it in the center or on empty
  space in that pane's tab strip to add it to that pane.
- Denote chooses the layout from the drop position: horizontal, vertical,
  four-pane grid, or a mirrored/rotated three-pane asymmetric arrangement.
- `Command-\` / `Ctrl-\` and the command palette remain keyboard alternatives
  for creating a pane.
- Click or focus a pane to make it the target for file selection, search,
  commands, history, links, and toolbar actions.
- Press `F6` / `Shift-F6` to focus the next or previous pane. Direct pane focus
  uses `Option-Command-1..4` on macOS or `Ctrl-Shift-1..4` elsewhere.
- Drag pane dividers or focus them and use arrow keys. Home resets the adjacent
  split.
- Close a pane with its close button or `Shift-Command-\` /
  `Ctrl-Shift-\`. Its tabs move into a neighboring pane without losing unsaved
  edits.
- Move a tab through its context menu. Each pane keeps independent tabs, groups,
  active file, and back/forward history.

## Organize a folder

The file-tree toolbar can create, rename, pin, reorder, bookmark, and trash
entries. Pinned files and folders stay above ordinary siblings. Up/down actions
customize order inside the pinned or unpinned section of the current folder.
Use `Command-N` / `Ctrl-N` for a new file. Right-click a folder, file, or empty
tree space for contextual creation. Entry menus also provide rename, move, and
trash actions. File menus additionally duplicate, bookmark, copy the absolute
path, open version history, open in a new tab, and reveal the file in Finder or
the platform file manager. The focused file exposes the same actions from the
three-dot menu. Switching files closes that menu.
PDF files keep duplicate, rename, move, bookmark, attachment, path, reveal,
trash, and restore actions. Version restoration is omitted because Denote never
writes PDF revisions.

Use the folder control beside New folder to expand every nested folder or
collapse the complete tree. Expand all leaves folders named `.git` and
`node_modules` collapsed unless you opened them directly.

To search or change only one branch, right-click its folder or focus it and
press Shift-F10 or the Context Menu key. Choose **Find in folder** to open Search
with that folder selected, or choose **Expand folder** / **Collapse folder** to
change its disclosure state.

Use the eye control to hide or show files and folders whose names start with
`.`. Hiding a dot folder hides its subtree without closing open tabs or removing
anything from projects or the vault. **Settings → Editor → Files and links** has
the same choice for every vault, plus **Dotfiles in this vault** for an exception
stored on this device. The eye control changes the exception when one is set.
Folders marked as code projects or workspaces always show these entries. Search
skips them unless you turn on its own filter, whether they are shown or not.

Files matched by `.gitignore` remain visible and usable, with reduced emphasis
and an ignored description for screen readers. Rules apply within the closest
explicit or implicit code project and never remove files from Denote.

Drag a file or folder onto a folder, one of its files, or the surrounding file-row
area to move it into that folder. Dropping onto a root-level file or empty tree
space above or below the file list moves it to the vault root. The hovered row
and destination folder or root are highlighted. Use **Move to folder…** from the
context menu for the keyboard-accessible equivalent. Dropping beside a file moves
into its folder; it does not change sibling order or replace that file.

### Select several files or folders

- **Shift-click** selects everything between the last row you clicked and this one.
- **Command-click** (macOS) or **Ctrl-click** adds or removes one row.
- From the keyboard, `Shift-Up` and `Shift-Down` extend the selection,
  `Shift-Space` adds or removes the focused row, and `Command-A` / `Ctrl-A`
  selects every visible row.

While rows are selected, the buttons above the tree act on all of them: add or
remove bookmarks, pin, **Move to folder…**, and **Delete**. Right-click a
selected row for the same actions, or drag one to move them all. Delete asks once
for the whole selection, and so does updating links after a move. If some items
cannot be moved or deleted, Denote does the rest, says why, and keeps those items
selected. Clicking a row, or pressing `Escape` in the tree, clears the selection.

### Add images and other files to a folder

Copy files in Finder, File Explorer, or your file manager, or copy an image from
any app. Then right-click a folder, a file, or empty tree space and choose
**Paste files**, or focus a row and press `Command-V` or `Ctrl-V`. Copied files
keep their names and formats, such as `.jpg`, `.jpeg`, `.png`, `.gif`, `.pdf`, or
`.zip`. A copied image is saved as **Pasted image** with the date and time, in
the format the source app provided. Pasting onto a file adds to that file's
folder. Empty tree space adds to the selected folder, or to the folder of the
selected file, such as the one you have open. With nothing selected, it adds to
the vault root.

You can also drag files from your file manager onto a folder in the tree, or
choose **Add file…** to pick one with the system file picker. Denote never
replaces an existing file: a taken name gets a number, such as `beach-1.jpg`.
Folders cannot be added this way, each file can be up to 100 MB, and encrypted
vaults store added files encrypted. To embed an image in a note instead, paste
it into the note.

After a rename or move that affects links, Denote asks before it changes other
files. Choose **Update links**, or **Keep old links** to leave them as they are.
**Settings → Editor → Files and links** can always or never update them instead.
Denote updates relative inline links, images, and reference
definitions in eligible Markdown files. Skipped files and scan size limits appear
in the status bar without marking the rename or move as failed. Link-write
conflicts and other link-update failures remain errors; the renamed or moved item
stays at its new location.

Drag the divider beside the file tree to resize the sidebar. Focus it and use
Left/Right arrows, or press Home to reset the default width.

## Mark projects and workspaces

Right-click empty tree space for the vault root, or an existing folder. **Mark as
project** makes that folder an explicit project root. **Mark as workspace**
treats each safe, real direct child folder as a separate implicit project. The
two marks are independent, so one folder can be a project, a workspace, or both.
Their separate unmark actions appear in the same menu.

For the whole vault, press `Command-P` or `Ctrl-P` and run **Mark vault as
workspace**. This makes each safe direct child folder an implicit project. Run
**Mark vault as project** as well when files stored directly at the vault root
should receive project context. Syntax highlighting works in ordinary vaults
too; project context additionally forces line numbers and byte-preserving
Markdown source mode, shows the active project, and enables code-tooling
recommendations. Project files and files in a vault-root workspace also use the
wider source layout and source-symbol outline.

From the keyboard, focus a folder and press Shift-F10 or the Context Menu key.
The command palette provides separate project and workspace commands for the
vault, selected folder, recorded roots, and unmark-all actions. Unavailable roots
remain removable there.

Nested content belongs to its workspace child project. Files directly in the
workspace container do not become an implicit project unless an explicit project
root also covers them. New direct child folders are discovered automatically.
You can still mark projects inside those children; the closest root to the
focused file wins. The active project appears in the status bar, while a blank
tab or file outside every project has none.

Workspace child projects keep stable local identities when renamed or moved
through Denote. Marking an implicit child as a project promotes it to explicit.
Unmarking the workspace removes implicit-only children but preserves explicit
children.

Folders deleted outside Denote remain as unavailable local project/workspace
metadata. Denote Trash clears affected metadata. Restoring a child under a
still-marked workspace causes Denote to discover it as a new implicit project.
All of this metadata stays in app-data SQLite; Denote does not add files or
markers to the vault.

If the vault root safely contains a `.git` file or directory and is not already
a root project or workspace, Denote shows a non-modal suggestion. **Mark as
project** accepts it. **No thanks** permanently dismisses it for that vault.
Manually marking the root as a project or workspace also dismisses it. Denote
never marks a Git repository automatically.

When the optional Git plugin is enabled, its source-control view lists the vault
root and every configured project root that contains a safe `.git` file or
directory. Selecting a repository changes only the Git view; every action remains
bound to that exact host-issued repository. Switching vaults discards the old
list and state.

## Switch vaults

Use the sidebar vault switcher or `Shift-Command-O` / `Ctrl-Shift-O`. Denote
saves pending work, clears tabs and search state, and opens the selected folder.
An encrypted source vault is sealed before its in-memory key is discarded.
Non-current user vaults can be removed from the list or moved with all contents
to the operating system Trash.

Known vaults open from their cached file tree and become usable immediately.
Denote refreshes disk changes and search content in the background. A first-time
vault open can take longer because it creates that cache.

When another editor, terminal, or Git client changes files in the open vault,
Denote notices and refreshes. New and renamed files appear, removed files
disappear, and open tabs without unsaved changes reload or close as needed. The
tab you are looking at stays open if its file was deleted, so you can still
recreate it. Use **Refresh vault** at the top of the sidebar to refresh now.

A refresh never replaces or closes a tab with unsaved changes. If its file also
changed, that tab asks which version to keep; see
[Troubleshooting](<Troubleshooting.md>). If a file disappears just
before you open it, Denote refreshes the tree instead of showing the operating
system's missing-file error.

### Open an app link

Installed desktop builds accept `denote:///` links containing a URL-encoded
absolute file path. For example:

```text
denote:///Users/example/Notes/projects/roadmap.md
denote:///C:/Users/example/Notes/projects/roadmap.md
```

Denote saves pending work, switches to the most-specific known vault containing
the file, and opens it. An encrypted target vault asks for its password or a
recovery code before opening the pending file.

If the file is not inside a known vault, the operating-system folder picker asks
which containing folder to import as a vault. It starts in the linked file's
folder; use the folder path controls to choose a higher vault root when needed.
Choose the vault root, not the file. Denote opens it only when that folder
contains the linked file. Cancelling keeps the current vault open. App links
cannot contain queries or fragments.

When the Git plugin is enabled, **Clone repo as vault** appears in this Switch
vault dialog beside **Open another folder**. It clones into an empty folder chosen through the native
folder picker. Denote registers and opens that folder only after Git finishes
and the checkout passes repository, path, link, branch, upstream, and Denote
control-file validation. A failed or cancelled clone remains visible for retry
or separately confirmed cleanup; it is never deleted automatically. An
encrypted clone opens at the normal unlock screen.

Before a branch checkout or another Git action that changes the worktree, Denote
saves every open tab and pauses editing. Afterward it refreshes the vault and
reloads surviving tabs from disk while preserving pane layout, tab order,
groups, and per-tab display choices. Files absent on the new branch are closed
and reported.

## Choose a welcome page

Add `.denote.md` at the vault root to open it automatically when the vault has no
tab session to restore. It remains an ordinary editable Markdown file, and its
links resolve normally from the vault root. No welcome file is generated for
user vaults.

To use another `.md`, `.markdown`, or `.mdx` file, open its file menu and choose
**Set as welcome page**. Choose **Use .denote.md/default** from a file menu to
clear that override. Moving or renaming the chosen file keeps the setting;
moving it to Denote Trash clears it.

An explicit file opened from cross-vault search and a saved tab session take
priority over the welcome page. If the welcome file is missing, unreadable, or
invalid, Denote reports the error and leaves the vault available without opening
another fallback page.

Press `Command-P` or `Ctrl-P` to open the command palette. Type a filename
directly, or choose **Find file across vaults**, to search every known available
vault. Selecting a file switches vaults when necessary and opens it. Encrypted
target vaults ask for an unlock before opening the pending result.

[Next: History, trash, and recovery](<History, trash, and recovery.md>)

#guide #files #vaults
