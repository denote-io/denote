import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  createEditor,
  HISTORY_MERGE_TAG,
  ParagraphNode,
  TextNode,
} from "lexical";
import { describe, expect, it, vi } from "vitest";
import { batchNodeTransforms } from "./nodeTransformBatch";

function open() {
  const editor = createEditor({ onError: (error) => { throw error; } });
  editor.setRootElement(document.createElement("div"));
  editor.update(() => {
    for (const text of ["one", "two", "three"]) {
      $getRoot().append($createParagraphNode().append($createTextNode(text)));
    }
  }, { discrete: true });
  batchNodeTransforms(editor);
  return editor;
}

const shown = (editor: ReturnType<typeof open>) =>
  editor.getEditorState().read(() => $getRoot().getTextContent());

describe("batchNodeTransforms", () => {
  it("runs new transforms on existing nodes in one update", async () => {
    const editor = open();
    const updates = vi.fn();
    editor.registerUpdateListener(updates);
    const paragraphs = vi.fn();
    editor.registerNodeTransform(ParagraphNode, paragraphs);
    editor.registerNodeTransform(TextNode, (node) => {
      if (node.getTextContent() === "two") node.setTextContent("2");
    });
    await Promise.resolve();
    await Promise.resolve();

    expect(shown(editor)).toBe("one\n\n2\n\nthree");
    expect(paragraphs.mock.calls.length).toBeLessThanOrEqual(4);
    expect(updates).toHaveBeenCalledOnce();
    expect(updates.mock.calls[0][0].tags.has(HISTORY_MERGE_TAG)).toBe(true);
    expect(updates.mock.calls[0][0].dirtyLeaves.size).toBeLessThanOrEqual(1);
  });

  it("reports an update even when no transform changes anything, so undo has a start", async () => {
    const editor = open();
    const updates = vi.fn();
    editor.registerUpdateListener(updates);
    editor.registerNodeTransform(TextNode, () => {});
    await Promise.resolve();
    await Promise.resolve();
    expect(updates).toHaveBeenCalledOnce();
  });

  it("still runs a transform on later changes until it is unregistered", async () => {
    const editor = open();
    const transform = vi.fn();
    const unregister = editor.registerNodeTransform(TextNode, transform);
    await Promise.resolve();
    transform.mockClear();
    const type = (text: string) => editor.update(() => {
      ($getRoot().getFirstDescendant() as TextNode).setTextContent(text);
    }, { discrete: true });
    type("later");
    expect(transform).toHaveBeenCalledOnce();
    unregister();
    type("latest");
    expect(transform).toHaveBeenCalledOnce();
  });

  it("does not run a transform that was removed before its turn", async () => {
    const editor = open();
    const transform = vi.fn();
    editor.registerNodeTransform(TextNode, transform)();
    await Promise.resolve();
    expect(transform).not.toHaveBeenCalled();
  });
});
