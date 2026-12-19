import type { Definition, FootnoteDefinition, Nodes, Root, RootContent } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFootnoteFromMarkdown } from "mdast-util-gfm-footnote";
import { gfmFootnote } from "micromark-extension-gfm-footnote";
import { mathFromMarkdown, mathSyntax } from "./mathMarkdown";

export type MarkdownParser = (source: string) => Root;

const FOOTNOTES = { extensions: [gfmFootnote()], mdastExtensions: [gfmFootnoteFromMarkdown()] };

/** Without footnotes, `[^1]: Text` would be read as the target of a link. */
export function parseMarkdown(source: string): Root {
  return fromMarkdown(source, FOOTNOTES);
}

const MATH = {
  extensions: [...FOOTNOTES.extensions, mathSyntax()],
  mdastExtensions: [...FOOTNOTES.mdastExtensions, mathFromMarkdown()],
};

/** For an editor that shows formulas. Without one, dollar signs are ordinary text. */
export function parseMathMarkdown(source: string): Root {
  return fromMarkdown(source, MATH);
}

const MIN_INCREMENTAL_LENGTH = 16 * 1024;
const MAX_RETAINED_TREES = 4;
const MAX_STEPS = 4;
const MAX_STEP_LINES = 12;

/**
 * Keeps the last few trees of one open large note so the next keystroke can
 * reparse only the blocks around the edit. Own one per mounted editor.
 */
export class MarkdownParseHistory {
  private entries: Array<{ source: string; root: Root }> = [];

  constructor(private readonly parseWhole: MarkdownParser = parseMarkdown) {}

  parse(source: string): Root {
    // Short fragments, such as a TOC body, share this parser with their note.
    if (source.length < MIN_INCREMENTAL_LENGTH) return this.parseWhole(source);
    const exact = this.entries.find((entry) => entry.source === source);
    if (exact) {
      this.retain(exact);
      return exact.root;
    }
    let base: { source: string; root: Root } | null = null;
    let change: TextChange | null = null;
    for (const entry of this.entries) {
      const candidate = textChange(entry.source, source);
      if (!change || changeSize(candidate) < changeSize(change)) {
        base = entry;
        change = candidate;
      }
    }
    const root =
      (base && change && changeSize(change) < source.length / 4
        ? reparseChangedBlocks(base.source, base.root, source, change, this.parseWhole)?.root
        : base && reparseDistantChanges(base.source, base.root, source, this.parseWhole)) ?? this.parseWhole(source);
    this.retain({ source, root });
    return root;
  }

  /** Releases the trees once the note itself is too short to need them. */
  noteChanged(source: string) {
    if (source.length < MIN_INCREMENTAL_LENGTH) this.entries = [];
  }

  private retain(entry: { source: string; root: Root }) {
    this.entries = [entry, ...this.entries.filter((item) => item !== entry)]
      .slice(0, MAX_RETAINED_TREES);
  }
}

// Scope this cache to one analysis or serialization. Only an explicit history
// carries trees from one edit to the next.
export function createMarkdownParser(history?: MarkdownParseHistory): MarkdownParser {
  const roots = new Map<string, Root>();
  return (source) => {
    const existing = roots.get(source);
    if (existing) return existing;
    const root = history ? history.parse(source) : parseMarkdown(source);
    roots.set(source, root);
    return root;
  };
}

export interface TextChange {
  start: number;
  oldEnd: number;
  newEnd: number;
}

function changeSize(change: TextChange): number {
  return Math.max(change.oldEnd, change.newEnd) - change.start;
}

export function textChange(previous: string, next: string): TextChange {
  const limit = Math.min(previous.length, next.length);
  let start = 0;
  while (start < limit && previous.charCodeAt(start) === next.charCodeAt(start)) start += 1;
  let oldEnd = previous.length;
  let newEnd = next.length;
  while (
    oldEnd > start && newEnd > start &&
    previous.charCodeAt(oldEnd - 1) === next.charCodeAt(newEnd - 1)
  ) {
    oldEnd -= 1;
    newEnd -= 1;
  }
  return { start, oldEnd, newEnd };
}

/**
 * Reparses a note with a few small changes far apart, one after another. Typing
 * at the end of a note whose TOC markers were just taken out is such a case.
 */
function reparseDistantChanges(previous: string, previousRoot: Root, source: string, parse: MarkdownParser): Root | null {
  const steps: string[] = [];
  for (let text = previous; text !== source;) {
    const next = steps.length < MAX_STEPS ? applyFirstChange(text, source) : null;
    if (next === null) return null;
    steps.push(next);
    text = next;
  }
  let root: Root | undefined = previousRoot;
  let text = previous;
  for (const next of steps) {
    root = reparseChangedBlocks(text, root, next, textChange(text, next), parse)?.root;
    if (!root) return null;
    text = next;
  }
  return root;
}

