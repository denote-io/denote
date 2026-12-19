import type { Nodes } from "mdast";
import { describe, expect, it } from "vitest";
import { visitMarkdown } from "./mdxCompatibility";
import { parseMarkdown, parseMathMarkdown } from "./markdownParser";
import { mathTex, typedMath, withMathTex } from "./mathMarkdown";

type Found = Extract<Nodes, { type: "denoteMath" }>;
function formulas(source: string): Found[] {
  const found: Found[] = [];
  visitMarkdown(parseMathMarkdown(source), (node) => { if (node.type === "denoteMath") found.push(node); });
  return found;
}
const values = (source: string) => formulas(source).map(({ value }) => value);

describe("math in Markdown", () => {
  // Checked with GitHub's Markdown API on 2026-12-19.
  it.each([
    ["a $x$ b", ["$x$"]],
    ["($x$)", ["$x$"]],
    ["$x$, $y$.", ["$x$", "$y$"]],
    ["$x$-y", ["$x$"]],
    ["$x $", ["$x $"]],
    ["$2$", ["$2$"]],
    ["**$x$** and **a**$y$", ["$x$", "$y$"]],
    ["# $x$", ["$x$"]],
    ["$a_1$ and $b_1$", ["$a_1$", "$b_1$"]],
    ["a $`x_1`$5", ["$`x_1`$"]],
    ["$`a$b`$", ["$`a$b`$"]],
    ["$``x``$", ["$``x``$"]],
    ["-$`x`$", ["$`x`$"]],
    ["a $$x$$ b", ["$$x$$"]],
    ["$$a$b$$", ["$$a$b$$"]],
    ["$$\na \\\\\n= b\n$$", ["$$\na \\\\\n= b\n$$"]],
    ["$x$$y$", ["$x$"]],
  ])("reads %j", (source, expected) => expect(values(source)).toEqual(expected));

  it.each([
    "costs $5 and $10 today", "$x$5", "5$x$", "a$x$b", "$ x$", "-$x$", "\"$x$\"", "x=$y$", "é$x$é", "$x$_a", "$a\nb$",
    "`$x$`", "$a `b` c$", "a$`x`$b", "a$$x$$b", "$$x$$5", "$$$$", "$$ $$", "$$x$", "$$\na\n\nb\n$$", "US$5 and US$6",
    "\\$x\\$", "    $x$", "```\n$x$\n```",
  ])("leaves %j as text", (source) => expect(values(source)).toEqual([]));

  it("finds formulas that stand on their own", () => {
    expect(formulas("$$x$$")[0].display).toBe(true);
    expect(formulas("> $$\n> x\n> $$")).toMatchObject([{ display: true, value: "$$\nx\n$$" }]);
    expect(formulas("- $$\n  x\n  $$")).toMatchObject([{ display: true }]);
    expect(formulas("a $$x$$")[0].display).toBe(false);
    expect(formulas("$x$")[0].display).toBe(false);
  });

  it("keeps the characters of Markdown in a formula", () => {
    expect(values("$a*b$ c*d$ and $\\{x\\}$ and $a < b$")).toEqual(["$a*b$", "$\\{x\\}$", "$a < b$"]);
  });

  it("reads no formulas without a renderer", () => {
    const types: string[] = [];
    visitMarkdown(parseMarkdown("$x$ and $$y$$"), (node) => types.push(node.type));
    expect(types).toEqual(["root", "paragraph", "text"]);
  });
});

describe("editing a formula", () => {
  it.each([
    ["$x$", "x"], ["$`x`$", "x"], ["$$\nx\n$$", "x"], ["$$ x $$", "x"], ["$``a`b``$", "a`b"],
  ])("finds the TeX of %j", (value, tex) => expect(mathTex(value)).toBe(tex));

  it.each([
    ["$x$", "y^2", "$y^2$"],
    ["$x$", " a\nb ", "$a b$"],
    ["$x$", "\\text{$a$}", "$`\\text{$a$}`$"],
    ["$x$", "a\\$", "$a\\$$"],
    ["$`x`$", "y", "$`y`$"],
    ["$`x`$", "a`b", "$``a`b``$"],
    ["$$x$$", "y", "$$y$$"],
    ["$$\nx\n$$", "a\n\n- b\n= c", "$$\na\n{}- b\n= c\n$$"],
    ["$$\nx\n$$", "a\n1. b\n> c\n===", "$$\na\n{}1. b\n{}> c\n{}===\n$$"],
  ])("puts other TeX in %j", (value, tex, expected) => {
    const next = withMathTex(value, tex);
    expect(next).toBe(expected);
    expect(values(next)).toEqual([next]);
  });
});

describe("typed formulas", () => {
  it.each([
    ["so $x$", "$x$"], ["$x^2$ ", "$x^2$"], ["($a$)", "$a$"], ["$$x$$", "$$x$$"], ["$2x$.", "$2x$"], ["$2^n$", "$2^n$"],
  ])("finds one in %j", (text, value) => expect(typedMath(text, false)?.value).toBe(value));

  it.each(["$5 and $", "$100-$", "$100-$2", "$2x$", "a$x$", "$ x$", "$x", "$$x$"])(
    "waits in %j", (text) => expect(typedMath(text, false)).toBeNull());

  it("reads a number at the end of a finished line", () => expect(typedMath("$2x$", true)?.value).toBe("$2x$"));
});
