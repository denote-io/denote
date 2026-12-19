import { act, render, screen } from "@testing-library/react";
import { $createListItemNode, $createListNode, $isListNode } from "@lexical/list";
import { $createHeadingNode, $createQuoteNode } from "@lexical/rich-text";
import type { MDXEditorMethods } from "@mdxeditor/editor";
import {
  $createParagraphNode,
  $createTextNode,
  $getRoot,
  $isElementNode,
  $isTextNode,
  REDO_COMMAND,
  TextNode,
  UNDO_COMMAND,
  type LexicalEditor,
  type LexicalNode,
} from "lexical";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_EDITOR_DISPLAY_SETTINGS } from "../lib/editorDisplay";
import { MarkdownEditor } from "./MarkdownEditor";

vi.mock("../lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../lib/api")>();
  return {
    ...actual,
    api: {
      ...actual.api,
      readImageDataUrl: vi.fn().mockResolvedValue("data:image/svg+xml;base64,PHN2Zy8+"),
    },
  };
});

const SOURCE = `---
title: Synthetic
---

# Synthetic note

<!-- toc -->
- [Part](#part)
<!-- /toc -->

## Part

Plain snake_case__ words, --flags, 1 * 2 and _leading text.

* starred
* second
  - nested *item*
  - [ ] invented task

- dashed
- list

1. one
2. two

> Quoted __words__ with a list
>
> + inner
> + items

Some **bold *nested* text**, ~~gone~~, ==lit== and \`code\`.

| Name | Value |
| ---- | ----- |
| one  | two   |

:::note
Invented callout.
:::

***

\`\`\`js
const invented = 1;
\`\`\`

Read [the guide][guide] and ![a picture](./picture.png) at https://example.invalid/a_b.

[guide]: https://example.invalid/guide

Last words`;

async function open(source: string) {
  const methods = createRef<MDXEditorMethods>();
  const onChange = vi.fn<(next: string) => void>();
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
        onChange={(next) => { onChange(next); setMarkdown(next); }}
        onError={(error) => { throw new Error(error); }}
        onLinkOpen={() => {}}
        onViewModeChange={() => {}}
        onImageUpload={() => Promise.resolve("")}
      />
    );
  }
  render(<Harness />);
  const root = await screen.findByRole("textbox", { name: "editable markdown" });
  await act(async () => {});
  const editor = (root as HTMLElement & { __lexicalEditor: LexicalEditor }).__lexicalEditor;
  const update = (change: () => void) => act(async () => { editor.update(change, { discrete: true }); });
  return { editor, methods, onChange, update };
}

function $everyNode(): LexicalNode[] {
  const nodes: LexicalNode[] = [];
  const collect = (node: LexicalNode) => {
    nodes.push(node);
    if ($isElementNode(node)) node.getChildren().forEach(collect);
  };
  $getRoot().getChildren().forEach(collect);
  return nodes;
}

/** A small seeded generator, so a failing run can be repeated. */
function random(seed: number) {
  let state = seed;
  return (limit: number) => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return (state >>> 8) % limit;
  };
}

const WORDS = [
  "x", " ", "_", "snake_case ", "--", "* ", "# ", "\n", "&amp;", "=", "<", "~", "1. ", "`", ":", "\\", "é", "\n\n", "|",
];

function $randomEdit(pick: (limit: number) => number) {
  const root = $getRoot();
  const texts = root.getAllTextNodes();
  const text = texts[pick(texts.length)];
  const blocks = root.getChildren();
  const block = blocks[pick(blocks.length)];
  const word = WORDS[pick(WORDS.length)];
  switch (pick(11)) {
    case 0:
    case 1:
    case 2: {
      const at = pick(text.getTextContentSize() + 1);
      text.spliceText(at, 0, word, true);
      break;
    }
    case 3: text.spliceText(0, Math.min(2, text.getTextContentSize()), "", true); break;
    case 4: text.toggleFormat((["bold", "italic", "strikethrough", "underline", "code"] as const)[pick(5)]); break;
    case 5: block.insertAfter($createParagraphNode().append($createTextNode(`new ${word}`))); break;
    case 6: if (blocks.length > 8) block.remove(); break;
    case 7: {
      const list = $createListNode((["bullet", "number", "check"] as const)[pick(3)]);
      list.append($createListItemNode().append($createTextNode(`item ${word}`)));
      block.insertBefore(list);
      break;
    }
    case 8: block.insertAfter($createHeadingNode("h3").append($createTextNode(`head ${word}`))); break;
    case 9: block.insertBefore($createQuoteNode().append($createTextNode(`quote ${word}`))); break;
    default: {
      const moved = blocks[pick(blocks.length)];
      if (moved !== block) block.insertAfter(moved);
    }
  }
}

