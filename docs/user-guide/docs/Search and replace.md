# Search and replace

## Search

Press `Command-F` on macOS or `Ctrl-F` on Windows and Linux. Denote opens search,
places the active file in **Where to search**, and focuses **Search text**. Use:

- `*` for every indexed file in the vault;
- an exact relative path for one file;
- a filename glob such as `*.html`;
- a path glob such as `docs/*.md` or `docs/**/*.md`.

Right-click a folder and choose **Find in folder** to open Search with that
folder's `<folder>/` path scope selected. A trailing slash searches every file
below that literal folder path.

When a PDF is active, the same shortcut focuses the PDF reader's own local
search field. PDF matches use the document text layer and stay in that tab.
Enter moves forward and Shift-Enter moves backward. PDFs above 500 pages, pages
without selectable text, and extraction failures report an explicit limitation.
PDFs are excluded from the vault content index and from replace, but filename
search in the command palette still finds them.

Enter words in the separate search-text field. Open **Filters** to choose tags,
file types, recency, bookmark state, filename, path, or content visually. The
controls are fully keyboard operable. Every matching content occurrence appears
as its own result. Choose one to open its file and move the editor to that exact
term.

Inline filters remain available for saved or pasted queries:

```text
release notes tag:work file:"project atlas"
content:"follow up" path:projects
type:markdown bookmarked:true recent:7d
```

Supported filters:

- `tag:`
- `file:` or `filename:`
- `path:` or `folder:`
- `content:`
- `type:`
- `bookmarked:`
- `recent:Nd`

Search, vault-wide replace, and filename search skip files and folders whose
name starts with a dot, such as `.obsidian`. To search them, turn on **Filters →
Include dotfiles and folders**. `.git` is never searched.

Automatic indexing reads up to 10 MB per file and stops at a 64 MB aggregate
content budget. Notes are indexed before other files. Initial indexing runs in bounded background batches so you can
keep editing large vaults. Saved edits update only the changed files rather than
rebuilding every note. Renames, moves, trash, and restores update the affected
paths; a full file refresh reconciles external changes. Search and related
calendar, graph, and task-list views reuse unchanged note metadata.

Opening a search result clears errors that belonged to the previous file.

With optional **Text highlighting and coloring**, **Filters → Notes with
highlights** limits results to saved Markdown notes containing its documented
highlight syntax. An empty query lists each indexed excerpt separately and
opens its exact source range. Color-only text is not a highlight. The bounded
highlight projection reports omissions separately; ordinary vault search
continues to work without the plugin.

## Command palette and filename search

Press `Command-P` on macOS or `Ctrl-P` on Windows and Linux. The command palette
lists all available actions and shows shortcuts where assigned. Search commands
by name, description, category, or keyword.

Type a filename directly to include filename matches from all known available
vaults, or choose **Find file across vaults** for a file-only list. File matching
does not search paths, tags, or content. Use the arrow keys and Enter to run a
command or open a file.

## Replace

Use `Command-H` on macOS or `Ctrl-H` on Windows and Linux. Replace can target the
current file or the vault. Choose **Find** to build selectable before/after
previews, then choose **Replace**. The dialog stays open and reports how many
instances were replaced. Vault-wide replacement checks that files did not
change after preview.

[Next: Files, tabs, and vaults](<Files, tabs, and vaults.md>)

#guide #search
