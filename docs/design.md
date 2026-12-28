---
name: Denote
description: A restrained file-native writing workbench for long sessions.
colors:
  graphite-deep: "#121315"
  graphite-rail: "#17191c"
  graphite-sidebar: "#1b1d20"
  graphite-panel: "#202327"
  graphite-border: "#30343a"
  paper-ink: "#e8e5de"
  muted-ink: "#aaa9a2"
  moss-accent: "#9fbe85"
  moss-bright: "#b1cf98"
  danger: "#e28b86"
  light-paper: "#f8f6f1"
  light-sidebar: "#e8e5de"
  light-moss: "#537642"
  light-moss-strong: "#3f6132"
  light-secondary-ink: "#51554d"
  light-tertiary-ink: "#585b53"
  light-warning: "#6f4a00"
  dialog-scrim: "rgba(8, 9, 10, 0.66)"
  highlight-yellow-dark-bg: "#67562a"
  highlight-yellow-dark-ink: "#fff4d0"
  highlight-yellow-light-bg: "#fff0b3"
  highlight-yellow-light-ink: "#3d2c00"
  foreground-yellow-dark: "#f2d87c"
  foreground-yellow-light: "#725600"
  highlight-red-dark-bg: "#613c40"
  highlight-red-dark-ink: "#ffe4e5"
  highlight-red-light-bg: "#ffdce0"
  highlight-red-light-ink: "#6e1830"
  foreground-red-dark: "#ffb4bd"
  foreground-red-light: "#9b2643"
  highlight-green-dark-bg: "#2f5547"
  highlight-green-dark-ink: "#e0fff0"
  highlight-green-light-bg: "#d7f0df"
  highlight-green-light-ink: "#174b31"
  foreground-green-dark: "#add7bc"
  foreground-green-light: "#276344"
  highlight-blue-dark-bg: "#304b65"
  highlight-blue-dark-ink: "#e2f1ff"
  highlight-blue-light-bg: "#dcecff"
  highlight-blue-light-ink: "#173e64"
  foreground-blue-dark: "#a9cdf1"
  foreground-blue-light: "#285f91"
  highlight-purple-dark-bg: "#503f68"
  highlight-purple-dark-ink: "#f4e7ff"
  highlight-purple-light-bg: "#eedfff"
  highlight-purple-light-ink: "#4a2666"
  foreground-purple-dark: "#d7bcf1"
  foreground-purple-light: "#6e3e91"
typography:
  headline:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "2rem"
    fontWeight: 680
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  title:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "1.2rem"
    fontWeight: 680
    lineHeight: 1.3
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.72
  label:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 650
    lineHeight: 1.2
  micro:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "10px"
    fontWeight: 600
    lineHeight: 1.2
  caption:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "11px"
    fontWeight: 400
    lineHeight: 1.4
  compact:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.4
  sidebar-title:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "14px"
    fontWeight: 650
    lineHeight: 1.3
  supporting:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.65
  empty-title:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "18px"
    fontWeight: 650
    lineHeight: 1.3
  brand-mark:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "20px"
    fontWeight: 800
    lineHeight: 1
  dialog-title:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "22px"
    fontWeight: 650
    lineHeight: 1.3
  site-hero:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "clamp(3rem, 8vw, 6rem)"
    fontWeight: 760
    lineHeight: 0.9
  site-lede:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "clamp(1rem, 2vw, 1.25rem)"
    fontWeight: 400
    lineHeight: 1.65
  site-section:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "clamp(2.125rem, 5vw, 4rem)"
    fontWeight: 680
    lineHeight: 1
  welcome-title:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1.18
  section:
    fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Noto Sans, sans-serif"
    fontSize: "1.48rem"
    fontWeight: 680
    lineHeight: 1.3
  mono:
    fontFamily: "SFMono-Regular, Consolas, Liberation Mono, monospace"
    fontSize: "0.88em"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  micro: "3px"
  mark-tight: "7px 3px 7px 3px"
  tight: "4px"
  control: "5px"
  dialog: "8px"
  brand: "12px 5px 12px 5px"
  pill: "999px"
spacing:
  compact: "4px"
  control: "8px"
  panel: "14px"
  document-top: "52px"
components:
  button-primary:
    backgroundColor: "{colors.moss-accent}"
    textColor: "{colors.graphite-deep}"
    rounded: "{rounded.control}"
    padding: "10px 16px"
  button-ghost:
    backgroundColor: "transparent"
    textColor: "{colors.muted-ink}"
    rounded: "{rounded.control}"
    size: "30px"
  button-danger:
    backgroundColor: "{colors.danger}"
    textColor: "{colors.graphite-deep}"
    rounded: "{rounded.control}"
    padding: "7px 12px"
  input-search:
    backgroundColor: "{colors.graphite-deep}"
    textColor: "{colors.paper-ink}"
    rounded: "{rounded.control}"
    height: "36px"
  chip-tag:
    backgroundColor: "{colors.graphite-panel}"
    textColor: "{colors.moss-bright}"
    rounded: "999px"
    padding: "3px 7px"
---

# Design system: Denote

## Overview

**Creative North Star: "The Quiet Workbench"**

Denote should feel like a dependable desktop tool that has receded around the
document. The interface borrows the density and familiar topology of code and
knowledge tools, then removes the visual noise that interrupts long writing
sessions. Structure comes from tonal layers, fine dividers, and selected-state
contrast rather than decorative containers.

The product is dark by default because it is designed for sustained focus, with
a complete light counterpart rather than a partially inverted afterthought.
The file tree and per-pane tabs stay compact; the document keeps generous
measure and vertical breathing room.

Settings exposes Light, Dark, and System as one radio group. The activity-rail
and locked-vault theme actions change the same preference rather than keeping
independent toggle state. System follows the operating system live; fresh state
remains Dark. Both the desktop shell and public website apply the resolved theme
before content paints.

**Key Characteristics:**

- Restrained graphite surfaces with one muted moss accent.
- Dense, familiar workspace chrome around a calm reading column.
- Small radii and one-pixel structure instead of card-heavy composition.
- State motion only; no decorative page-load choreography.

## Colors

The palette is a cool graphite workbench softened by paper ink and a
low-saturation moss accent.

### Primary

- **Workbench Moss:** Current selection, primary action, keyboard focus, and
  durable brand mark.
- **Bright Moss:** Link text and high-emphasis active states on dark surfaces.

### Secondary

- **Measured Danger:** Destructive actions and recoverable error messages only.

### Neutral

- **Deep Graphite:** Application canvas and deepest surface.
- **Rail Graphite:** Activity rail, tabs, and status bar.
- **Sidebar Graphite:** Navigation and file-management surface.
- **Raised Graphite:** Toolbars, hover states, fields, and secondary panels.
- **Paper Ink:** Primary text on dark surfaces.
- **Muted Ink:** Secondary labels, paths, metadata, and placeholders.
- **Light Paper / Light Sidebar:** The light-mode writing and navigation pair.

**The One Accent Rule.** Moss indicates action, selection, or navigation state;
it is not scattered as decoration.

## Typography

**Display Font:** Native system sans
**Body Font:** Native system sans
**Label/Mono Font:** Platform monospace only for code and measurements

