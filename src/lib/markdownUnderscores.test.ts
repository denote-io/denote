import type { PhrasingContent, Root } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { defaultHandlers, toMarkdown } from "mdast-util-to-markdown";
import { describe, expect, it } from "vitest";
import { withPlainUnderscores } from "./markdownUnderscores";

function serialize(...children: PhrasingContent[]): string {
  const tree: Root = { type: "root", children: [{ type: "paragraph", children }] };
  return toMarkdown(tree, {
    handlers: {
      root: (node: Root, parent, state, info) =>
        withPlainUnderscores(node, state, () => defaultHandlers.root(node, parent, state, info)),
    },
  }).replace(/\n$/, "");
}

const text = (value: string): PhrasingContent => ({ type: "text", value });
const strong = (value: string): PhrasingContent => ({ type: "strong", children: [text(value)] });
const emphasis = (value: string, marker: "_" | "*"): PhrasingContent => ({
  type: "emphasis", data: { denoteMarker: marker }, children: [text(value)],
});

/** Reduces a paragraph to its nested formatting, so escapes do not matter. */
function shape(nodes: PhrasingContent[]): string {
  return nodes.map((node) =>
    "value" in node ? node.value : "children" in node ? `<${node.type}>${shape(node.children)}</${node.type}>` : node.type,
  ).join("");
}

function parsedShape(markdown: string): string {
  const [block] = fromMarkdown(markdown).children;
  return block?.type === "paragraph" ? shape(block.children) : block?.type ?? "";
}

describe("literal underscores", () => {
  it.each(["ela_sssm__", "ela_sssm__ and foo_.", "snake_case_name", "_private", "__init", "é_ 名_", "a_b_, c__"])(
    "writes %s without backslashes",
    (value) => expect(serialize(text(value))).toBe(value),
  );

  it("writes them without backslashes in bold text", () => {
    expect(serialize(text("See "), strong("ela_sssm__"), text(" now"))).toBe("See **ela_sssm__** now");
  });

  it.each(["_not italic_", "__not bold__", "___", "_a b_ c", "foo_@example.test"])(
    "keeps %s literal",
    (value) => expect(parsedShape(serialize(text(value)))).toBe(value),
  );

  it("never changes the meaning of short text", () => {
    const values = [""];
    for (let start = 0, length = 0; length < 6; length += 1) {
      const end = values.length;
      for (; start < end; start += 1) {
        for (const character of "a_ .\\*") values.push(values[start] + character);
      }
    }
    const trimmed = values.filter((value) => value && value === value.trim());
    const failures = trimmed.filter((value) => parsedShape(serialize(text(value))) !== value);
    expect(failures).toEqual([]);
  });

  it("never changes the meaning of text beside or inside formatting", () => {
    const values = ["a_", "_a", "a__", "__a", "_", "a_ b_", "_a b", "a _b", "a_b_", "_a_", "\\_a", "a\\_"];
    const failures: string[] = [];
    for (const before of ["", ...values]) for (const inner of values) for (const after of ["", ...values]) {
      for (const format of [strong(inner), emphasis(inner, "*"), emphasis(inner, "_")]) {
        const nodes = [...(before ? [text(before)] : []), format, ...(after ? [text(after)] : [])];
        const markdown = serialize(...nodes);
        if (parsedShape(markdown) !== shape(nodes)) failures.push(`${shape(nodes)} => ${markdown}`);
      }
    }
    expect(failures).toEqual([]);
  });
});
