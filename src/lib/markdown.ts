import type { HeadingItem } from "../types";
import { ALERT_TYPES, isAlertType, isGitHubAlertType, unsupportedHtml } from "./githubMarkdown";
import { createRangeIndex, isRichSafeStandardMarkdownAngle, markdownCodeRanges, markupRanges, rangeContains, type RangeIndex } from "./mdxCompatibility";
import { normalizeTag } from "./tagColors";
import { createMarkdownParser, parseMarkdown, type MarkdownParser } from "./markdownParser";

const CALLOUT_TYPES = ALERT_TYPES.join("|");
/** `![note]` or `[!NOTE]`, with the space before it. */
const CALLOUT_MARKER = `[ \\t]*(?:!\\[(?:${CALLOUT_TYPES})\\]|\\[!(?:${CALLOUT_TYPES})\\])`;

export function calloutsToDirectives(markdown: string): string {
  if (!markdown.includes(">")) return markdown;
  const lines = markdown.split("\n");
  const output: string[] = [];
  let fence: Fence | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    if (isIndentedCode(lines[index])) {
      output.push(lines[index]);
      continue;
    }

    fence = updateFence(lines[index], fence);
    if (fence || isFenceLine(lines[index])) {
      output.push(lines[index]);
      continue;
    }
    const match = lines[index].match(
      new RegExp(`^(\\s*)>(${CALLOUT_MARKER})\\s*$`, "i"),
    );
    if (!match) {
      output.push(lines[index]);
      continue;
    }

    const indent = match[1];
    const marker = match[2];
    const body: string[] = [];
    let cursor = index + 1;
    while (cursor < lines.length) {
      if (!lines[cursor].startsWith(indent)) {
        break;
      }
      const quote = lines[cursor].slice(indent.length).match(/^>[^\S\r]?([^\n]*)$/);
      if (!quote) {
        break;
      }
      body.push(quote[1]);
      cursor += 1;
    }
    output.push(
      `${indent}:::${calloutType(marker)}{marker="${marker}"}`,
      ...body.map((line) => `${indent}${line}`),
      `${indent}:::`,
    );
    index = cursor - 1;
  }

  return output.join("\n");
}

function calloutType(marker: string): string {
  return marker.replace(/[^a-z]/gi, "").toLowerCase();
}

export function markdownEditorSource(
  markdown: string,
  parse: MarkdownParser = parseMarkdown,
): string {
  return protectRichTextComparisonOperators(
    calloutsToDirectives(normalizeBareSpaceLinkDestinations(markdown, parse)),
  );
}

export function protectRichTextComparisonOperators(markdown: string): string {
  return markdown.replace(/(^|\n)>(?=[<=>])/gu, "$1\\>");
}

export interface ThematicBreakSnapshot {
  delimiters: string[];
}

export function captureThematicBreaks(
  markdown: string,
  parse: MarkdownParser = parseMarkdown,
): ThematicBreakSnapshot {
  return {
    delimiters: thematicBreakRanges(markdown, parse).map(
      ({ delimiter }) => delimiter,
    ),
  };
}

export function restoreThematicBreaks(
  markdown: string,
  snapshot: ThematicBreakSnapshot,
  parse: MarkdownParser = parseMarkdown,
): string {
  if (snapshot.delimiters.length === 0) return markdown;
  const ranges = thematicBreakRanges(markdown, parse);
  if (ranges.length !== snapshot.delimiters.length) {
    return markdown;
  }
  let restored = markdown;
  for (let index = ranges.length - 1; index >= 0; index -= 1) {
    const range = ranges[index];
    const delimiter = snapshot.delimiters[index];
    restored = `${restored.slice(0, range.start)}${delimiter}${restored.slice(
      range.end,
    )}`;
  }
  return restored;
}

