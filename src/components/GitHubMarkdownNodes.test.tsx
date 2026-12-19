import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { $createTextNode, $getRoot, createEditor, type LexicalEditor, type TextNode } from "lexical";
import { afterEach, expect, it, vi } from "vitest";
import fixture from "../lib/githubMarkdown.fixture.md?raw";
import { DEFAULT_EDITOR_DISPLAY_SETTINGS } from "../lib/editorDisplay";
import { RemoteImagesAllowedContext } from "../lib/remoteImages";
import { parseSafeRichHtml } from "../lib/safeRichHtml";
import { HtmlElementNode, MarkdownAtomNode } from "./GitHubMarkdownNodes";
import { MarkdownEditor } from "./MarkdownEditor";
import { SafeHtml } from "./SafeHtml";

afterEach(() => vi.restoreAllMocks());

function open(markdown: string) {
  const onChange = vi.fn();
  const onMarkdownError = vi.fn();
  const onLinkOpen = vi.fn();
  const onImported = vi.fn();
  const { container } = render(
    <MarkdownEditor
      notePath="note.md"
      markdown={markdown}
      lineEnding="lf"
      displaySettings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
      preferredViewMode="rich-text"
      readOnly={false}
      onChange={onChange}
      onError={vi.fn()}
      onMarkdownError={onMarkdownError}
      onLinkOpen={onLinkOpen}
      onImported={onImported}
      onViewModeChange={vi.fn()}
      onImageUpload={vi.fn()}
    />,
  );
  const page = () => container.querySelector<HTMLElement>(".denote-editor-content")!;
  return { container, page, onChange, onMarkdownError, onLinkOpen, onImported };
}

async function change(page: HTMLElement, edit: () => void) {
  const { __lexicalEditor: editor } = page as HTMLElement & { __lexicalEditor: LexicalEditor };
  await act(async () => editor.update(edit, { discrete: true }));
}

const $text = (text: string) => $getRoot().getAllTextNodes().find((node) => node.getTextContent().includes(text))!;

async function sourceAfter(markdown: string, edit: () => void) {
  const { page, onChange, onMarkdownError } = open(markdown);
  await waitFor(() => expect(page()?.textContent).not.toBe(""));
  expect(onMarkdownError.mock.calls).toEqual([]);
  await change(page(), edit);
  await waitFor(() => expect(onChange).toHaveBeenCalled());
  const output = onChange.mock.lastCall![0] as string;
  cleanup();
  return output;
}

it("opens everything GitHub shows in Rich mode", async () => {
  const { page, onImported, onMarkdownError, onChange } = open(fixture);
  await screen.findByText("Edit me");

  expect(onMarkdownError.mock.calls).toEqual([]);
  expect(onImported).toHaveBeenCalledWith(null);
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.getByRole("radio", { name: "Rich text" })).toHaveAttribute("aria-checked", "true");
  for (const selector of [
    "kbd", "ins", "mark", "s", "del", "b", "strong", "i", "em", "q", "samp", "var", "table", "dl", "hr",
    "sup a[data-denote-footnote=long]", ".denote-footnote code", "blockquote strong",
    ".denote-callout--important", ".denote-callout--warning", ".denote-callout--caution", "details[open] summary", "div[align=center] a[data-denote-anchor=badges]",
  ]) {
    expect(page().querySelector(selector), selector).not.toBeNull();
  }
  expect(page().textContent).not.toContain("A note to the authors");
  expect(page().textContent).toContain("Escaped <tag> and #topic");
});

it("keeps the source byte for byte when another part is edited", async () => {
  expect(await sourceAfter(fixture, () => { $text("Edit me").setTextContent("Edit mex"); })).toBe(fixture.replace("Edit me", "Edit mex"));
});

it("edits the text inside an element without touching its tags", async () => {
  const source = 'Press <KBD title="Key">Ctrl</KBD> and **<kbd>K</kbd> now**, then <a href="a.md">_go_</a>.\n\n<div align="center">\n\nInside\n\n</div>';
  expect(await sourceAfter(source, () => {
    $text("Ctrl").setTextContent("Alt");
    $text("K").setTextContent("J");
    $text("go").setTextContent("stop");
    $text("Inside").setTextContent("Changed");
  })).toBe(source.replace("Ctrl", "Alt").replace(">K<", ">J<").replace("go", "stop").replace("Inside", "Changed"));
});

it("writes an edited summary as HTML", async () => {
  const source = "<details>\n<summary>\n  <b>More</b> &amp; text\n</summary>\n\nBody\n\n</details>";
  expect(await sourceAfter(source, () => { $text("Body").setTextContent("New body"); }))
    .toBe(source.replace("Body", "New body"));
  expect(await sourceAfter(source, () => { $text("& text").setTextContent(" <less> *text*"); }))
    .toBe(source.replace("&amp; text", "&lt;less&gt; *text*"));
});

