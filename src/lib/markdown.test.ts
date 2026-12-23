import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { fromMarkdown } from "mdast-util-from-markdown";
import { restoreStandardMarkdownAngles } from "./mdxCompatibility";
import plainTitles from "./plainTitles.fixture.json";
import { maskReferenceDefinitions } from "./referenceMarkdown";
import { extractWebLinks } from "./links";
import { createMarkdownParser } from "./markdownParser";
import {
  calloutsToDirectives,
  captureThematicBreaks,
  captureMarkdownBoundaryWhitespace,
  directivesToCallouts,
  extractHeadings,
  extractTags,
  findMarkdownHeadingLine,
  findMarkdownTagMatch,
  findGeneratedTocs,
  findRichMarkdownBlockers,
  markdownEditorSource,
  protectRichTextComparisonOperators,
  recoverMarkdownLinkTarget,
  restoreRichTextLiteralPunctuation,
  restoreRichTextBoundarySpaces,
  restoreMarkdownBoundaryWhitespace,
  restoreThematicBreaks,
  resolveInternalLink,
  nextHeadingSlug,
  normalizeBareSpaceLinkDestinations,
  slugifyHeading,
} from "./markdown";

vi.mock("mdast-util-from-markdown", async (importOriginal) => {
  const actual = await importOriginal<typeof import("mdast-util-from-markdown")>();
  return { ...actual, fromMarkdown: vi.fn(actual.fromMarkdown) };
});

