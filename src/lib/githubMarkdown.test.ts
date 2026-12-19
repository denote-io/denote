import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFootnoteFromMarkdown, gfmFootnoteToMarkdown } from "mdast-util-gfm-footnote";
import { toMarkdown } from "mdast-util-to-markdown";
import { gfmFootnote } from "micromark-extension-gfm-footnote";
import { appendFileSync } from "node:fs";
import { it } from "vitest";
import { githubFromMarkdown, githubToMarkdown } from "./githubMarkdown";
it("probe", () => {
  for (const s of [
    "Press <kbd>Ctrl</kbd> + <b>**x** <i>y</i></b><br>\nnext H<sub>2</sub>O <u>u</u> <mark>m</mark>",
    "<div align=\"center\">\n\n# Hi\n\n</div>",
    "<details>\n<summary>A <b>b</b></summary>\n\nText\n</details>\n<details open>\n  <summary>B</summary>\n\nMore\n\n</details>",
    "> <details>\n> <summary>A</summary>\n>\n> ![a *b*][img] text\n>\n> </details>\n\n[img]: a.png",
    "<div>\n\nnever closed",
    "a \\#tag \\<b> <https://x.test> <!-- c --> <button>no</button> <name>",
    "$$\na_1 \\\\\n$$",
    "text[^1]\n\n[^1]: note\n[^2]: b",
    "<picture>\n  <source media=\"(prefers-color-scheme: dark)\" srcset=\"d.png\">\n  <img src=\"l.png\">\n</picture>",
    "Text\n<!-- c -->\nmore",
  ]) {
    const tree = fromMarkdown(s, { extensions: [gfmFootnote()], mdastExtensions: [gfmFootnoteFromMarkdown(), githubFromMarkdown()] });
    appendFileSync("/private/tmp/claude-501/s/721426265071/scratchpad/probe.txt", s + "\n=>\n" + JSON.stringify(tree.children, (k, v) => k === "position" ? undefined : v) + "\n\n");
  }
});