it("drops the tags of an element that was emptied", async () => {
  expect(await sourceAfter("A <kbd>B</kbd> c", () => { $text("B").remove(); })).toBe("A  c");
});

it("continues after a summary with an ordinary paragraph", async () => {
  const output = await sourceAfter("<details>\n<summary>More</summary>\n\nBody\n\n</details>", () => {
    $text("More").selectEnd().insertParagraph()!.append($createTextNode("Next"));
  });
  expect(output).toBe("<details>\n<summary>More</summary>\n\nNext\n\nBody\n\n</details>");
});

it("escapes text that would turn into a tag, a hashtag or HTML", async () => {
  expect(await sourceAfter("Use \\#topic here", () => { $text("topic here").setTextContent("topic <kbd> there"); }))
    .toBe("Use \\#topic \\<kbd> there");
  expect(await sourceAfter("Use \\#topic here", () => { $text("#").setTextContent("plain "); }))
    .toBe("Use plain topic here");
});

it("switches underline, subscript and superscript as text formats", async () => {
  const source = "A <u>b</u> c<sup>2</sup> d<sub>3</sub>";
  expect(await sourceAfter(source, () => {
    ($text("b") as TextNode).toggleFormat("underline");
    ($text("3") as TextNode).toggleFormat("subscript");
  })).toBe("A b c<sup>2</sup> d3");
});

it("keeps only unsupported blocks as source", async () => {
  const source = "Edit me\n\n<video src=\"a.mp4\">\n\n</video>\n\n<iframe src=\"https://example.test\"></iframe>\n\n<p onclick=\"run()\">Text</p>\n\n:::custom\nBody\n:::\n\n<script>run()</script>";
  const { page, container } = open(source);
  await screen.findByText("Edit me");
  expect(page().querySelector("video, iframe, script, [onclick]")).toBeNull();
  expect(container.querySelectorAll(".markdown-source").length).toBeGreaterThanOrEqual(5);
  cleanup();
  expect(await sourceAfter(source, () => { $text("Edit me").setTextContent("Edited"); }))
    .toBe(source.replace("Edit me", "Edited"));
});

it("goes from a footnote number to its text and back", async () => {
  Element.prototype.scrollIntoView = vi.fn();
  const { page, onLinkOpen } = open("One[^a] two[^b]\n\n[^a]: First\n\n[^b]: Second");
  const reference = await screen.findByRole("link", { name: "Footnote b" });
  fireEvent.click(reference);
  const back = screen.getByRole("link", { name: "Back to footnote reference b" });
  expect(document.activeElement).toBe(back);
  fireEvent.keyDown(back, { key: "Enter" });
  expect(document.activeElement).toBe(reference);
  expect(onLinkOpen).not.toHaveBeenCalled();
  expect(page().querySelectorAll(".denote-footnote")).toHaveLength(2);
});

it("keeps a footnote without its text readable", async () => {
  expect(await sourceAfter("One[^a]\n\nEdit me", () => { $text("Edit me").setTextContent("Edited"); }))
    .toBe("One[^a]\n\nEdited");
});

it("follows the theme of Denote in a picture", async () => {
  document.documentElement.dataset.theme = "dark";
  render(
    <RemoteImagesAllowedContext.Provider value>
      <SafeHtml nodes={parseSafeRichHtml('<picture><source media="(prefers-color-scheme: dark)" srcset="https://example.test/dark.png 2x"><img src="https://example.test/light.png" alt="Logo"></picture>')!} />
    </RemoteImagesAllowedContext.Provider>,
  );
  const image = await screen.findByRole("img", { name: "Logo" });
  await waitFor(() => expect(image).toHaveAttribute("src", "https://example.test/dark.png"));
  await act(async () => { document.documentElement.dataset.theme = "light"; });
  await waitFor(() => expect(screen.getByRole("img", { name: "Logo" })).toHaveAttribute("src", "https://example.test/light.png"));
  delete document.documentElement.dataset.theme;
});

