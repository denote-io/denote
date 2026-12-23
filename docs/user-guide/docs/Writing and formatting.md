# Writing and formatting

Markdown files use a rich editor in each pane. It shows the Markdown and HTML
that GitHub renders. A part that Rich cannot show appears as its source, and the
rest of the note stays editable. See
[What Rich mode shows](#what-rich-mode-shows).
Opening a note, focusing it, or switching between Rich and Source does not edit
or autosave it. Trailing spaces, tabs, and blank lines remain in the source.
If you remove whitespace explicitly in Source, Denote does not restore it after
you switch back to Rich.
Editing elsewhere in Rich also preserves untouched trailing spaces, tabs, hard
breaks, and line endings. Literal equals signs and spaces after punctuation are
not unnecessarily escaped or removed. Backslashes remain when Markdown needs
them to distinguish literal text from an actual heading or formatting marker.
Your chosen italic, bold, and bullet markers stay unchanged: `_italic_` does not
become `*italic*`, and `- item` does not become `* item`. New items continue the
existing list style. Explicit marker changes in Source remain authoritative.
Lists you start in Rich by typing `-`, `+`, or `*` and a space keep that marker.
Words such as `snake_case__`, a lone `--`, and `--flag` are saved without
backslashes. Denote keeps one where Markdown could read the text as formatting,
as in a literal `\_word\_` or a `--` directly below a line of text, which would
make that line a heading.

## Common Markdown

```markdown
# Heading

**Bold**, *italic*, `inline code`, and [a link](https://example.com).

- Bullet
- [ ] Task

> Quoted text
```

Use the toolbar for headings, emphasis, lists, links, images, tables, code
blocks, thematic breaks, frontmatter, and callouts.

The optional [Emoji picker](<Optional plugins.md#emoji-picker>) adds a local
searchable toolbar picker and dismissible shortcode suggestions in Rich and
Source modes. Emoji insert as ordinary Unicode and support undo/redo; disabling
the plugin never changes inserted text.

Generated tables of contents using exact `<!-- toc -->` and `<!-- /toc -->`
marker lines render as tables of contents in Rich mode. Every item must
be a link; nested link-only lists are supported. Denote preserves those markers
after Rich edits and when switching to Source. Other HTML comments are hidden in
Rich mode and stay in the source. A line containing `---` renders as a full-width thematic
separator. In Rich mode, typing the third dash converts the line immediately
and moves the caret to a new paragraph.

Use `Command-Shift-V` on macOS or `Ctrl-Shift-V` on Windows and Linux to paste
text without carrying clipboard formatting into the note. The Rich editor's
context menu provides the same **Paste without formatting** action.

Generated tables of contents look like this in the source:

````markdown
<!-- toc -->
- [Common Markdown](#common-markdown)
- [Tags](#tags)
<!-- /toc -->
````

Regular `.md` files follow standard Markdown rules for angle brackets. Text such
as `<100k`, `<3`, and `<account-slug>` remains literal instead of being parsed as
JSX. `.mdx` and `.jsx` open as non-executing JSX-highlighted source files.

Press `Command-K` on macOS or `Ctrl-K` on Windows and Linux to create a link.
Rich mode opens the link dialog, preserves highlighted text as the anchor, and
suggests it as the link title. Clear the title if you do not want one.
Source mode wraps highlighted text as `[text]()` or inserts `[]()` with the
caret ready for the label.

Full, collapsed, and shortcut reference links and images also render in Rich
mode:

```markdown
[Guide text][guide-home]
[Guide text][]
[guide-home]

[guide-home]: https://docs.example.test/guide "Optional title"
[guide text]: notes/start.md
```

Definitions remain invisible in Rich mode. Denote preserves unused definitions,
duplicate ordering, labels, titles, angle delimiters, and exact definition
formatting when other content changes.

## What Rich mode shows

Opening a note or editing one part of it does not rewrite the syntax below. It
stays in the source exactly as you wrote it.

| Syntax | In Rich mode |
| ------ | ------------ |
| Headings, lists, tasks, quotes, tables, code | Shown and editable |
| Links in angle brackets, reference links and images | Shown and editable |
| Text in HTML tags such as `<kbd>`, `<sub>`, `<mark>` | Shown and editable |
| `<div>`, `<p>`, and `<details>` around Markdown | Shown and editable |
| Other HTML blocks, such as `<table>` or `<picture>` | Shown, edit in Source |
| Footnotes | Shown and editable, with links both ways |
| Escaped characters such as `\*` | The character without the backslash |
| HTML comments | Hidden |
| Mermaid diagrams | Code, or a diagram with the plugin |
| Math | Source, or a formula with a math plugin |
| Maps and 3D models in code blocks | Code |
| Other HTML tags and attributes | Source, for that part only |

These tags work inside a line of text: `a`, `b`, `br`, `code`, `del`, `em`, `i`,
`img`, `ins`, `kbd`, `mark`, `picture`, `q`, `s`, `samp`, `strike`, `strong`,
`sub`, `sup`, `u`, and `var`.

These tags work as blocks: `blockquote`, `details`, `div`, `dl`, `h1` to `h6`,
`hr`, `ol`, `p`, `pre`, `table`, and `ul`, with the parts that belong to them.

Denote checks every attribute. Alignment, image sizes, link targets, `id` and
`name` anchors, and table spans work. Scripts, event handlers, `style`,
`<iframe>`, and forms never run or render, and links cannot use schemes such as
`javascript:`. Images from the web stay off until you turn on
**Load remote images** in **Settings → Editor**.

Leave an empty line after an opening tag to write Markdown inside it:

```markdown
<div align="center">

**Centered** text with a <kbd>Key</kbd>

</div>
```

A disclosure section works the same way. Its summary can have formatting. Add
`open` when the section should start expanded, as in `<details open>`:

```markdown
<details>
<summary>Show the <b>example</b></summary>

This can include **Markdown**, lists, links, and code.

</details>
```

A footnote has a mark in the text and a definition anywhere in the note. Select
the mark to go to the footnote, and the arrow to go back:

```markdown
Denote keeps files local.[^files]

[^files]: They stay ordinary Markdown files.
```

With an enabled math plugin, Rich mode shows TeX as formulas. Write `$x^2$` in a
line of text, or put `$$` before and after a formula that stands on its own:

```markdown
The energy is $E = mc^2$.

$$
\int_0^1 x \, dx = \frac{1}{2}
$$
```

A formula starts after a space or an opening parenthesis, and no letter or digit
follows it, so `$5 and $10` stays text. Use `` $`x^2`$ `` where a letter or digit
follows. Write `\$` for a dollar sign that must not start a formula. Select a
formula to edit it.

The whole note opens in Source only when Rich mode cannot read it, such as a
math block with an empty line inside `$$`. `.mdx` and `.jsx` files always use
Source.

Lists of notes, tabs, and search show the first heading without its formatting,
so `# **Launch** plan` reads "Launch plan".

Long documents scroll directly in the editor; you do not need to move the caret
to reveal content below the current viewport.

Each vault remembers one rich-text/source choice for all of its Markdown files
and restores it after restarting Denote. Your most recent choice is the default
for vaults without a saved preference. Files with unsupported rich syntax and
enabled editor display guides still use source mode for safety without changing
the vault choice.

Programming and markup files outside Markdown use the source editor. Recognized
filenames load CodeMirror syntax highlighting automatically. Core extensions
include `.js`, `.jsx`, `.ts`, `.tsx`, `.java`, `.jsp`, `.go`, `.rs`, `.py`,
`.c`, `.h`, `.cc`, `.cpp`, `.cxx`, `.hpp`, `.cs`, `.kt`, `.kts`, `.swift`,
`.rb`, `.php`, `.phtml`, `.dart`, `.lua`, `.r`, `.R`, `.scala`, `.sc`, `.ex`,
`.exs`, `.json`, `.xml`, `.html`, `.htm`, `.css`, `.md`, `.markdown`, `.sh`,
`.bash`, `.zsh`, `.yaml`, `.yml`, `.toml`, `.sql`, `.ps1`, `.scss`, and
`.less`. Auxiliary formats include `.csproj`, `.fsproj`, `.vbproj`, `.vcxproj`,
`.props`, `.targets`, `.nuspec`, `.slnx`, `.sln`, `.cmake`, `.cmake.in`, `.mk`,
`.mak`, `.gradle`, `.groovy`, `.properties`, `.ini`, `.cfg`, `.editorconfig`,
`.proto`, `.tex`, `.ltx`, `.psql`, `.pgsql`, `.mysql`, `.tsql`, `.pls`,
`.plsql`, `.pkb`, `.pks`, `.cql`, `.j2`, `.jinja`, `.jinja2`, `.vue`, `.hs`,
`.lhs`, `.clj`, `.cljc`, `.cljx`, `.cljs`, `.erl`, `.hrl`, `.ml`, `.mli`,
`.mll`, `.mly`, `.fs`, `.fsx`, `.fsi`, `.f77`, `.f90`, `.f95`, `.f03`,
`.f08`, `.jl`, `.pl`, `.pm`, `.pas`, `.vb`, `.cob`, `.cpy`, and `.cbl`.
Terraform/HCL adds `.tf`, `.tfvars`, and `.hcl`; Common Lisp adds `.cl`,
`.lisp`, and `.lsp`; Helm `.tpl` files use the Helm template grammar.
Angular `*.component.html` files use the Angular template grammar. Dialect
compound suffixes include `.mariadb.sql`, `.mssql.sql`, and `.sqlite.sql`.
`go.mod`, `go.sum`, `go.work`, `go.work.sum`, `CMakeLists.txt`,
`Makefile`, `GNUmakefile`, `Cargo.lock`, `poetry.lock`, `uv.lock`,
`Jenkinsfile`, `.editorconfig`, `.env` variants, `Procfile`, `Gemfile`,
`Rakefile`, `BUILD`, `BUILD.bazel`, `BUCK`, `WORKSPACE`, `MODULE.bazel`,
`meson.build`, and `meson_options.txt` are recognized by filename.

Rich fenced blocks use the same registry. The active block's language control
opens a searchable combobox that matches names, aliases, and extensions.
**Automatic** removes the fence identifier and uses readable plain code;
**Plain text** writes `text`. Searching does not edit the document. Unknown
identifiers remain visible and unchanged until you explicitly choose a supported
language, and the language change is undoable without changing the block text.

Supported languages are JavaScript, JSX, TypeScript, TSX, Java, JSP, Go, Rust,
Python, C/C++, C#, Kotlin, Swift, Ruby, PHP, Dart, Lua, R, Scala, Elixir, JSON,
XML, HTML, CSS, Markdown, shell, YAML, TOML, SQL, PowerShell, SCSS, LESS, and
Dockerfiles. Go module/workspace files, CMake, Makefiles, Gradle/Groovy,
Protocol Buffers, properties/INI/CFG files, Visual Studio solutions, and common
XML project manifests are also highlighted. Additional choices include LaTeX,
PostgreSQL, MySQL, MariaDB, MS SQL, PL/SQL, SQLite SQL, CQL, Jinja, Vue,
Angular templates, Haskell, Clojure/ClojureScript, Erlang, OCaml, F#, Fortran,
Julia, Perl, Pascal, VB.NET, Cobol, and Puppet. JSX and TSX cover React. JSP
uses HTML highlighting; Java scriptlets remain uncolored. Common Lisp,
Terraform/HCL, and Helm templates are also available.

Because `.pp` is shared by Pascal and Puppet, Automatic leaves it plain; select
the intended language from the status bar. Diff highlighting is deferred to the
Git plugin.
Helm chart YAML stays ordinary YAML under Automatic because a `templates`
directory is not sufficient proof that a file is a Helm template. Select
**Helm template** as a per-tab override for those files.

Fenced code blocks in rich mode include an inline **Copy** button. It copies the
live code block text, including edits made inside the block.

### Mermaid fences

Fenced `mermaid` blocks remain ordinary portable Markdown. When the optional
**Mermaid diagrams** plugin is enabled, Rich view replaces a matching block with
a host-owned diagram surface. Source view and **Show diagram source** keep the
exact fence editable, and disabling the plugin immediately restores normal code
rendering without changing bytes.

The plugin supports a deliberately safe local subset and rejects directives,
HTML labels, links, callbacks, images, external resources, and custom styles.
Errors stay beside the affected block. See
[Optional plugins](<Optional plugins.md#mermaid-diagrams>) and the
[Welcome diagram example](<../examples/Mermaid diagram.md>) for supported
diagram types, limits, copy/export behavior, accessibility, and troubleshooting.

## Tags

Put tags on a tag-only final line, such as `#guide #project/atlas #研究`. Rich
mode renders that line as colored pills while the Markdown source stays
unchanged. Hashtags elsewhere remain ordinary text, including headings and table
of contents links. Every occurrence of the same tag uses one color across the
current vault. Select a pill to search for it, or use the palette control in the
document tag bar to choose a different color.

Tags inside inline or fenced code stay literal. Prefix a hashtag with `\` when
you want literal text instead of a tag. Rich mode shows the hashtag without the
backslash and keeps the backslash in the source.

## Callouts

```markdown
> [!NOTE]
> Helpful context.

> [!WARNING]
> Something needs attention.
```

GitHub alerts work with `NOTE`, `TIP`, `IMPORTANT`, `WARNING`, and `CAUTION`.
Each type has its own color and label. Denote also reads its own shorter form,
`>![info]`, `>![warning]`, and `>![danger]`, and keeps the form you used. GitHub
shows the shorter form as an ordinary quote.

**Insert callout** in the toolbar writes GitHub alerts, and the shorter form for
`info` and `danger`, which GitHub does not have.

In Rich mode, paste Markdown that contains an alert, or type `> [!NOTE]` and
press Enter, to get the drawn callout. Source mode shows the alert as you wrote it.

## Images and links

Paste or insert an image to save it beside the note in an `assets` folder.
Relative image paths stay portable. Undoing the insertion also removes the saved
image, and the `assets` folder if that leaves it empty; redo puts them back.
Denote keeps an image that changed or that another note links to.

Links without a protocol first look inside the vault relative to the current
note. Existing paths and explicit `/`, `./`, `../`, or `#` targets stay local.
`Optional plugins.md` means a file in the same folder;
`../assets/orbit.svg` moves up one folder and opens the image.
Append a heading fragment to navigate inside a file:
`Welcome.md#what-is-denote`. A fragment such as `#images-and-links` navigates
within the current file.

If no vault path matches and the destination starts with a host-like segment,
Denote adds `https://`. For example, `github.com/mbianchidev` opens as
`https://github.com/mbianchidev` through the normal external-domain
confirmation.

HTTP and HTTPS links open in the operating system browser after confirmation for
an unknown domain. Choose **Allow domain** or **Allow all external domains**;
manage permissions later in **Settings**. Email, telephone, hostless local file,
and confirmed custom application protocols use their operating system handlers.
Remote file hosts are blocked.
Write email links as `[Email](mailto:mock@example.test)`. Rich edits keep the
`mailto:` scheme and ordinary query separators without adding backslashes.
Escapes that are needed to preserve literal Markdown or code remain unchanged.

When the active file contains web links, choose **Open all external links** in
the editor toolbar or command palette. Denote deduplicates destinations, opens
trusted domains in order, and pauses at each unknown domain until you allow or
cancel the remaining queue.

Renaming or moving a file/folder updates relative inline links, images, and
reference definitions in eligible Markdown files.

If Markdown parsing fails, the error banner identifies the line and column.
Denote opens source mode without changing the vault preference, highlights the
line and character, and provides **Navigate to error**. The error stays with that
file, hides while another file is active, and clears when fixed or dismissed.
Link-navigation errors fade automatically.

[Next: Search and replace](<Search and replace.md>)

#guide #markdown
