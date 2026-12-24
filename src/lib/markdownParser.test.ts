import { fromMarkdown } from "mdast-util-from-markdown";
import { describe, expect, it, vi } from "vitest";
import { createMarkdownParser, MarkdownParseHistory, reparseBlocks } from "./markdownParser";

vi.mock("mdast-util-from-markdown", async (importOriginal) => {
  const actual = await importOriginal<typeof import("mdast-util-from-markdown")>();
  return { ...actual, fromMarkdown: vi.fn(actual.fromMarkdown) };
});

const blocks = [
  "# Synthetic heading",
  "Synthetic prose with **strong**, `code`, and [a reference][guide].",
  "- first item\n- second item\n\n  nested paragraph",
  "1. one\n2. two",
  "> quoted\n> text",
  "```js\nconst a = 1;\n\nconst b = 2;\n```",
  "    indented code\n\n    more code",
  "<div>\nhtml block\n</div>",
  "<!-- comment\n\nstill comment -->",
  "Setext title\n===",
  "***",
  "\tTabbed code",
  "   Slightly indented paragraph",
];

function random(seed: number) {
  let value = seed;
  return (limit: number) => {
    value = (value * 1103515245 + 12345) % 2147483648;
    return Math.floor((value / 2147483648) * limit);
  };
}

function largeNote(pick: (limit: number) => number, lineEnding = "\n"): string {
  const parts = Array.from({ length: 700 }, () => blocks[pick(blocks.length)]);
  parts.splice(350, 0, "[guide]: https://example.test/guide");
  return parts.join("\n\n").replace(/\n/g, lineEnding);
}

describe("MarkdownParseHistory", () => {
  it.each([["\n", 7], ["\r\n", 11], ["\r", 13]])(
    "matches a complete parse after random edits (%j)",
    (lineEnding, seed) => {
      const pick = random(seed);
      const history = new MarkdownParseHistory();
      let source = largeNote(pick, lineEnding);
      const inserts = [
        "x", " ", lineEnding, `${lineEnding}${lineEnding}`, "```", "- ", "> ", "    ", "\t",
        "<!--", "-->", "===", `${lineEnding}---${lineEnding}`, "[new]: https://example.test",
        "[new]", "#", "<div>", "\\",
      ];
      history.parse(source);
      for (let step = 0; step < 150; step += 1) {
        const at = pick(source.length + 1);
        const removed = pick(3) === 0 ? pick(40) : 0;
        source = source.slice(0, at) + inserts[pick(inserts.length)] + source.slice(at + removed);
        expect(history.parse(source), `step ${step}`).toEqual(fromMarkdown(source));
      }
    },
    180_000,
  );

  it("parses only the blocks around an ordinary edit", () => {
    const history = new MarkdownParseHistory();
    const source = "Synthetic paragraph.\n\n".repeat(5000);
    history.parse(source);
    vi.mocked(fromMarkdown).mockClear();
    const edited = `${source.slice(0, 50_000)}x${source.slice(50_000)}`;
    history.parse(edited);
    expect(vi.mocked(fromMarkdown)).toHaveBeenCalledTimes(1);
    expect(String(vi.mocked(fromMarkdown).mock.calls[0][0]).length).toBeLessThan(200);
  });

  it.each([["\n", 17], ["\r\n", 19]])("matches a complete parse after changes far apart (%j)", (lineEnding, seed) => {
    const pick = random(seed);
    const lines = ["x", "- [new](#new)", "", "> quoted", "```", "<!-- toc -->", "# Other"];
    for (let step = 0; step < 40; step += 1) {
      const history = new MarkdownParseHistory();
      const source = largeNote(pick, lineEnding);
      history.parse(source);
      const edited = source.split(lineEnding);
      for (const at of [pick(40), edited.length - 1 - pick(40), pick(edited.length)]) {
        edited.splice(at, pick(3), ...Array.from({ length: pick(3) }, () => lines[pick(lines.length)]));
      }
      const next = edited.join(lineEnding);
      expect(history.parse(next), `step ${step}`).toEqual(fromMarkdown(next));
    }
  }, 180_000);

  it("parses only the blocks around two edits far apart", () => {
    const history = new MarkdownParseHistory();
    const body = Array.from({ length: 3000 }, (_, index) => `Synthetic paragraph ${index}.`).join("\n\n");
    history.parse(`# Note\n\n<!-- toc -->\n- [Part](#part)\n<!-- /toc -->\n\n${body}`);
    vi.mocked(fromMarkdown).mockClear();
    history.parse(`# Note\n\n- [Part](#part)\n\n${body}x`);
    const lengths = vi.mocked(fromMarkdown).mock.calls.map(([value]) => String(value).length);
    expect(Math.max(...lengths)).toBeLessThan(400);
  });

  it("keeps the note's tree while parsing a short fragment, then releases it", () => {
    const history = new MarkdownParseHistory();
    const source = "Synthetic paragraph.\n\n".repeat(5000);
    const root = history.parse(source);
    history.parse("- [Fragment](#fragment)");
    expect(history.parse(source)).toBe(root);
    history.noteChanged("Short note");
    expect(history.parse(source)).not.toBe(root);
  });

  it("shares trees only inside one operation without a history", () => {
    const parse = createMarkdownParser();
    expect(parse("# Note")).toBe(parse("# Note"));
    expect(createMarkdownParser()("# Note")).not.toBe(parse("# Note"));
  });
});

describe("reparseBlocks", () => {
  const parse = (source: string) => fromMarkdown(source);
  const note = "# Heading\n\nOne [link][guide].\n\nTwo.\n\nThree.\n\n" +
    "Four.\n\n[guide]: https://example.test/guide\n";
  const reparse = (next: string) => reparseBlocks(note, parse(note), next, parse);

  it.each([
    ["the first block", note.replace("# Heading", "# Other")],
    ["a block in the middle", note.replace("Two.", "Two.\n\nMore.")],
    ["the last paragraph", note.replace("Four.", "4")],
  ])("gives the tree of a complete parse after changing %s", (_name, next) => {
    expect(reparse(next)?.root).toEqual(parse(next));
  });

  it("says which blocks changed", () => {
    const change = reparse(note.replace("Three.", "Three.\n\nMore."))!;
    expect(change.from).toBeGreaterThan(0);
    expect(change.added).toBe(change.removed + 1);
    expect(change.root.children).toHaveLength(parse(note).children.length + 1);
  });

  it("leaves a changed definition to a complete parse", () => {
    expect(reparse(note.replace("[guide]: ", "[other]: "))).toBeNull();
  });
});
