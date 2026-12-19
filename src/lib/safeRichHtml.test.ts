import { describe, expect, it } from "vitest";
import {
  isSafeRichHtmlImageSrc,
  isSafeRichHtmlLinkHref,
  parseSafeRichHtml,
  namedAnchorRange,
} from "./safeRichHtml";

const TAGS = (
  "a b blockquote code del details div dl em h1 i ins kbd mark ol p picture q s samp strong sub sup table u ul var"
).split(" ");

describe("safe rich HTML", () => {
  it("reads elements with their exact source", () => {
    const open = '<img src="https://images.example.test/a.png" alt="A &amp; B" width="50%">';
    expect(parseSafeRichHtml(`<P align="center">${open}</P>`)).toEqual([{
      type: "element", tag: "p", attributes: { align: "center" }, open: '<P align="center">', close: "</P>",
      children: [{
        type: "element", tag: "img", open, close: "", children: [],
        attributes: { src: "https://images.example.test/a.png", alt: "A & B", width: "50%" },
      }],
    }]);
  });

  it.each([
    '<a name="part"></a>',
    '<a href="guides/start.md" id="part" target="_blank" rel="nofollow">Open <b>the guide</b></a>',
    "<u>a</u><ins>b</ins><kbd>c</kbd><sup>d</sup><sub>e</sub><br><br/><mark>f</mark><s>g</s><del>h</del>",
    "<strong>a</strong><i>b</i><em>c</em><code>d</code><q>e</q><samp>f</samp><var>g</var>",
    '<div align="right"><h2 align="left" id="x">Title</h2><hr><blockquote>Words</blockquote></div>',
    '<table border="1"><thead><tr><th scope="col" colspan="2">A</th></tr></thead><tbody><tr><td rowspan="2" valign="top">1</td></tr></tbody></table>',
    '<picture><source media="(prefers-color-scheme: dark)" srcset="dark.png 1x, dark-2.png 2x"><img src="light.png" width="64" height="64px"></picture>',
    "<dl><dt>Term</dt><dd>Meaning</dd></dl><ol start=\"3\"><li>One</li></ol><ul><li>Two</li></ul>",
    "<details open><summary><h3>More</h3></summary>Text</details>",
    "<p><!-- hidden --><strong>Text</strong></p>",
  ])("shows %s", (raw) => {
    expect(parseSafeRichHtml(raw)).not.toBeNull();
  });

  it("accepts Denote-safe links and only relative or HTTP(S) images", () => {
    for (const href of [
      "notes/next.md#part",
      "#part",
      "https://example.test",
      "mailto:hello@example.test",
      "tel:+12025550123",
      "sample-app://open/item",
      "file:///Users/example/note.md",
    ]) {
      expect(isSafeRichHtmlLinkHref(href), href).toBe(true);
    }
    for (const href of [
      "javascript:alert(1)",
      "data:text/html,unsafe",
      "vbscript:unsafe",
      "blob:https://example.test/id",
      "about:blank",
      "file://server/share/note.md",
      " javascript:alert(1)",
    ]) {
      expect(isSafeRichHtmlLinkHref(href), href).toBe(false);
    }
    expect(isSafeRichHtmlImageSrc("../assets/mark.svg")).toBe(true);
    expect(isSafeRichHtmlImageSrc("https://images.example.test/mark.svg")).toBe(
      true,
    );
    for (const src of [
      "data:image/svg+xml;base64,PHN2Zy8+",
      "javascript:alert(1)",
      "file:///Users/example/mark.svg",
      "sample-app://mark",
      "//images.example.test/mark.svg",
      "/absolute/mark.svg",
    ]) {
      expect(isSafeRichHtmlImageSrc(src), src).toBe(false);
    }
  });

  it("rejects unsafe attributes, tags, expressions, and nesting", () => {
    for (const raw of [
      '<p style="text-align:center">Text</p>',
      '<p class="hero">Text</p>',
      '<p onclick="run()">Text</p>',
      '<p><img src="assets/mark.svg" alt="Mark" srcset="other.svg 2x" /></p>',
      '<p><a {...props}>Open</a></p>',
      "<p><h2>Nested block</h2></p>",
      "<p><a href=\"next.md\"><a href=\"other.md\">Nested</a></a></p>",
      "<p><strong>Broken</p></strong>",
      '<p><img src="assets/mark.svg" alt="Mark" width="0" /></p>',
      '<p><img src="assets/mark.svg" alt="Mark" height="5000" /></p>',
      '<p><img src="data:image/png;base64,AA==" alt="Mark" /></p>',
      "<p>Missing close",
      "<script>alert(1)</script>",
      "<style>p { color: red }</style>",
      '<iframe src="https://example.test"></iframe>',
      '<form action="https://example.test"><input name="q"></form>',
      '<svg onload="run()"></svg>',
      '<object data="a.swf"></object>',
      '<video src="a.mp4"></video>',
      '<a href="javascript:alert(1)" name="x">Open</a>',
      '<a href="java&#115;cript:alert(1)">Open</a>',
      '<picture><source srcset="https://example.test/a.png, javascript:alert(1)"><img src="a.png"></picture>',
      '<picture><img src="a.png" onerror="run()"></picture>',
      '<table background="https://example.test/a.png"><tr><td>1</td></tr></table>',
      '<table><tr><td colspan="99999">1</td></tr></table>',
      "<table>text<tr><td>1</td></tr></table>",
      '<a href="a.md" href="b.md">Twice</a>',
      ...TAGS.flatMap((tag) => [
        `<${tag} onclick="run()">x</${tag}>`,
        `<${tag} style="color: red">x</${tag}>`,
        `<${tag} class="app-shell">x</${tag}>`,
      ]),
    ]) {
      expect(parseSafeRichHtml(raw), raw).toBeNull();
    }
  });

  it("finds the element that an anchor link goes to", () => {
    const source = 'Text\n\n<a name="part"></a>\n<h2 id="other">Other</h2>';
    expect(namedAnchorRange(source, "part")).toEqual({ from: 6, to: 21 });
    expect(namedAnchorRange(source, "other")?.from).toBe(26);
    expect(namedAnchorRange(source, "missing")).toBeNull();
  });
});
