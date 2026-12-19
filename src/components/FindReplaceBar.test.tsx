import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { probeRegex } from "../lib/regexProbe";
import { previewReplacements, type ReplaceApplySummary, type ReplacePreview, type ReplaceRequest, type ReplaceUndo } from "../lib/replace";
import { FindReplaceBar, type FindBarRequest } from "./FindReplaceBar";

vi.mock("../lib/regexProbe", () => ({ probeRegex: vi.fn(async () => undefined) }));

const PATH = "note.md";
const onNavigate = vi.fn();
const onPreview = vi.fn<(request: ReplaceRequest) => Promise<ReplacePreview[]>>();
const onApply = vi.fn<(request: ReplaceRequest, selection: { previews?: ReplacePreview[]; only?: number }) => Promise<ReplaceApplySummary>>();

function summary(changes: Partial<ReplaceApplySummary> = {}): ReplaceApplySummary {
  return { appliedFiles: 1, failedFiles: 0, replacedOccurrences: 1, addedCharacters: 0, undo: [], ...changes };
}

function preview(path: string): ReplacePreview {
  return {
    path, occurrences: 1, originalContent: "note", replacedContent: "page", encoding: "utf8",
    lineEnding: "lf", beforeSnippet: "note", afterSnippet: "page",
  };
}

/** Keeps one file the way the app does, so replace and undo show their effect. */
function Harness({ initial, replace = false, readOnly = false }: {
  initial: string | null;
  replace?: boolean;
  readOnly?: boolean;
}) {
  const [content, setContent] = useState(initial);
  const [request, setRequest] = useState<FindBarRequest | null>(null);
  const open = (withReplace: boolean) => setRequest((current) => ({ id: (current?.id ?? 0) + 1, replace: withReplace }));
  return (
    <section data-pane-id="pane-1">
      <button type="button" onClick={() => open(replace)}>Open find</button>
      <div className="editor-pane">
        <textarea aria-label="Editor" value={content ?? ""} onChange={(event) => setContent(event.currentTarget.value)} />
      </div>
      <FindReplaceBar
        request={request}
        paneId="pane-1"
        file={content === null ? null : { path: PATH, content, readOnly }}
        onClose={() => setRequest(null)}
        onNavigate={onNavigate}
        onPreview={onPreview}
        onApply={async (replaceRequest, selection) => {
          const mocked = await onApply(replaceRequest, selection);
          if (mocked) return mocked;
          const [result] = previewReplacements(
            [{ path: PATH, content: content ?? "", encoding: "utf8", lineEnding: "lf" }],
            replaceRequest,
            selection.only,
          );
          setContent(result.replacedContent);
          return summary({
            replacedOccurrences: result.occurrences,
            addedCharacters: result.replacedContent.length - result.originalContent.length,
            undo: [{
              path: PATH, occurrences: result.occurrences, content: result.originalContent,
              contentHash: "after", encoding: "utf8", lineEnding: "lf",
            }],
          });
        }}
        onUndo={async ([entry]: ReplaceUndo[]) => {
          setContent(entry.content);
          return summary({ replacedOccurrences: entry.occurrences });
        }}
      />
    </section>
  );
}

async function openBar(props: Parameters<typeof Harness>[0], selection?: [number, number]) {
  const user = userEvent.setup();
  render(<Harness {...props} />);
  const editor = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Editor" });
  if (selection) {
    editor.focus();
    editor.setSelectionRange(...selection);
  }
  // A shortcut opens the bar without moving focus first.
  screen.getByRole("button", { name: "Open find" }).click();
  return { user, editor, find: await screen.findByRole<HTMLInputElement>("textbox", { name: "Find" }) };
}