**Character:** Familiar desktop typography keeps the interface trustworthy
across macOS, Windows, and Linux. Weight and spacing carry hierarchy without a
separate display face.

### Hierarchy

- **Headline:** Strong document heading with compact tracking and no decorative
  treatment.
- **Title:** Section and empty-state headings.
- **Body:** Comfortable reading copy constrained to an approximately 820px
  editor column.
- **Label:** Compact workspace labels; uppercase is reserved for short category
  markers such as `VAULT` and `OUTLINE`.

**The Native Voice Rule.** UI labels use the system family; monospace never
costumes ordinary controls as technical.

## Layout

The desktop workspace uses a fixed 48px activity rail, a user-resizable vault
sidebar that defaults to 272px, a five-pixel divider target, and a flexible
one-to-four-pane editor grid. Pane dividers are pointer- and keyboard-resizable.
The focused pane may add a 280px default, resizable outline panel. Below 1100px,
the outline overlays the editor and the document padding tightens; below 860px,
the rail contracts.

Chrome uses compact 24–42px rows. Document content has substantially more
vertical space than surrounding controls. The writing column remains centered
and does not become a card.

## Elevation & Depth

Denote is flat by default. Tonal layers and one-pixel borders establish
workspace depth. Shadows appear only where a surface genuinely floats: dialogs,
the brand mark, and isolated image previews.

### Shadow Vocabulary

- **Floating Surface:** A soft downward shadow for dialogs and standalone image
  previews.

**The Flat Workbench Rule.** Navigation and editor panels never use decorative
shadows to simulate hierarchy already expressed by layout.

## Shapes

Most controls use tight 4–5px corners. Dialogs use 8px corners. The Denote mark
uses an asymmetric 12px/5px corner signature so the identity remains visible
without changing standard control geometry.

Borders are one pixel. Pills are reserved for tags, where the silhouette carries
semantic meaning.

## Components

### Buttons

- **Shape:** Compact and gently squared (5px).
- **Primary:** Moss fill with deep graphite text and 10px/16px padding.
- **Hover / Focus:** Slightly brighter moss; keyboard focus is a two-pixel ring.
- **Ghost:** Transparent at rest, raised graphite on hover.
- **Danger:** Reserved for permanent deletion confirmations.

### Chips

- **Style:** Compact pill with a low-dose tint of its assigned tag color, normal
  document ink, and a one-pixel color-derived border. Custom color never replaces
  the theme surface or text tokens, preserving contrast in both themes.
- **State:** Used for tags and filters, never as a generic container. A tag keeps
  one stable color throughout a vault, and the document tag bar exposes a
  keyboard-focusable native color picker. In the editor, pills are reserved for
  a tag-only final line.

### Inputs / Fields

- **Style:** Deep graphite field, one-pixel strong border, 5px radius.
- **Focus:** Moss border plus a one-pixel outer emphasis.
- **Error / Disabled:** Error uses measured danger; disabled state remains
  visible but clearly recedes.