function thematicBreakRanges(
  markdown: string,
  parse: MarkdownParser,
): Array<{ start: number; end: number; delimiter: string }> {
  const frontmatterEnd =
    markdown.match(/^(---|\+\+\+)\r?\n[\s\S]*?\r?\n\1(?=\r?\n|$)/)?.[0]
      .length ?? 0;
  if (!/[-*_][ \t]*[-*_][ \t]*[-*_]/.test(markdown.slice(frontmatterEnd))) return [];
  const root = markdownRoot(markdown, parse);
  if (!root) {
    return [];
  }
  const ranges: Array<{ start: number; end: number; delimiter: string }> = [];
  visitMarkdownAst(root, (node) => {
    if (node.type !== "thematicBreak") {
      return;
    }
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined || start < frontmatterEnd) {
      return;
    }
    const delimiter = markdown.slice(start, end).trim();
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(delimiter)) {
      ranges.push({ start, end, delimiter });
    }
  });
  return ranges;
}

export function directivesToCallouts(markdown: string): string {
  if (!markdown.includes(":::")) return markdown;
  const lines = markdown.split("\n");
  const output: string[] = [];
  let fence: Fence | null = null;

  for (let index = 0; index < lines.length; index += 1) {
    if (isIndentedCode(lines[index])) {
      output.push(lines[index]);
      continue;
    }
    fence = updateFence(lines[index], fence);
    if (fence || isFenceLine(lines[index])) {
      output.push(lines[index]);
      continue;
    }
    const match = lines[index].match(
      new RegExp(`^(\\s*):::(${CALLOUT_TYPES})(?:\\{marker="(${CALLOUT_MARKER})"\\})?\\s*$`, "i"),
    );
    if (!match) {
      output.push(lines[index]);
      continue;
    }

    const indent = match[1];
    const type = match[2].toLowerCase();
    const marker = match[3] ?? newMarker(type);
    const body: string[] = [];
    let cursor = index + 1;
    let nestedFence: Fence | null = null;
    while (cursor < lines.length) {
      const line = lines[cursor];
      const relativeLine = line.startsWith(indent)
        ? line.slice(indent.length)
        : line;
      if (!nestedFence && /^:::\s*$/.test(relativeLine)) {
        break;
      }
      if (!isIndentedCode(line)) {
        nestedFence = updateFence(relativeLine, nestedFence);
      }
      body.push(relativeLine);
      cursor += 1;
    }
    if (cursor >= lines.length) {
      output.push(lines[index]);
      continue;
    }
    output.push(
      `${indent}>${calloutType(marker) === type ? marker : changedMarker(marker, type)}`,
      ...body.map((line) =>
        line ? `${indent}> ${line}` : `${indent}>`,
      ),
    );
    index = cursor;
  }

  return output.join("\n");
}

/** GitHub shows only its own types as alerts. */
function newMarker(type: string): string {
  return isGitHubAlertType(type) ? ` [!${type.toUpperCase()}]` : `![${type}]`;
}

/** The marker of another callout type, written like the one before. */
function changedMarker(marker: string, type: string): string {
  return marker.replace(/[a-z]+/i, marker.includes("[!") ? type.toUpperCase() : type);
}

export function extractTags(markdown: string): string[] {
  if (!markdown.includes("#")) return [];
  const tags = new Set<string>();
  let fence: Fence | null = null;
  let inlineCodeTicks = 0;
  for (const line of markdown.split("\n")) {
    const fenceLine = inlineCodeTicks === 0 && isFenceLine(line);
    if (fence || fenceLine) {
      fence = updateFence(line, fence);
      continue;
    }
    if (inlineCodeTicks === 0 && isIndentedCode(line)) {
      continue;
    }
    if (!line.includes("#") && !line.includes("`")) continue;
    const characters = [...line];
    for (let index = 0; index < characters.length; index += 1) {
      if (characters[index] === "`") {
        let end = index + 1;
        while (characters[end] === "`") {
          end += 1;
        }
        const ticks = end - index;
        if (inlineCodeTicks === 0) {
          inlineCodeTicks = ticks;
        } else if (inlineCodeTicks === ticks) {
          inlineCodeTicks = 0;
        }
        index = end - 1;
        continue;
      }
      if (
        inlineCodeTicks > 0 ||
        characters[index] !== "#" ||
        !isTagBoundary(characters, index)
      ) {
        continue;
      }
      let end = index + 1;
      while (end < characters.length && isTagCharacter(characters[end])) {
        end += 1;
      }
      if (end > index + 1) {
        tags.add(normalizeTag(characters.slice(index + 1, end).join("")));
        index = end - 1;
      }
    }
  }
  return [...tags].sort((left, right) => left.localeCompare(right));
}

