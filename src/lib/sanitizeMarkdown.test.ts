import { describe, expect, it } from "vitest";
import { findRichMarkdownBlockers } from "./markdown";
import { sanitizeMarkdown } from "./sanitizeMarkdown";

describe("sanitizeMarkdown", () => {
  it.each([
    ["\\- first\n\\- second", "- first\n- second"],
    ["Run \\`npm test\\` now", "Run `npm test` now"],
    ["\\*\\*Bold\\*\\* and \\\\\\*\\\\\\*again\\\\\\*\\\\\\*", "**Bold** and **again**"],
    ["See \\#topic", "See #topic"],
    ["a \\< b", "a < b"],
    ["Some <big>large</big> text", "Some large text"],
    ["\\<u>escaped\\</u>", "<u>escaped</u>"],
    ["<span style=\"color: red\">red</span>, stray</u>", "red, stray"],
    ["<b class=\"x\">bold</b> <em class=\"x\">soft</em> <del class=\"x\">old</del> <code class=\"x\">x</code>", "**bold** *soft* ~~old~~ `x`"],
    ["a<b class=\"x\"> spaced </b>b", "a spaced b"],
    ["10<sup class=\"x\">6</sup> H<sub class=\"x\">2</sub>O", "10⁶ H₂O"],
    ["one<br clear=\"all\">two", "one\\\ntwo"],
    ["one<br clear=\"all\"/>\r\ntwo", "one\\\r\ntwo"],
    ["| a<br clear=\"all\">b | c |\n| --- | --- |", "| a b | c |\n| --- | --- |"],
    ["\\| a \\| b \\|\n\\| \\--- \\| :---: \\|\n\\| 1 \\| 2 \\|\n\nx \\| y", "| a | b |\n| --- | :---: |\n| 1 | 2 |\n\nx \\| y"],
    ["| a | b |\r\n| --- | --- |\r\n\\| 1 \\| 2 \\|\r\n| x \\| y | 3 |", "| a | b |\r\n| --- | --- |\r\n| 1 | 2 |\r\n| x \\| y | 3 |"],
    ["| a | b |\n| --- | --- |\n| 1 \\| 2 |", "| a | b |\n| --- | --- |\n| 1 | 2 |"],
    ["> a \\| b\n> --- \\| ---\n> 1 \\| 2", "> a | b\n> --- | ---\n> 1 | 2"],
    ["<h2 class=\"x\">Title</h2>", "## Title"],
    ["Go <a href=\"https://example.test/a\" class=\"x\">here</a>", "Go [here](https://example.test/a)"],
    ["x <img src=\"assets/a.png\" alt=\"A\" data-id=\"1\">", "x ![A](assets/a.png)"],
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
    expect(findRichMarkdownBlockers(result)).toEqual([]);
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
    "Some <u>underlined</u> H<sub>2</sub>O<br>and <kbd>Ctrl</kbd>",
    "<https://example.test/a> <me@example.test>",
    "<table><tr><td>cell</td></tr></table>",
    "Text[^1] <!-- keep -->\n\n[^1]: Note",
    "\\[ x^2 + y^2 \\]",
    "\\(\\alpha\\) and \\(a + b\\)",
  ])("leaves supported source alone: %j", (source) => {
    expect(sanitizeMarkdown(source)).toBe(source);
  });

  it.each([
    "<script>alert(1)</script>",
    "<video src=\"a.mp4\"></video>",
    "<a href=\"javascript:alert(1)\">x</a>",
  ])("does not drop content it cannot express: %j", (source) => {
    const result = sanitizeMarkdown(source);
    expect(result).toBe(source);
    expect(findRichMarkdownBlockers(result)).not.toEqual([]);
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