describe("markdown utilities", () => {
  it("does not parse a whole note to check markup that is absent", () => {
    const source = "# Synthetic heading\n\n**Ordinary prose** with Unicode 😄.\n\n".repeat(1000);
    vi.mocked(fromMarkdown).mockClear();
    expect(findRichMarkdownBlockers(source)).toEqual([]);
    expect(maskReferenceDefinitions(source)).toBe(source);
    expect(findGeneratedTocs(source)).toEqual([]);
    expect(captureThematicBreaks(source).delimiters).toEqual([]);
    expect(restoreStandardMarkdownAngles(source, source)).toBe(source);
    expect(fromMarkdown).not.toHaveBeenCalled();
  });

  it("checks ordinary links and references without parsing unrelated angle syntax", () => {
    const source =
      "# Synthetic heading\n\n[Guide](https://example.test)\n\n[Another guide][guide]\n\n[guide]: https://example.test/guide";
    vi.mocked(fromMarkdown).mockClear();

    expect(findRichMarkdownBlockers(source)).toEqual([]);

    expect(fromMarkdown).not.toHaveBeenCalled();
  });

  it("does not parse frontmatter as a candidate thematic break", () => {
    const source = "---\ntitle: Synthetic note\n---\n\n" + "Ordinary prose.\n\n".repeat(100);
    vi.mocked(fromMarkdown).mockClear();

    expect(captureThematicBreaks(source).delimiters).toEqual([]);
    expect(restoreThematicBreaks(source, { delimiters: [] })).toBe(source);
    expect(restoreThematicBreaks("New\n\n***\n\nRule", { delimiters: [] }))
      .toBe("New\n\n***\n\nRule");
    expect(fromMarkdown).not.toHaveBeenCalled();
  });

  it("does not parse comment delimiters as ordinary or incomplete angle text", () => {
    const source = "<!-- toc -->\n- [Heading](#heading)\n<!-- /toc -->\n\n" +
      "Ordinary prose.\n\n".repeat(100);
    vi.mocked(fromMarkdown).mockClear();

    expect(restoreStandardMarkdownAngles(source, source)).toBe(source);
    expect(fromMarkdown).not.toHaveBeenCalled();
  });

  it("validates a TOC and ordinary references with only one full-note tree", () => {
    const source = "<!-- toc -->\n- [Heading](#heading)\n<!-- /toc -->\n\n" +
      "# Heading\n\n" + "Read [the guide][guide].\n\n".repeat(100) +
      "[guide]: https://example.test/guide";
    vi.mocked(fromMarkdown).mockClear();

    expect(findRichMarkdownBlockers(source)).toEqual([]);

    const fullParses = vi.mocked(fromMarkdown).mock.calls.filter(
      ([value]) => value.length > source.length / 2,
    );
    expect(fullParses).toHaveLength(1);
    expect(fullParses[0][0]).toBe(source);
  });

  it("parses each source variant only once when validating disclosure sections", () => {
    const source =
      "# Synthetic heading\n\n<details>\n<summary>More</summary>\n\n[Guide](https://example.test)\n\n</details>";
    vi.mocked(fromMarkdown).mockClear();

    expect(findRichMarkdownBlockers(source)).toEqual([]);

    const parsedSources = vi.mocked(fromMarkdown).mock.calls.map(([value]) => value);
    expect(parsedSources.length).toBeGreaterThan(0);
    expect(parsedSources).toHaveLength(new Set(parsedSources).size);
  });

  it("shares analysis trees within an operation but never across edits", () => {
    const source = "# Synthetic heading\n\n[Guide](https://example.test)";
    vi.mocked(fromMarkdown).mockClear();
    const parse = createMarkdownParser();

    expect(extractHeadings(source, parse)).toHaveLength(1);
    expect(extractWebLinks(source, parse)).toEqual(["https://example.test"]);
    expect(fromMarkdown).toHaveBeenCalledTimes(1);

    expect(extractHeadings(source, createMarkdownParser())).toHaveLength(1);
    expect(fromMarkdown).toHaveBeenCalledTimes(2);
  });

  it("round-trips Denote warning callouts through editor directives", () => {
    const source = ">![warning]\n> Back up the vault.\n>\n> Then continue.";
    const directive = calloutsToDirectives(source);

    expect(directive).toBe(
      ":::warning{marker=\"![warning]\"}\nBack up the vault.\n\nThen continue.\n:::",
    );
    expect(directivesToCallouts(directive)).toBe(source);
  });

  it.each(["NOTE", "TIP", "IMPORTANT", "WARNING", "CAUTION"])("keeps how a GitHub %s alert is written", (type) => {
    const source = `> [!${type}]\n> Read this.`;
    const directive = calloutsToDirectives(source);
    expect(directive).toMatch(new RegExp(`^:::${type.toLowerCase()}\\{`));
    expect(directivesToCallouts(directive)).toBe(source);
  });

  it("writes a changed or new callout in the matching style", () => {
    expect(directivesToCallouts(calloutsToDirectives("> [!NOTE]\n> Text").replace(":::note", ":::important")))
      .toBe("> [!IMPORTANT]\n> Text");
    expect(directivesToCallouts(calloutsToDirectives(">![note]\n> Text").replace(":::note", ":::tip")))
      .toBe(">![tip]\n> Text");
    expect(directivesToCallouts(":::caution\nText\n:::")).toBe("> [!CAUTION]\n> Text");
    expect(directivesToCallouts(":::danger\nText\n:::")).toBe(">![danger]\n> Text");
  });

  it("prepares the exact source parsed by the rich editor", () => {
    expect(
      markdownEditorSource(
        ">![info]\n> Open [the next page](Optional plugins.md).",
      ),
    ).toBe(
      ":::info{marker=\"![info]\"}\nOpen [the next page](<Optional plugins.md>).\n:::",
    );
  });

  it("preserves standalone thematic-break syntax without treating frontmatter as a break", () => {
    expect(
      restoreThematicBreaks(
        "Before\n\n***\n\nAfter",
        captureThematicBreaks("Before\n\n---\n\nAfter"),
      ),
    ).toBe("Before\n\n---\n\nAfter");
    expect(captureThematicBreaks("---\ntitle: Note\n---\n\nBody")).toEqual({
      delimiters: [],
    });
  });

  it("extracts mixed-language tags without treating headings as tags", () => {
    expect(
      extractTags("# Heading\n#work 日本語 #研究 русский #заметка 😀 #ideas"),
    ).toEqual(["ideas", "work", "заметка", "研究"]);
  });

  it("finds renderable Unicode and path-style tags without matching headings", () => {
    expect(findMarkdownTagMatch("Open #project/日本語-next today")).toEqual({
      start: 5,
      end: 22,
    });
    const hindi = "Read #हिन्दी";
    const hindiMatch = findMarkdownTagMatch(hindi);
    expect(hindi.slice(hindiMatch?.start, hindiMatch?.end)).toBe("#हिन्दी");
    expect(findMarkdownTagMatch("# Heading")).toBeNull();
  });

  it("extracts formatted multilingual tags while ignoring code and escapes", () => {
    expect(
      new Set(
        extractTags(
          "**#guide** `#literal` \\#escaped #हिन्दी #cafe\u0301",
        ),
      ),
    ).toEqual(new Set(["guide", "हिन्दी", "café"]));
  });

  it("restores only safe literal punctuation emitted by Rich mode", () => {
    expect(restoreRichTextLiteralPunctuation("\\~ &")).toBe("~ &");
    expect(restoreRichTextLiteralPunctuation("AT&#x26;T")).toBe("AT&T");
    expect(restoreRichTextLiteralPunctuation("&#x26;copy;")).toBe(
      "&#x26;copy;",
    );
    expect(
      restoreRichTextLiteralPunctuation("\\~strike\\~ and \\~literal"),
    ).toBe("\\~strike\\~ and \\~literal");
    expect(restoreRichTextLiteralPunctuation("\\><\\=")).toBe("><=");
    expect(restoreRichTextLiteralPunctuation("\\> quote")).toBe("\\> quote");
    expect(protectRichTextComparisonOperators("><=\n> quote")).toBe(
      "\\><=\n> quote",
    );
  });

  it("restores single Rich boundary spaces without changing code or Markdown meaning", () => {
    expect(restoreRichTextBoundarySpaces("A &&#x20;")).toBe("A & ");
    expect(restoreRichTextBoundarySpaces("&#32;&")).toBe(" &");
    expect(restoreRichTextBoundarySpaces("A &&#x20;\n\nNext")).toBe("A & \n\nNext");
    expect(restoreRichTextBoundarySpaces("Synthetic.&#x20;")).toBe("Synthetic. ");
    expect(restoreRichTextBoundarySpaces("Synthetic. &#x20;")).toBe("Synthetic.  ");
    expect(restoreRichTextBoundarySpaces("Synthetic. &#x9;")).toBe("Synthetic. \t");
    for (const source of [
      "`&&#x20;`",
      "```\n&&#x20;\n```",
      String.raw`\&#x20;`,
      "&#x20;# Not a heading",
      "&#x20;> Not a quote",
      "&#x20;1. Not a list",
      "&#32;2) Not a list",
      "1.&#x20;",
      "*&#x20;",
      "#&#x20;",
      "Heading\n===&#x20;",
      "| --- |&#x20;",
      "&#x20;&#x20;&#x20;&#x20;Not code",
      "A&#x20;&#x20;\nNext",
      "**Bold&#x20;**",
      "[Link](https://example.test/&#x20;)",
    ]) {
      expect(restoreRichTextBoundarySpaces(source)).toBe(source);
    }
  });

  it("restores ordinary Rich spaces without parsing the document", () => {
    const parse = vi.fn(() => { throw new Error("Ordinary typing must not parse the document."); });
    expect(restoreRichTextBoundarySpaces("Synthetic everyday&#x20; \n\nA &&#x20;", parse))
      .toBe("Synthetic everyday  \n\nA & ");
    expect(parse).not.toHaveBeenCalled();
  });

  it("allows Markdown references and generated definition destinations in rich mode", () => {
    expect(
      findRichMarkdownBlockers(
        '[Guide][guide]\n\n[guide]: https://docs.example.test/guide "Guide"',
      ),
    ).toEqual([]);
    expect(
      findRichMarkdownBlockers(
        '[Repository][repo]\n\n[repo]: <copilot-ref kind="repo" target-id="https://example.test/org/repo" label="org/repo" />',
      ),
    ).toEqual([]);
  });

  it("ignores headings inside fenced code blocks", () => {
    expect(
      extractHeadings("# One\n```md\n# Not a heading\n```\n## Two"),
    ).toEqual([
      { depth: 1, text: "One", slug: "one" },
      { depth: 2, text: "Two", slug: "two" },
    ]);
  });

  it("omits marker-only headings until text is complete", () => {
    expect(extractHeadings("# Introduction\n\n## ")).toEqual([
      { depth: 1, text: "Introduction", slug: "introduction" },
    ]);
  });

  it("creates stable duplicate anchors and finds their source lines", () => {
    expect(extractHeadings("# Same\n\n## Same")).toEqual([
      { depth: 1, text: "Same", slug: "same" },
      { depth: 2, text: "Same", slug: "same-1" },
    ]);
    expect(findMarkdownHeadingLine("# Same\n\n## Same", "same-1")).toBe(3);
    expect(
      findMarkdownHeadingLine("> # Quoted\n\n# Normal", "normal"),
    ).toBe(3);
    expect(
      findMarkdownHeadingLine(":::note\nbody\n:::\n# Target", "target"),
    ).toBe(4);
    expect(
      extractHeadings("# Foo\n\n## Foo\n\n### Foo-1").map(
        (heading) => heading.slug,
      ),
    ).toEqual(["foo", "foo-1", "foo-1-1"]);
    expect(extractHeadings("# [Guide](guide.md)")[0]).toMatchObject({
      text: "Guide",
      slug: "guide",
    });
    expect(extractHeadings("> # Same\n\n# Same\n\nSetext\n---")).toEqual([
      { depth: 1, text: "Same", slug: "same" },
      { depth: 1, text: "Same", slug: "same-1" },
      { depth: 2, text: "Setext", slug: "setext" },
    ]);
  });

  it("allocates globally unique heading slugs", () => {
    const used = new Set<string>();
    expect(nextHeadingSlug("Foo", used)).toBe("foo");
    expect(nextHeadingSlug("Foo", used)).toBe("foo-1");
    expect(nextHeadingSlug("Foo-1", used)).toBe("foo-1-1");
  });

  it("resolves relative internal links and anchors", () => {
    expect(
      resolveInternalLink(
        "Start.md",
        "welcome.md#what-is-denote",
        ["Start.md", "Welcome.md"],
      ),
    ).toEqual({ path: "Welcome.md", anchor: "what-is-denote" });
    expect(
      resolveInternalLink("projects/plan.md", "../home#Overview", [
        "home.md",
        "projects/plan.md",
      ]),
    ).toEqual({ path: "home.md", anchor: "Overview" });
    expect(
      resolveInternalLink("docs/Guide.md", "../assets/orbit.svg", [
        "docs/Guide.md",
        "assets/orbit.svg",
      ]),
    ).toEqual({ path: "assets/orbit.svg", anchor: null });
    expect(
      resolveInternalLink("docs/Guide.md", "Optional plugins.md", [
        "docs/Guide.md",
        "docs/Optional plugins.md",
      ]),
    ).toEqual({ path: "docs/Optional plugins.md", anchor: null });
    expect(
      resolveInternalLink("docs/Guide.md", "../reference/a%23b.md", [
        "docs/Guide.md",
        "reference/a#b.md",
      ]),
    ).toEqual({ path: "reference/a#b.md", anchor: null });
    expect(
      resolveInternalLink("Guide.md", "foo.md", [
        "Guide.md",
        "Foo.md",
        "foo.md",
      ]),
    ).toEqual({ path: "foo.md", anchor: null });
    expect(
      resolveInternalLink("Guide.md", "FOO.md", [
        "Guide.md",
        "Foo.md",
        "foo.md",
      ]),
    ).toBeNull();
    expect(
      findMarkdownHeadingLine(
        "# Welcome\n\n## What is Denote",
        "what-is-denote",
      ),
    ).toBe(3);
  });

  it("does not transform callout examples inside fenced code", () => {
    const source = "```markdown\n>![warning]\n> example\n:::info\ntext\n:::\n```";
    expect(calloutsToDirectives(source)).toBe(source);
    expect(directivesToCallouts(source)).toBe(source);
  });

  it("does not transform indented code or close on directives inside fences", () => {
    const indented = "    >![warning]\n    > literal";
    expect(calloutsToDirectives(indented)).toBe(indented);

    const directive =
      ":::info\n```text\n:::\n```\nOutside the fence\n:::";
    expect(directivesToCallouts(directive)).toBe(
      ">![info]\n> ```text\n> :::\n> ```\n> Outside the fence",
    );
  });

  it("preserves callout indentation inside list containers", () => {
    const source = "- item\n\n  >![info]\n  > nested";
    expect(directivesToCallouts(calloutsToDirectives(source))).toBe(source);
  });

  it("recovers bare relative note targets normalized by the rich editor", () => {
    expect(
      recoverMarkdownLinkTarget(
        "Open [Plan](notes/plan.md).",
        "Plan",
        "https://notes/plan.md/",
      ),
    ).toBe("notes/plan.md");
    expect(
      recoverMarkdownLinkTarget(
        "[Next: Optional plugins](<Optional plugins.md>)",
        "Next: Optional plugins",
        "https://Optional plugins.md",
      ),
    ).toBe("Optional plugins.md");
    expect(
      recoverMarkdownLinkTarget(
        "[Next: Optional plugins](<Optional plugins.md>)",
        "Next: Optional plugins",
        "https://Optional%20plugins.md/",
      ),
    ).toBe("Optional plugins.md");
    expect(
      recoverMarkdownLinkTarget(
        "[Open](example.com/foo%2Fbar) [Open](https://example.com/foo/bar)",
        "Open",
        "https://example.com/foo/bar",
      ),
    ).toBe("https://example.com/foo/bar");
    expect(
      recoverMarkdownLinkTarget(
        "[Open](example.com/foo%2Fbar) [Open](example.com/foo/bar)",
        "Open",
        "https://example.com/foo/bar",
      ),
    ).toBe("example.com/foo/bar");
    expect(
      recoverMarkdownLinkTarget(
        "[Next](<Optional plugins.md>) [Next](<Optional plugins.md>)",
        "Next",
        "https://Optional plugins.md",
      ),
    ).toBe("Optional plugins.md");
    expect(
      recoverMarkdownLinkTarget(
        "[App](my-app://open/item)",
        "App",
        "about:blank",
      ),
    ).toBe("my-app://open/item");
    expect(
      recoverMarkdownLinkTarget(
        "[File](file:///tmp/note.md)",
        "File",
        "about:blank",
      ),
    ).toBe("file:///tmp/note.md");
    expect(
      recoverMarkdownLinkTarget(
        "[Open](file:///tmp/one.md) [Open](file:///tmp/two.md)",
        "Open",
        "about:blank",
      ),
    ).toBeNull();
  });

  it("normalizes legacy internal links with bare spaces outside code", () => {
    expect(
      normalizeBareSpaceLinkDestinations(
        "---\ntemplate: \"[Meta](Optional plugins.md)\"\n---\n[Next](Optional plugins.md)\n\\[Escaped](Optional plugins.md)\n\\\\[Actual](Optional plugins.md)\n`[Code](Optional plugins.md)`\n```md\n[Code](Optional plugins.md)\n```\n- item\n\n    [Nested](Optional plugins.md)\n[Title](path.md \"Title\")\n[Web](https://example.com/a b)",
      ),
    ).toBe(
      "---\ntemplate: \"[Meta](Optional plugins.md)\"\n---\n[Next](<Optional plugins.md>)\n\\[Escaped](Optional plugins.md)\n\\\\[Actual](<Optional plugins.md>)\n`[Code](Optional plugins.md)`\n```md\n[Code](Optional plugins.md)\n```\n- item\n\n    [Nested](<Optional plugins.md>)\n[Title](path.md \"Title\")\n[Web](https://example.com/a b)",
    );
  });

  it.each(plainTitles)("shows the heading %j as %j", (source, text) => {
    const note = `# ${source}\n\n[ref]: https://example.test\n\n[^1]: Text`;
    expect(extractHeadings(note).map((heading) => heading.text)).toEqual([text]);
  });

  it("normalizes generated emoji heading fragments", () => {
    expect(slugifyHeading("⚡ Mock overview")).toBe("mock-overview");
    expect(slugifyHeading("-mock-overview")).toBe("mock-overview");
  });

  it("finds generated tables of contents among the lists of a note", () => {
    const toc = "<!-- toc -->\n- [One](#one)\n  - [Two](#two)\n- [Three](#three)\n<!-- /toc -->";
    expect(findGeneratedTocs(`- ordinary\n\n${toc}\n- [One](#one)`)).toEqual([
      { links: ["#one", "#two", "#three"], itemCount: 2, listIndex: 1 },
    ]);
    for (const source of [
      "<!-- toc -->\n- plain text\n<!-- /toc -->",
      "<!-- toc -->\n- [One](#one)",
      "<!-- TOC -->\n- [One](#one)\n<!-- /TOC -->",
      "```md\n<!-- toc -->\n- [One](#one)\n<!-- /toc -->\n```",
    ]) {
      expect(findGeneratedTocs(source), source).toEqual([]);
    }
  });

  it("keeps every embedded guide page compatible with rich mode", () => {
    const root = join(process.cwd(), "docs/user-guide");

    for (const path of markdownFiles(root)) {
      if (/\.kanban\.(?:md|markdown)$/i.test(path)) {
        continue;
      }
      expect(findRichMarkdownBlockers(readFileSync(path, "utf8")), path).toEqual([]);
    }
  });

  it("restores Markdown boundary whitespace removed by the editor", () => {
    const boundary = captureMarkdownBoundaryWhitespace("\n# Title\r\n\r\n");
    expect(restoreMarkdownBoundaryWhitespace("# Changed", boundary)).toBe(
      "\n# Changed\r\n\r\n",
    );
  });

  function markdownFiles(directory: string): string[] {
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        return markdownFiles(path);
      }
      return entry.isFile() && entry.name.endsWith(".md") ? [path] : [];
    });
  }
});

