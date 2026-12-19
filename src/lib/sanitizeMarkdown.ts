import type { Nodes, Parents } from "mdast";
import { unsupportedHtml } from "./githubMarkdown";
import { createMarkdownParser, type MarkdownParser } from "./markdownParser";
import { markdownCodeRanges, markupRanges } from "./mdxCompatibility";
import { maskReferenceDefinitions } from "./referenceMarkdown";
import {
  isSafeRichHtmlImageSrc,
  isSafeRichHtmlLinkHref,
} from "./safeRichHtml";

const DELIMITERS: Record<string, string> = {
  b: "**",
  strong: "**",
  i: "*",
  em: "*",
  s: "~~",
  del: "~~",
  strike: "~~",
  code: "`",
};

/**
 * Tags whose text reads the same without them. Anything else, such as a table
 * or a script, stays in the source because removing it would lose content.
 */
const REMOVABLE_TAGS = new Set(
  "abbr address article aside big center cite dfn div figcaption figure font footer header ins kbd main mark nav nobr p q samp section small span sub sup time tt u var wbr".split(
    " ",
  ),
);

const SUPERSCRIPT = digits("⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻");
const SUBSCRIPT = digits("₀₁₂₃₄₅₆₇₈₉₊₋");

const TAG =
  /<(\/?)([a-z][a-z0-9]*)((?:\s+[a-z_:@][\w:.-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*\/?>/gi;

interface Tag {
  start: number;
  end: number;
  closing: boolean;
  name: string;
  attributes: string;
}

interface Edit {
  start: number;
  end: number;
  text: string;
}

/**
 * Removes the stray escapes, character references, unpaired emphasis markers,
 * and HTML tags that keep a note in Source mode or show up as literal text.
 * Code and frontmatter are left alone. The result can still hold syntax Rich
 * mode does not support, so check it before saving.
 */
export function sanitizeMarkdown(markdown: string): string {
  const parse = createMarkdownParser();
  return [
    decodeReferences,
    removeEscapes,
    removeTablePipeEscapes,
    repairEmphasis,
    removeMarkup,
  ].reduce((source, step) => step(source, parse), markdown);
}

const REFERENCE = /&(?:#(\d{1,7})|#x([\da-f]{1,6})|nbsp);/gi;

/**
 * Decodes the character references a Markdown serializer writes for spaces,
 * line breaks, and punctuation. References that stand for HTML or table syntax
 * stay, because decoding them would turn text into markup.
 */
function decodeReferences(markdown: string, parse: MarkdownParser): string {
  if (!/&(?:#|nbsp;)/i.test(markdown)) return markdown;
  const isCode = codeLookup(markdown, parse);
  const newline = lineBreak(markdown);
  const edits: Edit[] = [];
  visitNodes(parse(markdown), [], (node) => {
    if (node.type === "strong" || node.type === "emphasis") {
      edits.push(...spaceOutsideEmphasis(markdown, node, newline));
      return;
    }
    if (node.type !== "text") return;
    const start = startOf(node);
    for (const match of markdown.slice(start, endOf(node)).matchAll(REFERENCE)) {
      const offset = start + match.index;
      const text = referenceText(match);
      if (text === null || isCode(offset) || isEscaped(markdown, offset)) continue;
      edits.push({
        start: offset,
        end: offset + match[0].length,
        text: text === "\n" ? (endsWithLine(markdown, offset) ? " " : newline) : text,
      });
    }
  });
  return applyEdits(markdown, edits);
}

function referenceText([source, decimal, hex]: RegExpMatchArray): string | null {
  if (source.toLowerCase() === "&nbsp;") return " ";
  const code = decimal ? Number(decimal) : parseInt(hex, 16);
  if (code === 0xa || code === 0xd) return "\n";
  if (code === 0x9 || code === 0x20 || code === 0xa0) return " ";
  if (code <= 0x20 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return null;
  const character = String.fromCodePoint(code);
  return /[<>&|\p{C}\p{Z}]/u.test(character) ? null : character;
}

/** Emphasis cannot start or end with a space, so encoded ones move outside. */
function spaceOutsideEmphasis(markdown: string, node: Parents, newline: string): Edit[] {
  const first = node.children[0];
  const last = node.children[node.children.length - 1];
  if (!first || !last) return [];
  const contentStart = startOf(first);
  const content = markdown.slice(contentStart, endOf(last));
  const spaces = "(?:\\s|&(?:#(?:9|10|13|32|160)|#x(?:0?9|0?a|0?d|20|a0)|nbsp);)+";
  const leading = new RegExp(`^${spaces}`, "i").exec(content)?.[0] ?? "";
  if (leading === content) return [];
  const trailing = new RegExp(`${spaces}$`, "i").exec(content)?.[0] ?? "";
  const decode = (value: string) => {
    const text = value.replace(REFERENCE, (...match) =>
      referenceText(match as unknown as RegExpMatchArray) ?? match[0]);
    return endsWithLine(markdown, startOf(node))
      ? text.replace(/[\r\n]+/g, " ")
      : text.replace(/\r?\n/g, newline);
  };
  const edits: Edit[] = [];
  if (leading) {
    const opening = markdown.slice(startOf(node), contentStart);
    edits.push({
      start: startOf(node),
      end: contentStart + leading.length,
      text: decode(leading) + opening,
    });
  }
  if (trailing) {
    const closing = markdown.slice(endOf(last), endOf(node));
    edits.push({
      start: endOf(last) - trailing.length,
      end: endOf(node),
      text: closing + decode(trailing),
    });
  }
  return edits;
}

/** A heading and a table row each end at the line break. */
function endsWithLine(markdown: string, offset: number): boolean {
  const start = markdown.lastIndexOf("\n", offset - 1) + 1;
  const line = markdown.slice(start).split("\n", 1)[0];
  return /^\s*(?:\||#{1,6}\s)/.test(line) || unescapePipes(line).includes("|");
}

function removeEscapes(markdown: string, parse: MarkdownParser): string {
  if (!markdown.includes("\\")) return markdown;
  const isCode = codeLookup(markdown, parse);
  const unescaped = markdown.replace(
    /(\\+)(?=[-`*<]|#[\p{L}\p{N}\p{M}_/-])/gu,
    (slashes: string, _group: string, offset: number) =>
      // An even run is made of literal backslashes and escapes nothing.
      slashes.length % 2 === 0 || isCode(offset) ? slashes : "",
  );
  return removeTextEscapes(unescaped, parse);
}

const ESCAPE = /\\([\\[\]()_~!.+#>"',;?@%/^$&])/g;
const BRACKETED_MATH = /\\\(([\s\S]*?)\\\)|\\\[([\s\S]*?)\\\]/g;
const MATH = /\\[a-z]{2,}|[\^=]|_\{|[\p{L}\d]_[\p{L}\d]|[\p{L}\d)]\s*[+*/<>]\s*[\p{L}\d(]/iu;
const ESCAPED_LINK =
  /(\\!)?\\?\[((?:[^[\]\\\n]|\\[^[\]\n])+)\\?\]\\?\(([^()\s\\]+)\\?\)/g;

/**
 * Removes escapes from running text. Link text, link targets, and math keep
 * theirs: there the backslash is part of the syntax.
 */
function removeTextEscapes(markdown: string, parse: MarkdownParser): string {
  const isCode = codeLookup(markdown, parse);
  const edits: Edit[] = [];
  visitNodes(parse(markdown), [], (node, ancestors) => {
    if (node.type !== "text" || isCode(startOf(node))) return;
    const start = startOf(node);
    const source = markdown.slice(start, endOf(node));
    const inLink = ancestors.some(({ type }) => type === "link" || type === "linkReference");
    const kept: Array<[number, number]> = [];
    const links: Array<[number, number]> = [];
    for (const match of source.matchAll(ESCAPED_LINK)) {
      (isSafeRichHtmlLinkHref(match[3]) ? links : kept).push(
        [match.index, match.index + match[0].length],
      );
    }
    for (const match of source.matchAll(BRACKETED_MATH)) {
      const range: [number, number] = [match.index, match.index + match[0].length];
      if (MATH.test(match[1] ?? match[2]) && !links.some((link) => overlaps(link, range))) {
        kept.push(range);
      }
    }
    for (const match of source.matchAll(ESCAPE)) {
      const offset = start + match.index;
      if (
        match[1] !== "\\" &&
        !(inLink && /[[\]]/.test(match[1])) &&
        !kept.some((range) => overlaps(range, [match.index, match.index + 1])) &&
        isStrayEscape(markdown, offset)
      ) {
        edits.push({ start: offset, end: offset + 1, text: "" });
      }
    }
  });
  return applyEdits(markdown, edits);
}

/** Whether the text reads the same, or becomes plain Markdown, without it. */
function isStrayEscape(markdown: string, offset: number): boolean {
  const before = markdown.slice(markdown.lastIndexOf("\n", offset - 1) + 1, offset);
  const after = markdown.slice(offset + 1).split("\n", 1)[0];
  switch (after[0]) {
    case "[":
      // A footnote or a link definition would take the text out of the note.
      return !/^\[\^/.test(after) &&
        !(/^[ \t>]*$/.test(before) && /^\[[^\]]+\]:/.test(after));
    case "_":
      // Other underscores would become emphasis, as in \_\_init\_\_.
      return /[\p{L}\p{N}]$/u.test(before) && /^_[\p{L}\p{N}]/u.test(after);
    case "$":
      return !before.endsWith("$") && !/^\$\\?\$/.test(after);
    case "&":
      return !/^&#?\w+;/.test(after);
    case "#":
      return !/\s$/.test(before) || !/^#+\s*$/.test(after);
    default:
      return true;
  }
}

/**
 * Moves a heading marker out of the emphasis around it, as in `**# Title**`,
 * and removes `**` and `__` runs at the edge of a line that pair with nothing.
 */
function repairEmphasis(markdown: string, parse: MarkdownParser): string {
  if (!/\*\*|__/.test(markdown)) return markdown;
  const isCode = codeLookup(markdown, parse);
  const edits: Edit[] = [];
  visitNodes(parse(markdown), [], (node, ancestors) => {
    if (isCode(startOf(node))) return;
    if (node.type === "strong") {
      edits.push(...headingOutsideStrong(markdown, node));
      return;
    }
    if (node.type !== "text" || ancestors.some(({ type }) => type === "link")) return;
    const start = startOf(node);
    for (const match of markdown.slice(start, endOf(node)).matchAll(/(?<![\\*_])(?:\*{2,3}|__)(?![*_])/g)) {
      const offset = start + match.index;
      const end = offset + match[0].length;
      const before = markdown.slice(markdown.lastIndexOf("\n", offset - 1) + 1, offset);
      const after = markdown.slice(end).split("\n", 1)[0];
      const leads = /^[ \t>]*(?:(?:[-+*]|\d{1,9}[.)]|#{1,6})[ \t]+)?$/.test(before);
      // `**# Title` was a heading whose closing marker went missing. Without a
      // title the marker would only leave an empty heading.
      const empty = leads ? /^#{1,6}[ \t]*(?=\r?$)/.exec(after)?.[0].length ?? 0 : 0;
      if (leads || !after.trim()) edits.push({ start: offset, end: end + empty, text: "" });
    }
  });
  return applyEdits(markdown, edits);
}

function headingOutsideStrong(markdown: string, node: Parents): Edit[] {
  const first = node.children[0];
  const last = node.children[node.children.length - 1];
  if (!first || !last || !startsLine(markdown, startOf(node))) return [];
  const contentStart = startOf(first);
  const content = markdown.slice(contentStart, endOf(last));
  const marker = /^#{1,6}[ \t]+(?=\S)/.exec(content)?.[0];
  if (!marker) return [];
  const opening = markdown.slice(startOf(node), contentStart);
  const closing = { start: endOf(last), end: endOf(node) };
  return content.includes("\n")
    ? [
        { start: startOf(node), end: contentStart, text: "" },
        { ...closing, text: "" },
      ]
    : [{
        start: startOf(node),
        end: contentStart + marker.length,
        text: marker + opening,
      }];
}

const TABLE_DELIMITER = /^\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?$/;

/**
 * Repairs table rows whose column separators were escaped. A `\|` that is a
 * literal pipe inside a cell stays, because its row already has every column.
 */
function removeTablePipeEscapes(
  markdown: string,
  parse: MarkdownParser,
): string {
  if (!markdown.includes("\\|")) return markdown;
  const isCode = codeLookup(markdown, parse);
  const lines = markdown.split("\n");
  let offset = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const start = offset;
    offset += lines[index].length + 1;
    const delimiter = unescapePipes(lines[index]);
    if (
      index === 0 ||
      !delimiter.includes("|") ||
      !TABLE_DELIMITER.test(tableRow(delimiter)) ||
      isCode(start)
    ) {
      continue;
    }
    const columns = columnCount(delimiter);
    const repair = (row: string) => {
      const repaired = unescapePipes(row);
      return columnCount(row) !== columns && columnCount(repaired) === columns
        ? repaired
        : row;
    };
    const header = repair(lines[index - 1]);
    if (columnCount(header) !== columns) continue;
    lines[index - 1] = header;
    lines[index] = delimiter;
    while (index + 1 < lines.length && tableRow(lines[index + 1])) {
      index += 1;
      offset += lines[index].length + 1;
      lines[index] = repair(lines[index]);
    }
  }
  return lines.join("\n");
}

function unescapePipes(line: string): string {
  return line.replace(/(\\+)(?=\|)/g, (slashes) =>
    slashes.length % 2 === 0 ? slashes : "",
  );
}

/** A line without its indentation, quote markers, or trailing space. */
function tableRow(line: string): string {
  return line.replace(/^[ \t>]+/, "").trimEnd();
}

function columnCount(line: string): number {
  const separators = tableRow(line).replace(/\\[\s\S]/g, "  ");
  return separators.replace(/^\|/, "").replace(/\|$/, "").split("|").length;
}

function removeMarkup(markdown: string, parse: MarkdownParser): string {
  if (!markdown.includes("<")) return markdown;
  const masked = maskSupportedMarkup(markdown, parse);
  const isCode = codeLookup(markdown, parse);
  const edits: Edit[] = [];
  const open: Tag[] = [];
  for (const match of masked.matchAll(TAG)) {
    if (isCode(match.index) || isLinkDestination(markdown, match.index)) {
      continue;
    }
    const tag: Tag = {
      start: match.index,
      end: match.index + match[0].length,
      closing: match[1] === "/",
      name: match[2].toLowerCase(),
      attributes: match[3],
    };
    if (tag.name === "br") {
      edits.push(lineBreakEdit(markdown, tag));
    } else if (tag.name === "img") {
      const image = imageMarkdown(tag);
      if (image !== null) edits.push({ ...tag, text: image });
    } else if (!tag.closing) {
      open.push(tag);
    } else {
      const index = open.map((item) => item.name).lastIndexOf(tag.name);
      if (index >= 0) {
        const [opening] = open.splice(index, 1);
        edits.push(...pairEdits(markdown, opening, tag));
      } else if (isRemovable(tag)) {
        edits.push({ ...tag, text: "" });
      }
    }
  }
  for (const tag of open) {
    if (isRemovable(tag)) edits.push({ ...tag, text: "" });
  }
  return applyEdits(markdown, edits);
}

/** Blanks the HTML and link definitions that Rich mode can show, keeping offsets. */
function maskSupportedMarkup(markdown: string, parse: MarkdownParser): string {
  const root = parse(markdown);
  const unsupported = new Set(unsupportedHtml(root).map(({ node }) => startOf(node)));
  return markupRanges(root)
    .filter(([start]) => !unsupported.has(start))
    .reduce((masked, [start, end]) =>
      masked.slice(0, start) + masked.slice(start, end).replace(/[^\r\n]/g, " ") + masked.slice(end),
    maskReferenceDefinitions(markdown, parse));
}

/** Whether an angle bracket wraps a link target, as in `[text](<a b.md>)`. */
function isLinkDestination(markdown: string, offset: number): boolean {
  return /\]\(\s*$/.test(markdown.slice(Math.max(0, offset - 16), offset));
}

function isRemovable({ name, attributes }: Tag): boolean {
  return (
    REMOVABLE_TAGS.has(name) ||
    name in DELIMITERS ||
    /^h[1-6]$/.test(name) ||
    (name === "a" && attribute(attributes, "href") === null)
  );
}

function pairEdits(markdown: string, opening: Tag, closing: Tag): Edit[] {
  const { name } = opening;
  const inner = markdown.slice(opening.end, closing.start);
  const replace = (before: string, after: string): Edit[] => [
    { ...opening, text: before },
    { ...closing, text: after },
  ];
  const href = name === "a" ? attribute(opening.attributes, "href") : null;
  if (href !== null) {
    return isSafeRichHtmlLinkHref(href) && isPlainDestination(href) && inner.trim()
      ? replace("[", `](${href})`)
      : [];
  }
  if (!isRemovable(opening)) return [];
  if (/^h[1-6]$/.test(name) && startsLine(markdown, opening.start)) {
    return replace(`${"#".repeat(Number(name[1]))} `, "");
  }
  const script =
    name === "sup" ? SUPERSCRIPT : name === "sub" ? SUBSCRIPT : null;
  if (script && inner && [...inner].every((character) => script.has(character))) {
    return [
      {
        start: opening.start,
        end: closing.end,
        text: [...inner].map((character) => script.get(character)).join(""),
      },
    ];
  }
  const delimiter = DELIMITERS[name];
  const fits =
    delimiter !== undefined &&
    /^\S(?:[\s\S]*\S)?$/.test(inner) &&
    !/\n[ \t]*\r?\n/.test(inner) &&
    !(delimiter === "`" ? /[`<]/ : /^[*~]|[*~]$/).test(inner);
  return fits ? replace(delimiter, delimiter) : replace("", "");
}

function lineBreakEdit(markdown: string, tag: Tag): Edit {
  const lineStart = markdown.lastIndexOf("\n", tag.start - 1) + 1;
  const before = markdown.slice(lineStart, tag.start);
  const after = /^[ \t]*(\r?\n|$)?([ \t]*(?:\r?\n|$))?/.exec(
    markdown.slice(tag.end),
  )!;
  if (!before.trim() || (after[1] !== undefined && after[2] !== undefined)) {
    return { ...tag, text: "" };
  }
  // A table row and a heading each end at the line break.
  if (/^\s*(?:\||#{1,6}\s)/.test(before) || markdown.slice(tag.end).split("\n", 1)[0].includes("|")) {
    return { ...tag, text: " " };
  }
  const newline = lineBreak(markdown);
  return after[1] !== undefined
    ? { ...tag, text: "\\" }
    : { start: tag.start, end: tag.end + after[0].length, text: `\\${newline}` };
}

function imageMarkdown({ attributes }: Tag): string | null {
  const source = attribute(attributes, "src");
  if (
    source === null ||
    !isSafeRichHtmlImageSrc(source) ||
    !isPlainDestination(source)
  ) {
    return null;
  }
  const alt = (attribute(attributes, "alt") ?? "").replace(/[[\]\\]/g, "\\$&");
  return `![${alt}](${source})`;
}

function attribute(attributes: string, name: string): string | null {
  const match = new RegExp(
    `\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"']+))`,
    "i",
  ).exec(attributes);
  return match ? (match[1] ?? match[2] ?? match[3]) : null;
}

function isPlainDestination(value: string): boolean {
  return /^[^\s()<>\\]+$/.test(value);
}

function startsLine(markdown: string, offset: number): boolean {
  return !markdown
    .slice(markdown.lastIndexOf("\n", offset - 1) + 1, offset)
    .trim();
}

function lineBreak(markdown: string): string {
  return markdown.includes("\r\n") ? "\r\n" : "\n";
}

function isEscaped(markdown: string, offset: number): boolean {
  return /\\*$/.exec(markdown.slice(0, offset))![0].length % 2 === 1;
}

function overlaps([start, end]: [number, number], [from, to]: [number, number]): boolean {
  return start < to && from < end;
}

function startOf(node: Nodes): number {
  return node.position!.start.offset!;
}

function endOf(node: Nodes): number {
  return node.position!.end.offset!;
}

function visitNodes(
  node: Nodes,
  ancestors: readonly Nodes[],
  visit: (node: Nodes, ancestors: readonly Nodes[]) => void,
) {
  visit(node, ancestors);
  if ("children" in node) {
    const path = [...ancestors, node];
    for (const child of node.children) visitNodes(child, path, visit);
  }
}

function digits(characters: string): Map<string, string> {
  return new Map(
    [...characters].map((character, index) => ["0123456789+-"[index], character]),
  );
}

function codeLookup(
  markdown: string,
  parse: MarkdownParser,
): (offset: number) => boolean {
  const ranges = markdownCodeRanges(markdown, parse).sort(
    (left, right) => left[0] - right[0],
  );
  let index = 0;
  let previous = 0;
  return (offset) => {
    if (offset < previous) index = 0;
    previous = offset;
    while (index < ranges.length && ranges[index][1] <= offset) index += 1;
    return index < ranges.length && ranges[index][0] <= offset;
  };
}

function applyEdits(markdown: string, edits: Edit[]): string {
  let result = "";
  let cursor = 0;
  for (const edit of edits.sort((left, right) => left.start - right.start)) {
    if (edit.start < cursor) continue;
    result += markdown.slice(cursor, edit.start) + edit.text;
    cursor = edit.end;
  }
  return result + markdown.slice(cursor);
}
