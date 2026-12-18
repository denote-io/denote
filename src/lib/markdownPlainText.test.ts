import type { PhrasingContent, Root } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmTableFromMarkdown, gfmTableToMarkdown } from "mdast-util-gfm-table";
import { defaultHandlers, toMarkdown } from "mdast-util-to-markdown";
import { gfmTable } from "micromark-extension-gfm-table";
import { describe, expect, it } from "vitest";
import { withPlainText } from "./markdownPlainText";

function serialize(...children: PhrasingContent[]): string {
  return serializeRoot({ type: "root", children: [{ type: "paragraph", children }] });
}

function serializeRoot(tree: Root): string {
  return toMarkdown(tree, {
    bullet: "-",
    rule: "*",
    extensions: [gfmTableToMarkdown()],
    handlers: {
      root: (node: Root, parent, state, info) =>
        withPlainText(node, state, () => defaultHandlers.root(node, parent, state, info)),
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
  const blocks = fromMarkdown(markdown, { extensions: [gfmTable()], mdastExtensions: [gfmTableFromMarkdown()] }).children;
  const [block] = blocks;
  if (blocks.length !== 1) return blocks.map((node) => node.type).join();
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
  }, 60_000);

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
  }, 60_000);
});

describe("literal dashes", () => {
  it.each(["--", "--flag", "-- a note", "--- a note", "a --", "--\nmore", "a\n--flag"])(
    "writes %j without backslashes",
    (value) => expect(serialize(text(value))).toBe(value),
  );

  it.each(["a\n--", "---", "-- -", "- a", "a | b\n-- | --", "a\n--\nb"])("keeps %j literal", (value) => {
    expect(parsedShape(serialize(text(value)))).toBe(value);
  });

  it("keeps dashes literal at the start of a list item", () => {
    const tree: Root = { type: "root", children: [{
      type: "list", children: [{ type: "listItem", children: [{ type: "paragraph", children: [text("--")] }] }],
    }] };
    const markdown = serializeRoot(tree);
    const [list] = fromMarkdown(markdown).children;
    expect(list?.type).toBe("list");
    expect(markdown).toContain("--");
  });

  it("never changes the meaning of short text, alone or beside formatting", () => {
    const values = [""];
    for (let start = 0, length = 0; length < 6; length += 1) {
      const end = values.length;
      for (; start < end; start += 1) {
        for (const character of "- \na|:") values.push(values[start] + character);
      }
    }
    const clean = values.filter((value) => value && !/^\s|\s$|\n\s|[ ]\n/.test(value));
    const failures = clean.filter((value) => parsedShape(serialize(text(value))) !== value);
    for (const value of clean.filter((value) => value.length < 5)) {
      const before = [text(value), strong("b")];
      const after = [strong("b"), text(value)];
      const split = [text(value), text("-")];
      for (const nodes of [before, after, split]) {
        if (parsedShape(serialize(...nodes)) !== shape(nodes)) failures.push(`${shape(nodes)} => ${serialize(...nodes)}`);
      }
    }
    expect(failures).toEqual([]);
  }, 60_000);
});