describe("findRichMarkdownBlockers", () => {
  const HTML = "unsupported HTML";
  it.each([
    ["First\n\n$$\nx\n$$", "a math block", 3, false],
    ["First\n\n$$\nx\n\ny\n$$", "a math block", 3, true],
    ["First\n\n:::custom\nBody\n:::", "an unknown ::: block", 3, false],
    ["First\r\n\r\n<video src=\"a.mp4\"></video>", HTML, 3, false],
    ["First\n\nUse <input disabled> here", HTML, 3, false],
    ["<p style=\"color: red\">Text</p>", HTML, 1, false],
    ["<p><a href=\"javascript:alert(1)\">Text</a></p>", HTML, 1, false],
    ["<details onclick=\"run()\">\n<summary>More</summary>\n\nText\n\n</details>", HTML, 1, false],
    ["<details>\n<summary>Missing close</summary>\n\nText", HTML, 1, false],
    ["<custom-element data-x=\"1\">", HTML, 1, false],
    ["<!DOCTYPE html>", HTML, 1, false],
  ])("names the syntax and its line in %j", (source, reason, line, sourceOnly) => {
    expect(findRichMarkdownBlockers(source)[0]).toEqual({ reason, line, sourceOnly });
  });

  it("puts syntax that needs Source mode first", () => {
    expect(findRichMarkdownBlockers("<video></video>\n\n$$\nx\n\ny\n$$").map(({ line }) => line)[0]).toBe(3);
  });

  it.each([
    "`[^a-z]` and `\\(x\\)`\n\n```sh\ngrep '[^1]' \\#tag <input disabled>\n:::custom\n```",
    "Text[^1]\n\n[^1]: Footnote",
    "<!-- keep this comment --> and prefix <!-- toc --> suffix",
    "Use <kbd>Ctrl</kbd> here, <https://example.test> or <user@example.test>.",
    "![diagram][image]\n\n[image]: a.png",
    "A \\(x\\), \\<42 and \\#topic",
    "<details>\n<summary>Example</summary>\n\n```html\n</details>\n```\n\nHidden.\n\n</details>",
    "Mock threshold <42 units\n\nMarker <7\n\nUse <mock-key>\n\nMode <mode alpha/beta>",
    "[Getting started](<docs/Getting started.md>)\n\n[outer [inner]](<docs/My file.md>)",
    "It costs $5 and then $10 total.",
    "---\npattern: \"](\"\n---\n\nBody",
  ])("finds nothing in %j", (source) => {
    expect(findRichMarkdownBlockers(source)).toEqual([]);
  });

  it("opens internal links that carry a text fragment or a stray percent sign", () => {
    expect(resolveInternalLink("Start.md", "Guide.md#:~:text=some%20words", ["Guide.md"]))
      .toEqual({ path: "Guide.md", anchor: null });
    expect(resolveInternalLink("Start.md", "Guide.md#intro:~:text=words", ["Guide.md"]))
      .toEqual({ path: "Guide.md", anchor: "intro" });
    expect(resolveInternalLink("Start.md", "100%.md", ["100%.md"]))
      .toEqual({ path: "100%.md", anchor: null });
  });
});
