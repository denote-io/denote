import { describe, expect, it, vi } from "vitest";
import { findMatches, pathMatcher, previewReplacements, type ReplaceRequest } from "./replace";

const baseRequest: ReplaceRequest = {
  find: "note",
  replacement: "document",
  matchCase: false,
  wholeWord: false,
  regex: false,
  preserveCase: false,
  scope: "vault",
  pathPattern: "",
};

function replaced(content: string, request: Partial<ReplaceRequest>, only?: number) {
  const [preview] = previewReplacements(
    [{ path: "one.md", content, encoding: "utf8", lineEnding: "lf" }],
    { ...baseRequest, ...request },
    only,
  );
  return preview?.replacedContent;
}

describe("replace previews", () => {
  it("previews all literal replacements without mutating source content", () => {
    const source = {
      path: "one.md",
      content: "Note one. Another note.",
      contentHash: "hash",
      encoding: "utf8" as const,
      lineEnding: "lf" as const,
    };

    const [preview] = previewReplacements([source], baseRequest);

    expect(preview.occurrences).toBe(2);
    expect(preview.replacedContent).toBe("document one. Another document.");
    expect(source.content).toBe("Note one. Another note.");
    expect(preview.contentHash).toBe("hash");
  });

  it("supports Unicode whole-word matching", () => {
    const previews = previewReplacements(
      [
        {
          path: "unicode.md",
          content: "кот котик 日本 日本語",
          encoding: "utf8",
          lineEnding: "lf",
        },
      ],
      {
        ...baseRequest,
        find: "日本",
        replacement: "Japan",
        matchCase: true,
        wholeWord: true,
      },
    );

    expect(previews[0].occurrences).toBe(1);
    expect(previews[0].replacedContent).toBe("кот котик Japan 日本語");
  });

  it("returns only files containing matches", () => {
    const previews = previewReplacements(
      [
        {
          path: "one.md",
          content: "a note",
          encoding: "utf8",
          lineEnding: "lf",
        },
        {
          path: "two.md",
          content: "nothing here",
          encoding: "utf8",
          lineEnding: "lf",
        },
      ],
      baseRequest,
    );

    expect(previews.map((preview) => preview.path)).toEqual(["one.md"]);
  });

  it("does not replace inside Unicode grapheme clusters", () => {
    const previews = previewReplacements(
      [
        {
          path: "hindi.md",
          content: "कि क",
          encoding: "utf8",
          lineEnding: "lf",
        },
      ],
      {
        ...baseRequest,
        find: "क",
        replacement: "X",
        matchCase: true,
        wholeWord: true,
      },
    );

    expect(previews[0].replacedContent).toBe("कि X");
  });

  it("splits text into characters only where a whole word may match", () => {
    const segment = vi.spyOn(Intl.Segmenter.prototype, "segment");
    try {
      const search = (content: string) => findMatches(content, { ...baseRequest, wholeWord: true });
      expect(search("Nothing to see here. ".repeat(50))).toEqual([]);
      expect(segment).not.toHaveBeenCalled();
      expect(search(`${"a note, ".repeat(50)}note\u200d`)).toHaveLength(50);
      expect(segment).toHaveBeenCalledOnce();
    } finally {
      segment.mockRestore();
    }
  });

  it("shows the text around a match deep inside a long file", () => {
    const [preview] = previewReplacements(
      [{ path: "one.md", content: `${"a  b\n".repeat(2_000)}note${" c".repeat(2_000)}`, encoding: "utf8", lineEnding: "lf" }],
      baseRequest,
    );
    expect(preview.beforeSnippet).toMatch(/^… ?(?:b )?(?:a b )+note(?: c)+ ?…$/);
    expect(preview.afterSnippet).toContain("a b document c c");
    expect(preview.beforeSnippet.length).toBeLessThan(140);
  });

  it("does not split emoji sequences in whole-word mode", () => {
    expect(
      previewReplacements(
        [
          {
            path: "emoji.md",
            content: "👨‍👩‍👧‍👦 👨 👍🏽 👍",
            encoding: "utf8",
            lineEnding: "lf",
          },
        ],
        {
          ...baseRequest,
          find: "👨",
          replacement: "X",
          matchCase: true,
          wholeWord: true,
        },
      )[0].replacedContent,
    ).toBe("👨‍👩‍👧‍👦 X 👍🏽 👍");

    expect(
      previewReplacements(
        [
          {
            path: "emoji.md",
            content: "👍🏽 👍",
            encoding: "utf8",
            lineEnding: "lf",
          },
        ],
        {
          ...baseRequest,
          find: "👍",
          replacement: "Y",
          matchCase: true,
          wholeWord: true,
        },
      )[0].replacedContent,
    ).toBe("👍🏽 Y");
  });

  it("rejects pathological replacement counts before building a preview", () => {
    expect(() =>
      previewReplacements(
        [
          {
            path: "dense.txt",
            content: "a".repeat(100_001),
            encoding: "utf8",
            lineEnding: "lf",
          },
        ],
        {
          ...baseRequest,
          find: "a",
          replacement: "b",
          matchCase: true,
        },
      ),
    ).toThrow("100,000");
  });

  it("rejects oversized replacement output before joining it", () => {
    expect(() =>
      previewReplacements(
        [
          {
            path: "expansion.txt",
            content: "a".repeat(60_000),
            encoding: "utf8",
            lineEnding: "lf",
          },
        ],
        {
          ...baseRequest,
          find: "a",
          replacement: "b".repeat(2_000),
          matchCase: true,
        },
      ),
    ).toThrow("64 MB");
  });

  it("replaces only the match that starts at the given offset", () => {
    expect(replaced("note note note", {}, 5)).toBe("note document note");
    expect(replaced("note note note", {}, 6)).toBeUndefined();
  });

  it("expands groups only for regular expressions", () => {
    const groups = { find: "(\\w+)@(?<host>\\w+)", replacement: "$<host>:$1 $$ $& $3\\n" };
    expect(replaced("ann@mail", { ...groups, regex: true })).toBe("mail:ann $ ann@mail $3\n");
    expect(replaced("a.b axb", { find: "a.b", replacement: "$&" })).toBe("$& axb");
  });

  it("anchors regular expressions to lines and accepts empty matches", () => {
    expect(replaced("one\ntwo", { find: "^", replacement: "- ", regex: true })).toBe("- one\n- two");
    expect(replaced("a😀b", { find: "x*", replacement: "-", regex: true })).toBe("-a-😀-b-");
  });

  it.each([
    ["NOTE", "DOCUMENT"],
    ["Note", "Document"],
    ["note", "document"],
    ["noTe", "documenT"],
  ])("keeps the letter case of %s", (found, expected) => {
    expect(replaced(found, { replacement: found === "noTe" ? "documenT" : "Document", preserveCase: true }))
      .toBe(expected);
  });

  it("finds every match with the rules that replace uses", () => {
    expect(findMatches("Note notes note", { ...baseRequest, wholeWord: true })).toEqual([
      { from: 0, to: 4 },
      { from: 11, to: 15 },
    ]);
    expect(findMatches("note", { ...baseRequest, find: "" })).toEqual([]);
    expect(() => findMatches("note", { ...baseRequest, find: "(", regex: true }))
      .toThrow(/^Invalid regular expression: .+\.$/);
  });

  it("matches files by a regular expression on their path", () => {
    const matches = pathMatcher("^docs/.*\\.md$");
    expect(["docs/Plan.MD", "docs/a/b.md", "notes/docs/x.md", "docs/x.txt"].filter(matches))
      .toEqual(["docs/Plan.MD", "docs/a/b.md"]);
    expect(() => pathMatcher("[")).toThrow("Invalid regular expression");
    expect(() => pathMatcher(" ")).toThrow("Enter a pattern");
  });
});