/** The previous text with the first changed lines as in the source, or null when that is a large part. */
function applyFirstChange(previous: string, source: string): string | null {
  const { start, oldEnd, newEnd } = textChange(previous, source);
  if (Math.max(oldEnd, newEnd) - start < source.length / 4) return source;
  const line = previous.lastIndexOf("\n", start - 1) + 1;
  const before = lineStarts(previous, line);
  const after = lineStarts(source, line);
  const textAt = (text: string, starts: number[], index: number) => text.slice(starts[index], starts[index + 1]);
  for (let distance = 1; distance < MAX_STEP_LINES * 2; distance += 1) {
    for (let removed = Math.max(0, distance - after.length + 2); removed <= distance; removed += 1) {
      if (removed > before.length - 2) break;
      const same = textAt(previous, before, removed);
      if (same.trim() !== "" && same === textAt(source, after, distance - removed)) {
        return source.slice(0, after[distance - removed]) + previous.slice(before[removed]);
      }
    }
  }
  return null;
}

/** Where the next few lines start, then where the last of them ends. */
function lineStarts(text: string, from: number): number[] {
  const starts = [from];
  while (starts.length <= MAX_STEP_LINES) {
    const end = text.indexOf("\n", starts[starts.length - 1]);
    if (end < 0) break;
    starts.push(end + 1);
  }
  return starts;
}

/** The new tree, and which of its top-level blocks take the place of which old ones. */
export interface BlockChange {
  root: Root;
  from: number;
  removed: number;
  added: number;
}

/** Parses only the blocks around an edit, or returns null when that is not safe. */
export function reparseBlocks(
  previousSource: string,
  previousRoot: Root,
  source: string,
  parse: MarkdownParser,
): BlockChange | null {
  return reparseChangedBlocks(
    previousSource, previousRoot, source, textChange(previousSource, source), parse,
  );
}

/**
 * A top-level block after a blank line starts with no open container, so the
 * parser state there does not depend on earlier text. That makes it safe to
 * reparse between two such blocks. Link and footnote definitions are the one
 * document-wide input: they are prepended to the slice, and any change to them
 * returns null so the caller parses the whole document.
 */
function reparseChangedBlocks(
  previousSource: string,
  previousRoot: Root,
  source: string,
  change: TextChange,
  parse: MarkdownParser,
): BlockChange | null {
  const blocks = previousRoot.children;
  if (blocks.length === 0 || previousSource.startsWith("﻿") || source.startsWith("﻿")) {
    return null;
  }
  // Frontmatter only parses at the very start, where definitions would go.
  const earliest = isFrontmatter(blocks[0]) ? 1 : 0;
  if (earliest === 1 && (blocks.length === 1 || change.start <= endOffset(blocks[0]))) return null;
  let first = blocks.findIndex((block) => endOffset(block) >= change.start);
  if (first < 0) first = blocks.length - 1;
  first -= 1;
  while (first > earliest && !followsBlankLine(previousSource, blocks[first])) first -= 1;
  first = Math.max(earliest, first);

  // One untouched line between the edit and the resumed block keeps its
  // preceding blank line identical in both versions.
  let resume = blocks.findIndex((block, index) =>
    index > first &&
    lineStart(block) > change.oldEnd &&
    followsBlankLine(previousSource, block) &&
    blankLineStart(previousSource, lineStart(block)) >= change.oldEnd);
  if (resume < 0) resume = blocks.length;

  const definitions = collectDefinitions(previousRoot);
  if (!definitions) return null;
  const prefix = definitions.length
    ? `${definitions.map((node) => definitionSource(previousSource, node)).join("\n\n")}\n\n`
    : "";
  const sliceStart = first === 0 ? 0 : lineStart(blocks[first]);
  // Indented text would continue the footnote before it.
  if (definitions[definitions.length - 1]?.type === "footnoteDefinition" && /^[ \t]/.test(source.slice(sliceStart))) {
    return null;
  }
  const shift = source.length - previousSource.length;
  const resumed = blocks[resume];
  const sliceEnd = resumed ? endOffset(resumed) + shift : source.length;
  const parsed = parse(prefix + source.slice(sliceStart, sliceEnd));
  if (
    parsed.children.length < definitions.length ||
    parsed.children.slice(0, definitions.length).some((node, index) =>
      node.type !== definitions[index].type || !("identifier" in node) ||
        node.identifier !== definitions[index].identifier)
  ) {
    return null;
  }

  const offsetDelta = sliceStart - prefix.length;
  const lineDelta = (first === 0 ? 0 : startLine(blocks[first]) - 1) - lineBreaks(prefix);
  let replacement = parsed.children.slice(definitions.length);
  let suffix: RootContent[] = [];
  let suffixLineDelta = 0;
  if (resumed) {
    const boundary = replacement.findIndex((node) =>
      startOffset(node) + offsetDelta === startOffset(resumed) + shift);
    if (boundary < 0) return null;
    suffixLineDelta = startLine(replacement[boundary]) + lineDelta - startLine(resumed);
    replacement = replacement.slice(0, boundary);
    suffix = blocks.slice(resume);
  }
  const replaced = blocks.slice(first, resume);
  if (!sameDefinitions(replaced, replacement)) return null;

  const end = resumed
    ? movePoint(previousRoot.position!.end, shift, suffixLineDelta)
    : movePoint(parsed.position!.end, offsetDelta, lineDelta);
  return {
    root: {
      type: "root",
      children: [
        ...blocks.slice(0, first),
        ...replacement.map((node) => moveNode(node, offsetDelta, lineDelta)),
        ...suffix.map((node) => moveNode(node, shift, suffixLineDelta)),
      ],
      position: { start: previousRoot.position!.start, end },
    },
    from: first,
    removed: replaced.length,
    added: replacement.length,
  };
}