- **System paths:** Show native drive or UNC paths. Windows UI, errors, and
  copied paths never expose the internal `\\?\` canonicalization prefix.

### Navigation

The activity rail is icon-led and uses an active indicator on the leading edge.
Optional sidebar tools use distinct, host-owned role icons: a terminal prompt for
Terminal, a document with an overlaid magnifying glass for Linter, a circuit board
for Compiler, and braces for Code intelligence. Reference/static views use an
open book. Git, graphs, tasks, calendars, reminders, clocks, comments, speech and
credentials retain their own established icons. The same glyph follows each
view into **Organize plugins**, including hidden entries; names, keyboard
controls and focus remain authoritative. Icons use current-color 19px strokes
at the rail and never render downloaded SVG or executable plugin UI.
Plugin-group toggles retain a 24px minimum target with every tool visible.
When the window is too short for every icon, the views and plugins scroll and a
one-pixel line marks the edge that hides more. **Organize plugins**, **Lock
app**, **About Denote** and the theme action stay fixed below them.
Source-control repository and branch controls include their visible labels and
state in their accessible names.
File rows, tabs, and outline entries share compact hover and selected states.
Plugin source-control providers receive distinct, named rail buttons without
becoming static sidebar views. Their host-rendered sidebar starts with a compact
repository list for every detected vault or project repository, then uses visible
branch, create-branch, sync, and commit fields, native controls, semantic lists and headings, keyboard
operable tabs, structured diffs, and polite status regions for progress,
recovery, and limitations. A busy provider that reports the operation it is
running also shows a compact, danger-tinted icon-and-label cancel control beside
that status. Remote work uses the
same vocabulary: labelled URL and name fields for adding, editing, and removing
a remote, the configured authentication mode shown read-only beside a line
directing the user to Settings. Clone onboarding appears in the Switch vault
dialog beside the ordinary folder action. **Choose folder** is a separate
secondary action, and its validated destination is shown before **Clone**, the
primary submit action, becomes available. Selecting a folder never starts a
clone. The confirmation names the URL, optional branch, and selected path.
The form shows progress, cancellation, and failures in place; its footer says
**Cancel**, not **Done**, and closing or switching vaults is disabled while
selection or cloning is pending. Offered repositories remain ordinary buttons.
Anything that reaches a remote, changes where one points, removes
one, restores tracked content from an upstream, or deletes a folder is confirmed
in the standard action dialog, which
names the exact remote, URL, and branch, and a deletion uses the dangerous
variant. History is paged rather than scrolled without end: named refresh,
previous, and next controls sit above the commit list, each disabled when that
page does not exist, and a polite status region names the page on screen or the
read in progress. A selected commit is a definition list of its own metadata
followed by its changed files, and its diff carries no hunk action. Opening a
file is a named button on the row or the changed file it belongs to, absent
where the file was deleted. Plugin data never supplies arbitrary markup.
Changed-file rows show independently measured staged and unstaged counts;
unavailable counts say so rather than displaying zero. A completed pull keeps a
compact native table in **Last remote operation**, with a caption, file row
headers, added/removed columns, previous names for renames, and a written Binary
label instead of numeric counts. The existing polite status region announces
the file count without reading the entire table aloud.
The always-visible branch button expands a searchable picker inside the plugin
sidebar.

Recoverable remote-ahead errors appear above the section tabs, with a written
alert, exact remote branch, native **Pull strategy** selector, and one primary
pull action. A saved merge/rebase preference preselects that strategy;
fast-forward-only divergence requires an explicit choice. Rebase copy warns
that local commit identities change. Conflicted paths in operation progress
have **Resolve:** buttons that open the existing editor without changing tabs
first. Continue remains disabled until every conflict is resolved, while Abort
stays available.

The branch picker uses one compact list that labels local and remote branches, exposes
create-and-switch with an explicit start-point selector when search has no exact
match, and keeps icon buttons for rename and delete. Current branches remain
visible but disabled, and every option keeps an exact accessible action name.
Remote URL management lives on the separate Repository tab.
The plugin manager keeps automatic updates and conditional **Update all** in one
compact update strip beneath the section introduction. **Disable all plugins**
lives separately in a recovery footer below the catalog rather than competing
with normal controls. Activating **Update all** first opens an inline
confirmation that lists exact plugin names with the new permissions each update
asks for, and states that earlier approvals are kept; it never hides this
security consequence behind a progress button. **Review and update** shows new
and already approved permissions as separate lists.
Startup safe mode uses the shared informational notice and a persistent status
label. Enabled packages read **Paused in safe mode**; activation, updates and
executable setup stay disabled, while explicit recovery remains available.
An enabled plugin with an update keeps its installed-version settings and
runtime until the user chooses **Review and update** or **Update all**; the
expanded entry shows both installed and available versions when they differ.
Catalog entries use native disclosure controls, closed by default, with a
44-pixel summary row containing only a chevron, plugin name, and lifecycle
status. Opening one reveals description, provenance, permissions, guide,
settings, and lifecycle actions. Error entries open automatically, focus remains
visible, and nested permissions or JSON disclosures retain native keyboard
behavior.
Expanded guides render a safe documentation subset: section headings,
paragraphs, ordered and unordered lists, emphasis, inline code, fenced code,
quotes, and separators. Markdown markers never appear as literal UI. Raw HTML
is displayed as code rather than executed, and guide links remain labelled
non-navigating text so plugin documentation cannot bypass Denote's external
link confirmation flow. Without a package on disk, a **Read the guide on GitHub**
button takes the guide's place and uses that confirmation flow.
The development-only local-archive action shows a loading label and polite
status while the picker or verification is pending. Repeated clicks cannot
stack native pickers, and cancellation restores the action. Other settings
stay responsive while executable probes and archive checks run in background.
Only enabled packages show **Enabled · update available** and appear in
**Update all**. Disabled packages show **Disabled** with an ordinary **Enable**
action, never an update badge or update action.
Git executable settings use one compact status block per tool: selected source,
resolved path, locked or detected version, validation state, and prerequisite
guidance. Bundled mode shows **not downloaded** until an action first needs it;
opening settings never starts a download. The native path picker appears only
for Custom mode. The signing inspector helps users verify the selected Git's
`user.signingKey`, `gpg.openpgp.program`, or legacy `gpg.program`,
including the possibility of separate Windows GPG keyrings.
The Git settings include a **Signing credentials** section with explicit
**Detect signing key**, the resolved format/program/key, a password-style
**Save passphrase for this key** field, and **Save passphrase** / **Delete saved
passphrase** actions. Saving uses only the OS credential store, never settings
JSON. The field clears on submission, errors, settings changes, repository
changes, or unmount. Pending operations cannot repopulate a stale key selection.
Platform-labeled native disclosures provide Windows PowerShell and macOS/Linux
key-location commands, distinguishing OpenPGP fingerprints from SSH file paths.
Signing copy uses the same native settings typography: 11px supporting text at
1.45 line height, 10px metadata labels, and ordinary compact secondary buttons.
Only commands and key/program values use monospace. With pending settings edits,
**Save settings and detect signing key** stays available, saves through the
normal settings flow, then detects after that save and runtime refresh settle.
A failed save or changed repository cannot continue into stale detection.
The source-control commit form places an enabled-by-default **Sign commit**
control after the commit message. Its native password input exists only while
signing is selected, explains that it overrides saved OpenPGP/SSH credentials
once, and clears after submission or repository change. Commit and Commit and push are
adjacent primary actions. The message may be blank; its placeholder previews the
timestamped manual default.
Refresh, fetch, pull, push, stage, unstage, restore, diff, and file-open actions
use the shared Lucide icon-button vocabulary, while `aria-label` and `title`
retain the full action and target. Loaded patches leave the narrow sidebar and
open as read-only temporary `.diff` tabs in the editor. The editor uses
`@pierre/diffs` for virtualized highlighted patch rendering and keeps compact
file/hunk actions above the patch.
Each pane owns a compact tab row. Tabs use the editor surface plus a two-pixel
moss top edge when active.
Tabs support pointer-driven ordering with a quiet full-outline drop target and a
keyboard equivalent; reordering never changes the underlying file tree.
The row ends with one small plus control. File selection replaces the active tab
in the focused pane; the plus control or Command-T creates the explicit empty
slot needed for another open document. Named tab groups use a compact labeled
header, disclosure icon, and count rather than a separate panel. Collapsing a
group preserves access to its active tab. The tab context menu keeps group,
cross-pane move, and bulk close commands in one keyboard-operable surface.
Dragging a tab over a pane body reveals quiet left, right, top, bottom, and
center docking targets. Edge drops create, reposition, or reshape panes into a
valid split, asymmetric arrangement, or grid; center drops move the tab into the
target pane. Focused-pane contrast stays quiet but visible, and separator focus
uses the normal two-pixel moss ring. Back and forward arrows act on the focused
pane's active tab history, remain disabled when no destination exists, and never
look like global application history.
Plugin rail entries support direct drag reordering plus keyboard move controls
in an Organize plugins popover. That popover uses ordinary text fields for
optional group names, hide/show controls, and a disclosed Hidden plugins list.
Group headers are compact disclosure buttons; grouping never changes plugin
runtime order or permission.
A plugin icon's context menu holds **Go to settings** and **Reload plugin**, in
the tab menu's style. Shift-F10 and the Context Menu key open it too. Going to
settings expands that plugin, scrolls its settings to the top of the dialog, and
focuses the first control.
Pinned tree entries use a compact pin marker and remain above ordinary siblings.
The file-tree toolbar includes a compact eye control that persistently hides or
shows dotfiles and dot folders. It changes the vault's own choice when one is
set in Settings and the global choice otherwise. It is disabled with an
explanation when the whole vault is a code project. Hidden dot folders remove their complete
subtree from the tree presentation only. Git-ignored rows remain in place with
slightly reduced opacity plus explicit screen-reader text; hover, selection, and
keyboard focus restore full legibility.
Right-click creation uses a compact two-action native-style menu adjacent to the
file-tree target. Entry menus extend that surface with rename, move, and trash.
Folder entry menus begin their entry-specific actions with **Find in folder**
and **Expand folder** or **Collapse folder**. Search opens with that folder's
literal trailing-slash path scope selected, while disclosure changes only that
branch.
The root and folder menus expose independent **Mark as project** / **Unmark
project** and **Mark as workspace** / **Unmark workspace** actions, so either or
both roles can apply to one folder. Shift-F10 and the Context Menu key open the
focused folder's surface. Whole-vault and unavailable project/workspace actions
remain keyboard-operable in the command palette.
Markdown file menus can also set the vault welcome page or return to the
root `.denote.md` convention.
Dragging an entry highlights its destination folder or vault root and the
hovered row. File rows and their surrounding row area target the containing
folder rather than the file itself, including when the folder heading has
scrolled out of view. Root-level files and genuine blank root space target the
vault root. The menu move action preserves a keyboard path.
A multi-selection uses the selected-row treatment on every picked row and
replaces the file toolbar with its count, group actions, and **Clear selection**,
so a single-item action cannot be mistaken for a group one. Selecting never opens
a file. A context menu outside the selection clears it first.
The sidebar divider
is visually one pixel but keeps a larger pointer target and exposes arrow-key
resizing.
The vault switcher is a compact recent-folder list with clear current and
unavailable states; adding a new folder remains a separate native-picker action.
An app link opens its file without adding another dialog when a known vault owns
the path. If no known vault owns it, the operating-system folder picker asks for
the containing vault folder and starts at the linked file's parent; cancellation
leaves the current workspace intact.
Vault removal is a two-step inline confirmation. Removing only metadata is
separate from the explicit, danger-styled option to move the folder to system
Trash.

The command palette is one searchable listbox for commands and filenames. Command
rows lead with a command mark, keep category and description quiet, and align an
assigned shortcut on the trailing edge. File rows lead with the filename, keep
vault identity visible, and relegate the relative path to quiet metadata. Arrow
keys skip unavailable commands; Enter runs or opens the active result. A
file-only scope remains available without opening a second dialog.
Project and workspace commands separately include whole-vault marking, the
selected folder, each recorded root (including unavailable roots), and an
unmark-all action.

Vault search separates **Where to search** from search text. The location field
uses compact helper copy for `*`, exact paths, and globs such as `*.html`.
**Filters** is an ordinary disclosure button with visible state and a contained,
scrollable form for tags, types, recency, bookmarks, filename, path, and content.
Command-Shift-F / Control-Shift-F sets the scope to `*` and moves keyboard focus
to the search-text field. Every matching content occurrence has its own
result control, which opens the file and selects that exact term in the editor.

The editable Rich document uses a native context menu for Undo, Redo, Cut, Copy,
Paste, **Paste without formatting**, and Select All. The custom paste action
shows Command/Control-Shift-V and returns focus to the preserved editor
selection.

External web navigation uses a compact confirmation dialog that states the exact
domain and full normalized destination. Existing vault paths and explicit
relative targets stay internal; an unresolved host-like destination is shown
with its default `https://` prefix. The primary choices are explicit: allow that
domain or allow all external domains. Settings show exact trusted domains as
removable rows, or one `*` row when wildcard trust is enabled. The editor toolbar
exposes one compact open-all action only when the active file contains browser
links; the same trust dialog pauses and resumes its ordered queue.