it("blocks remote images in HTML until they are allowed", async () => {
  const { page } = open('<picture><img src="https://example.test/a.png" alt="Logo"></picture>\n\n![Other][image]\n\n[image]: https://example.test/b.png');
  await waitFor(() => expect(page()?.querySelectorAll(".safe-rich-html").length).toBe(2));
  expect(page().innerHTML).not.toMatch(/src="https:/);
});

it("checks copied HTML again before it shows it", () => {
  const editor = createEditor({ nodes: [MarkdownAtomNode, HtmlElementNode] });
  editor.update(() => {
    const atom = MarkdownAtomNode.importJSON({
      type: "markdown-atom", version: 1,
      mdast: { type: "denoteHtml", value: "<img src=x onerror=run()>", html: [], inline: true },
    });
    expect(atom.getMdast()).toMatchObject({ type: "denoteSource", reason: "unsupported HTML" });
    expect(() => HtmlElementNode.importJSON({
      type: "html-element", version: 1, children: [], direction: null, format: "", indent: 0,
      open: '<a href="javascript:run()">', close: "</a>",
    })).toThrow();
  }, { discrete: true });
});

it.each([
  "- Press <kbd>A</kbd>\n- <b>Bold</b> item\n  - <br>x",
  "1. One\n   <details>\n   <summary>More</summary>\n\n   Body\n\n   </details>\n2. Two",
  "> <p align=\"center\">Quote</p>\n>\n> text <!-- c --> more",
  "# Title <kbd>K</kbd> <!-- x -->\n\n## <a name=\"x\"></a>Anchored",
  "Text\n<!-- c -->\nmore",
  "Text\n<div>block</div>\n\nmore",
  "<div>\n\n# H\n\n</div>\n<div>\n\nB\n\n</div>",
  "<p align=\"center\">\n<a href=\"a.md\"><img src=\"a.png\" alt=\"A\"></a>\n<a href=\"b.md\"><img src=\"b.png\" alt=\"B\"></a>\n</p>",
  "<h3>One</h3>\n<p>Two</p>\n<hr>\n\nText",
  "<details>\n<summary>Outer</summary>\n\n<details>\n<summary>Inner</summary>\n\nDeep\n\n</details>\n\n</details>",
  "<details><summary>One line</summary>\n\nBody\n\n</details>",
  "<details>\n  <summary>Indented</summary>\n\n  Body\n\n</details>",
  "<details>\n<summary>Code</summary>\n\n```js\nconst a = \"<b>\";\n```\n\n</details>",
  "<details>\n<summary>Table</summary>\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\n</details>",
  "a<sup>b</sup>c<sub>d</sub> **x<sup>2</sup>** *<kbd>i</kbd>* ~~<kbd>s</kbd>~~",
  "**a <kbd>b</kbd> c** and <u>**bold**</u> and <u>a</u><u>b</u>",
  "<b>a <i>b</i></b> <kbd><kbd>Ctrl</kbd>+<kbd>C</kbd></kbd>",
  "[<kbd>link</kbd>](a.md) and <a href=\"b.md\">x **y**</a> and **<https://example.test>**",
  "[![Build][b]][l] ![x][b] ![b][] ![b]\n\n[b]: https://example.test/a.png\n[l]: https://example.test",
  "![missing][nope] and ![x][b]",
  "One[^1]\n\n[^1]: Note\n    with more\n\n    - list\n[^2]: Second <kbd>K</kbd>",
  "One[^n]: text\n\n[^n]: ^[a]",
  "\\#a \\## b \\*c\\* 1\\. d \\<e> \\[f] \\_g\\_ \\`h\\` \\&amp;",
  "\\# not heading\n\n#tag at start\n\n\\#tag escaped start\n\n# heading",
  "**\\#bold** and *a \\#b c*",
  "&lt;b&gt; &copy; &nbsp; AT&T &amp;lt;",
  "Line one<br>\nLine two<br />\nLine three  \nhard\\\nbreak",
  "$$\na_1 * b_2\n$$\n\nText $a_1 * b_2$ and $`x`$\n\n```math\nx\n```",
  "> $$\n> x\n> $$",
  "| a<br>b | <kbd>x</kbd> \\| y |\n|:-|-:|\n| <sub>1</sub> | [^1] |\n\n[^1]: N",
  "<!-- a -->\n<!-- b -->\n\n<!--\nmulti\n\nline\n-->\n# H",
  "<!-- c --> text after",
  "> [!NOTE]\n> Has <kbd>K</kbd> and `code`\n\n> [!TIP]\n> ## Head",
  ":::custom\nBody\n:::",
  "<video src=\"a\"></video>\n\n<center>\n\nMid\n\n</center>",
  "<div>\n\nunclosed",
  "text </b> and <b> x",
  "<b>a *b</b> c*",
  "<ul>\n  <li>One\n    <ul><li>Two</li></ul>\n  </li>\n</ul>",
  "Text<br><br>more",
  "<p>a</p>\nsame block\n\n<p>\nb</p>",
  "* * *\n\n<hr/>\n\n***",
  "<blockquote>\n  <p>Nested <em>html</em></p>\n</blockquote>",
  "<a href=\"a.md\">\n  <img src=\"a.png\">\n</a>\n\ntext",
  "<picture>\n<source srcset=\"a.webp\" type=\"image/webp\">\n<img src=\"a.png\">\n</picture> trailing",
  "a <span>b</span> c <font color=\"red\">d</font>",
])("leaves %j as it is when another part is edited", async (source) => {
  expect(await sourceAfter(`${source}\n\nEdit me`, () => { $text("Edit me").setTextContent("Edited"); }))
    .toBe(`${source}\n\nEdited`);
});

it("keeps the line endings of a note", async () => {
  const source = fixture.replace(/\n/g, "\r\n");
  expect(await sourceAfter(source, () => { $text("Edit me").setTextContent("Edited"); }))
    .toBe(source.replace("Edit me", "Edited"));
});