describe("exporting only the edited block", () => {
  it.each([1, 2, 3, 4, 5, 6])("writes the same Markdown as a full export after random edits (seed %i)", async (seed) => {
    const { editor, methods, update } = await open(SOURCE);
    const pick = random(seed);
    for (let step = 0; step < 40; step += 1) {
      if (step % 9 === 8) {
        await act(async () => { editor.dispatchCommand(step % 2 ? UNDO_COMMAND : REDO_COMMAND, undefined); });
      } else {
        await update(() => $randomEdit(pick));
      }
      const incremental = methods.current!.getMarkdown();
      // Lexical copies each node that is marked, so nothing can be reused.
      await update(() => $everyNode().forEach((node) => { if (node.isAttached()) node.markDirty(); }));
      expect(incremental, `seed ${seed}, step ${step}`).toBe(methods.current!.getMarkdown());
    }
  });

  it("reads no block that was not edited", async () => {
    const source = "Invented paragraph.\n\n".repeat(50);
    const { onChange, update } = await open(`${source}Edit here`);
    const read = vi.spyOn(TextNode.prototype, "getFormat");
    try {
      await update(() => {
        const text = $getRoot().getLastDescendant();
        if (!$isTextNode(text)) throw new Error("Expected synthetic text");
        text.setTextContent("Edited here");
      });
      expect(onChange).toHaveBeenLastCalledWith(`${source}Edited here`);
      expect(read.mock.calls.length).toBeLessThan(25);
    } finally {
      read.mockRestore();
    }
  });

  it("separates two lists again once the block between them is back", async () => {
    const { methods, update } = await open("- first\n\n1. second\n\nAfter");
    const full = async () => {
      const incremental = methods.current!.getMarkdown();
      await update(() => $everyNode().forEach((node) => { node.markDirty(); }));
      expect(incremental).toBe(methods.current!.getMarkdown());
      return incremental;
    };
    await update(() => {
      $getRoot().getFirstChildOrThrow().insertAfter($createParagraphNode().append($createTextNode("Between")));
    });
    expect(await full()).toBe("- first\n\nBetween\n\n1. second\n\nAfter");
    await update(() => { $getRoot().getChildren()[1].remove(); });
    expect(await full()).toBe("- first\n\n1. second\n\nAfter");
  });

  it("gives a list another bullet when the list before it changes type", async () => {
    const { methods, update } = await open("Before\n\nAfter");
    const $list = (type: "bullet" | "number", text: string) =>
      $createListNode(type).append($createListItemNode().append($createTextNode(text)));
    const full = async () => {
      const incremental = methods.current!.getMarkdown();
      await update(() => $everyNode().forEach((node) => { node.markDirty(); }));
      expect(incremental).toBe(methods.current!.getMarkdown());
      return incremental;
    };
    await update(() => {
      $getRoot().getFirstChildOrThrow().insertAfter($list("bullet", "second")).insertBefore($list("number", "first"));
    });
    expect(await full()).toBe("Before\n\n1. first\n\n* second\n\nAfter");
    // The second list itself stays as it is.
    await update(() => {
      const first = $getRoot().getChildren()[1];
      if (!$isListNode(first)) throw new Error("Expected a synthetic list");
      first.setListType("check");
    });
    expect(await full()).toBe("Before\n\n* [ ] first\n\n- second\n\nAfter");
  });
});