About Denote remains the single build/support surface. Its definition list
shows version, full source commit, platform, architecture, package, and update
channel. **Report a bug** is secondary and states through the resulting GitHub
draft that generated diagnostics must be reviewed. A configured production
build starts its signed check and download after startup restoration, then opens
About with **Restart to update** as the only user decision. Closing About defers
installation without discarding the prepared update. The controls remain
available for status and manual retry. Update controls use explicit checking,
current, downloading, ready, installing, unconfigured, and failure states in a
polite live region. Beneath it, the standard settings checkbox **Include beta
releases** opts into signed release candidates. It is disabled while the
updater is unconfigured or busy, and the update channel row and status text
name the selected channel.

The public website extends the Quiet Workbench rather than introducing a
separate marketing system; its design notes live with its source in
[denote-io/denote.synctune.it](https://github.com/denote-io/denote.synctune.it).

Recoverable editor errors use the existing danger banner with a text-labeled
**Navigate to error** action before the dismiss control. The source editor marks
the full failing line and underlines the precise character; anchor destinations
use a short moss outline instead of a persistent selection color.

### Built-in Welcome Vault

The first-run content is a real editable vault, not a disposable onboarding
overlay. Its welcome note demonstrates headings, tags, tasks, tables, callouts,
code, links, imagery, Unicode, and internal navigation, while the `docs` folder
provides concise task-based reference pages. A `test` folder deliberately uses
Japanese, Russian, mixed scripts, emoji, punctuation, nested paths, links, and
source code so edge cases remain easy to exercise.
New Welcome vaults seed the same canonical guide as both `.denote.md` and
`Welcome.md`; the latter remains for stable links and existing-vault
compatibility.
Older Welcome vaults receive only missing `examples`, `code`, and optional
workflow `plugins` paths once through separate collection markers. Existing
matching paths and user-added content keep their bytes. Encrypted copies wait
for unlock and receive encrypted files before the workspace refreshes.
The `plugins/README.md` index links concise, editable examples rather than
duplicating the plugin guides. Each user-facing plugin has a suitable file or
manual exercise; the SDK-only Reference fixture is excluded. Git practice
explicitly uses a separate vault, never an automatically initialized Welcome
repository.

### Callouts

Callouts are tonal boxes inside the document. Semantic color appears in the
border and low-chroma background; body text keeps normal reading contrast. Each
GitHub alert type has its own color and a text label, so color is never the only
difference.

### GitHub HTML and footnotes

Supported HTML uses the same typography as Markdown. `kbd` looks like a key and
`mark` uses the highlight color. Syntax that Rich mode does not support appears
in the code font on a quiet surface, so it reads as source and not as an error.
Footnotes follow the text in a smaller size, each with a link back.

### Generated tables of contents

Canonical comment-delimited TOCs render as tables of contents with ordinary
nested links. Marker comments stay invisible in Rich mode but remain present in
Source and saved Markdown. Other comments are invisible in the same way.

### Disclosure sections

Markdown `<details>` blocks render as native disclosure sections with a compact
`<summary>` row, visible keyboard focus, and a quiet raised surface. Expanded
content keeps ordinary document typography and spacing rather than becoming a
nested card.

### Code Blocks

Code uses a distinct but nearby editor surface in both themes, never a fixed
light panel inside dark mode. Syntax roles use restrained lavender, moss, amber,
blue, and neutral ink variants with WCAG AA contrast. Gutters, selections,
active lines, matching brackets, and editable fenced blocks share the same
semantic palette. Rich fenced blocks add one compact copy action; editable blocks
place it at the lower edge so the language and delete controls remain clear.
The language control is a compact trigger opening an anchored searchable
combobox. Automatic and Plain text lead the list; names, aliases, and extensions
filter the remaining options. The active and current options use both shape or
weight and color, focus remains visible, Escape restores the trigger, and an
unknown existing identifier stays visible until a supported choice is selected.

Source-only tabs show **Language:** in the status bar. Its compact combobox uses
the same interaction pattern and marks whether the value is Automatic or an
Override. The status control is display state, not a file setting, and remains
available in read mode. Forced-color environments use system focus, selection,
and current-option colors instead of relying on the theme palette.
Auxiliary build and project files use the closest bundled syntax: Go module and
Makefile formats have lightweight core tokenizers; CMake and Groovy use bundled
catalog grammars; `.csproj` and related manifests use XML; `.sln`,
`.properties`, `.ini`, `.cfg`, and `.editorconfig` use properties-style
highlighting.
The picker also includes LaTeX, Jinja, Vue, Angular templates, React JSX/TSX,
common SQL dialects, and the supported functional, scientific, legacy, and
configuration languages. Automatic detection does not guess when extensions are
ambiguous: `.pp` stays plain until Pascal or Puppet is selected. Editor diff
highlighting remains absent from core; optional source-control plugins provide
typed diff data that Denote renders in the host sidebar.
Terraform/HCL uses its bundled parser. Helm `.tpl` files and explicit Helm
overrides use a restrained YAML-plus-template tokenizer that distinguishes
values, actions, functions, variables, and control blocks without executing
templates. Ordinary Helm `.yaml` files stay YAML under Automatic because their
path alone is not enough to distinguish them safely.

### Formatting toolbar

Rich view's formatting toolbar stays on one row. When the pane is too narrow for
every button, the buttons scroll horizontally behind the Rich and Source switch.
The switch stays pinned to the right edge on an opaque background with a divider,
so no button shows through or beside it. A focused button scrolls clear of it.

### Find and Replace

Find and replace is a small non-modal bar at the top right of the focused pane,
below Rich view's toolbar. It opens with one row: the find field with its case,
word, and regular-expression toggles, the match count, previous and next,
**Advanced options**, and close. A disclosure arrow adds the replace row. Advanced
options widen the bar and add the scope, the path pattern, and **Preview
changes**. Any scope beyond the current file keeps them visible, so a vault-wide
**Replace all** is never a surprise. Icon buttons carry the same text in their
accessible name and tooltip.

Keyboard focus stays in the bar's fields while matches are marked in the editor:
amber for the current match and a quieter amber for the others. Results, errors,
and **Undo replace** share one status line. In previews, removed text is shown in
measured danger and replacement text uses the moss accent.

### Binary Editor Notice

Binary files use the plain monospace editor with a persistent warning strip
that names Base64 as the reversible representation and explains save
validation.

### PDF Reader

PDFs use the full pane as a calm read-only document surface. One compact toolbar
keeps controls in this focus order: previous page, page number, next page, zoom
out, editable zoom percentage, zoom in, fit width, fit page, rotate, search
field, previous result, next result, and clear search. Native buttons and inputs
provide the semantics; fit controls expose `aria-pressed`, unavailable actions
remain disabled, and the page canvas follows the toolbar in the tab order.

The viewport uses the editor background around paper-white pages with the
existing restrained shadow. Search highlights use the moss accent, selected
text remains visible in both themes, and keyboard focus uses the standard
two-pixel ring. The toolbar may scroll horizontally in narrow panes rather than
collapsing controls into an unlabeled menu.

Loading, page changes, zoom, rotation, search progress/results, limits, and
errors use one polite atomic status region. Empty, unsupported, corrupt, and
cancelled password states replace only the page viewport. Rendering,
text-layer, and search failures appear as compact scoped notices without moving
or disabling other panes.

Password entry is an in-pane modal surface with a visible title, explanatory
text, native password field, Cancel, and Unlock. Focus starts in the field,
cycles within the prompt, Escape cancels, and retry text never repeats or
reveals the entered password.

### Optional emoji picker

The emoji plugin contributes data, never markup. Denote renders a compact local
picker as a quiet workbench: one search row, three compact filters, a bordered
emoji grid, one selected-emoji detail strip, and a low-emphasis pager. The
current option uses the normal moss selection treatment rather than a decorative
card or oversized typography. Named emoji options, recent/favorite filters,
variant and skin-tone controls, and a polite result status remain visible and
compact. Results are bounded rather than creating thousands of focusable
controls. Arrow keys, Home/End, Enter, and Escape keep selection predictable;
focus remains visible in both themes. Closing or inserting restores the
originating editor selection without jumping to a different pane.

Shortcode suggestions leave focus in the editor. A plain colon is not a command:
only a boundary followed by a shortcode candidate opens the bounded list, and
Escape dismisses that candidate without modifying text. Composition is never
intercepted. Read-only, binary, locked, and unavailable editors expose no
insertion action.

### Optional JSON and YAML viewer

The JSON and YAML plugin contributes parsing, never markup. Denote routes
matching UTF-8 tabs to one host-rendered Structured surface and keeps the
ordinary source editor as Raw. A compact two-button **Structured** / **Raw**
group uses `aria-pressed`, visible text, and the standard focus ring; switching
views never edits or saves the file.

Structured view begins with **Collapse all** and **Expand all** native buttons,
an optional bounded-view notice, and one virtualized tree. Every row states its
key or index, type, scalar preview or child count, and optional YAML anchor, so
meaning does not depend on syntax color. Non-empty containers use a familiar
chevron and an expanded/collapsed accessible name. The root is expanded
initially. Collapse all restores that state; Expand all expands at most 5,000
containers and announces when the bound is reached.

The tree uses one roving keyboard stop. Up/Down move through visible entries,
Left collapses or moves to the parent, Right expands or moves to the first
child, Home/End reach the boundaries, and Enter/Space toggles a container.
Focus moves to a surviving ancestor when collapse hides the current row.
Parsing, expansion limits, and errors use polite status text; parse errors keep
the Raw control available and show a line and column when known. Rows retain
pointer-sized targets, use no decorative motion, and use system borders,
selection, and focus colors under forced colors.

### Optional Kanban boards

The Kanban plugin contributes a bounded board model and Markdown edits, never
markup. Denote owns the **Board** / **Markdown** controls, horizontal board
layout, semantic column and card lists, forms, note-link activation, focus,
status announcements, autosave, and revision history.

Columns use flat sidebar-toned surfaces with one-pixel borders. Cards use the
raised panel tone and tight four-pixel corners; they remain compact work items,
not decorative dashboard cards. Board and column titles stay visually stronger
than metadata. Card Markdown is shown as wrapped plain text, with note links as
inline text links and hashtags as compact semantic pills. Columns share the available
width and text never clips sideways; the board scrolls horizontally only when
its columns reach their minimum width.

**Add card** sits above the cards and adds to the top. A column shows the
configured number of cards, five by default. **Show N more** appears only when
cards are hidden; it shows all of them and lets the column scroll. Collapsing a
column leaves a narrow button with its vertical title. Opening it shows every
card. Collapsed columns are remembered per board on the device, and both
controls work in read mode. Moving a card past the limit reveals it, keyboard
moves skip collapsed columns, and a drop on a collapsed column goes to its top.

Each visually muted grip is a named native button and the pointer drag target.
Space picks up the column or card; arrow keys move it, Home/End reach the first
or last position, Space drops, and Escape cancels. Successful moves keep focus
on the grip and announce the new column and position through a polite live
region. No separate arrow-move controls appear.

Board, column, and card titles are quiet text buttons that become inline fields
when clicked. Card details use the same direct-edit treatment and focus the
details field without jumping back to the title on each keystroke. No pencil
icon is shown. Add and delete flows use native controls in document order.
Deletion requires an inline confirmation and moves focus to the nearest
surviving item.

A closed card takes at most three text lines: the title fills what one line of
details and one line of tags leave free. Clamped text ends in an ellipsis.
Details that repeat the title and tags already shown as pills are left out, and
an empty card shows no placeholder. The delete control appears on hover or focus
and stays visible on touch devices. Markdown links render inline above the
full-area card-open control, so a link click navigates while any non-link body
space opens the full untruncated Markdown editor.

Board errors retain the Markdown control and use written error text rather than
color alone. Read mode keeps links available but disables every mutation and
drag handle. Forced colors retain borders, visible focus, and selected toggle
state; reduced motion adds no special case because board operations use no
decorative animation.

Legacy boards keep the same layout with a written **Legacy Kanban board** label
and disabled mutation controls. Details remain expandable for reading and links
remain actionable. A single **Migrate to native** primary action opens an inline
confirmation explaining the in-place conversion and retained original-source
recovery block. Cancel receives focus; Escape cancels and restores the trigger.
Confirmation restores focus to the now-editable board title and announces the
result. Read mode disables migration.

A title written as `[ ] Title` or `[x] Title` shows a labeled native checkbox
instead of the brackets, disabled in legacy or read mode. Toggling edits the
title and restores focus to the checkbox. Other cards have none; imported
completed cards use struck-through text plus a screen-reader label.

### Optional text sorter

The text sorter is a host-rendered sidebar. The text box comes first, keeps focus
after each addition, and keeps unsent text when the panel closes or adding fails.
Add is the only primary action. Category headings carry a written count,
sub-categories are quieter headings, and each text shows the words that matched.
A filing button names its destination, and its tooltip gives the full path.
After filing, focus moves to the next text.

### Optional calendar and daily notes

Calendar is a host-rendered sidebar, not executable plugin UI. A labelled Dates
select offers Daily and dated, Created, and Last updated when the installed
provider supports them. Created/Last updated visibly exclude daily notes and
omit the daily-note creation button and destination; selecting a date lists
ordinary notes for that event. A compact
Month/Agenda switch, named previous/next month controls, native month input,
and Today action precede the calendar. Month uses a semantic date grid with
one roving Tab stop, localized full accessible names, written note counts, a
border for Today, and the single moss accent for selection.

Arrow keys move by day/week, Home/End within the locale's week, Page Up/Down by
month, and Shift-Page Up/Down by year. Navigation restores focus to the new date
without writing a note. A separate selected-date field and explicit
Create/Open daily note action show the destination path before creation.
Agenda uses date headings and ordinary named note buttons with relative paths.

Loading, failure, empty agenda, and truncation remain written states. One polite
status region reports the displayed month and note count. Stale results cannot
replace the current month or enable an old create action. Existing semantic
theme tokens, visible focus rings, and system forced colors apply without
animation or new color palettes.

### Optional reminders

Reminders is a host-rendered activity-rail surface. The plugin contributes
bounded targets and reminder records, never markup, styles, timers, or native
notification calls. A compact creation form uses labelled native controls for
target, reminder name, date, time, and recurrence. **No note** is always the
first target; when a Markdown note is open, the whole note, headings, and tasks
follow in source order. Edit reuses the same form and moves focus to the name
field. The Repeat and Every controls use one intrinsic two-slot grid; the
disabled interval slot stays reserved when recurrence is off, so selecting a
unit does not move later content. Narrow sidebars stack the slots without
horizontal scrolling. The time-zone label and daylight-saving rule remain
written beside the schedule; invalid skipped local times are errors rather than
silent adjustments.

The reminder list is a flat work queue, not a dashboard. Each row shows the
name, written state, scheduled time with zone, optional vault-relative link,
generic heading/task line anchor, and recurrence. Native buttons expose
**Edit**, optional **Open note**, **Snooze**, **Retry notification**,
**Complete**, **Next occurrence**, **Dismiss**, **Restore**, **Copy**,
**Delete**, or **Cancel** only when each action applies. A compact
**Active** / **Completed** / **Dismissed** group uses visible `aria-pressed`
state and stable counts. Dismiss moves a reminder to its archive rather than
deleting it. Notification failures include written details and preserve the row.
Loading, empty, storage, parse, stale-workspace, and retry states use one polite
status region and do not depend on color.

The activity-rail control uses the bell icon, a visible bounded number badge,
and the same count in its accessible name when reminders need attention. Due
reminders also appear in a fixed in-app banner stack of at most three rows; an
additional count points to the complete panel. One polite atomic status
announcement names the latest reminder. Native buttons open the Reminders panel
or dismiss only the banner. Tab order follows the form, status, list, and row
actions. Native date/time/number inputs keep platform keyboard behavior;
buttons and fields retain standard focus rings, forced-colors borders, and
pointer-sized targets. No decorative animation is added. Encrypted vaults show
a concise notice that reminder names and note paths live outside vault
encryption and may appear in operating-system notification history.

### Optional note graph

The Note graph plugin contributes indexed relationships and bounded graph
models, never markup or executable UI. Denote owns the activity-rail control,
filters, local/global switch, deterministic layout, file navigation, focus,
status announcements, and teardown.

The activity rail first opens a compact graph sidebar with an explicit
**Open in tab** icon action. The full transient tab moves the same controls into
the editor canvas: one quiet title row, compact scope and presentation controls,
an auto-fitting filter row, then a graph that owns the remaining pane height.
It uses the ordinary tab strip, graph icon, close action, reordering, groups,
pane moves, and docking instead of inventing a separate full-screen shell.

The visual signature is one restrained notebook constellation: faint graphite
connections sit on the editor tone, ordinary notes use muted ink, and the active
or selected note becomes the single moss focus. Node size may reflect connection
count, but color never carries that meaning alone. The plot uses a bounded
force-directed layout seeded from a deterministic radial constellation. It has
no decorative bounce, glow, unrelated cluster colors, or perpetual drift.

Dragging a node is direct manipulation: the node remains under the pointer,
connected nodes respond through restrained spring motion, nearby nodes make
space, and release eases the constellation to rest. The pointer uses grab and
grabbing cursors, suppresses note opening after meaningful movement, and keeps
click-to-open for an unmoved press. Model/filter updates retain surviving node
positions rather than restarting the whole graph.

Compact native controls precede the plot. **Global** / **Local** and graph/list
switches use visible `aria-pressed` state. Folder, tag, connection status, and
local depth use labelled native selects. Zoom controls affect only the visual
plot and retain exact accessible names. The tab canvas permits a wider zoom
range and more visible node labels than the compact sidebar.

The equivalent note list is a first-class presentation, not hidden fallback.
It exposes note title, vault-relative path, and written incoming/outgoing counts.
Only one row is in the Tab order; Up/Down, Home, and End move among rows, and
Enter opens the focused note through the host. Search remains a separate native
field. Focus stays visible, filter/query updates do not steal it, and a note
that disappears moves selection to the first surviving result. Opening a note
from the full graph uses or creates another ordinary tab, preserving the graph
for continued exploration.

Empty, local-note-unavailable, input-bound, output-bound, and indexing states
use written guidance plus one polite status region. The plot is hidden from the
accessibility tree because the semantic list exposes the same nodes and actions.
Forced colors use system canvas, text, highlight, and focus colors. Reduced
motion keeps direct dragging but applies neighbor movement and the final layout
without a continuing animation.

### Optional advanced authoring

Text styling, comments, and presentations reuse the compact native controls,
shared button hierarchy, semantic theme tokens, and visible two-pixel focus
ring. They add no button row above the note: the document starts directly
below the shared formatting toolbar. Text style and Open as presentation run
from the command palette or their shortcuts; Comments and Speech also use their
activity-rail actions. Leaving a presentation returns focus to the editor.
Text style and Comments open native dialogs, restore editor focus, and
retain drafts after errors. Comment rows show written whole-note, source-line,
resolved, missing-text, or ambiguous-text states. Reattachment and deletion are
explicit keyboard-operable actions; color never represents comment state.

The Note comments rail icon uses the existing compact count badge with neutral
`--border-strong` background and `--text-primary` ink, never a red or accent
notification color. It shows only the active note's open-comment count and hides
zero. The accessible name includes the exact count; the visible badge follows
the shared `99+` limit. It opens the existing dialog without switching sidebar
views and participates in plugin ordering, grouping, and visibility controls.
Forced colors use canvas/text colors rather than an alert highlight.

The following content-only palette is an intentional exception to the one
accent rule for application chrome. `src/lib/authoring.ts` owns these exact
foreground/background pairs; executable plugins can select names, never CSS.
Every pair has a measured contrast of at least 4.5:1. Foreground-only styles use
an opaque editor background (`#181a1d` dark, `#f8f6f1` light), including inside
callouts. All color controls have written names, inline styles have written
tooltips, and foreground styles are underlined. Do not use color alone to
express meaning in a note. Forced colors use system text, canvas, and borders.

| Color | Dark highlight background / ink | Light highlight background / ink | Dark / light foreground |
| --- | --- | --- | --- |
| Yellow | `#67562a` / `#fff4d0` | `#fff0b3` / `#3d2c00` | `#f2d87c` / `#725600` |
| Red | `#613c40` / `#ffe4e5` | `#ffdce0` / `#6e1830` | `#ffb4bd` / `#9b2643` |
| Green | `#2f5547` / `#e0fff0` | `#d7f0df` / `#174b31` | `#add7bc` / `#276344` |
| Blue | `#304b65` / `#e2f1ff` | `#dcecff` / `#173e64` | `#a9cdf1` / `#285f91` |
| Purple | `#503f68` / `#f4e7ff` | `#eedfff` / `#4a2666` | `#d7bcf1` / `#6e3e91` |

Presentation authoring uses a quiet Source/preview split with a bounded optional
overview grid, not a separate application shell. The preview reuses Denote's
Markdown renderer and link/image controls. Full screen retains named native
navigation, playback, interval, loop, and exit controls. Slide numbers and
countdown remain written; only slide changes use a live status announcement.
Playback buttons and labeled fields share a 32-pixel control row. Loop uses a
15-pixel native checkbox with no text-input padding or default margin, centered
beside its label in the same keyboard-operable row. Control groups wrap without
separating labels from their fields, and fullscreen exit stays a compact action.
The optional 140 ms fade is state motion and is disabled for reduced motion.

### Optional sensitive tools

Speech and Credential store have named activity-rail actions and host-rendered,
non-modal sidebars using the existing resizable vault-sidebar layout. They
participate in plugin ordering, grouping, and visibility without granting
downloaded workers a sidebar permission. Headers, compact controls, semantic
theme colors, and focus/forced-colors treatment match other plugin panels.
Tab can leave either panel; closing restores available trigger/editor focus.
Tab order follows the visible controls;
capture moves focus to finish/cancel, stopped audio to its next explicit action,
and slide reordering follows the moved slide rather than a newly disabled button.
Recording has written state, a timer, input meter, and measured-danger border,
never a color-only indicator. Control-Space starts and stops note dictation
without requiring Source or manual caret placement. The review explicitly
distinguishes captured insertion/replacement from a safe end-of-note append.
Model/license/download approval is separate from
enablement. Transcript insertion is a distinct primary action after review.
Sensitive sections use 12-pixel internal gaps and 16-pixel group spacing;
paragraphs, fields, playback controls, and action rows never touch. Recording
state/timer/meter/actions have their own measured gaps. Keep long supporting
button labels wrapping at word boundaries in narrow sidebars.
Dictation shortcut configuration is a labeled native text field in a disclosure,
with explicit save and default actions, local persistence, and visible validation.
It is excluded from recording gestures and disabled while capture is active.
Credential secrets remain masked, revealing is explicit and short-lived, and
copy/exposure/export risks stay written next to their controls. Password fields
are cleared immediately after use and views disappear on lock or scope loss.
The credential table keeps name/link, username, masked secret, and row actions
together; copy controls have exact field/service names and secrets never wrap
into unreadable character columns. Narrow panels use a named, keyboard-focusable
horizontal scroller. Service links reuse the standard external-link dialog with
only one-time approval, never a new persistent domain choice.
Reveal/hide uses the shared icon-button treatment with eye/eye-off glyphs,
exact accessible action names, tooltips, and pressed state instead of wrapping
Show/Hide text.

The assistant uses the same sidebar with three views: Chat, History, and
Settings. A text badge says **Remote** or **On this computer** next to every
provider and answer; the amber border only supports it. The question form stays
at the bottom while the conversation scrolls. Citations are small numbered
buttons whose accessible name gives the note and lines. The consent prompt names
the provider, address, and notes before its primary action. Suggested changes
show added and removed lines with `+` and `-` marks, not only color, and each has
its own **Accept** and **Dismiss**. Progress uses one status line; the growing
answer itself is not announced.

### Optional formulas

A formula in a note takes the size and the color of its text and has no frame. One
that stands alone in its paragraph is centered and scrolls sideways when it is too
wide. It is a button named **Formula** with its TeX. Selecting it, or Return on a
selected one, opens its source in place. Return or leaving the field saves, and
Escape cancels. A formula that stands alone needs Command-Return or Ctrl-Enter,
because Return adds a line.

A formula that cannot be read shows its source in a dashed danger border. The
tooltip and the accessible name give the reason, so meaning never depends on color.
A `math` code block uses the toolbar of diagrams, with **formula** in its labels.

### Optional Mermaid diagrams

The Mermaid plugin contributes only a renderer registration and a separately
declared sandbox module. Denote owns the fenced-block toolbar, figure, error
surface, source editor, copy/export actions, focus, status announcements, and
teardown. Plugin code never supplies React, HTML, CSS, or editor controls.

The toolbar is a compact native-button group in document order: source, copy,
then export. Every icon has an accessible name and native tooltip; unavailable
actions are disabled rather than hidden. **Show diagram source** reveals the
ordinary fenced CodeMirror editor and moves focus to the located error line when
known. Parse errors use a full one-pixel danger border, a written error heading,
message, and location, so meaning never depends on color.

The rendered figure uses an explicit safe `%% denote:title:` value of at most 80
characters or the generic **Mermaid diagram** label. The scriptless display
iframe is hidden from the accessibility tree so arbitrary visible node text is
not announced as UI; the adjacent source action is the readable non-visual
fallback. Light, dark, increased-contrast, and forced-colors state rerenders the
diagram, while reduced motion disables transitions and animation.

Active rendering uses one off-screen opaque sandbox at a time. Loading, success,
copy, export, cancellation, and failure use polite status updates. Closing the
tab or losing the contribution unmounts the figure and source surface, restores
ordinary code rendering, and keeps keyboard focus in the surviving editor
structure.

### Editor Settings

Editor text size uses a compact 12–24 px range with minus/plus controls and a
tabular numeric value. A two-choice radio group controls two- or four-space Tab
indentation. Both settings change document and source surfaces, not application
chrome. Line numbers use a quiet gutter. Spaces, tabs, line endings, and trailing
whitespace are low-contrast source annotations that become prominent only when
explicitly enabled. The settings dialog applies changes immediately and states
that markers never change saved content.
Its header, section tabs, close control, and footer remain outside the scrolling
body, so enabling a plugin or using a minimum-height window never hides the
close path or exposes the editor underneath.
Rich/source controls remain visible in a disabled segmented state while guides
force source mode; their tooltip names the setting that restores mode switching.
Files inside an explicit or implicit project use the same restrained gutter to
force line numbers, and project Markdown forces Source mode with project-specific
guidance. These constraints are transient overlays: leaving the project or
removing its governing mark immediately returns to saved display settings and
the vault Markdown preference.

### Project Context

The status bar shows a compact **Project:** label for the closest available
explicit or implicit project root of the focused file. Explicit nested roots
therefore win over workspace child projects. Changes also use the existing
polite screen-reader status announcement. With no focused project file, no
project status or plugin recommendation is shown.

The Plugins settings section may show a non-blocking **Code tooling** group for
an active project. Its Git, Terminal, Language server, Linter, Compiler, and Code
navigation rows use the existing status treatment for unavailable, disabled, or
enabled states and never imply automatic installation.

Only the isolated development build adds **Load local plugin archive** to the
Plugins header. A loaded local package uses the ordinary plugin card, labels
trust as **Local development archive**, and shows a persistent informational
notice that it must be disabled before a rebuilt archive with the same ID is
loaded. Release builds expose no local-package control.

When an otherwise unmarked vault root safely contains a `.git` file or
directory, a non-modal suggestion appears in the workspace chrome. It offers
**Mark as project** and **No thanks**, never marks automatically, and disappears
permanently for that vault after either dismissal or manual root
project/workspace marking.

### Optional code intelligence

Code intelligence extends the existing compact plugin sidebar, not a separate
IDE shell. Native language/scope selectors precede a written status and
progress/error region. Setup is progressively disclosed, with one **Save and
approve** primary action per form; starting and debugger actions remain secondary.
Executable selection never executes a tool. Inputs, JSON code fields, focus,
disabled state and forced colors reuse the workbench tokens and button hierarchy.

Navigation results are named buttons in semantic lists, with symbol/container,
path, project, language and line/column. File/position jumps stay searchable and
keyboard reachable. Diagnostics expose written severity and exact positions;
source underlines/gutters supplement rather than replace the list. Hover/help
uses the existing safe host-rendered Markdown subset, never literal formatting
markers or injected HTML.

Debugger controls are text-labelled, capability-gated and independently opt-in.
Threads, frames, scopes, variables, watches and output remain compact inspectable
data. Unsupported/external source locations never masquerade as working links.
Native disclosure sections contain setup and logs without traps or custom
dialogs. No-server, disabled, busy, stale, crash, unsupported and encrypted states
keep ordinary source editing available.

### Optional linters, builds and terminals

Linter and Build and compiler reuse the compact code-tool sidebar, shared
buttons, native language/scope selectors and disclosed executable setup.
**Save and approve** is separate from execution. Written run IDs, exit status,
separate output streams and error text remain visible. Problems expose severity,
rule, path and position through named buttons; underlines/gutters/hover are
supplementary. Fix previews show Before/After and a separately explicit
**Apply fix**. Unsaved builds offer **Save all and build** or **Run on saved
files**, never an implicit save.

Ghostty terminal uses host-owned, keyboard-operable tabs within the same
workbench sidebar. Tab arrows/Home/End change tabs; ordinary Tab leaves terminal
input, and **Send Tab** is the explicit shell-completion alternative. The input
has a visible focus ring and a named native textarea. Search, Copy, Paste,
project-relative file navigation and detected links have ordinary controls;
multiline/control-character paste is reviewed. A bounded text alternative
supplements the canvas. Running-tab close, vault switch, shell reconfiguration
and quit confirmations name the termination consequence. Unsupported platforms,
startup failures, output limits and failed exits remain written states.

### Source Outline

Project source uses the available pane width rather than the centered writing
measure. The outline becomes a compact 280px source navigator. Its upper section
is a scrollable monospace symbol list showing function, type, module, resource,
or section plus the source line; visible-range rows use the quiet selected
surface.

Below the symbols, a code minimap preserves the file's vertical distribution,
indentation, relative line lengths, comments, and emphasized declaration lines.
A moss-outlined window overlays the live viewport. Pointer clicks or drags jump
proportionally through the file. The complete minimap is one keyboard-focusable
vertical slider: arrows move by a small fraction of the viewport, Page Up/Down
move by one viewport, and Home/End jump to the boundaries. Its accessible value
announces the visible line range and total lines.

A five-pixel divider sits before both Markdown and source outlines. Dragging
resizes the panel from 180 to 480px; keyboard Left/Right changes width, Shift
uses a larger step, Home restores 280px, and End uses the maximum. Focus uses
the standard moss ring and the chosen width persists locally.

### Vault Security

The locked vault replaces the workspace with one focused unlock surface and
keeps theme and vault-switch controls available. Encryption management uses a
compact modal, explicit password confirmation, and plain-language disclosure
that paths remain visible. Recovery codes use a dense two-column monospace list
and cannot be dismissed until the user confirms they were saved. Full
decryption is the only danger-styled encryption action.

### App lock

**Settings → Security** owns the optional app lock. Use native checkboxes for
enablement and independent password/device methods, labeled password fields,
and a bounded inactivity select with **Disabled** selected initially.
**Save app lock** is the single primary action; **Lock app now**, password
changes, and the dialog's **Done** action remain secondary.
The section reuses the Editor section's rhythm: 12-pixel sentence-case
headings with 11-pixel tertiary descriptions, one-pixel row dividers, checkbox
rows with a title and description, and label/field rows whose 32-pixel fields
sit in a right-hand column and stack below 680 pixels. Content aligns to the
top of the scrolling body; rows and buttons never stretch to fill spare height.

The app unlock surface reuses the locked-vault card and shared control tokens,
but says **App password** and never shows vault names, paths, switchers, note
views, or plugin banners. With both methods enabled, **Unlock app** is primary
and native device unlock is secondary. Authentication starts only from an
explicit action. Cancellation and failure keep the app locked, clear password
fields, announce the error, and restore focus. Settings remain reachable after
app unlock even when vault encryption is still locked. Password drafts clear
when Settings closes or its Security section is withdrawn.
Keep the vault-encryption distinction in Security settings, not on the unlock
screen.

## Do's and Don'ts

### Do:

- **Do** keep the document column visually dominant over workspace chrome.
- **Do** use moss for selected state, focus, links, and primary actions.
- **Do** preserve complete dark and light token pairs.
- **Do** keep all core workflows keyboard operable with visible focus.

### Don't:

- **Don't** turn files, settings, or editor sections into nested cards.
- **Don't** use pure black, pure white, neon accents, or glowing borders.
- **Don't** add decorative motion to a task-focused workspace.
- **Don't** replace familiar desktop affordances with novel control shapes.
