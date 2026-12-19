# Keyboard shortcuts

| Action | macOS | Windows / Linux |
| --- | --- | --- |
| Open command palette | `Command-P` | `Ctrl-P` |
| Open settings | `Command-,` | `Ctrl-,` |
| Find file across vaults | Open the command palette and type a filename | Open the command palette and type a filename |
| Find in current file or active PDF | `Command-F` | `Ctrl-F` |
| Search vault | `Command-Shift-F` | `Ctrl-Shift-F` |
| Create file | `Command-N` | `Ctrl-N` |
| Create blank tab | `Command-T` | `Ctrl-T` |
| Add editor pane | `Command-\` | `Ctrl-\` |
| Close focused pane | `Shift-Command-\` | `Ctrl-Shift-\` |
| Focus next / previous pane | `F6` / `Shift-F6` | `F6` / `Shift-F6` |
| Focus pane 1–4 | `Option-Command-1..4` | `Ctrl-Shift-1..4` |
| Find and replace | `Command-H` | `Ctrl-H` |
| Save now | `Command-S` | `Ctrl-S` |
| Paste without formatting | `Command-Shift-V` | `Ctrl-Shift-V` |
| Create or edit link (notes and Kanban card titles and details) | `Command-K` | `Ctrl-K` |
| Insert emoji (optional Emoji picker plugin) | `Command-Shift-E` | `Ctrl-Shift-E` |
| Text style (optional Text highlighting and coloring) | `Command-Shift-H` | `Ctrl-Shift-H` |
| Note comments (optional Note comments) | `Command-Option-M` | `Ctrl-Alt-M` |
| Open as presentation (optional Markdown presentation slides) | `Command-Option-P` | `Ctrl-Alt-P` |
| Start/finish dictation in a Markdown note (optional Speech, configurable) | `Ctrl-Space` by default | `Ctrl-Space` by default |
| Code completion in source files (optional Code intelligence) | `Ctrl-Space` | `Ctrl-Space` |
| Go to definition (optional Code intelligence) | `F12` | `F12` |
| Find references (optional Code intelligence) | `Command-Shift-F12` | `Ctrl-Shift-F12` |
| Signature help (optional Code intelligence) | `Command-Shift-Space` | `Ctrl-Shift-Space` |
| Format source (optional Code intelligence) | `Option-Shift-F` | `Alt-Shift-F` |
| Next diagnostic (optional Code intelligence) | `F8` | `F8` |
| Close tab | `Command-W` | `Ctrl-W` |
| Increase editor text / zoom active PDF | `Command-+` | `Ctrl-+` |
| Decrease editor text / zoom active PDF | `Command--` | `Ctrl--` |
| Reset editor text / active PDF zoom | `Command-0` | `Ctrl-0` |
| Switch tabs | `Ctrl-Tab` | `Ctrl-Tab` |
| Previous tab | `Ctrl-Shift-Tab` | `Ctrl-Shift-Tab` |
| Move tab left/right | `Option-Shift-Left/Right` | `Alt-Shift-Left/Right` |
| Switch vault | `Shift-Command-O` | `Ctrl-Shift-O` |
| Extend file-tree selection | `Shift-Up/Down` | `Shift-Up/Down` |
| Add or remove the focused file-tree row | `Shift-Space` | `Shift-Space` |
| Select all visible file-tree rows | `Command-A` | `Ctrl-A` |
| Open focused folder context menu for project/workspace actions | `Shift-F10` or Context Menu key | `Shift-F10` or Context Menu key |
| Open focused plugin icon menu for settings and reload | `Shift-F10` or Context Menu key | `Shift-F10` or Context Menu key |

The command palette lists assigned shortcuts beside their commands. Type a
command name, category, description, keyword, or filename; use Up/Down and
Enter to run the active result.

On macOS, the application, File, Edit, View, Window, and Help menus expose the
same core commands, including Settings, vault actions, search, pane controls,
editor text size, and tab/window closing.

The search shortcut keeps the active file in **Where to search** and focuses
**Search text**. Type `*` in the location field to search the vault or a pattern
such as `*.html` to limit file types.

When a PDF is active, the search shortcut focuses **Search this PDF** instead.
Enter moves to the next match, Shift-Enter moves to the previous match, and
Escape clears the PDF query. Every PDF toolbar control is reachable in visual
order with Tab and Shift-Tab. The password prompt traps focus until Unlock,
Cancel, or Escape.

`Escape` hides the document outline when it is open. Sidebar and pane dividers
use arrow keys and Home. File-tree context menus use arrow keys and
Escape. Press Escape then Tab to move focus out of a source/code editor when Tab
is configured to indent. Tab context menus expose bulk close, group, and
cross-pane actions.
Folder and root context menus include separate project and workspace marking.
Use the command palette for whole-vault actions and unavailable project/workspace
roots. Active-project changes, including workspace-discovered projects, are
visible in the status bar and announced to screen readers.
The source outline's code-minimap slider uses arrows for small moves, Page
Up/Down for viewport moves, and Home/End for the file boundaries.
The outline divider uses Left/Right, Shift for a larger step, Home for its
default width, and End for its maximum width.
All toolbar and dialog actions are keyboard reachable and use visible focus
indicators.

In a full-screen presentation, arrows and Page Up/Down move slides, Home/End
reach the first/last slide, Space on the slide plays or pauses, P pauses, and
Escape exits. The visible playback buttons, positive interval field, and Loop
checkbox remain available through Tab. Comments use native form controls,
resolve/reopen actions, explicit reattachment, and confirmed deletion; Escape
closes the dialog and returns focus to the note.

Speech and Credential store open from named activity-rail buttons as non-modal
sidebars. Tab and Shift-Tab can leave them. With Speech enabled and its local
model installed, Control-Space starts dictation in a writable Rich or Source
note; the next press stops and transcribes locally. Review and insert the
transcript explicitly. Change the device-local binding under **Speech →
Dictation shortcut**; the command palette and sidebar display the saved choice.
Shortcut configuration never authorizes microphone access. Escape stops recording before other editor actions; in
the idle sidebar it closes the panel. Credential row links, field-specific
copy controls, entry forms, and deletion confirmation are keyboard-operable.
Operating-system shortcuts can intercept the configured combination before
Denote receives it; the visible **Start dictation** control remains available.

With the optional JSON and YAML viewer, Tab reaches the Structured/Raw group,
Collapse all, Expand all, and the tree. Inside the tree, Up/Down move through
visible entries; Left collapses or moves to the parent; Right expands or moves
to the first child; Home/End move to the first/last visible entry; and
Enter/Space toggles a container. Collapse restores focus to the nearest visible
ancestor, and status changes are announced politely.

[Next: Optional plugins](<Optional plugins.md>)

#guide #shortcuts
