import { fromMarkdown } from "mdast-util-from-markdown";
import { describe, expect, it } from "vitest";
import { openingPart } from "./openingPart";

const note = (body: string) => `# Synthetic\n\n${body}${"Invented paragraph with [a link][guide].\n\n".repeat(2000)}[guide]: https://example.invalid/guide\n`;
const part = (source: string) => openingPart(source, fromMarkdown(source));

describe("openingPart", () => {
  it("takes whole blocks from the start, with the link definitions of the rest", () => {
    const source = note("");
    const opening = part(source)!;
    expect(opening.end).toBeLessThan(source.length / 5);
    expect(opening.source).toBe(`${source.slice(0, opening.end)}\n\n[guide]: https://example.invalid/guide`);
    expect(source.slice(opening.end)).toMatch(/^\n\nInvented/);
  });

  it.each([
    ["a short note", "# Synthetic\n\nShort."],
    ["leading space", `\n${note("")}`],
    ["an open callout", note(":::note\nInvented\n\n:::\n\n")],
    ["HTML", note("<div>\n\nInvented\n\n</div>\n\n")],
    ["one block that fills half of the note", `${"word ".repeat(20_000)}\n\nEnd.`],
  ])("waits for the whole note with %s", (_name, source) => {
    expect(part(source)).toBeNull();
  });
});
