import { EditorView } from "@codemirror/view";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { $getRoot, KEY_ENTER_COMMAND, PASTE_COMMAND, type LexicalEditor } from "lexical";
import { useState } from "react";
import { expect, it, vi } from "vitest";
import { DEFAULT_EDITOR_DISPLAY_SETTINGS } from "../lib/editorDisplay";
import { MarkdownEditor } from "./MarkdownEditor";

const TYPES = ["note", "tip", "important", "warning", "caution"];
const ALERTS = [
  "> [!NOTE]  \n> Invented note.",
  "> [!TIP]\n> Invented tip.",
  "> [!IMPORTANT]  \n> Invented duty.",
  "> [!WARNING]  \n> Invented risk.",
  "> [!CAUTION]\n> Invented outcome.",
].join("\n\n");

function open(markdown: string) {
  const onChange = vi.fn();
  const Note = ({ guides = false }) => {
    const [source, setSource] = useState(markdown);
    return <MarkdownEditor
      notePath="note.md"
      markdown={source}
      lineEnding="lf"
      displaySettings={{ ...DEFAULT_EDITOR_DISPLAY_SETTINGS, showLineNumbers: guides }}
      preferredViewMode="rich-text"
      readOnly={false}
      onChange={(next) => { onChange(next); setSource(next); }}
      onError={vi.fn()}
      onMarkdownError={vi.fn()}
      onLinkOpen={vi.fn()}
      onViewModeChange={vi.fn()}
      onImageUpload={vi.fn()}
    />;
  };
  const { container, rerender } = render(<Note />);
  const showGuides = (guides: boolean) => rerender(<Note guides={guides} />);
  const page = () => container.querySelector<HTMLElement>(".denote-editor-content")!;
  const editor = () => (page() as HTMLElement & { __lexicalEditor: LexicalEditor }).__lexicalEditor;
  return { container, page, editor, onChange, showGuides };
}
const callouts = (page: HTMLElement) =>
  [...page.querySelectorAll(".denote-callout")].map((node) => node.getAttribute("aria-label")?.toLowerCase());

it("renders every GitHub alert", async () => {
  const { page } = open(ALERTS);
  await waitFor(() => expect(callouts(page())).toEqual(TYPES));
  expect(page().textContent).not.toContain("[!");
});

it("renders alerts in a note with Windows line endings", async () => {
  const { page } = open(ALERTS.replace(/\n/g, "\r\n"));
  await waitFor(() => expect(callouts(page())).toEqual(TYPES));
  await waitFor(() => expect(page().querySelector(".denote-callout--note")?.textContent).toContain("Invented note."));
  expect(page().querySelector("blockquote")).toBeNull();
});

it("shows GitHub alerts as written in Source mode", async () => {
  const { container, onChange } = open(ALERTS);
  await screen.findByText("Invented note.");
  fireEvent.click(screen.getByRole("radio", { name: "Source mode" }));
  await waitFor(() => expect(container.querySelector(".cm-content")?.textContent).toContain("[!NOTE]"));
  expect(EditorView.findFromDOM(container.querySelector<HTMLElement>(".cm-editor")!)!.state.doc.toString()).toBe(ALERTS);
  expect(onChange).not.toHaveBeenCalled();
});

it("renders pasted GitHub alerts", async () => {
  const { page, editor, onChange } = open("Start");
  await screen.findByText("Start");
  await act(async () => editor().update(() => { $getRoot().getFirstChild()!.selectEnd(); }, { discrete: true }));
  await act(async () => {
    const event = { clipboardData: { getData: (type: string) => (type === "text/plain" ? ALERTS : ""), items: [{ kind: "string", type: "text/plain" }], types: ["text/plain"], files: [] }, preventDefault: vi.fn() };
    editor().dispatchCommand(PASTE_COMMAND, event as unknown as ClipboardEvent);
  });
  await waitFor(() => expect(callouts(page())).toEqual(TYPES));
  await waitFor(() => expect(onChange.mock.lastCall?.[0]).toBe(`Start\n\n${ALERTS.replace(/ {2}\n/g, "\n")}`));
});

it("renders a typed GitHub alert", async () => {
  const { page, editor, onChange } = open("> Start");
  await screen.findByText("Start");
  await act(async () => editor().update(() => {
    const text = $getRoot().getAllTextNodes()[0];
    text.setTextContent("[!TIP]").selectEnd();
  }, { discrete: true }));
  await act(async () => { editor().dispatchCommand(KEY_ENTER_COMMAND, null); });
  await waitFor(() => expect(callouts(page())).toEqual(["tip"]));
  await waitFor(() => expect(onChange.mock.lastCall?.[0]).toMatch(/^> \[!TIP\]/));
});

it("keeps edited alerts as written when the view changes", async () => {
  const { container, page, onChange } = open(ALERTS);
  await screen.findByText("Invented note.");
  fireEvent.click(screen.getByRole("radio", { name: "Source mode" }));
  await waitFor(() => expect(container.querySelector(".cm-content")?.textContent).toContain("[!NOTE]"));
  const view = EditorView.findFromDOM(container.querySelector<HTMLElement>(".cm-editor")!)!;
  const added = "\n\n> [!TIP]\n> Another tip.";
  await act(async () => view.dispatch({ changes: { from: view.state.doc.length, insert: added } }));
  expect(onChange).toHaveBeenLastCalledWith(ALERTS + added);
  fireEvent.click(screen.getByRole("radio", { name: "Rich text" }));
  await waitFor(() => expect(callouts(page())).toEqual([...TYPES, "tip"]));
});

it("renders alerts again after display guides close", async () => {
  const { container, page, onChange, showGuides } = open(ALERTS);
  await screen.findByText("Invented note.");
  showGuides(true);
  await waitFor(() => expect(container.querySelector(".cm-content")?.textContent).toContain("[!NOTE]"));
  showGuides(false);
  await waitFor(() => expect(container.querySelector(".cm-content")).toBeNull());
  await waitFor(() => expect(callouts(page())).toEqual(TYPES));
  expect(onChange).not.toHaveBeenCalled();
});