const MARKDOWN_TAG_PATTERN = /(^|[\s([{'""])#([\p{L}\p{N}\p{M}_/-]+)/u;
const TAG_CHARACTER = /[\p{L}\p{N}\p{M}_/-]/u;
const TAG_BOUNDARY = /[\s([{'"*~]/u;

export function findMarkdownTagMatch(
  text: string,
): { start: number; end: number } | null {
  const match = MARKDOWN_TAG_PATTERN.exec(text);
  if (!match) {
    return null;
  }
  const start = match.index + match[1].length;
  return {
    start,
    end: start + match[2].length + 1,
  };
}

/** Removes escapes that the serializer adds to text, but not those in code or HTML. */
export function restoreRichTextLiteralPunctuation(
  markdown: string,
  parse: MarkdownParser = parseMarkdown,
  protectedLiterals?: (line: string) => Array<{ from: number; to: number }>,
): string {
  if (!/\\[~>=]|&(?:#x26|#38|amp);/i.test(markdown)) return markdown;
  const markup = createRangeIndex([
    ...markdownCodeRanges(markdown, parse),
    ...markupRanges(parse(markdown)),
  ]);
  return markdown.replace(/[^\n]+/g, (line: string, lineStart: number) => {
    // One tilde strikes nothing through, and neither does one in the address of a link.
    const onlyTilde = line.replace(/\]\([^()\s]*\)/g, "]").match(/~/g)?.length === 1;
    const literals = protectedLiterals?.(line) ?? [];
    return line.replace(
      /(?<!\\)\\~|(?<!\\)\\>(?=[<=>])|(?<=[<>])\\=|&(?:#x26|#38|amp);/gi,
      (found: string, offset: number) => {
        const end = offset + found.length;
        if (rangeContains(markup, lineStart + offset, lineStart + end)) return found;
        if (found.startsWith("\\")) return found === "\\~" && !onlyTilde ? found : found.slice(1);
        return literals.some(({ from, to }) => offset >= from && end <= to) ||
          /^(?:#\d+|#x[\da-f]+|[a-z][a-z\d]+);/i.test(line.slice(end))
          ? found
          : "&";
      },
    );
  });
}

export function restoreRichTextBoundarySpaces(
  markdown: string,
  parse: MarkdownParser = parseMarkdown,
): string {
  if (!/&#(?:x20|32|x9|9);/iu.test(markdown)) return markdown;
  const leadingSpace = /^&#(?:x20|32);(?!&#(?:x20|32);)(?=[\p{L}&(])/iu;
  const trailingSpace = /(?:[ \t]|&#(?:x20|32|x9|9);)+(?=[\r\n]*$)/iu;
  const decodeTrailing = (source: string) => {
    const match = trailingSpace.exec(source);
    if (!match || !match[0].includes("&#") || isEscapedAt(source, match.index)) return null;
    const prefix = source.slice(0, match.index);
    const lines = prefix.split(/\r\n|\r|\n/);
    const last = lines[lines.length - 1];
    if (/^ {0,3}(?:#{1,6}|[+-]|\*+|_+|\d+[.)])$/u.test(last) ||
        last.includes("|") && /^[| \t:=-]+$/u.test(last) ||
        lines.length > 1 && /^ {0,3}=+$/u.test(last)) return null;
    return { start: match.index, end: match.index + match[0].length,
      value: match[0].replace(/&#(?:x20|32);/giu, " ").replace(/&#(?:x9|9);/giu, "\t") };
  };
  if (!/[\\`*_\[\]<>~|:+=\-]|\t|(?<!&)#|(?:^|\n) {4}/u.test(markdown)) {
    return markdown.split(/(\n{2,})/u)
      .map((paragraph) => {
        const source = paragraph.replace(leadingSpace, " ");
        const trailing = decodeTrailing(source);
        return trailing ? source.slice(0, trailing.start) + trailing.value + source.slice(trailing.end) : source;
      })
      .join("");
  }
  const replacements: Array<{ start: number; end: number; value: string }> = [];
  visitMarkdownAst(parse(markdown), (node) => {
    if (node.type !== "paragraph") return;
    const first = node.children?.[0];
    const last = node.children?.[node.children.length - 1];
    if (first?.type === "text" && first.position?.start.offset !== undefined) {
      const start = first.position.start.offset;
      const source = markdown.slice(start, first.position.end.offset);
      const match = leadingSpace.exec(source);
      if (match) replacements.push({ start, end: start + match[0].length, value: " " });
    }
    if (last?.type === "text" && last.position?.start.offset !== undefined && last.position.end.offset !== undefined) {
      const start = last.position.start.offset;
      const end = last.position.end.offset;
      const source = markdown.slice(start, end);
      const trailing = decodeTrailing(source);
      if (trailing) replacements.push({ start: start + trailing.start,
        end: start + trailing.end, value: trailing.value });
    }
  });
  let output = markdown;
  for (const { start, end, value } of replacements.sort((a, b) => b.start - a.start)) {
    output = `${output.slice(0, start)}${value}${output.slice(end)}`;
  }
  return output;
}

function isTagCharacter(character: string): boolean {
  return TAG_CHARACTER.test(character);
}

function isTagBoundary(characters: string[], index: number): boolean {
  if (index === 0) {
    return true;
  }
  const previous = characters[index - 1];
  if (TAG_BOUNDARY.test(previous)) {
    return true;
  }
  if (previous !== "_") {
    return false;
  }
  let cursor = index - 1;
  while (cursor >= 0 && characters[cursor] === "_") {
    cursor -= 1;
  }
  return cursor < 0 || TAG_BOUNDARY.test(characters[cursor]);
}

export function extractHeadings(
  markdown: string,
  parse: MarkdownParser = parseMarkdown,
): HeadingItem[] {
  return markdownHeadingRecords(markdown, parse).map(({ heading }) => heading);
}

export function findMarkdownHeadingLine(
  markdown: string,
  anchor: string,
): number | null {
  const slug = slugifyHeading(anchor);
  try {
    const usedSlugs = new Set<string>();
    let matchedLine: number | null = null;
    visitHeadingNodes(
      parseMarkdown(markdown) as unknown as HeadingAstNode,
      (heading) => {
        if (
          matchedLine === null &&
          nextHeadingSlug(markdownNodeText(heading).trim(), usedSlugs) === slug
        ) {
          matchedLine = heading.position?.start.line ?? null;
        }
      },
    );
    return matchedLine;
  } catch {
    return (
      markdownHeadingRecords(markdown).find(
        ({ heading }) => heading.slug === slug,
      )?.line ?? null
    );
  }
}

function markdownHeadingRecords(
  markdown: string,
  parse: MarkdownParser = parseMarkdown,
): Array<{ heading: HeadingItem; line: number }> {
  try {
    const headings: Array<{ heading: HeadingItem; line: number }> = [];
    const usedSlugs = new Set<string>();
    visitHeadingNodes(
      parse(markdown) as unknown as HeadingAstNode,
      (heading) => {
        const text = markdownNodeText(heading).trim();
        if (!text) {
          return;
        }
        headings.push({
          line: heading.position?.start.line ?? 1,
          heading: {
            depth: heading.depth ?? 1,
            text,
            slug: nextHeadingSlug(text, usedSlugs),
          },
        });
      },
    );
    return headings;
  } catch {
    return [];
  }
}

interface HeadingAstNode {
  type: string;
  depth?: number;
  value?: string;
  alt?: string | null;
  children?: HeadingAstNode[];
  position?: {
    start: {
      line: number;
    };
  };
}

function visitHeadingNodes(
  node: HeadingAstNode,
  callback: (heading: HeadingAstNode) => void,
) {
  if (node.type === "heading") {
    callback(node);
  }
  for (const child of node.children ?? []) {
    visitHeadingNodes(child, callback);
  }
}

/**
 * The words of a heading without their formatting. The Rust side does the same
 * for the titles in lists, and `plainTitles.fixture.json` tests both.
 */
function markdownNodeText(node: HeadingAstNode): string {
  const struck = /\uE000(?=\S)([^\uE000]*?\S)\uE000/g;
  const marked = /\uE001(?=\S)([^\uE001]*?\S)\uE001/g;
  return nodeText(node)
    .replace(struck, "$1").replace(marked, "$1")
    .replace(/\uE000/g, "~~").replace(/\uE001/g, "==");
}

/** Text in which `~~` and `==`, which the parser leaves alone, are single characters. */
function nodeText(node: HeadingAstNode): string {
  if (node.type === "html") return isRichSafeStandardMarkdownAngle(node.value!) ? node.value! : "";
  if (node.type === "text") return node.value!.replace(/~~/g, "\uE000").replace(/==/g, "\uE001");
  if (node.type === "break") return " ";
  return node.value ?? node.alt ?? (node.children ?? []).map(nodeText).join("");
}

export function slugifyHeading(value: string): string {
  return value
    .normalize("NFKC")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function nextHeadingSlug(value: string, usedSlugs: Set<string>): string {
  const base = slugifyHeading(value) || "section";
  let candidate = base;
  let suffix = 0;
  while (usedSlugs.has(candidate)) {
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }
  usedSlugs.add(candidate);
  return candidate;
}

export function resolveInternalLink(
  currentPath: string,
  href: string,
  availablePaths: string[],
): { path: string; anchor: string | null } | null {
  if (
    /^(?:[a-z]+:)?\/\//i.test(href) ||
    href.startsWith("mailto:") ||
    href.startsWith("tel:")
  ) {
    return null;
  }

  const [encodedPath, encodedAnchor] = href.split("#", 2);
  const rawPath = decodeLinkPart(encodedPath);
  // A text fragment (`#:~:text=`) selects words, not a heading.
  const anchor = decodeLinkPart(encodedAnchor?.split(":~:", 1)[0] ?? "") || null;
  if (!rawPath) {
    return { path: currentPath, anchor };
  }
  const base = rawPath.startsWith("/")
    ? []
    : currentPath.split("/").slice(0, -1);
  const segments = [...base, ...rawPath.replace(/^\/+/, "").split("/")];
  const normalized: string[] = [];
  for (const segment of segments) {
    if (!segment || segment === ".") {
      continue;
    }
    if (segment === "..") {
      normalized.pop();
    } else {
      normalized.push(segment);
    }
  }
  const candidate = normalized.join("/");
  const candidates = /\.[^/]+$/.test(candidate)
    ? [candidate]
    : [candidate, `${candidate}.md`, `${candidate}.markdown`, `${candidate}.txt`];
  const exact = new Set(availablePaths);
  const folded = new Map<string, string | null>();
  for (const available of availablePaths) {
    const key = available.toLocaleLowerCase();
    folded.set(key, folded.has(key) ? null : available);
  }
  const path =
    candidates.find((candidate) => exact.has(candidate)) ??
    candidates
      .map((candidate) => folded.get(candidate.toLocaleLowerCase()))
      .find((candidate): candidate is string => typeof candidate === "string");
  return path ? { path, anchor } : null;
}

function decodeLinkPart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function recoverMarkdownLinkTarget(
  markdown: string,
  linkText: string,
  renderedHref: string,
): string | null {
  const normalizedText = linkText.trim();
  const sanitizedSchemeTargets = new Set<string>();
  const syntheticRelativeTargets = new Set<string>();
  const pattern =
    /\[([^\]]+)\]\(\s*(<[^>]+>|[^\s)]+)(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;
  for (const match of markdown.matchAll(pattern)) {
    const text = match[1].replace(/[*_`~]/g, "").trim();
    const target = match[2].replace(/^<|>$/g, "");
    if (text !== normalizedText) {
      continue;
    }
    if (
      /^[a-z][a-z0-9+.-]*:/i.test(target) &&
      renderedHref === "about:blank"
    ) {
      sanitizedSchemeTargets.add(target);
      continue;
    }
    if (normalizedRenderedHref(target) === normalizedRenderedHref(renderedHref)) {
      return target;
    }
    if (
      !/^[a-z][a-z0-9+.-]*:/i.test(target) &&
      syntheticRelativeHref(renderedHref) === decodedLinkTarget(target)
    ) {
      syntheticRelativeTargets.add(target);
    }
  }
  if (syntheticRelativeTargets.size === 1) {
    return [...syntheticRelativeTargets][0];
  }
  return sanitizedSchemeTargets.size === 1
    ? [...sanitizedSchemeTargets][0]
    : null;
}

export function normalizeBareSpaceLinkDestinations(
  markdown: string,
  parse: MarkdownParser = parseMarkdown,
): string {
  if (!/\[[^\]\n]+\]\([^()\n]*\s+[^()\n]*\)/.test(markdown)) {
    return markdown;
  }
  const ranges = protectedMarkdownRanges(markdown, parse);
  let normalized = "";
  let cursor = 0;
  for (const [start, end] of ranges) {
    normalized += normalizeBareSpaceLinks(markdown.slice(cursor, start));
    normalized += markdown.slice(start, end);
    cursor = end;
  }
  return normalized + normalizeBareSpaceLinks(markdown.slice(cursor));
}

function normalizeBareSpaceLinks(value: string): string {
  return value.replace(
    /(\[[^\]\n]+\])\(([^()\n]+)\)/g,
    (
      match,
      label: string,
      rawTarget: string,
      offset: number,
      source: string,
    ) => {
      const target = rawTarget.trim();
      if (
        isEscapedAt(source, offset) ||
        !/\s/.test(target) ||
        /[<>"']/.test(target) ||
        /^[a-z][a-z0-9+.-]*:/i.test(target) ||
        target.startsWith("//")
      ) {
        return match;
      }
      return `${label}(<${target}>)`;
    },
  );
}

function protectedMarkdownRanges(
  markdown: string,
  parse: MarkdownParser = parseMarkdown,
): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  const frontmatter = markdown.match(
    /^(---|\+\+\+)\r?\n[\s\S]*?\r?\n\1(?=\r?\n|$)/,
  );
  if (frontmatter) {
    ranges.push([0, frontmatter[0].length]);
  }
  const root = markdownRoot(markdown, parse);
  if (root) {
    visitMarkdownAst(root, (node) => {
      if (!["code", "inlineCode", "html"].includes(node.type)) {
        return;
      }
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (start !== undefined && end !== undefined) {
        ranges.push([start, end]);
      }
    });
  }
  return mergeRanges(ranges);
}

export function protectedMarkdownDiagnosticRanges(
  markdown: string,
): Array<[number, number]> {
  const ranges = protectedMarkdownRanges(markdown);
  const root = markdownRoot(markdown);
  if (!root) {
    return ranges;
  }
  visitMarkdownAst(root, (node) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) {
      return;
    }
    if (node.type === "definition") {
      ranges.push([start, end]);
      return;
    }
    if (node.type !== "link" && node.type !== "image") {
      return;
    }
    const source = markdown.slice(start, end);
    if (source.startsWith("<") && source.endsWith(">")) {
      ranges.push([start, end]);
      return;
    }
    const destinationStart = inlineLinkDestinationStart(source);
    if (destinationStart !== null) {
      ranges.push([start + destinationStart, end]);
    }
  });
  return mergeRanges(ranges);
}

function inlineLinkDestinationStart(source: string): number | null {
  const labelStart = source.startsWith("![")
    ? 2
    : source.startsWith("[")
      ? 1
      : -1;
  if (labelStart < 0) {
    return null;
  }
  let nestedBrackets = 0;
  let codeTicks = 0;
  for (let index = labelStart; index < source.length - 1; index += 1) {
    if (source[index] === "`" && !isEscapedAt(source, index)) {
      let runLength = 1;
      while (source[index + runLength] === "`") {
        runLength += 1;
      }
      if (codeTicks === 0) {
        codeTicks = runLength;
      } else if (codeTicks === runLength) {
        codeTicks = 0;
      }
      index += runLength - 1;
      continue;
    }
    if (codeTicks > 0 || isEscapedAt(source, index)) {
      continue;
    }
    if (source[index] === "[") {
      nestedBrackets += 1;
      continue;
    }
    if (source[index] !== "]") {
      continue;
    }
    if (nestedBrackets > 0) {
      nestedBrackets -= 1;
      continue;
    }
    if (source[index + 1] === "(") {
      return index + 2;
    }
  }
  return null;
}

function mergeRanges(ranges: Array<[number, number]>): Array<[number, number]> {
  const merged: Array<[number, number]> = [];
  for (const range of ranges.sort((left, right) => left[0] - right[0])) {
    const previous = merged[merged.length - 1];
    if (previous && range[0] <= previous[1]) {
      previous[1] = Math.max(previous[1], range[1]);
    } else {
      merged.push([...range]);
    }
  }
  return merged;
}

function syntheticRelativeHref(value: string): string {
  return decodedLinkTarget(value)
    .replace(/^https?:\/\//i, "")
    .replace(/\/$/, "");
}

function decodedLinkTarget(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/** A list of links between two TOC markers, as Rich mode shows it. */
export interface GeneratedToc {
  links: string[];
  itemCount: number;
  /** Which of the lists that are not inside another block it is. */
  listIndex: number;
}

export function findGeneratedTocs(markdown: string, parse: MarkdownParser = parseMarkdown): GeneratedToc[] {
  if (!markdown.includes("<!-- toc -->")) return [];
  const blocks = parse(markdown).children as MarkdownAstNode[];
  const isMarker = (node: MarkdownAstNode | undefined, value: string) =>
    node?.type === "html" && node.value?.trim() === value;
  const tocs: GeneratedToc[] = [];
  let listIndex = -1;
  blocks.forEach((node, index) => {
    if (node.type !== "list") return;
    listIndex += 1;
    if (
      isMarker(blocks[index - 1], "<!-- toc -->") &&
      isMarker(blocks[index + 1], "<!-- /toc -->") &&
      isLinkOnlyTocList(node)
    ) {
      tocs.push({ links: markdownListLinks(node), itemCount: node.children!.length, listIndex });
    }
  });
  return tocs;
}

export interface RichMarkdownBlocker {
  /** Sentence fragment naming the syntax, such as "a math block". */
  reason: string;
  line: number;
  /** Rich mode cannot show the note at all. Otherwise it shows this part as source. */
  sourceOnly: boolean;
}

export const UNSUPPORTED_HTML = "unsupported HTML";

/**
 * Names the syntax that Rich mode cannot show, and where it is. Syntax that
 * keeps the whole note in Source mode comes first.
 */
export function findRichMarkdownBlockers(
  markdown: string,
  parse: MarkdownParser = createMarkdownParser(),
): RichMarkdownBlocker[] {
  const html = markdown.includes("<") ? unsupportedHtml(parse(markdown)) : [];
  return [
    ...findMathBlocks(markdown, parse),
    ...html.filter(({ node }) => node.type === "html").map(({ line }) =>
      ({ reason: UNSUPPORTED_HTML, line, sourceOnly: false })),
    ...matchesOutsideCode(markdown, parse, /^[ \t>]*:{3,}([A-Za-z][\w-]*)/gm)
      .filter(({ match }) => !isAlertType(match[1]))
      .map(({ start }) => ({ reason: "an unknown ::: block", line: lineAt(markdown, start), sourceOnly: false })),
  ].sort((left, right) => Number(right.sourceOnly) - Number(left.sourceOnly) || left.line - right.line);
}

/** Rich mode keeps math as source, but only when Markdown reads it as one paragraph. */
function findMathBlocks(markdown: string, parse: MarkdownParser): RichMarkdownBlocker[] {
  if (!markdown.includes("$$")) return [];
  const paragraphs: Array<[number, number]> = [];
  visitMarkdownAst(parse(markdown), ({ type, position }) => {
    if (type === "paragraph" && position) paragraphs.push([position.start.offset!, position.end.offset!]);
  });
  const index = createRangeIndex(paragraphs);
  return matchesOutsideCode(markdown, parse, /(?:^|\n)[ \t>]*\$\$[\s\S]*?\$\$/g).map(({ start, end }) => ({
    reason: "a math block",
    line: lineAt(markdown, start),
    sourceOnly: !rangeContains(index, start, end),
  }));
}

function matchesOutsideCode(markdown: string, parse: MarkdownParser, pattern: RegExp) {
  let code: RangeIndex | null = null;
  return [...markdown.matchAll(pattern)].flatMap((match) => {
    code ??= createRangeIndex(markdownCodeRanges(markdown, parse));
    const end = match.index + match[0].length;
    const start = end - match[0].replace(/^[\s>]+/, "").length;
    return rangeContains(code, start, end) ? [] : [{ match, start, end }];
  });
}

function lineAt(markdown: string, offset: number): number {
  return markdown.slice(0, offset).split(/\r\n|\r|\n/).length;
}

function markdownRoot(
  markdown: string,
  parse: MarkdownParser = parseMarkdown,
): MarkdownAstNode | null {
  try {
    return parse(markdown) as MarkdownAstNode;
  } catch {
    return null;
  }
}

function markdownListLinks(list: MarkdownAstNode): string[] {
  const links: string[] = [];
  visitMarkdownAst(list, (node) => {
    if (node.type === "link" && node.url) {
      links.push(node.url);
    }
  });
  return links;
}

function isLinkOnlyTocList(list: MarkdownAstNode): boolean {
  return (
    list.type === "list" &&
    (list.children?.length ?? 0) > 0 &&
    (list.children ?? []).every(isLinkOnlyTocItem)
  );
}

function isLinkOnlyTocItem(item: MarkdownAstNode): boolean {
  if (item.type !== "listItem") {
    return false;
  }
  let linkParagraphs = 0;
  for (const child of item.children ?? []) {
    if (child.type === "list") {
      if (!isLinkOnlyTocList(child)) {
        return false;
      }
      continue;
    }
    if (child.type !== "paragraph") {
      return false;
    }
    const contents = child.children ?? [];
    if (
      contents.length !== 1 ||
      contents[0].type !== "link" ||
      !contents[0].url
    ) {
      return false;
    }
    linkParagraphs += 1;
  }
  return linkParagraphs === 1;
}

interface MarkdownAstNode {
  type: string;
  url?: string;
  value?: string;
  alt?: string | null;
  children?: MarkdownAstNode[];
  position?: {
    start: { offset?: number };
    end: { offset?: number };
  };
}

function isEscapedAt(value: string, index: number): boolean {
  let backslashes = 0;
  for (
    let cursor = index - 1;
    cursor >= 0 && value[cursor] === "\\";
    cursor -= 1
  ) {
    backslashes += 1;
  }
  return backslashes % 2 === 1;
}

function visitMarkdownAst(
  node: MarkdownAstNode,
  visit: (node: MarkdownAstNode) => void,
) {
  visit(node);
  for (const child of node.children ?? []) {
    visitMarkdownAst(child, visit);
  }
}


export interface MarkdownBoundaryWhitespace {
  leading: string;
  trailing: string;
}

export function captureMarkdownBoundaryWhitespace(
  markdown: string,
): MarkdownBoundaryWhitespace {
  if (!markdown.trim()) {
    return { leading: "", trailing: "" };
  }
  return {
    leading: markdown.match(/^\s*/)?.[0] ?? "",
    trailing: markdown.match(/\s*$/)?.[0] ?? "",
  };
}

export function restoreMarkdownBoundaryWhitespace(
  markdown: string,
  boundary: MarkdownBoundaryWhitespace,
): string {
  const content = markdown.trim();
  return content ? `${boundary.leading}${content}${boundary.trailing}` : "";
}

interface Fence {
  character: "`" | "~";
  length: number;
}

function isFenceLine(line: string): boolean {
  return /^ {0,3}(`{3,}|~{3,})/.test(line);
}

function updateFence(line: string, current: Fence | null): Fence | null {
  const match = line.match(/^ {0,3}(`{3,}|~{3,})/);
  if (!match) {
    return current;
  }
  const marker = match[1];
  const character = marker[0] as Fence["character"];
  if (!current) {
    return { character, length: marker.length };
  }
  return current.character === character && marker.length >= current.length
    ? null
    : current;
}

function isIndentedCode(line: string): boolean {
  return /^(?: {4}|\t)/.test(line);
}

function normalizedRenderedHref(value: string): string {
  if (/^[/.#]/.test(value)) {
    return value;
  }
  try {
    return new URL(
      /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`,
    ).href.replace(/\/$/, "");
  } catch {
    return value;
  }
}
