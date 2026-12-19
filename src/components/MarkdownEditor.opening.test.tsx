import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { MDXEditorMethods } from "@mdxeditor/editor";
import { $getRoot, $getSelection, $isRangeSelection, type LexicalEditor } from "lexical";
import { fromMarkdown } from "mdast-util-from-markdown";
import { createRef, StrictMode, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_EDITOR_DISPLAY_SETTINGS } from "../lib/editorDisplay";
import type { SourceUpdate } from "../lib/sourceChange";
import { MarkdownEditor } from "./MarkdownEditor";

const paints: Array<() => void> = [];
const split = vi.hoisted(() => ({ on: true }));
vi.mock("../lib/openingPart", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/openingPart")>();
  return {
    openingPart: (...args: Parameters<typeof actual.openingPart>) => split.on ? actual.openingPart(...args) : null,
    afterPaint: (callback: () => void) => {
      paints.push(callback);
      return () => { paints.splice(0, paints.length, ...paints.filter((item) => item !== callback)); };
    },
  };
});

vi.mock("mdast-util-from-markdown", async (importOriginal) => {
  const actual = await importOriginal<typeof import("mdast-util-from-markdown")>();
  return { ...actual, fromMarkdown: vi.fn(actual.fromMarkdown) };
});

const section = (index: number) =>
  `## Synthetic section ${index}\n\nInvented *text* ${index} with [a link][guide], snake_case__ and _more_.\n\n` +
  `- dashed ${index}\n- second\n\n${index % 60 === 1 ? "```js\nconst invented = 1;\n```\n\n" : ""}`;
const SOURCE = `---\ntitle: Synthetic\n---\n\n# Synthetic note\n\n<!-- toc -->\n- [Synthetic section 0](#synthetic-section-0)\n<!-- /toc -->\n\n` +
  `${Array.from({ length: 420 }, (_, index) => section(index)).join("")}[guide]: https://example.invalid/guide\n\nLast words\n`;

async function open(source = SOURCE, strict = false) {
  const methods = createRef<MDXEditorMethods>();
  const onChange = vi.fn<(next: string) => void>();
  const onImported = vi.fn();
  let update: SourceUpdate = () => false;
  function Harness() {
    const [markdown, setMarkdown] = useState(source);
    return (
      <MarkdownEditor
        ref={methods}
        notePath="Synthetic.md"
        markdown={markdown}
        lineEnding="lf"
        displaySettings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
        preferredViewMode="rich-text"
        readOnly={false}
        registerSourceUpdate={(_path, next) => {
          update = (value) => { const shown = next(value); if (shown) setMarkdown(value); return shown; };
          return () => {};
        }}
        onChange={(next) => { onChange(next); setMarkdown(next); }}
        onError={(error) => { throw new Error(error); }}
        onLinkOpen={() => {}}
        onViewModeChange={() => {}}
        onImageUpload={() => Promise.resolve("")}
        onImported={onImported}
      />
    );
  }
  const rendered = render(strict ? <StrictMode><Harness /></StrictMode> : <Harness />);
  const root = await screen.findByRole("textbox", { name: "editable markdown" });
  await act(async () => {});
  return {
    root,
    editor: (root as HTMLElement & { __lexicalEditor: LexicalEditor }).__lexicalEditor,
    methods, onChange, onImported, unmount: rendered.unmount,
    replace: (next: string) => act(async () => update(next)),
  };
}
const paint = () => act(async () => { for (const run of paints.splice(0)) run(); });
const typeAtEnd = (editor: LexicalEditor) => act(async () => {
  editor.update(() => {
    $getRoot().getLastDescendant()?.selectEnd();
    const selection = $getSelection();
    if (!$isRangeSelection(selection)) throw new Error("Expected a synthetic caret");
    selection.insertText("!");
  }, { discrete: true });
});
const blocks = (root: HTMLElement) => [...root.children].map((block) =>
  block.querySelector(".cm-editor, [data-denote-code-block-editor]") ? "code" : `${block.tagName} ${block.innerHTML}`);

beforeEach(() => { split.on = true; paints.length = 0; });
afterEach(cleanup);

describe("opening a long note", () => {
  it("shows the first part, then the same page as opening it in one go", async () => {
    const { root, methods, onChange, onImported } = await open();
    expect(root).toHaveTextContent("Synthetic section 5");
    expect(root).not.toHaveTextContent("Synthetic section 400");
    expect(root.querySelector("a[data-denote-reference-target]")).toHaveTextContent("a link");
    expect(onImported).not.toHaveBeenCalled();
    const first = root.querySelector("h2");

    await paint();

    expect(root.querySelector("h2")).toBe(first);
    expect(onImported).toHaveBeenCalledExactlyOnceWith(null);
    expect(onChange).not.toHaveBeenCalled();
    const [shown, markdown] = [blocks(root), methods.current!.getMarkdown()];
    cleanup();
    split.on = false;
    const whole = await open();
    expect(shown).toEqual(blocks(whole.root));
    expect(markdown).toBe(whole.methods.current!.getMarkdown());
  });

  it("saves the whole note when typing starts before the rest is there", async () => {
    const { root, editor, onChange } = await open();
    fireEvent.keyDown(root, { key: "!" });
    expect(root).toHaveTextContent("Synthetic section 419");
    await typeAtEnd(editor);
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(SOURCE.replace("Last words", "Last words!")));
    await paint();
    expect(onChange).toHaveBeenCalledOnce();
  });

  it("never reports the first part as the note, even if something changes it", async () => {
    const { editor, onChange } = await open();
    await typeAtEnd(editor);
    expect(onChange).not.toHaveBeenCalled();
    await paint();
    await typeAtEnd(editor);
    for (const [saved] of onChange.mock.calls) expect(saved).toContain("Last words!");
  });

  it("cannot undo to the first part", async () => {
    const { root, editor, onChange } = await open();
    await paint();
    expect(screen.getByRole("radio", { name: /^Undo/ })).toBeDisabled();
    await typeAtEnd(editor);
    fireEvent.click(screen.getByRole("radio", { name: /^Undo/ }));
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(SOURCE));
    expect(root).toHaveTextContent("Synthetic section 419");
  });

  it("adds the rest before a replacement", async () => {
    const { root, onChange, replace } = await open();
    const next = SOURCE.replace("Invented *text* 300", "Made *text* 300");
    expect(await replace(next)).toBe(true);
    expect(root).toHaveTextContent("Made text 300");
    expect(root).toHaveTextContent("Last words");
    expect(onChange).not.toHaveBeenCalled();
  });

  it("finishes in strict mode and stops when it closes", async () => {
    const { root } = await open(SOURCE, true);
    await paint();
    expect(root).toHaveTextContent("Last words");
    cleanup();
    const { unmount } = await open();
    expect(paints).toHaveLength(1);
    unmount();
    expect(paints).toHaveLength(0);
  });

  it("opens the note again as a whole when the rest cannot be added", async () => {
    const { root, editor, methods, onChange, onImported } = await open();
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(fromMarkdown).mockImplementationOnce(() => { throw new Error("synthetic failure"); });
    await paint();
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
    expect(root).toHaveTextContent("Synthetic section 419");
    expect(methods.current!.getMarkdown()).toContain("Last words");
    expect(onImported).toHaveBeenCalledExactlyOnceWith(null);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: /^Undo/ })).toBeDisabled();
    await typeAtEnd(editor);
    expect(onChange).toHaveBeenLastCalledWith(SOURCE.replace("Last words", "Last words!"));
  });
});
