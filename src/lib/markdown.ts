import { fromMarkdown } from "mdast-util-from-markdown";
import type { HeadingItem } from "../types";
import { isRichSafeStandardMarkdownAngle } from "./mdxCompatibility";
import { maskSafeRichHtml } from "./safeRichHtml";
import { maskReferenceDefinitions } from "./referenceMarkdown";
import { normalizeTag } from "./tagColors";
import type { MarkdownViewMode } from "./markdownView";
import { createMarkdownParser, type MarkdownParser } from "./markdownParser";

const CALLOUT_TYPES = "warning|info|danger|note|tip|caution";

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
      new RegExp(
        `^(\\s*)>\\s*(?:!\\[(${CALLOUT_TYPES})\\]|\\[!(${CALLOUT_TYPES})\\])\\s*$`,
        "i",
      ),
    );
    if (!match) {
      output.push(lines[index]);
      continue;
    }

    const indent = match[1];
    const sourceType = (match[2] ?? match[3]).toLowerCase();
    const directiveType = sourceType === "warning" ? "caution" : sourceType;
    const body: string[] = [];
    let cursor = index + 1;
    while (cursor < lines.length) {
      if (!lines[cursor].startsWith(indent)) {
        break;
      }
      const quote = lines[cursor].slice(indent.length).match(/^>\s?(.*)$/);
      if (!quote) {
        break;
      }
      body.push(quote[1]);
      cursor += 1;
    }
    output.push(
      `${indent}:::${directiveType}`,
      ...body.map((line) => `${indent}${line}`),
      `${indent}:::`,
    );
    index = cursor - 1;
  }

  return output.join("\n");
}

export function markdownEditorSource(
  markdown: string,
  parse: MarkdownParser = fromMarkdown,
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
  parse: MarkdownParser = fromMarkdown,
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
  parse: MarkdownParser = fromMarkdown,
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
      new RegExp(`^(\\s*):::(${CALLOUT_TYPES})\\s*$`, "i"),
    );
    if (!match) {
      output.push(lines[index]);
      continue;
    }

    const indent = match[1];
    const directiveType = match[2].toLowerCase();
    const sourceType = directiveType === "caution" ? "warning" : directiveType;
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
      `${indent}>![${sourceType}]`,
      ...body.map((line) =>
        line ? `${indent}> ${line}` : `${indent}>`,
      ),
    );
    index = cursor;
  }

  return output.join("\n");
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

