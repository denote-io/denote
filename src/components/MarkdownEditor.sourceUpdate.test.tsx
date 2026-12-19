import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { forceParsing } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_EDITOR_DISPLAY_SETTINGS } from "../lib/editorDisplay";
import type { SourceUpdate } from "../lib/sourceChange";
import type { MarkdownViewMode } from "../lib/markdownView";
import { MarkdownEditor } from "./MarkdownEditor";

const SECTIONS = Array.from({ length: 6 }, (_, index) =>
  `## Synthetic section ${index}\n\nInvented *text* ${index} with [a link][guide] and \`code\`.\n\n` +
  `* starred ${index}\n* second\n\n\`\`\`js\nconst invented = ${index};\n\`\`\`\n`,
).join("\n");
const SOURCE = `---
title: Synthetic
---

# Synthetic note

<!-- toc -->
- [Synthetic section 0](#synthetic-section-0)
<!-- /toc -->

> Quoted words.

| Name | Value |
| ---- | ----- |
| one  | two   |

<div align="center">

Framed <kbd>Key</kbd>[^1]

</div>

[^1]: Small print.

***

${SECTIONS}
[guide]: https://example.invalid/guide
`;

async function open(source: string, mode: MarkdownViewMode = "rich-text") {
  let update: SourceUpdate = () => false;
  let show: (next: string) => void = () => {};
  const onChange = vi.fn<(next: string) => void>();
  function Harness() {
    const [markdown, setMarkdown] = useState(source);
    show = setMarkdown;
    return (
      <MarkdownEditor
        notePath="Synthetic.md"
        markdown={markdown}
        lineEnding="lf"
        displaySettings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
        preferredViewMode={mode}
        readOnly={false}
        registerSourceUpdate={(_path, next) => { update = next; return () => {}; }}
        onChange={(next) => { onChange(next); setMarkdown(next); }}
        onError={(error) => { throw new Error(error); }}
        onLinkOpen={() => {}}
        onViewModeChange={() => {}}
        onImageUpload={() => Promise.resolve("")}
      />
    );
  }
  const { container } = render(<Harness />);
  const editor = mode === "rich-text"
    ? await screen.findByRole("textbox", { name: "editable markdown" })
    : await waitFor(() => {
        const element = container.querySelector<HTMLElement>(".mdxeditor-source-editor .cm-content");
        expect(element).not.toBeNull();
        return element!;
      });
  await act(async () => {});
  return {
    editor,
    onChange,
    replace: async (next: string) => {
      let updated = false;
      await act(async () => {
        updated = update(next);
        if (updated) show(next);
      });
      return updated;
    },
  };
}

/** What a reader sees, without ids that differ for every editor. */
function page(editor: HTMLElement) {
  // CodeMirror colors code in the background when the first pass takes too long.
  act(() => {
    for (const block of editor.querySelectorAll<HTMLElement>(".cm-editor")) {
      const view = EditorView.findFromDOM(block)!;
      forceParsing(view, view.state.doc.length, 5_000);
    }
  });
  const copy = editor.cloneNode(true) as HTMLElement;
  for (const element of [copy, ...copy.querySelectorAll("*")]) {
    for (const { name, value } of [...element.attributes]) {
      if (/^(?:aria-controls|aria-labelledby|aria-describedby|id)$/.test(name) && !/^H\d$/.test(element.tagName)) {
        element.removeAttribute(name);
      } else if (name === "class") {
        element.setAttribute(name, value.replace(/ͼ\w+/g, "").trim());
      }
    }
  }
  return copy.innerHTML;
}

async function freshPage(source: string) {
  cleanup();
  return page((await open(source)).editor);
}

