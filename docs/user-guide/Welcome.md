# Welcome to Denote 👋

![Orbiting note](assets/orbit.svg)

<!-- toc -->
- [What is Denote](#what-is-denote)
- [Try a little of everything](#try-a-little-of-everything)
- [Expandable details](#expandable-details)
- [Syntax highlighting](#syntax-highlighting)
- [Example files](#example-files)
- [Read the guide](#read-the-guide)
- [Test heading navigation](#test-heading-navigation)
- [Tags](#tags)
<!-- /toc -->

>![info]
> This ordinary local folder is your built-in guide. Edit it, encrypt it, move it,
> or delete it. Its `.denote.md` opens when no tab session needs restoring, and
> Denote never replaces your changes.
> When a release adds the `examples`, `code`, or `plugins` collection, Denote
> adds only missing paths once. Existing files keep their bytes.

## What is Denote

Denote is a file-native workspace for Markdown, text, images, PDFs, and any
other regular file. Your files remain the source of truth.

## Try a little of everything

- [x] Open a note in a tab
- [ ] Drag a tab onto a pane edge to split the editor
- [ ] Switch this file to read mode, then return to write mode
- [ ] Press `Command-Shift-F` or `Ctrl-Shift-F` and search for `tag:guide`
- [ ] Press `Command-P` or `Ctrl-P`, run a command, then find a filename
- [ ] Highlight words and press `Command-K` or `Ctrl-K` to create a link
- [ ] Pin a page in the file tree
- [ ] Use a Markdown file menu to set or clear the vault welcome page
- [ ] Open **Editor settings**, change text size and Tab indentation
- [ ] Open this page's external links together from the editor toolbar
- [ ] Use the table of contents above to jump between headings
- [ ] Edit this checklist and wait for autosave
- [ ] Open **History** and restore an earlier revision
- [ ] Enable **Note graph** and inspect this note's local connections
- [ ] Enable **Mermaid diagrams** and open the diagram example
- [ ] Enable **Kanban boards** and open the board example
- [ ] Enable **Reminders** and create one from the reminder targets example
- [ ] Open the PDF, JSON, YAML, and a few files in `code`

| Feature | Where to try it |
| --- | --- |
| Rich Markdown | This page |
| Internal links | [Getting started](<docs/Getting started.md>) |
| External links | [Denote on GitHub](https://github.com/denote-io/denote) |
| Edge cases | The multilingual `test` folder |
| Images | The orbit above |
| Callouts | The information and warning boxes |
| Code themes | The block below |
| Optional note graph | Enable **Note graph**, then choose this note in **Local** mode |
| Optional diagrams | [Mermaid diagram example](<examples/Mermaid diagram.md>) |
| Optional boards | [Kanban board example](<plugins/Kanban board.kanban.md>) |
| Optional reminders | [Reminder targets](<plugins/Reminders.md>) |
| More optional workflows | [Plugin examples](plugins/README.md) |
| PDF reader | [Synthetic PDF](<examples/Hello document.pdf>) |
| Structured data | [JSON](<examples/Sample data.json>) and [YAML](<examples/Sample data.yaml>) |
| Source languages | The `code` folder |

## Expandable details

<details>
<summary>Open a Markdown disclosure</summary>

This hidden section renders with ordinary **Markdown** formatting.

- Disclosure remains keyboard operable.
- Add `open` to the `<details>` tag to expand it initially.

</details>

## Syntax highlighting

JavaScript and TypeScript fences accept both long names and common `js` / `ts`
aliases. PHP, Java, and other common languages use the same adaptive palette.

```js
const vaults = ["work", "music", "random"];
```

```typescript
const activeVault = vaults.find((vault) => vault === "music");
```

```php
<?php echo "Denote"; ?>
```

```java
record Note(String title) {}
```

## Example files

The `examples` folder contains one safe local Mermaid note, a deterministic
one-page synthetic PDF, and nested JSON and YAML files. The JSON and YAML viewer
plugin can show the data as collapsible trees; Raw view always keeps the exact
source.

The `plugins` folder contains [examples for each user-facing plugin](plugins/README.md):
daily and dated notes, emoji practice, a manual Git exercise, structured data,
the Kanban board, a Mermaid flow, math formulas, linked graph notes, advanced
tasks, reminder targets, templates, an import and export page, a proofreading
report, an assistant exercise, and texts to sort.
Enable only the plugin you want to try. Opening these files never installs
anything or initializes a Git repository.

The `code` folder contains tiny invented files covering every distinct core
syntax-highlighting mode plus filename-only formats. Read
[its coverage note](code/README.md) for alias deduplication and the intentionally
ambiguous `.pp` behavior.

>![warning]
> A vault password cannot be recovered without an unused recovery code. Save the
> ten codes somewhere outside the encrypted vault.

## Read the guide

1. [Complete feature reference](<docs/Feature reference.md>)
2. [Getting started](<docs/Getting started.md>)
3. [Writing and formatting](<docs/Writing and formatting.md>)
4. [Search and replace](<docs/Search and replace.md>)
5. [Files, tabs, and vaults](<docs/Files, tabs, and vaults.md>)
6. [History, trash, and recovery](<docs/History, trash, and recovery.md>)
7. [Vault encryption](<docs/Vault encryption.md>)
8. [Editor display](<docs/Editor display.md>)
9. [Keyboard shortcuts](<docs/Keyboard shortcuts.md>)
10. [Optional plugins](<docs/Optional plugins.md>)
11. [App lock](<docs/App lock.md>)
12. [Data, backups, and removal](<docs/Data, backups, and removal.md>)
13. [Sync between devices](<docs/Sync.md>)
14. [Troubleshooting](<docs/Troubleshooting.md>)

Explore the `test` folder for Japanese, Russian, mixed-script, emoji,
punctuation, nested-path, link, rename, and move fixtures. Use `examples`,
`plugins`, and `code` for safe document, structured-data, optional-workflow,
diagram, and language samples.

## Test heading navigation

Use the generated table of contents at the top of this page, or follow
[What is Denote](welcome.md#what-is-denote) to verify case-insensitive file and
heading navigation. [Try a little of everything](#try-a-little-of-everything)
tests a same-file-only anchor.

## Tags

Keep document tags on a tag-only final line. Rich mode renders that last line as
colored pills. Hashtags in headings, tables of contents, prose, code, or earlier
lines remain ordinary text.

---

Unicode and emoji can live together: English · 日本語 · Русский · Español · 🎵

#welcome #denote #getting-started #project/日本語