type AnyDefinition = Definition | FootnoteDefinition;

function collectDefinitions(root: Root): AnyDefinition[] | null {
  const definitions: AnyDefinition[] = [];
  for (const node of root.children) {
    const isDefinition = node.type === "definition" || node.type === "footnoteDefinition";
    if (isDefinition) definitions.push(node);
    if (nestedDefinitions([node]).length > (isDefinition ? 1 : 0)) return null;
  }
  return definitions;
}

/** A reference only needs to find its footnote, not what that says. */
function definitionSource(source: string, node: AnyDefinition): string {
  const text = source.slice(startOffset(node), endOffset(node));
  return node.type === "definition" ? text : `${/^\[(?:[^\]\\]|\\.)*\]:/.exec(text)![0]} x`;
}

function nestedDefinitions(nodes: readonly Nodes[]): string[] {
  return nodes.flatMap((node): string[] =>
    node.type === "definition"
      ? [node.identifier]
      : node.type === "footnoteDefinition"
        ? [`^${node.identifier}`, ...nestedDefinitions(node.children)]
      : node.type === "blockquote" || node.type === "list" || node.type === "listItem"
        ? nestedDefinitions(node.children)
        : []);
}

function sameDefinitions(left: readonly Nodes[], right: readonly Nodes[]): boolean {
  const before = nestedDefinitions(left);
  const after = nestedDefinitions(right);
  return before.length === after.length && before.every((value, index) => value === after[index]);
}

export function isFrontmatter(node: RootContent | undefined): boolean {
  return node !== undefined && ["yaml", "toml"].includes(node.type);
}

function followsBlankLine(source: string, node: RootContent): boolean {
  const start = lineStart(node);
  return start === 0 || blankLineStart(source, start) >= 0;
}

/** Start of the blank line directly before a line, or -1 when it has text. */
function blankLineStart(source: string, line: number): number {
  let index = line - 1;
  if (index < 0) return -1;
  if (source[index] === "\n" && source[index - 1] === "\r") index -= 1;
  index -= 1;
  while (index >= 0 && (source[index] === " " || source[index] === "\t")) index -= 1;
  return index < 0 || source[index] === "\n" || source[index] === "\r" ? index + 1 : -1;
}

function lineBreaks(value: string): number {
  return value.match(/\r\n|\r|\n/g)?.length ?? 0;
}

function startOffset(node: Nodes): number {
  return node.position!.start.offset!;
}

function endOffset(node: Nodes): number {
  return node.position!.end.offset!;
}

function startLine(node: Nodes): number {
  return node.position!.start.line;
}

function lineStart(node: Nodes): number {
  return startOffset(node) - (node.position!.start.column - 1);
}

type Point = NonNullable<Nodes["position"]>["start"];

function movePoint(point: Point, offset: number, line: number): Point {
  return { line: point.line + line, column: point.column, offset: point.offset! + offset };
}

function moveNode<T extends Nodes>(node: T, offset: number, line: number): T {
  if (offset === 0 && line === 0) return node;
  const moved = { ...node };
  if (node.position) {
    moved.position = {
      start: movePoint(node.position.start, offset, line),
      end: movePoint(node.position.end, offset, line),
    };
  }
  if ("children" in node) {
    (moved as { children: Nodes[] }).children =
      (node.children as Nodes[]).map((child) => moveNode(child, offset, line));
  }
  return moved;
}
