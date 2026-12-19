import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { $createTextNode, $getRoot, KEY_ENTER_COMMAND, type LexicalEditor } from "lexical";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_EDITOR_DISPLAY_SETTINGS } from "../lib/editorDisplay";
import type { DiagramEditorBinding } from "../plugins/diagramRenderers";
import { MarkdownEditor } from "./MarkdownEditor";

const note = [
  "# Energy $E$",
  "Edit me, $x_1 * y$ and ($`a|b`$), **$z$**. It costs \\$5 or $6 \\~ \\#7.",
  "$$\n\\frac{a}{b} \\\\\n\\{c\\} \\~ \\> d < e &amp; f\n$$",
  "> $$\n> q\n> $$",
  "- $$\n  l\n  $$\n- $m$",
  "| a | b |\n| - | - |\n| $t$ | $\\|u\\|$ |",
  "\\$n\\$ stays text",
].join("\n\n");

const renderDiagram = vi.fn<DiagramEditorBinding["renderDiagram"]>();
const exportSvg = vi.fn(async () => true);
const releaseScope = vi.fn();
const diagrams: DiagramEditorBinding = {
  scopeId: "pane:note.md",
  renderers: [{ pluginId: "denote.math", id: "denote.math.renderer", title: "Math", languages: ["math"] }],
  renderDiagram, releaseScope, exportSvg,
};

beforeEach(() => {
  renderDiagram.mockReset().mockImplementation(async (_renderer, { source }) => source.includes("\\foo")
    ? { status: "error", error: { code: "PARSE_ERROR", message: "The command \\foo is not known." } }
    : {
        status: "success", accessibleName: "Math formula", diagramType: "math",
        svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -800 2000 1000" color="#fff" class="modal"><g id="a" class="b"><path d="M0 0h9"/></g></svg>',
      });
});

function open(markdown: string, { math = true, readOnly = false } = {}) {
  const onChange = vi.fn();
  const onError = vi.fn();
  const { container } = render(
    <MarkdownEditor
      notePath="note.md"
      markdown={markdown}
      lineEnding="lf"
      displaySettings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
      diagrams={math ? diagrams : undefined}
      preferredViewMode="rich-text"
      readOnly={readOnly}
      onChange={onChange}
      onError={onError}
      onMarkdownError={onError}
      onLinkOpen={vi.fn()}
      onViewModeChange={vi.fn()}
      onImageUpload={vi.fn()}
    />,
  );
  const page = () => container.querySelector<HTMLElement>(".denote-editor-content")!;
  return { container, page, onChange, onError };
}

async function change(page: HTMLElement, edit: () => void) {
  const { __lexicalEditor: editor } = page as HTMLElement & { __lexicalEditor: LexicalEditor };
  await act(async () => editor.update(edit, { discrete: true }));
  return editor;
}
const $text = (text: string) => $getRoot().getAllTextNodes().find((node) => node.getTextContent().includes(text))!;
const formula = (tex: string) => screen.findByRole("button", { name: `Formula ${tex}` });
const ready = (page: () => HTMLElement) => waitFor(() => expect(page()?.textContent).not.toBe(""));