describe("showing a changed source in the open editor", () => {
  it("imports only the changed block of a Rich note", async () => {
    const { editor, onChange, replace } = await open(SOURCE);
    const before = [...editor.children];

    expect(await replace(SOURCE.replace("Invented *text* 3", "Made *text* 3"))).toBe(true);

    expect(editor).toHaveTextContent("Made text 3");
    expect([...editor.children].filter((block) => !before.includes(block))).toHaveLength(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each<[string, (source: string) => string]>([
    ["one paragraph", (source) => source.replace("Invented *text* 2", "Made *text* 2")],
    ["every match", (source) => source.replace(/nvented/g, "maginary")],
    ["a heading", (source) => source.replace("## Synthetic section 4", "## Other section 4")],
    ["a list item", (source) => source.replace("starred 5", "marked 5")],
    ["a code block", (source) => source.replace("const invented = 1;", "let made = 1;\nlet more = 2;")],
    ["a quote", (source) => source.replace("Quoted words", "Other words")],
    ["a table cell", (source) => source.replace("| two ", "| 2 ")],
    ["text inside an HTML element", (source) => source.replace("Framed <kbd>Key", "Boxed <kbd>Other")],
    ["a footnote", (source) => source.replace("Small print", "Fine print")],
    ["the attributes of an element", (source) => source.replace('align="center"', 'align="right"')],
    ["a first and a last block", (source) =>
      source.replace("# Synthetic note", "# Other note").replace("invented = 5", "made = 5")],
    ["text that becomes two blocks", (source) =>
      source.replace("Invented *text* 2", "Split here.\n\n### Then *text* 2")],
    ["a block that goes away", (source) => source.replace("## Synthetic section 3\n\n", "")],
    ["a link target", (source) => source.replace("[a link][guide]", "[a link](https://example.invalid/other)")],
  ])("shows the same page as a new editor after changing %s", async (_name, change) => {
    const next = change(SOURCE);
    expect(next).not.toBe(SOURCE);
    const { editor, onChange, replace } = await open(SOURCE);

    expect(await replace(next)).toBe(true);
    const updated = page(editor);

    expect(onChange).not.toHaveBeenCalled();
    expect(updated).toBe(await freshPage(next));
  });

  it("keeps the exact source around the next edit", async () => {
    const next = SOURCE.replace("Invented *text* 3", "Made *text* 3");
    const { editor, onChange, replace } = await open(SOURCE);
    expect(await replace(next)).toBe(true);

    const block = [...editor.querySelectorAll<HTMLElement>(".cm-editor")]
      .find((element) => element.textContent?.includes("invented = 4"))!;
    act(() => {
      EditorView.findFromDOM(block)!.dispatch({ changes: { from: 0, insert: "// typed\n" } });
    });

    await waitFor(() => expect(onChange).toHaveBeenCalledOnce());
    expect(onChange).toHaveBeenCalledWith(
      next.replace("const invented = 4", "// typed\nconst invented = 4"),
    );
  });

  it("does not hold back the next edit when only the Markdown markers changed", async () => {
    const next = SOURCE.replace("Invented *text* 3", "Invented _text_ 3");
    const { editor, onChange, replace } = await open(SOURCE);
    expect(await replace(next)).toBe(true);

    act(() => {
      EditorView.findFromDOM(editor.querySelector<HTMLElement>(".cm-editor")!)!
        .dispatch({ changes: { from: 0, insert: "// typed\n" } });
    });

    await waitFor(() => expect(onChange).toHaveBeenCalledOnce());
    expect(onChange.mock.calls[0][0]).toContain("// typed\nconst invented = 0");
    expect(onChange.mock.calls[0][0]).toContain("Invented _text_ 3");
  });

  it("undoes a replacement as one step, back to the exact source", async () => {
    const { editor, onChange, replace } = await open(SOURCE);
    expect(await replace(SOURCE.replace(/nvented/g, "maginary"))).toBe(true);

    fireEvent.click(screen.getByRole("radio", { name: /^Undo/ }));

    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(SOURCE));
    expect(editor).not.toHaveTextContent("maginary");
  });

  it("replaces several times in a row", async () => {
    const { editor, replace } = await open(SOURCE);
    let source = SOURCE;
    for (let index = 0; index < 6; index += 1) {
      source = source.replace(`Invented *text* ${index}`, `Made *text* ${index} twice`);
      expect(await replace(source)).toBe(true);
    }
    const updated = page(editor);
    expect(updated).toBe(await freshPage(source));
  });

  it.each<[string, (source: string) => string]>([
    ["the frontmatter", (source) => source.replace("title: Synthetic", "title: Other")],
    ["the first line into a rule", (source) => source.replace(/^---\n[^]*?---\n/, "---\n\n")],
    ["a link definition", (source) => source.replace("example.invalid/guide", "example.invalid/moved")],
    ["syntax Rich text cannot show", (source) => source.replace("Quoted words.", () => "words\n\n$$\nx\n\ny\n$$")],
    ["only one half of an element", (source) => source.replace("</div>", "")],
    ["other line endings", (source) => source.replace(/\n/g, "\r\n")],
  ])("asks for a new editor after changing %s", async (_name, change) => {
    const { onChange, replace } = await open(SOURCE);
    expect(await replace(change(SOURCE))).toBe(false);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("keeps the caret and the view of the source editor", async () => {
    const { editor, onChange, replace } = await open(SOURCE, "source");
    const view = EditorView.findFromDOM(editor)!;
    const caret = SOURCE.indexOf("## Synthetic section 4");
    act(() => view.dispatch({ selection: { anchor: caret } }));

    expect(await replace(SOURCE.replace("Invented *text* 1", "Longer *text* number 1"))).toBe(true);

    await waitFor(() => expect(view.state.doc.toString()).toContain("Longer *text* number 1"));
    expect(view.state.sliceDoc(view.state.selection.main.head).startsWith("## Synthetic section 4")).toBe(true);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe("switching from Source to Rich", () => {
  async function toSource(container: HTMLElement) {
    fireEvent.click(screen.getByRole("radio", { name: "Source mode" }));
    return waitFor(() => {
      const element = container.querySelector<HTMLElement>(".mdxeditor-source-editor .cm-editor");
      expect(element).not.toBeNull();
      return EditorView.findFromDOM(element!)!;
    });
  }
  /** Lets the view take the note's own text in place of the exported one. */
  const settled = (view: EditorView, source: string) =>
    waitFor(() => expect(view.state.doc.toString().trim()).toBe(source.trim()));
  async function edit(view: EditorView, from: string, to: string) {
    const at = view.state.doc.toString().indexOf(from);
    expect(at).toBeGreaterThanOrEqual(0);
    await act(async () => { view.dispatch({ changes: { from: at, to: at + from.length, insert: to } }); });
  }
  const toRich = () => act(async () => { fireEvent.click(screen.getByRole("radio", { name: "Rich text" })); });
  const type = (editor: HTMLElement) => act(async () => {
    const block = editor.querySelector<HTMLElement>(".cm-editor")!;
    EditorView.findFromDOM(block)!.dispatch({ changes: { from: 0, insert: "// typed\n" } });
  });

  it("keeps every block of an unchanged note and stays exact", async () => {
    const { editor, onChange } = await open(SOURCE);
    const blocks = [...editor.children];
    for (let round = 0; round < 2; round += 1) {
      await settled(await toSource(document.body), SOURCE);
      await toRich();
    }
    expect(screen.getByRole("radio", { name: "Rich text", checked: true })).toBeVisible();
    expect([...editor.children]).toEqual(blocks);
    expect(onChange).not.toHaveBeenCalled();
    await type(editor);
    expect(onChange).toHaveBeenLastCalledWith(SOURCE.replace("const invented = 0", "// typed\nconst invented = 0"));
  });

  it("imports only the block that was edited in Source", async () => {
    const { editor, onChange } = await open(SOURCE);
    const blocks = [...editor.children];
    const view = await toSource(document.body);
    await settled(view, SOURCE);
    await edit(view, "Invented *text* 3", "Made *text* 3");
    const next = SOURCE.replace("Invented *text* 3", "Made *text* 3");
    expect(onChange).toHaveBeenLastCalledWith(next);
    onChange.mockClear();

    await toRich();

    expect([...editor.children].filter((block) => !blocks.includes(block))).toHaveLength(1);
    expect(onChange).not.toHaveBeenCalled();
    await type(editor);
    expect(onChange).toHaveBeenLastCalledWith(next.replace("const invented = 0", "// typed\nconst invented = 0"));
    const updated = page(editor);
    expect(updated).toBe(await freshPage(onChange.mock.calls[onChange.mock.calls.length - 1][0]));
  });

  it.each<[string, string, string]>([
    ["a link definition", "example.invalid/guide", "example.invalid/moved"],
    ["the frontmatter", "title: Synthetic", "title: Other"],
    ["a heading and its list", "## Synthetic section 4\n\nInvented", "Gone\n\n- new\n- items\n\nInvented"],
    ["markers only", "Invented *text* 3", "Invented _text_ 3"],
    ["the last block", "const invented = 5;\n```\n", "const made = 5;\n```\n\nLast words\n"],
  ])("shows the same page as a new editor after changing %s in Source", async (_name, from, to) => {
    const { editor, onChange } = await open(SOURCE);
    const view = await toSource(document.body);
    await settled(view, SOURCE);
    await edit(view, from, to);
    const next = SOURCE.replace(from, to);
    expect(onChange).toHaveBeenLastCalledWith(next);
    onChange.mockClear();
    await toRich();
    expect(onChange).not.toHaveBeenCalled();
    const updated = page(editor);
    expect(updated).toBe(await freshPage(next));
  });

  it("opens Rich mode for a note that started in Source", async () => {
    const { editor, onChange } = await open(SOURCE, "source");
    await edit(EditorView.findFromDOM(editor)!, "Quoted words", "Other words");
    await toRich();
    const rich = await screen.findByRole("textbox", { name: "editable markdown" });
    const updated = page(rich);
    expect(onChange).toHaveBeenCalledOnce();
    expect(updated).toBe(await freshPage(SOURCE.replace("Quoted words", "Other words")));
  });

  it("undoes in Rich mode what was edited in Source", async () => {
    const { editor, onChange } = await open(SOURCE);
    const view = await toSource(document.body);
    await settled(view, SOURCE);
    await edit(view, "Invented *text* 3", "Made *text* 3");
    await toRich();
    expect(editor).toHaveTextContent("Made text 3");
    fireEvent.click(screen.getByRole("radio", { name: /^Undo/ }));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(SOURCE));
    expect(editor).not.toHaveTextContent("Made text 3");
  });
});

describe("code blocks of a long note", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("starts an editor only near the view, and keeps its text up to date until then", async () => {
    let report: IntersectionObserverCallback = () => {};
    vi.stubGlobal("IntersectionObserver", class {
      constructor(callback: IntersectionObserverCallback, { rootMargin }: IntersectionObserverInit = {}) {
        if (rootMargin === "1000px 0px") report = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    const { editor, onChange, replace } = await open(SOURCE);
    const waiting = () => [...editor.querySelectorAll<HTMLElement>(".denote-code-block-editor__text")];
    expect(editor.querySelectorAll(".cm-editor")).toHaveLength(4);
    expect(waiting().map(({ textContent }) => textContent)).toEqual([
      "const invented = 4;", "const invented = 5;",
    ]);

    expect(await replace(SOURCE.replace("invented = 5", "made = 5"))).toBe(true);
    expect(waiting().map(({ textContent }) => textContent)).toContain("const made = 5;");

    const target = waiting().find(({ textContent }) => textContent?.includes("made"))!.parentElement!;
    await act(async () => {
      report([{ target, isIntersecting: true } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
    });
    await waitFor(() => expect(target.querySelector(".cm-editor")).not.toBeNull());
    expect(EditorView.findFromDOM(target.querySelector<HTMLElement>(".cm-editor")!)!.state.doc.toString())
      .toBe("const made = 5;");
    expect(waiting()).toHaveLength(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});
