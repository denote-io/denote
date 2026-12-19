import type { Nodes } from "mdast";
import type { Extension as FromMarkdownExtension } from "mdast-util-from-markdown";
import type { Handle } from "mdast-util-to-markdown";
import type { Code, Extension, State, Tokenizer } from "micromark-util-types";

/** A formula, with its dollar signs. */
interface RichMath {
  type: "denoteMath";
  value: string;
  /** Whether the formula stands on its own instead of in a line of text. */
  display: boolean;
}

declare module "mdast" {
  interface RootContentMap {
    denoteMath: RichMath & { data?: Data; position?: Root["position"] };
  }
  interface PhrasingContentMap {
    denoteMath: RichMath & { data?: Data; position?: Root["position"] };
  }
}

declare module "micromark-util-types" {
  interface TokenTypeMap {
    denoteMath: "denoteMath";
    denoteMathData: "denoteMathData";
  }
}

const DOLLAR = 36;
const BACKTICK = 96;
const BACKSLASH = 92;
const isLineEnding = (code: Code) => code !== null && code < -2;
const isSpace = (code: Code) => code === null || code < 0 || code === 32;
const matches = (code: Code, pattern: RegExp) => code !== null && code >= 0 && pattern.test(String.fromCharCode(code));
/** The characters that end Markdown or HTML formatting, and an opening parenthesis. */
const canFollow = (code: Code) => isSpace(code) || matches(code, /[(*_~>`]/);
const isWord = (code: Code) => matches(code, /[\p{L}\p{N}_]/u);

/**
 * Reads `$x$`, `` $`x`$ `` and `$$x$$` where GitHub does. Prices, such as `$5 and
 * $10`, stay text because of the characters around the dollar signs.
 */
const tokenizeMath: Tokenizer = function (effects, ok, nok) {
  const { previous } = this;
  let ticks = 0;
  let count = 0;
  let empty = true;

  const start: State = (code) => {
    effects.enter("denoteMath");
    effects.enter("denoteMathData");
    effects.consume(code);
    return opened;
  };
  const opened: State = (code) => {
    if (code === BACKTICK && !matches(previous, /\p{L}/u)) return openingTicks(code);
    if (!canFollow(previous)) return nok(code);
    if (code === DOLLAR) {
      effects.consume(code);
      return display;
    }
    return isSpace(code) ? nok(code) : inline(code);
  };

  const inline: State = (code) => {
    if (code === null || isLineEnding(code)) return nok(code);
    if (code === DOLLAR) {
      effects.consume(code);
      return (next) => isWord(next) ? nok(next) : done(next);
    }
    // Two of them can be code, which comes first.
    if (code === BACKTICK && ++count > 1) return nok(code);
    effects.consume(code);
    return code === BACKSLASH ? escaped(inline) : inline;
  };

  const display: State = (code) => {
    if (code === null) return nok(code);
    if (isLineEnding(code)) return lineEnding(display)(code);
    if (code === DOLLAR) {
      effects.consume(code);
      return displayEnd;
    }
    empty &&= isSpace(code);
    effects.consume(code);
    return code === BACKSLASH ? escaped(display) : display;
  };
  const displayEnd: State = (code) => {
    if (code !== DOLLAR) {
      empty = false;
      return display(code);
    }
    if (empty) return nok(code);
    effects.consume(code);
    return (next) => isWord(next) ? nok(next) : done(next);
  };

  const openingTicks: State = (code) => {
    if (code !== BACKTICK) return ticked(code);
    ticks += 1;
    effects.consume(code);
    return openingTicks;
  };
  const ticked: State = (code) => {
    if (code === null) return nok(code);
    if (isLineEnding(code)) return lineEnding(ticked)(code);
    count = 0;
    if (code === BACKTICK) return closingTicks(code);
    effects.consume(code);
    return ticked;
  };
  const closingTicks: State = (code) => {
    if (code === BACKTICK) {
      count += 1;
      effects.consume(code);
      return closingTicks;
    }
    if (count !== ticks) return ticked(code);
    if (code !== DOLLAR) return nok(code);
    effects.consume(code);
    return done;
  };

  /** The character after a backslash never ends a formula. */
  const escaped = (next: State): State => (code) => {
    if (code === null || isLineEnding(code)) return next(code);
    effects.consume(code);
    return next;
  };
  const lineEnding = (next: State): State => (code) => {
    effects.exit("denoteMathData");
    effects.enter("lineEnding");
    effects.consume(code);
    effects.exit("lineEnding");
    return (first) => {
      if (first === null || isLineEnding(first)) return nok(first);
      effects.enter("denoteMathData");
      return next(first);
    };
  };
  const done: State = (code) => {
    effects.exit("denoteMathData");
    effects.exit("denoteMath");
    return ok(code);
  };
  return start;
};

export function mathSyntax(): Extension {
  return { text: { [DOLLAR]: { name: "denoteMath", tokenize: tokenizeMath } } };
}

export function mathFromMarkdown(): FromMarkdownExtension {
  return {
    enter: {
      denoteMath(token) {
        const raw = this.sliceSerialize(token);
        // A table needs a backslash before each `|`, which is not part of the formula.
        const value = this.data.inTable ? raw.replace(/\\\|/g, "|") : raw;
        this.enter({ type: "denoteMath", value, display: false }, token);
      },
    },
    exit: {
      denoteMath(token) {
        this.exit(token);
      },
    },
    transforms: [(root) => {
      const visit = (node: Nodes) => {
        if (!("children" in node)) return;
        const [first] = node.children;
        if (node.type === "paragraph" && node.children.length === 1 && first.type === "denoteMath") {
          first.display = isDisplayMath(first.value);
        }
        node.children.forEach(visit);
      };
      visit(root);
    }],
  };
}

/** Whether a formula can stand on its own. */
export const isDisplayMath = (value: string) => value.startsWith("$$");

function mathParts(value: string): { open: string; tex: string; close: string } {
  const [, open, tex, close] = /^(\$\$\s*|\$`+|\$)([\s\S]*?)(\s*\$\$|`+\$|\$)$/.exec(value) ?? ["", "", value, ""];
  return { open, tex, close };
}

/** The TeX between the dollar signs. */
export const mathTex = (value: string) => mathParts(value).tex.trim();

/** A line that would end the paragraph of its formula, such as `- b`, which Markdown reads as a list. */
const BLOCK_START = /^(?=[ \t]*(?:[-+*#>~`<]|\d+[.)]|=+[ \t]*$))/;

