import { afterEach, describe, expect, it, vi } from "vitest";
import { fromMarkdown } from "mdast-util-from-markdown";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { documentRange, focusEditor, forgetShownText, locateInRichText, renderedText, selectedText, shownMatches, sourceRange } from "./editorFind";
import { findMatches, type FindQuery } from "./replace";

const query = (find: string): FindQuery => ({ find, matchCase: false, wholeWord: false, regex: false });

vi.mock("mdast-util-from-markdown", async (importOriginal) => {
  const actual = await importOriginal<typeof import("mdast-util-from-markdown")>();
  return { ...actual, fromMarkdown: vi.fn(actual.fromMarkdown) };
});

afterEach(() => document.body.replaceChildren());

function page(html: string): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = html;
  document.body.append(root);
  return root;
}

describe("find in an editor", () => {
  it("separates blocks and skips editor controls", () => {
    const root = page("<p>one</p><p>t<b>w</b>o<br>x</p><button>one</button><ul><li>y</li></ul>");
    expect(renderedText(root).text).toBe("one\ntwo\nx\ny");
  });

  it("counts only source matches the page shows", () => {
    const markdown = "---\ntitle: plan\n---\n\nA plan [plan](plan.md) `plan`\n\n```plan\nplan\n```\n";
    const shown = shownMatches(markdown, findMatches(markdown, query("plan")));
    expect(shown.map(({ from }) => markdown.slice(from - 1, from + 5))).toEqual([
      " plan ", "[plan]", "`plan`", "\nplan\n",
    ]);
  });

  it("parses a note once while the search changes, and again after an edit", () => {
    const search = (markdown: string, find: string) => shownMatches(markdown, findMatches(markdown, query(find)));
    forgetShownText();
    vi.mocked(fromMarkdown).mockClear();
    for (const find of ["p", "pl", "plan"]) expect(search("A plan", find)).toHaveLength(1);
    expect(fromMarkdown).toHaveBeenCalledOnce();
    expect(search("A plan, a plan", "plan")).toHaveLength(2);
    expect(fromMarkdown).toHaveBeenCalledTimes(2);
  });

  it("finds the same match on the page as in the source", () => {
    const markdown = "[a](https://example.test/plan) plan\n\n**second** plan";
    const root = page("<p><a>a</a> plan</p><p><strong>second</strong> plan</p>");
    const matches = findMatches(markdown, query("plan"));
    expect(locateInRichText(root, markdown, matches[0], query("plan"))).toBeNull();
    const range = locateInRichText(root, markdown, matches[2], query("plan"));
    expect(range?.toString()).toBe("plan");
    expect(range?.startContainer.parentElement?.textContent).toBe("second plan");
  });

  it("looks only at the editor that is showing", () => {
    const root = page(
      '<div class="pane-surface" hidden><p class="denote-editor-content" tabindex="0">kept</p></div>' +
      '<div class="pane-surface"><p class="denote-editor-content" tabindex="0">shown</p></div>',
    );
    focusEditor(root);
    expect(document.activeElement).toHaveTextContent("shown");
  });

  it("reads a one-line selection inside the pane only", () => {
    const root = page("<p>one two</p>");
    const other = page("<p>other</p>");
    window.getSelection()?.selectAllChildren(root);
    expect(selectedText(root)).toBe("one two");
    expect(selectedText(other)).toBeNull();
  });

  it.each(["\n", "\r\n"])("selects the right source text with %j line endings", (lineBreak) => {
    const content = ["one", "two", "three two"].join(lineBreak);
    const match = findMatches(content, query("two"))[1];
    const view = new EditorView({ state: EditorState.create({ doc: content }) });
    const navigate = (text: string) => sourceRange(view, {
      ...match, text, request: 1,
      find: { query: query("two"), explicit: true, range: documentRange(content, match) },
    });
    expect(navigate("two")).toEqual({ from: 14, to: 17 });
    expect(navigate("old")).toBeNull();
    view.destroy();
  });
});