describe("FindReplaceBar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    onApply.mockResolvedValue(undefined as never);
    vi.mocked(probeRegex).mockResolvedValue(undefined);
  });

  it("starts from the selected text and steps through its matches", async () => {
    const { user, find } = await openBar({ initial: "one two one" }, [0, 3]);
    expect(find).toHaveValue("one");
    expect(find).toHaveFocus();
    expect(screen.getByText("1 of 2")).toBeInTheDocument();
    expect(onNavigate).toHaveBeenLastCalledWith({ from: 0, to: 3 }, expect.objectContaining({ find: "one" }), false);

    await user.keyboard("{Enter}");
    expect(screen.getByText("2 of 2")).toBeInTheDocument();
    expect(onNavigate).toHaveBeenLastCalledWith({ from: 8, to: 11 }, expect.anything(), true);
    await user.keyboard("{Enter}");
    expect(screen.getByText("1 of 2")).toBeInTheDocument();
    await user.keyboard("{Shift>}{Enter}{/Shift}");
    expect(screen.getByText("2 of 2")).toBeInTheDocument();
  });

  it("keeps the last search when several lines are selected", async () => {
    const { find } = await openBar({ initial: "one\ntwo" }, [0, 7]);
    expect(find).toHaveValue("");
  });

  it("opens small and shows replace and advanced options on request", async () => {
    const { user } = await openBar({ initial: "one" });
    expect(screen.queryByRole("textbox", { name: "Replace with" })).not.toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Toggle replace" }));
    expect(screen.getByRole("textbox", { name: "Replace with" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Advanced options" }));
    expect(screen.getAllByRole("radio")).toHaveLength(3);
  });

  it("replaces without a preview, one match and then all, and undoes each", async () => {
    const { user, editor, find } = await openBar({ initial: "a b a b a", replace: true });
    await user.type(find, "a");
    await user.type(screen.getByRole("textbox", { name: "Replace with" }), "xa");
    await user.click(screen.getByRole("button", { name: "Replace" }));
    expect(editor).toHaveValue("xa b a b a");
    // The replacement contains the search text; the next match is the one after it.
    expect(await screen.findByText("2 of 3")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Replace all" }));
    expect(editor).toHaveValue("xxa b xa b xa");
    expect(screen.getByText("Replaced 3 matches in 1 file")).toBeInTheDocument();
    expect(onPreview).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Undo replace" }));
    expect(editor).toHaveValue("xa b a b a");
    await user.click(screen.getByRole("button", { name: "Undo replace" }));
    expect(editor).toHaveValue("a b a b a");
    expect(screen.queryByRole("button", { name: "Undo replace" })).not.toBeInTheDocument();
  });

  it("previews files matching a pattern and replaces only the selected ones", async () => {
    onPreview.mockResolvedValue([preview("docs/a.md"), preview("docs/b.md")]);
    const { user, find } = await openBar({ initial: null, replace: true });
    expect(screen.getByRole("radio", { name: "Current file" })).toBeDisabled();
    await user.type(find, "note");
    await user.click(screen.getByRole("radio", { name: "Files matching" }));
    expect(screen.getByRole("button", { name: "Replace all" })).toBeDisabled();
    await user.type(screen.getByRole("textbox", { name: /File path pattern/ }), "^docs/");
    expect(screen.getByRole("button", { name: "Replace all" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Preview changes" }));
    expect(onPreview).toHaveBeenCalledWith(expect.objectContaining({ scope: "files", pathPattern: "^docs/" }));
    await user.click(await screen.findByRole("checkbox", { name: /docs\/b\.md/ }));
    onApply.mockResolvedValue(summary());
    await user.click(screen.getByRole("button", { name: "Replace selected" }));
    expect(onApply).toHaveBeenCalledWith(
      expect.objectContaining({ scope: "files" }),
      { previews: [preview("docs/a.md")], only: undefined },
    );
  });

  it("reports failures without losing the search", async () => {
    onPreview.mockRejectedValue(new Error("Save conflict"));
    const { user, find } = await openBar({ initial: null });
    await user.type(find, "note{Enter}");
    expect(await screen.findByText("Save conflict")).toBeInTheDocument();
    expect(screen.queryByText("No results")).not.toBeInTheDocument();
    expect(find).toHaveValue("note");
  });

  it("explains an invalid or too slow regular expression and replaces nothing", async () => {
    const { user, find } = await openBar({ initial: "aaa", replace: true });
    await user.click(screen.getByRole("button", { name: "Use regular expression" }));
    await user.type(find, "(");
    expect(await screen.findByText(/^Invalid regular expression/)).toBeInTheDocument();

    vi.mocked(probeRegex).mockRejectedValue(new Error("This regular expression takes too long."));
    await user.clear(find);
    await user.type(find, "a+");
    expect(await screen.findByText("This regular expression takes too long.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Replace all" })).toBeDisabled();
  });

  it("does not replace in a file in read mode", async () => {
    const { user, find } = await openBar({ initial: "one", replace: true, readOnly: true });
    await user.type(find, "one");
    expect(screen.getByText("1 of 1")).toBeInTheDocument();
    expect(screen.getByText("This file is in read mode")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Replace all" })).toBeDisabled();
  });

  it("leaves the editor alone while the note is edited, and closes on Escape", async () => {
    const { user, editor, find } = await openBar({ initial: "one" }, [0, 3]);
    onNavigate.mockClear();
    await user.type(editor, " one");
    await waitFor(() => expect(screen.getByText("1 of 2")).toBeInTheDocument());
    expect(onNavigate).not.toHaveBeenCalled();
    await user.click(find);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("search")).not.toBeInTheDocument();
  });
});