export function restoreRichTextTagSyntax(markdown: string): string {
  return markdown.replace(
    /(^|[\s([{'"*~])\\#(?=[\p{L}\p{N}\p{M}_/-])/gmu,
    "$1#",
  );
}

export function restoreRichTextLiteralPunctuation(
  markdown: string,
  protectedLiterals?: (line: string) => Array<{ from: number; to: number }>,
): string {
  return markdown
    .split("\n")
    .map((line) => {
      let restored = line;
      if ((restored.match(/~/gu)?.length ?? 0) === 1) {
        restored = restored.replace(/(^|[^\\])\\~/u, "$1~");
      }
      restored = restored
        .replace(/(^|[^\\])\\>(?=[<=>])/gu, "$1>")
        .replace(/([<>])\\=/gu, "$1=");
      const protectedRanges = protectedLiterals?.(restored) ?? [];
      return restored.replace(
        /(?:&#x26;|&#38;|&amp;)/giu,
        (entity, offset: number, source: string) => {
          if (protectedRanges.some((range) => offset >= range.from && offset + entity.length <= range.to)) return entity;
          const following = source.slice(offset + entity.length);
          return /^(?:#\d+|#x[\da-f]+|[a-z][a-z\d]+);/iu.test(following)
            ? entity
            : "&";
        },
      );
    })
    .join("\n");
}

export function restoreRichTextBoundarySpaces(
  markdown: string,
  parse: MarkdownParser = fromMarkdown,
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
  parse: MarkdownParser = fromMarkdown,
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
      fromMarkdown(markdown) as unknown as HeadingAstNode,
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
  parse: MarkdownParser = fromMarkdown,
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

function markdownNodeText(node: HeadingAstNode): string {
  if (typeof node.value === "string") {
    return node.type === "html"
      ? node.value.replace(/<[^>]*>/g, "")
      : node.value;
  }
  if (typeof node.alt === "string") {
    return node.alt;
  }
  if (node.type === "break") {
    return " ";
  }
  return (node.children ?? []).map(markdownNodeText).join("");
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
  parse: MarkdownParser = fromMarkdown,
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
  parse: MarkdownParser = fromMarkdown,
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

export interface TocMarkerSnapshot {
  blocks: Array<{
    links: string[];
    items: string[];
    listOrdinal: number;
    itemOrdinal: number;
    rootListCount: number;
    rootItemCount: number;
    previousContext: string | null;
    nextContext: string | null;
  }>;
}

export function captureTocMarkers(
  markdown: string,
  parse: MarkdownParser = fromMarkdown,
): TocMarkerSnapshot {
  return { blocks: validTocBlocks(markdown, parse).map((block) => block.snapshot) };
}

export function restoreTocMarkers(
  markdown: string,
  snapshot: TocMarkerSnapshot,
  parse: MarkdownParser = fromMarkdown,
): string {
  if (
    snapshot.blocks.length === 0 ||
    /^<!-- \/?toc -->\r?$/m.test(markdown)
  ) {
    return markdown;
  }
  const lists = rootMarkdownLists(markdown, markdownRoot(markdown, parse));
  const claimed: ClaimedListRange[] = [];
  const insertions: Array<{ start: number; end: number }> = [];
  for (const block of snapshot.blocks) {
    let index = -1;
    let startItem = 0;
    let endItem = 0;
    const ordinalCandidate = lists[block.listOrdinal];
    const ordinalItemCount = listItems(ordinalCandidate?.node).length;
    if (
      ordinalCandidate &&
      isListRangeAvailable(
        claimed,
        block.listOrdinal,
        0,
        ordinalItemCount,
      ) &&
      ((lists.length === block.rootListCount &&
        (sameLinks(markdownListLinks(ordinalCandidate.node), block.links) ||
          lists.length === 1)) ||
        sameTocContext(ordinalCandidate, block))
    ) {
      index = block.listOrdinal;
      endItem = ordinalItemCount;
    }
    if (index < 0) {
      const exactMatches = lists
        .map((list, candidateIndex) => ({ list, candidateIndex }))
        .filter(
          ({ list, candidateIndex }) =>
            isListRangeAvailable(
              claimed,
              candidateIndex,
              0,
              listItems(list.node).length,
            ) &&
            verifiedTocMatch(list, block),
        );
      if (exactMatches.length === 1) {
        index = exactMatches[0].candidateIndex;
        endItem = listItems(exactMatches[0].list.node).length;
      }
    }
    if (index < 0) {
      const contextMatches = lists
        .map((list, candidateIndex) => ({ list, candidateIndex }))
        .filter(
          ({ list, candidateIndex }) =>
            isListRangeAvailable(
              claimed,
              candidateIndex,
              0,
              listItems(list.node).length,
            ) && sameTocContext(list, block),
        );
      if (contextMatches.length === 1) {
        index = contextMatches[0].candidateIndex;
        endItem = listItems(contextMatches[0].list.node).length;
      }
    }
    let start = lists[index]?.node.position?.start.offset;
    let end = lists[index]?.node.position?.end.offset;
    if (
      index < 0 &&
      rootListItemCount(lists) >= block.rootItemCount
    ) {
      const segment = matchingTocSegments(lists, block, claimed).sort(
        (left, right) =>
          Math.abs(left.itemOrdinal - block.itemOrdinal) -
            Math.abs(right.itemOrdinal - block.itemOrdinal) ||
          left.itemOrdinal - right.itemOrdinal,
      )[0];
      if (segment) {
        index = segment.listIndex;
        start = segment.start;
        end = segment.end;
        startItem = segment.startItem;
        endItem = segment.endItem;
      }
    }
    if (index < 0 || start === undefined || end === undefined) {
      continue;
    }
    claimed.push({ listIndex: index, startItem, endItem });
    insertions.push({ start, end });
  }
  let restored = markdown;
  for (const insertion of insertions.sort((left, right) => right.start - left.start)) {
    restored = `${restored.slice(0, insertion.start)}<!-- toc -->\n${restored.slice(
      insertion.start,
      insertion.end,
    )}\n<!-- /toc -->${restored.slice(insertion.end)}`;
  }
  return restored;
}

export function applyTocMarkerViewChange(
  markdown: string,
  snapshot: TocMarkerSnapshot,
  viewMode: MarkdownViewMode,
  parse: MarkdownParser = createMarkdownParser(),
): { markdown: string; snapshot: TocMarkerSnapshot } {
  if (viewMode === "source") {
    return { markdown, snapshot: captureTocMarkers(markdown, parse) };
  }
  const restored = restoreTocMarkers(markdown, snapshot, parse);
  return { markdown: restored, snapshot: captureTocMarkers(restored, parse) };
}

export interface RichMarkdownBlocker {
  /** Sentence fragment naming the syntax, such as "a footnote". */
  reason: string;
  line: number;
}

const RICH_DIRECTIVES = new Set(["note", "tip", "danger", "info", "caution"]);

export function hasUnsupportedRichMarkdown(
  markdown: string,
  parse: MarkdownParser = createMarkdownParser(),
): boolean {
  return findRichMarkdownBlocker(markdown, parse) !== null;
}

/** Names the first check that keeps a note in Source mode, and where. */
export function findRichMarkdownBlocker(
  markdown: string,
  parse: MarkdownParser = createMarkdownParser(),
): RichMarkdownBlocker | null {
  const referenceSafeMarkdown = markdown.includes("<")
    ? maskReferenceDefinitions(markdown, parse)
    : markdown;
  let codeIndex: RangeIndex | null = null;
  const outsideCode = (pattern: RegExp, accept?: (match: RegExpMatchArray) => boolean) => {
    for (const match of markdown.matchAll(pattern)) {
      codeIndex ??= createRangeIndex(markdownCodeRanges(markdown, parse));
      if (
        !rangeContains(codeIndex, match.index, match.index + match[0].length) &&
        (!accept || accept(match))
      ) {
        return match.index + (match[0].length - match[0].trimStart().length);
      }
    }
    return null;
  };
  const checks: Array<[reason: string, find: () => number | null]> = [
    ["a footnote", () => outsideCode(/\[\^[^\]]+\]/g)],
    ["an HTML comment", () => findUnsupportedHtmlComment(markdown, parse)],
    ["an escaped angle bracket", () => findEscapedAngleSyntax(referenceSafeMarkdown, parse)],
    ["an angle bracket in a note with collapsible details", () =>
      findDetailsMdxIncompatibleAngle(referenceSafeMarkdown, parse)],
    ["indented code in a note with collapsible details", () =>
      findDetailsMdxIncompatibleCode(referenceSafeMarkdown, parse)],
    ["a reference-style image", () => findUnsupportedReferenceImage(markdown, parse)],
    ["HTML or an angle-bracket link", () =>
      findUnsafeAngleSyntax(
        maskSafeRichHtml(
          maskSupportedDetailsTags(referenceSafeMarkdown, parse),
          parse,
        ),
        parse,
      )],
    ["a math block", () => outsideCode(/(?:^|\n)\s*\$\$[\s\S]*?\$\$/g)],
    ["a math expression", () =>
      outsideCode(/\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]/g)],
    ["an escaped hashtag", () => outsideCode(/\\#(?=[\p{L}\p{N}\p{M}_/-])/gu)],
    ["an unknown ::: block", () =>
      outsideCode(/^[ \t>]*:{3,}[ \t]*([A-Za-z][\w-]*)/gm, (match) =>
        !RICH_DIRECTIVES.has(match[1]))],
  ];
  for (const [reason, find] of checks) {
    const offset = find();
    if (offset !== null) {
      return { reason, line: markdown.slice(0, offset).split(/\r\n|\r|\n/).length };
    }
  }
  return null;
}

function markdownCodeRanges(
  markdown: string,
  parse: MarkdownParser,
): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  const root = markdownRoot(markdown, parse);
  if (root) {
    visitMarkdownAst(root, (node) => {
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (
        (node.type === "code" || node.type === "inlineCode") &&
        start !== undefined &&
        end !== undefined
      ) {
        ranges.push([start, end]);
      }
    });
  }
  return ranges;
}

function findUnsupportedReferenceImage(
  markdown: string,
  parse: MarkdownParser,
): number | null {
  if (!markdown.includes("![")) return null;
  const root = markdownRoot(markdown, parse);
  let found: number | null = null;
  if (root) {
    visitMarkdownAst(root, (node) => {
      if (node.type === "imageReference") {
        found ??= node.position?.start.offset ?? 0;
      }
    });
  }
  return found;
}

export function hasSupportedDetailsMarkdown(
  markdown: string,
  parse: MarkdownParser = fromMarkdown,
): boolean {
  return richDetailsBlocks(markdown, parse).length > 0;
}

function findDetailsMdxIncompatibleAngle(
  markdown: string,
  parse: MarkdownParser,
): number | null {
  if (!hasSupportedDetailsMarkdown(markdown, parse)) {
    return null;
  }
  const masked = maskSupportedDetailsTags(markdown, parse);
  const protectedRanges: Array<[number, number]> = [];
  visitMarkdownAst(parse(masked), (node) => {
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) {
      return;
    }
    if (node.type === "code" || node.type === "inlineCode") {
      protectedRanges.push([start, end]);
    } else if (node.type === "link") {
      const range = angleLinkDestinationRange(masked, node, start, end);
      if (range) {
        protectedRanges.push(range);
      }
    }
  });
  const protectedIndex = createRangeIndex(protectedRanges);
  for (const match of masked.matchAll(/</g)) {
    const offset = match.index ?? 0;
    if (
      rangeContains(protectedIndex, offset, offset + 1) ||
      masked.startsWith("<!--", offset)
    ) {
      continue;
    }
    return offset;
  }
  return null;
}

function findDetailsMdxIncompatibleCode(
  markdown: string,
  parse: MarkdownParser,
): number | null {
  if (!hasSupportedDetailsMarkdown(markdown, parse)) {
    return null;
  }
  const root = markdownRoot(markdown, parse);
  if (!root) {
    return 0;
  }
  let incompatible: number | null = null;
  visitMarkdownAst(root, (node) => {
    if (incompatible !== null || node.type !== "code") {
      return;
    }
    const start = node.position?.start.offset;
    const end = node.position?.end.offset;
    if (start === undefined || end === undefined) {
      incompatible = 0;
      return;
    }
    if (/^(?: {4}|\t)/.test(markdown.slice(start, end))) incompatible = start;
  });
  return incompatible;
}

function maskSupportedDetailsTags(
  markdown: string,
  parse: MarkdownParser,
): string {
  return replaceRichDetailsBlocks(
    markdown,
    (block) =>
      block.replace(/<\/?(?:details|summary)(?: open)?>/g, (tag) =>
        " ".repeat(tag.length),
      ),
    parse,
  );
}

/** Blanks the HTML and link definitions Rich mode can show, keeping offsets. */
export function maskSupportedRichMarkup(
  markdown: string,
  parse: MarkdownParser,
): string {
  const masked = maskSupportedDetailsTags(
    maskReferenceDefinitions(markdown, parse),
    parse,
  );
  // Next to collapsible details, no other HTML can be shown.
  return hasSupportedDetailsMarkdown(markdown, parse)
    ? masked
    : maskSafeRichHtml(masked, parse);
}

interface RichDetailsBlock {
  start: number;
  end: number;
  value: string;
}

function richDetailsBlocks(
  markdown: string,
  parse: MarkdownParser,
): RichDetailsBlock[] {
  if (!markdown.includes("<details")) return [];
  const blocks: RichDetailsBlock[] = [];
  const codeRanges: Array<[number, number]> = [];
  const root = markdownRoot(markdown, parse);
  if (root) {
    visitMarkdownAst(root, (node) => {
      if (node.type !== "code" && node.type !== "inlineCode") {
        return;
      }
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (start !== undefined && end !== undefined) {
        codeRanges.push([start, end]);
      }
    });
  }
  const codeIndex = createRangeIndex(codeRanges);
  const closingPattern = /^<\/details>[ \t]*$/gm;
  for (const opening of markdown.matchAll(/^<details(?: open)?>[ \t]*$/gm)) {
    const start = opening.index ?? 0;
    if (rangeContains(codeIndex, start, start + opening[0].length)) {
      continue;
    }
    const summary = /^\r?\n(?:[ \t]*<summary>[^\r\n<>]*<\/summary>[ \t]*|[ \t]*<summary>[ \t]*\r?\n[ \t]+[^\r\n<>]*\r?\n[ \t]*<\/summary>[ \t]*)\r?\n/.exec(
      markdown.slice(start + opening[0].length),
    );
    if (!summary) {
      continue;
    }
    const contentStart = start + opening[0].length + summary[0].length;
    closingPattern.lastIndex = contentStart;
    let closing = closingPattern.exec(markdown);
    while (
      closing &&
      rangeContains(
        codeIndex,
        closing.index,
        closing.index + closing[0].length,
      )
    ) {
      closing = closingPattern.exec(markdown);
    }
    if (!closing) {
      continue;
    }
    const end = closing.index + closing[0].length;
    const value = markdown.slice(start, end);
    const tags = [
      ...value.matchAll(/<\/?(?:details|summary)\b[^>]*>/g),
    ]
      .filter((tag) => {
        const tagStart = start + (tag.index ?? 0);
        return !rangeContains(
          codeIndex,
          tagStart,
          tagStart + tag[0].length,
        );
      })
      .map((tag) => tag[0]);
    if (
      rangeContains(codeIndex, start, end) ||
      tags.length !== 4 ||
      !/^<details(?: open)?>$/.test(tags[0]) ||
      tags[1] !== "<summary>" ||
      tags[2] !== "</summary>" ||
      tags[3] !== "</details>"
    ) {
      continue;
    }
    blocks.push({
      start,
      end,
      value,
    });
  }
  return blocks;
}

function replaceRichDetailsBlocks(
  markdown: string,
  replace: (block: string) => string,
  parse: MarkdownParser,
): string {
  const blocks = richDetailsBlocks(markdown, parse);
  let output = "";
  let cursor = 0;
  for (const block of blocks) {
    output += markdown.slice(cursor, block.start);
    output += replace(block.value);
    cursor = block.end;
  }
  return output + markdown.slice(cursor);
}

function findUnsupportedHtmlComment(
  markdown: string,
  parse: MarkdownParser,
): number | null {
  if (!markdown.includes("<!--")) {
    return null;
  }
  const allowedMarkers = new Set(
    validTocBlocks(markdown, parse).flatMap((block) =>
      block.markerRanges.map(([start, end]) => `${start}:${end}`),
    ),
  );
  const root = markdownRoot(markdown, parse);
  if (!root) {
    return markdown.indexOf("<!--");
  }
  let unsupported: number | null = null;
  visitMarkdownAst(root, (node) => {
    if (
      node.type === "html" &&
      node.value?.trimStart().startsWith("<!--")
    ) {
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (
        start === undefined ||
        end === undefined ||
        !allowedMarkers.has(`${start}:${end}`)
      ) {
        unsupported ??= start ?? 0;
      }
    }
  });
  return unsupported;
}

interface TocBlock {
  snapshot: TocMarkerSnapshot["blocks"][number];
  markerRanges: Array<[number, number]>;
}

interface RootMarkdownList {
  node: MarkdownAstNode;
  readonly previousContext: string | null;
  readonly nextContext: string | null;
}

function validTocBlocks(markdown: string, parse: MarkdownParser): TocBlock[] {
  if (!markdown.includes("<!-- toc -->")) return [];
  const root = markdownRoot(markdown, parse);
  if (!root) {
    return [];
  }
  const rootLists = rootMarkdownLists(markdown, root);
  const blocks: TocBlock[] = [];
  const markerPattern =
    /^<!-- toc -->\r?\n([\s\S]*?)^<!-- \/toc -->\r?(?=\n|$)/gm;
  for (const match of markdown.matchAll(markerPattern)) {
    const bodyRoot = markdownRoot(match[1], parse);
    const bodyChildren = bodyRoot?.children ?? [];
    if (bodyChildren.length !== 1 || bodyChildren[0].type !== "list") {
      continue;
    }
    if (!isLinkOnlyTocList(bodyChildren[0])) {
      continue;
    }
    const links = markdownListLinks(bodyChildren[0]);
    if (links.length === 0) {
      continue;
    }
    const blockStart = match.index ?? 0;
    const closingOffset = match[0].lastIndexOf("<!-- /toc -->");
    const bodyStart = blockStart + match[0].indexOf(match[1]);
    const bodyEnd = blockStart + closingOffset;
    const listOrdinal = rootLists.findIndex((list) => {
      const start = list.node.position?.start.offset;
      const end = list.node.position?.end.offset;
      return (
        start !== undefined &&
        end !== undefined &&
        start >= bodyStart &&
        end <= bodyEnd
      );
    });
    if (listOrdinal < 0) {
      continue;
    }
    const list = rootLists[listOrdinal];
    blocks.push({
      snapshot: {
        links,
        items: listItemFingerprints(bodyChildren[0]),
        listOrdinal,
        itemOrdinal: rootLists
          .slice(0, listOrdinal)
          .reduce(
            (count, candidate) => count + listItems(candidate.node).length,
            0,
          ),
        rootListCount: rootLists.length,
        rootItemCount: rootListItemCount(rootLists),
        previousContext: list.previousContext,
        nextContext: list.nextContext,
      },
      markerRanges: [
        [blockStart, blockStart + "<!-- toc -->".length],
        [
          blockStart + closingOffset,
          blockStart + closingOffset + "<!-- /toc -->".length,
        ],
      ],
    });
  }
  return blocks;
}

function markdownRoot(
  markdown: string,
  parse: MarkdownParser = fromMarkdown,
): MarkdownAstNode | null {
  try {
    return parse(markdown) as MarkdownAstNode;
  } catch {
    return null;
  }
}

function rootMarkdownLists(
  markdown: string,
  parsedRoot = markdownRoot(markdown),
): RootMarkdownList[] {
  const children = parsedRoot?.children ?? [];
  return children.flatMap((node, index) =>
    node.type === "list"
      ? [
          {
            node,
            // Read for a few lists only, also in a note with thousands of them.
            get previousContext() { return neighboringBlockSignature(children, index, -1); },
            get nextContext() { return neighboringBlockSignature(children, index, 1); },
          },
        ]
      : [],
  );
}

function neighboringBlockSignature(
  children: MarkdownAstNode[],
  index: number,
  direction: -1 | 1,
): string | null {
  for (
    let candidate = index + direction;
    candidate >= 0 && candidate < children.length;
    candidate += direction
  ) {
    if (isTocMarkerNode(children[candidate])) {
      continue;
    }
    return markdownBlockSignature(children[candidate]);
  }
  return null;
}

function isTocMarkerNode(node: MarkdownAstNode): boolean {
  return (
    node.type === "html" &&
    (node.value === "<!-- toc -->" || node.value === "<!-- /toc -->")
  );
}

function markdownBlockSignature(node: MarkdownAstNode): string {
  return `${node.type}:${markdownAstText(node).trim().slice(0, 256)}:${markdownListLinks(
    node,
  ).join("\u0000")}`;
}

function markdownAstText(node: MarkdownAstNode): string {
  if (typeof node.value === "string") {
    return node.value;
  }
  if (typeof node.alt === "string") {
    return node.alt;
  }
  return (node.children ?? []).map(markdownAstText).join("");
}

function sameTocContext(
  candidate: RootMarkdownList,
  block: TocMarkerSnapshot["blocks"][number],
): boolean {
  const hasContext =
    block.previousContext !== null || block.nextContext !== null;
  return (
    hasContext &&
    candidate.previousContext === block.previousContext &&
    candidate.nextContext === block.nextContext
  );
}

function verifiedTocMatch(
  candidate: RootMarkdownList,
  block: TocMarkerSnapshot["blocks"][number],
): boolean {
  const linksMatch = sameLinks(markdownListLinks(candidate.node), block.links);
  const hasContext =
    block.previousContext !== null || block.nextContext !== null;
  return linksMatch && (!hasContext || sameTocContext(candidate, block));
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

function listItemFingerprints(list: MarkdownAstNode): string[] {
  return listItems(list).map(
      (item) =>
        `${markdownAstText(item).trim()}\u0001${markdownListLinks(item).join(
          "\u0000",
        )}`,
  );
}

interface ClaimedListRange {
  listIndex: number;
  startItem: number;
  endItem: number;
}

function matchingTocSegments(
  lists: RootMarkdownList[],
  block: TocMarkerSnapshot["blocks"][number],
  claimed: ClaimedListRange[],
): Array<{
  listIndex: number;
  start: number;
  end: number;
  startItem: number;
  endItem: number;
  itemOrdinal: number;
}> {
  const matches: Array<{
    listIndex: number;
    start: number;
    end: number;
    startItem: number;
    endItem: number;
    itemOrdinal: number;
  }> = [];
  let precedingItems = 0;
  for (const [listIndex, list] of lists.entries()) {
    const items = listItems(list.node);
    const fingerprints = listItemFingerprints(list.node);
    for (
      let startIndex = 0;
      startIndex + block.items.length <= fingerprints.length;
      startIndex += 1
    ) {
      if (
        !isListRangeAvailable(
          claimed,
          listIndex,
          startIndex,
          startIndex + block.items.length,
        ) ||
        !block.items.every(
          (fingerprint, offset) =>
            fingerprint === fingerprints[startIndex + offset],
        )
      ) {
        continue;
      }
      const first = items[startIndex]?.position?.start.offset;
      const last =
        items[startIndex + block.items.length - 1]?.position?.end.offset;
      if (first !== undefined && last !== undefined) {
        matches.push({
          listIndex,
          start: first,
          end: last,
          startItem: startIndex,
          endItem: startIndex + block.items.length,
          itemOrdinal: precedingItems + startIndex,
        });
      }
    }
    precedingItems += items.length;
  }
  return matches;
}

function listItems(list?: MarkdownAstNode): MarkdownAstNode[] {
  return (list?.children ?? []).filter((child) => child.type === "listItem");
}

function rootListItemCount(lists: RootMarkdownList[]): number {
  return lists.reduce(
    (count, list) => count + listItems(list.node).length,
    0,
  );
}

function isListRangeAvailable(
  claimed: ClaimedListRange[],
  listIndex: number,
  startItem: number,
  endItem: number,
): boolean {
  return !claimed.some(
    (range) =>
      range.listIndex === listIndex &&
      startItem < range.endItem &&
      endItem > range.startItem,
  );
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

function sameLinks(left: string[], right: string[]): boolean {
  return (
    left.length === right.length &&
    left.every((link, index) => link === right[index])
  );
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

function findUnsafeAngleSyntax(
  markdown: string,
  parse: MarkdownParser,
): number | null {
  if (!/<(?!\!--)/.test(markdown)) return null;
  const matches = [
    ...markdown.matchAll(/<\/?[a-z][^<>]*>/gi),
    ...markdown.matchAll(/<![a-z][^<>]*>/gi),
    ...markdown.matchAll(
      /<(?:https?:\/\/|mailto:|tel:|[^<>\s]+@)[^<>\n]*>/gi,
    ),
    ...markdown.matchAll(/<[a-z][^<>\n]*(?=\n|$)/gi),
    ...markdown.matchAll(/<(?!\!--)[^<>\n]+>/g),
  ];
  try {
    const allowedRanges = new Set<string>();
    const literalRanges: Array<[number, number]> = [];
    const textRanges: Array<[number, number]> = [];
    const codeRanges: Array<[number, number]> = [];
    const literalHtmlOpenTags = new Set<string>();
    let unsafeHtml: number | null = null;
    visitMarkdownAst(parse(markdown), (node) => {
      const start = node.position?.start.offset;
      const end = node.position?.end.offset;
      if (start === undefined || end === undefined) {
        return;
      }
      if (node.type === "code" || node.type === "inlineCode") {
        codeRanges.push([start, end]);
      } else if (node.type === "text") {
        textRanges.push([start, end]);
      } else if (node.type === "link") {
        const range = angleLinkDestinationRange(markdown, node, start, end);
        if (range) {
          allowedRanges.add(`${range[0]}:${range[1]}`);
        }
      } else if (
        node.type === "html" &&
        node.value
      ) {
        if (node.value.trim().startsWith("<!--")) {
          return;
        }
        if (isRichSafeStandardMarkdownAngle(node.value)) {
          const value = node.value.trim();
          const closingTag = value.match(
            /^<\/([A-Za-z][A-Za-z0-9:-]*)\s*>/,
          )?.[1]?.toLowerCase();
          if (closingTag && literalHtmlOpenTags.has(closingTag)) {
            unsafeHtml ??= start;
            return;
          }
          const openingTag = value.match(
            /^<([A-Za-z][A-Za-z0-9:-]*)\b/,
          )?.[1]?.toLowerCase();
          if (openingTag) {
            if (/\/\s*>$/.test(value)) {
              unsafeHtml ??= start;
              return;
            }
            literalHtmlOpenTags.add(openingTag);
          }
          literalRanges.push([start, end]);
        } else {
          unsafeHtml ??= start;
        }
      }
    });
    if (unsafeHtml !== null) {
      return unsafeHtml;
    }
    const candidates = [
      ...new Map(
        matches
          .flatMap((match) =>
            match.index === undefined
              ? []
              : [{ index: match.index, value: match[0] }],
          )
          .map((match) => [
            `${match.index}:${match.value.length}`,
            match,
          ]),
      ).values(),
    ].sort((left, right) => left.index - right.index);
    if (candidates.length === 0) {
      return null;
    }
    const codeIndex = createRangeIndex(codeRanges);
    const literalIndex = createRangeIndex(literalRanges);
    const literalStarts = new Set(literalRanges.map(([start]) => start));
    const textIndex = createRangeIndex(textRanges);
    let scannedOffset = 0;
    let unclosedTagOffset = -1;
    for (const candidate of candidates) {
      while (scannedOffset < candidate.index) {
        const character = markdown[scannedOffset];
        if (character === "\n" || character === ">") {
          unclosedTagOffset = -1;
        } else if (
          character === "<" &&
          isPotentialTagStart(markdown, scannedOffset + 1)
        ) {
          unclosedTagOffset = scannedOffset;
        }
        scannedOffset += 1;
      }
      const candidateEnd = candidate.index + candidate.value.length;
      const range = `${candidate.index}:${candidateEnd}`;
      if (rangeContains(codeIndex, candidate.index, candidateEnd)) {
        continue;
      }
      if (allowedRanges.has(range)) {
        continue;
      }
      const literal =
        (rangeContains(literalIndex, candidate.index, candidateEnd) &&
          literalStarts.has(candidate.index)) ||
        (isRichSafeStandardMarkdownAngle(candidate.value) &&
          rangeContains(textIndex, candidate.index, candidateEnd));
      if (!literal || unclosedTagOffset >= 0) {
        return candidate.index;
      }
    }
    return null;
  } catch {
    return 0;
  }
}

function isPotentialTagStart(markdown: string, offset: number): boolean {
  const code = markdown.charCodeAt(offset);
  if (code === 47) {
    return isTagNameStartCode(markdown.charCodeAt(offset + 1));
  }
  return isTagNameStartCode(code);
}

function isTagNameStartCode(code: number): boolean {
  return (
    code === 36 ||
    code === 95 ||
    (code >= 65 && code <= 90) ||
    (code >= 97 && code <= 122)
  );
}

function findEscapedAngleSyntax(
  markdown: string,
  parse: MarkdownParser,
): number | null {
  if (!/\\+</.test(markdown)) {
    return null;
  }
  const protectedIndex = createRangeIndex(
    protectedMarkdownRanges(markdown, parse),
  );
  const escaped = [...markdown.matchAll(/\\+</g)].find((match) => {
    const angleOffset = (match.index ?? 0) + match[0].length - 1;
    return !rangeContains(protectedIndex, angleOffset, angleOffset + 1);
  });
  return escaped?.index ?? null;
}

interface RangeIndex {
  starts: number[];
  maxEnds: number[];
}

function createRangeIndex(ranges: Array<[number, number]>): RangeIndex {
  const sorted = [...ranges].sort(
    (left, right) => left[0] - right[0] || right[1] - left[1],
  );
  const starts: number[] = [];
  const maxEnds: number[] = [];
  let maxEnd = -1;
  for (const [start, end] of sorted) {
    starts.push(start);
    maxEnd = Math.max(maxEnd, end);
    maxEnds.push(maxEnd);
  }
  return { starts, maxEnds };
}

function rangeContains(
  index: RangeIndex,
  start: number,
  end: number,
): boolean {
  let low = 0;
  let high = index.starts.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (index.starts[middle] <= start) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }
  const candidate = low - 1;
  return candidate >= 0 && index.maxEnds[candidate] >= end;
}

function angleLinkDestinationRange(
  markdown: string,
  node: MarkdownAstNode,
  start: number,
  end: number,
): [number, number] | null {
  const source = markdown.slice(start, end);
  if (!source.startsWith("[")) {
    return null;
  }
  const ignoredRanges: Array<[number, number]> = [];
  collectLinkLabelIgnoredRanges(node, start, ignoredRanges);
  ignoredRanges.sort((left, right) => left[0] - right[0]);
  let ignoredIndex = 0;
  let depth = 1;
  for (let index = 1; index < source.length - 1; index += 1) {
    const ignored = ignoredRanges[ignoredIndex];
    if (ignored && index >= ignored[0]) {
      if (index < ignored[1]) {
        index = ignored[1] - 1;
        continue;
      }
      ignoredIndex += 1;
    }
    const character = source[index];
    if (
      (character !== "[" && character !== "]") ||
      isEscapedAt(source, index)
    ) {
      continue;
    }
    if (character === "[") {
      depth += 1;
      continue;
    }
    depth -= 1;
    if (depth !== 0 || source[index + 1] !== "(") {
      continue;
    }
    let destinationStart = index + 2;
    while (
      source[destinationStart] === " " ||
      source[destinationStart] === "\t"
    ) {
      destinationStart += 1;
    }
    if (source[destinationStart] !== "<") {
      return null;
    }
    const destinationEnd = source.indexOf(">", destinationStart + 1);
    if (
      destinationEnd < 0 ||
      source.slice(destinationStart + 1, destinationEnd).includes("\n")
    ) {
      return null;
    }
    const destination = source.slice(destinationStart + 1, destinationEnd);
    if (node.url !== undefined && destination !== node.url) {
      return null;
    }
    return [start + destinationStart, start + destinationEnd + 1];
  }
  return null;
}

function collectLinkLabelIgnoredRanges(
  node: MarkdownAstNode,
  linkStart: number,
  ranges: Array<[number, number]>,
) {
  for (const child of node.children ?? []) {
    const start = child.position?.start.offset;
    const end = child.position?.end.offset;
    if (
      start !== undefined &&
      end !== undefined &&
      (child.type === "inlineCode" ||
        child.type === "html" ||
        child.type === "image" ||
        child.type === "imageReference")
    ) {
      ranges.push([start - linkStart, end - linkStart]);
      continue;
    }
    collectLinkLabelIgnoredRanges(child, linkStart, ranges);
  }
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
