import { describe, expect, it } from "vitest";
import { findRichMarkdownBlocker } from "./markdown";
import { sanitizeMarkdown } from "./sanitizeMarkdown";

describe("sanitizeMarkdown", () => {
  it.each([
    ["\\- first\n\\- second", "- first\n- second"],
    ["Run \\`npm test\\` now", "Run `npm test` now"],
    ["\\*\\*Bold\\*\\* and \\\\\\*\\\\\\*again\\\\\\*\\\\\\*", "**Bold** and **again**"],
    ["See \\#topic", "See #topic"],
    ["a \\< b", "a < b"],
    ["Some <u>underlined</u> text", "Some underlined text"],
    ["\\<u>escaped\\</u>", "escaped"],
    ["<span style=\"color: red\">red</span>, stray</u>", "red, stray"],
    ["<b>bold</b> <em>soft</em> <del>old</del> <code>x</code>", "**bold** *soft* ~~old~~ `x`"],
    ["a<b> spaced </b>b", "a spaced b"],
    ["10<sup>6</sup> H<sub>2</sub>O", "10⁶ H₂O"],
    ["one<br>two", "one\\\ntwo"],
    ["one<br/>\r\ntwo", "one\\\r\ntwo"],
    ["| a<br>b | c |\n| --- | --- |", "| a b | c |\n| --- | --- |"],
    ["\\| a \\| b \\|\n\\| \\--- \\| :---: \\|\n\\| 1 \\| 2 \\|\n\nx \\| y", "| a | b |\n| --- | :---: |\n| 1 | 2 |\n\nx \\| y"],
    ["| a | b |\r\n| --- | --- |\r\n\\| 1 \\| 2 \\|\r\n| x \\| y | 3 |", "| a | b |\r\n| --- | --- |\r\n| 1 | 2 |\r\n| x \\| y | 3 |"],
    ["| a | b |\n| --- | --- |\n| 1 \\| 2 |", "| a | b |\n| --- | --- |\n| 1 | 2 |"],
    ["> a \\| b\n> --- \\| ---\n> 1 \\| 2", "> a | b\n> --- | ---\n> 1 | 2"],
    ["<h2 id=\"x\">Title</h2>", "## Title"],
    ["Go <a href=\"https://example.test/a\" target=\"_blank\">here</a>", "Go [here](https://example.test/a)"],
    ["x <img src=\"assets/a.png\" alt=\"A\" data-id=\"1\">", "x ![A](assets/a.png)"],
    ["<https://example.test/a> <me@example.test>", "[https://example.test/a](https://example.test/a) [me@example.test](mailto:me@example.test)"],
    ["\\[word]\\(https://example.test/a?b=c)", "[word](https://example.test/a?b=c)"],
    ["\\[word\\]\\(https://example.test/a\\)", "[word](https://example.test/a)"],
    ["\\!\\[Plan]\\(assets/a.png)", "![Plan](assets/a.png)"],
    ["\\[\n&#xA;\n**#\n\\[word]\\(https://example.test/a)", "[\n\n\n\n[word](https://example.test/a)"],
    ["One\n\n&#xA;\n\nTwo&#x20;", "One\n\n\n\n\nTwo "],
    ["first&#xA;second, 10&nbsp;km", "first\nsecond, 10 km"],
    ["first&#xA;second\r\nthird", "first\r\nsecond\r\nthird"],
    ["# A&#xA;B\n\n| a&#xA;b | c |\n| --- | --- |", "# A B\n\n| a b | c |\n| --- | --- |"],
    ["**&#x20;bold&#x20;** text and **&#xA;more**", " **bold**  text and \n**more**"],
    ["**&#xA;# Title**", "\n# **Title**"],
    ["**# Title**", "# **Title**"],
    ["**# Title\nbody**", "# Title\nbody"],
    ["\\*\\*# Title", "# Title"],
    ["**\n\nText left open**", "\n\nText left open"],
    ["\\[x\\] and \\(aside\\) and snake\\_case\\!", "[x] and (aside) and snake_case!"],
    ["\\# Title\n\n1\\. first\n\n\\~\\~old\\~\\~", "# Title\n\n1. first\n\n~~old~~"],
  ])("cleans %j", (source, expected) => {
    const result = sanitizeMarkdown(source);
    expect(result).toBe(expected);
    expect(findRichMarkdownBlocker(result)).toBeNull();
  });

  it.each([
    "---\ntitle: \\- <u>kept</u>\n---\n\nText",
    "```html\n<u>\\- kept</u>\n```\n\n`<u>\\-</u>`",
    "| `a \\| b` | c |\n| --- | --- |\n| one \\| two |  |",
    "```\n\\| a \\| b \\|\n\\| --- \\| --- \\|\n```",
    "C:\\\\-dir and \\_word\\_ and \\_\\_init\\_\\_",
    "[x](<a b.md>) and <placeholder> and 3 < 4",
    "\\[note]: this would become a link definition",
    "[a\\]b](https://example.test/a\\)b) and 2 ** 3 and **#topic** and **bold**",
    "\\[x](javascript:alert) and &lt;b&gt; and &#x3C;b&#x3E; and &amp;#xA;",
    "***\n\nText\n\n* * *",
    "<details>\n<summary>More</summary>\n\nBody\n\n</details>",
    "<p align=\"center\"><strong>Centred</strong></p>",
  ])("leaves supported source alone: %j", (source) => {
    expect(sanitizeMarkdown(source)).toBe(source);
  });

  it.each([
    "<script>alert(1)</script>",
    "<table><tr><td>cell</td></tr></table>",
    "<a href=\"javascript:alert(1)\">x</a>",
    "Text[^1]",
    "<!-- keep -->",
    "\\[ x^2 + y^2 \\]",
    "\\(\\alpha\\) and \\(a + b\\)",
  ])("does not drop content it cannot express: %j", (source) => {
    const result = sanitizeMarkdown(source);
    expect(result).toBe(source);
    expect(findRichMarkdownBlocker(result)).not.toBeNull();
  });

  it("keeps an escaped footnote marker from becoming a footnote", () => {
    expect(sanitizeMarkdown("\\[^1] \\<b>")).toBe("\\[^1] ");
  });

  it("changes nothing on a second pass", () => {
    const once = sanitizeMarkdown(
      "\\[\n&#xA;\n**&#xA;# Title\n\\[word]\\(https://example.test)\n\n**&#x20;a** \\<u>b\\</u>",
    );
    expect(sanitizeMarkdown(once)).toBe(once);
  });
});