/** Puts other TeX between the same dollar signs, or others when those cannot hold it. */
export function withMathTex(value: string, next: string): string {
  const { open, close } = mathParts(value);
  const tex = next.trim();
  if (isDisplayMath(value)) {
    const lines = tex.replace(/\$\$+/g, "$").split(/\r\n|\r|\n/).filter((line) => line.trim() !== "");
    return open + lines.map((line, index) => index > 0 ? line.replace(BLOCK_START, "{}") : line).join("\n") + close;
  }
  return inlineMath(tex.replace(/\s*[\r\n]\s*/g, " "), open === "$");
}

function inlineMath(tex: string, plain: boolean): string {
  if (plain && !/(?<!\\)(?:\\\\)*[$`]|\\$/.test(tex)) return `$${tex}$`;
  const ticks = "`".repeat(Math.max(0, ...(tex.match(/`+/g) ?? []).map((run) => run.length)) + 1);
  return `$${ticks}${tex}${ticks}$`;
}

export const writeMath: Handle = Object.assign((...[node, , state, info]: Parameters<Handle>) => {
  let { value } = node as RichMath;
  if (state.stack.includes("headingAtx") || state.stack.includes("tableCell")) value = value.replace(/\s*[\r\n]\s*/g, " ");
  // Only a formula in backticks can have a letter or digit right after it.
  if (/^[\p{L}\p{N}_]/u.test(info.after) && /^\$[^$`]/.test(value)) value = inlineMath(mathTex(value), false);
  return state.stack.includes("tableCell") ? value.replace(/\|/g, "\\|") : value;
}, { peek: () => "$" });

const FORMULA = /(?<![^\s(])(\$\$(?=\S)(?:\\.|[^$\\])*?[^\s\\]\$\$|\$(?=[^\s$`])(?:\\.|[^$\\`])*?\$)(?![\p{L}\p{N}_$])/gu;

/**
 * Finds a formula that was just typed. At the end of the text, `$5-$` can still
 * become a range of prices, so a formula that starts with a digit waits.
 */
export function typedMath(text: string, ended: boolean): { index: number; value: string } | null {
  for (const match of text.matchAll(FORMULA)) {
    const [value] = match;
    if (/\s\$$/.test(value)) continue;
    const complete = ended || match.index + value.length < text.length || isDisplayMath(value) ||
      !/^\$\d/.test(value) || /[\\^_{}=]/.test(value);
    if (complete) return { index: match.index, value };
  }
  return null;
}