describe("formulas in a note", () => {
  it("draws every formula and changes nothing", async () => {
    const { page, container, onChange, onError } = open(note);
    for (const tex of ["E", "x_1 * y", "a|b", "z", "q", "l", "m", "t", "|u|"]) expect(await formula(tex)).toBeInTheDocument();
    await waitFor(() => expect(container.querySelectorAll(".markdown-math svg")).toHaveLength(10));
    expect(container.querySelectorAll(".markdown-math--display")).toHaveLength(3);
    expect(renderDiagram.mock.calls.map(([, { source }]) => source)).toEqual(expect.arrayContaining(["\\textstyle E", "q"]));
    expect(page().textContent).toContain("It costs $5 or $6 ~ #7.");
    expect(page().textContent).toContain("$n$ stays text");
    expect(onChange).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });

  it("puts the drawing on the line and takes the color of the text", async () => {
    const { container } = open("a $x$");
    await waitFor(() => expect(container.querySelector(".markdown-math svg")).not.toBeNull());
    const svg = container.querySelector<SVGSVGElement>(".markdown-math svg")!;
    expect(svg.getAttribute("width")).toBe("2.16em");
    expect(svg.style.verticalAlign).toBe("-0.216em");
    expect(svg.outerHTML).not.toMatch(/ (?:class|id|color)=/);
  });

  it.each([true, false])("keeps the source byte for byte when another part is edited (plugin: %s)", async (math) => {
    const { page, onChange } = open(note, { math });
    await ready(page);
    await change(page(), () => { $text("Edit me").setTextContent($text("Edit me").getTextContent().replace("Edit me", "Edit mex")); });
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.lastCall![0]).toBe(note.replace("Edit me", "Edit mex"));
  });

  it("keeps an escaped dollar sign when its own paragraph is edited", async () => {
    const { page, onChange } = open("\\$n\\$ stays text");
    await ready(page);
    await change(page(), () => { $text("stays").setTextContent("$ stays texts"); });
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.lastCall![0]).toMatch(/^\\\$n/);
    cleanup();
    open(onChange.mock.lastCall![0]);
    expect(screen.queryByRole("button", { name: /Formula/ })).toBeNull();
  });

  it("shows the source as text without the plugin", async () => {
    const { page } = open("a $x_1$ b", { math: false });
    await waitFor(() => expect(page()?.textContent).toBe("a $x_1$ b"));
    expect(renderDiagram).not.toHaveBeenCalled();
  });

  it("shows the source and the reason when a formula cannot be read", async () => {
    open("a $\\foo$");
    const button = await screen.findByRole("button", { name: "Formula \\foo. The command \\foo is not known." });
    expect(button).toHaveTextContent("$\\foo$");
    expect(button).toHaveAttribute("title", "The command \\foo is not known.");
  });

  it("has nothing to edit in a note that is read-only", async () => {
    open("a $x$", { readOnly: true });
    expect(await screen.findByRole("img", { name: "Formula x" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Formula x" })).toBeNull();
  });
});

describe("editing a formula", () => {
  async function edit(markdown: string, tex: string) {
    const opened = open(markdown);
    fireEvent.click(await formula(tex));
    return { ...opened, field: await screen.findByRole<HTMLTextAreaElement>("textbox", { name: "TeX source" }) };
  }

  it("saves with Return", async () => {
    const { field, onChange } = await edit("a $x$ b", "x");
    expect(field).toHaveFocus();
    expect(field).toHaveValue("x");
    field.value = "y^2";
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.lastCall![0]).toBe("a $y^2$ b");
    expect(await formula("y^2")).toBeInTheDocument();
  });

  it("saves when the field loses focus", async () => {
    const { field, onChange } = await edit("$$\nx\n$$", "x");
    field.value = "x\n- y";
    fireEvent.keyDown(field, { key: "Enter" });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.blur(field);
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.lastCall![0]).toBe("$$\nx\n{}- y\n$$");
  });

  it("cancels with Escape", async () => {
    const { field, onChange } = await edit("a $x$ b", "x");
    field.value = "y";
    fireEvent.keyDown(field, { key: "Escape" });
    expect(await formula("x")).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("removes a formula without source", async () => {
    const { field, onChange } = await edit("a $x$ b", "x");
    field.value = "";
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.lastCall![0]).toBe("a  b");
  });

  it("changes a formula in a table", async () => {
    const { field, onChange } = await edit("| a |\n| - |\n| $\\|u\\|$ |", "|u|");
    field.value = "|v|";
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange.mock.lastCall![0]).toContain("| $\\|v\\|$ |");
  });
});

describe("typing a formula", () => {
  async function type(text: string, markdown = "Edit me") {
    const opened = open(markdown);
    await ready(opened.page);
    const editor = await change(opened.page(), () => {
      const node = $text("Edit me").setTextContent(text);
      node.select(text.length, text.length);
    });
    return { ...opened, editor };
  }

  it("draws it as soon as it is complete", async () => {
    const { onChange } = await type("so $x_1$");
    expect(await formula("x_1")).toBeInTheDocument();
    await waitFor(() => expect(onChange.mock.lastCall?.[0]).toBe("so $x_1$"));
  });

  it("leaves prices alone", async () => {
    const { onChange } = await type("from $5 to $10, $20-$30");
    await waitFor(() => expect(onChange.mock.lastCall?.[0]).toBe("from $5 to $10, $20-$30"));
    expect(screen.queryByRole("button", { name: /Formula/ })).toBeNull();
  });

  it("reads a number when the line ends", async () => {
    const { editor } = await type("$2$");
    expect(screen.queryByRole("button", { name: /Formula/ })).toBeNull();
    await act(async () => { editor.dispatchCommand(KEY_ENTER_COMMAND, null); });
    expect(await formula("2")).toBeInTheDocument();
  });

  it("centers a formula only while it stands alone", async () => {
    const { container, editor, onChange } = await type("$$x$$");
    await waitFor(() => expect(container.querySelector(".markdown-math--display")).not.toBeNull());
    await act(async () => editor.update(() => {
      $getRoot().getLastDescendant()!.getParentOrThrow().append($createTextNode(" more"));
    }, { discrete: true }));
    await waitFor(() => expect(container.querySelector(".markdown-math--display")).toBeNull());
    expect(onChange.mock.lastCall![0]).toBe("$$x$$ more");
  });

  it("uses backticks when a letter follows", async () => {
    const { editor, onChange } = await type("so $x$");
    await act(async () => editor.update(() => {
      $getRoot().getLastDescendant()!.getParentOrThrow().append($createTextNode("th"));
    }, { discrete: true }));
    await waitFor(() => expect(onChange.mock.lastCall?.[0]).toBe("so $`x`$th"));
  });
});

it("names a block of math as a formula", async () => {
  open("```math\nx\n```");
  expect(await screen.findByRole("region", { name: "Formula block" })).toBeInTheDocument();
  expect(await screen.findByRole("img", { name: "Formula x" })).toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: "Export formula SVG" }));
  await waitFor(() => expect(exportSvg).toHaveBeenCalledWith("formula.svg", expect.any(String)));
});
