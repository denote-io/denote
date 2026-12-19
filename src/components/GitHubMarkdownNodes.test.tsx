import { act, render, screen, waitFor } from "@testing-library/react";
import { $getRoot, type LexicalEditor } from "lexical";
import { afterEach, expect, it, vi } from "vitest";
import fixture from "../lib/githubMarkdown.fixture.md?raw";
import { DEFAULT_EDITOR_DISPLAY_SETTINGS } from "../lib/editorDisplay";
import { MarkdownEditor } from "./MarkdownEditor";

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
  return onChange.mock.lastCall![0] as string;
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
