import { EditorView } from "@codemirror/view";
import type { Nodes } from "mdast";
import type { EditorSearchNavigation, SearchMatch } from "../types";
import { MarkdownParseHistory } from "./markdownParser";
import { findMatches, type FindQuery } from "./replace";
import { VISIBLE_SURFACE } from "./recentEditors";

const ALL_MATCHES = "denote-find";
const CURRENT_MATCH = "denote-find-current";
const MAX_HIGHLIGHTS = 5_000;
const RICH_EDITOR = '.denote-editor-content[contenteditable="true"], .denote-editor-content[contenteditable="false"]';
const BLOCKS = "p, li, h1, h2, h3, h4, h5, h6, td, th, pre, blockquote, summary, div";
const CONTROLS = 'button, select, input, textarea, [role="toolbar"], .cm-gutters, .cm-panels, .cm-placeholder, .cm-line-ending';

interface RenderedText {
  text: string;
  entries: Array<{ node: Text; start: number; end: number }>;
}

/** The text a reader sees, with a line break between blocks. */
export function renderedText(root: HTMLElement): RenderedText {
  const entries: RenderedText["entries"] = [];
  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT,
    (node) => node instanceof Element && node.matches(CONTROLS)
      ? NodeFilter.FILTER_REJECT
      : NodeFilter.FILTER_ACCEPT,
  );
  let text = "";
  let block: Element | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!(node instanceof Text)) {
      if (node instanceof HTMLBRElement) text += "\n";
      continue;
    }
    const nextBlock = node.parentElement?.closest(BLOCKS) ?? null;
    if (block && nextBlock !== block) text += "\n";
    block = nextBlock;
    const start = text.length;
    text += node.data;
    entries.push({ node, start, end: text.length });
  }
  return { text, entries };
}

function boundsOf({ entries }: RenderedText, match: SearchMatch): StaticRangeInit | null {
  const start = entries.find((entry) => match.from >= entry.start && match.from < entry.end);
  const end = entries.find((entry) => match.to > entry.start && match.to <= entry.end);
  return start && end
    ? {
        startContainer: start.node,
        startOffset: match.from - start.start,
        endContainer: end.node,
        endOffset: match.to - end.start,
      }
    : null;
}

export function rangeOf(rendered: RenderedText, match: SearchMatch): Range | null {
  const bounds = boundsOf(rendered, match);
  if (!bounds) return null;
  const range = document.createRange();
  range.setStart(bounds.startContainer, bounds.startOffset);
  range.setEnd(bounds.endContainer, bounds.endOffset);
  return range;
}

/**
 * The matches a Rich editor shows as text. Link targets, frontmatter, and
 * Markdown markers are in the source but not on the page.
 */
export function shownMatches(markdown: string, matches: SearchMatch[]): SearchMatch[] {
  if (matches.length === 0) return matches;
  if (shownText?.markdown !== markdown) {
    shownText = { markdown, ranges: shownRanges(markdown) };
  }
  const { ranges } = shownText;
  let index = 0;
  return matches.filter((match) => {
    while (index < ranges.length && ranges[index].to <= match.from) index += 1;
    return index < ranges.length && ranges[index].from <= match.from && match.to <= ranges[index].to;
  });
}

/** Of the last note, so typing a search or stepping through it parses the note once. */
let shownText: { markdown: string; ranges: SearchMatch[] } | null = null;
/** After a replacement, only the blocks around it are parsed again. */
let shownHistory = new MarkdownParseHistory();

function shownRanges(markdown: string): SearchMatch[] {
  const ranges: SearchMatch[] = [];
  const frontmatter = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(markdown)?.[0].length ?? 0;
  const visit = (node: Nodes) => {
    if ("children" in node) node.children.forEach(visit);
    if (!node.position) return;
    if (node.type !== "text" && node.type !== "inlineCode" && node.type !== "code") return;
    let from = node.position.start.offset!;
    if (node.type === "code" && /^(?:`{3}|~{3})/.test(markdown.slice(from, from + 3))) {
      from = markdown.indexOf("\n", from) + 1 || from;
    }
    if (from >= frontmatter) ranges.push({ from, to: node.position.end.offset! });
  };
  visit(shownHistory.parse(markdown));
  return ranges.sort((left, right) => left.from - right.from);
}

/** Where a source match is on the page, or null when the page cannot show it. */
export function locateInRichText(
  root: HTMLElement,
  markdown: string,
  match: SearchMatch,
  query: FindQuery,
): Range | null {
  const shown = shownMatches(markdown, findMatches(markdown, query));
  const index = shown.findIndex(({ from, to }) => from === match.from && to === match.to);
  const rendered = renderedText(root);
  const matches = index < 0 ? [] : findMatches(rendered.text, query);
  return matches.length === shown.length && index >= 0
    ? rangeOf(rendered, matches[index])
    : null;
}

/**
 * CodeMirror counts every line break as one character, so offsets in text with
 * Windows line endings move back by one for each of them.
 */
export function documentRange(content: string, { from, to }: SearchMatch): SearchMatch {
  const position = (offset: number) =>
    offset - (content.slice(0, offset).match(/\r\n/g)?.length ?? 0);
  return { from: position(from), to: position(to) };
}

/** The range to select, or null when the editor does not hold that text yet. */
export function sourceRange(
  editor: EditorView,
  { find, text }: EditorSearchNavigation,
): SearchMatch | null {
  const { doc } = editor.state;
  if (!find || find.range.to > doc.length) return null;
  const found = doc.sliceString(find.range.from, find.range.to, "\n");
  return found === text.replace(/\r\n?/g, "\n") ? find.range : null;
}

/** The text selected in this pane, when it is something to search for. */
export function selectedText(pane: Element | null): string | null {
  const active = document.activeElement;
  let text = "";
  if (active instanceof HTMLTextAreaElement || (active instanceof HTMLInputElement && active.type === "text")) {
    if (pane?.contains(active)) {
      text = active.value.slice(active.selectionStart ?? 0, active.selectionEnd ?? 0);
    }
  } else {
    const selection = window.getSelection();
    if (selection?.anchorNode && pane?.contains(selection.anchorNode)) text = selection.toString();
  }
  text = text.trim();
  return text && text.length <= 1_000 && !/[\r\n]/.test(text) ? text : null;
}

/** The source offset of the caret or selection, so find starts from there. */
export function selectionOffset(
  pane: Element | null,
  source: string,
  query: FindQuery | null,
): number {
  const sourceEditor = visibleSourceEditor(pane);
  if (sourceEditor) {
    const { doc, selection } = sourceEditor.state;
    return doc.sliceString(0, selection.main.from, source.includes("\r\n") ? "\r\n" : "\n").length;
  }
  const root = surface(pane)?.querySelector<HTMLElement>(RICH_EDITOR);
  const selection = window.getSelection();
  if (!root || !query || !selection?.rangeCount) return 0;
  const start = selection.getRangeAt(0).cloneRange();
  if (!root.contains(start.startContainer)) return 0;
  start.collapse(true);
  const rendered = renderedText(root);
  const shown = shownMatches(source, findMatches(source, query));
  const matches = findMatches(rendered.text, query);
  if (shown.length !== matches.length) return 0;
  const index = matches.findIndex((match) => {
    const bounds = boundsOf(rendered, match);
    return bounds !== null && start.comparePoint(bounds.endContainer, bounds.endOffset) > 0;
  });
  return shown[index]?.from ?? 0;
}

/** Puts the caret back in the editor once find closes. */
export function focusEditor(pane: Element | null): void {
  const sourceEditor = visibleSourceEditor(pane);
  if (sourceEditor) sourceEditor.focus();
  else surface(pane)?.querySelector<HTMLElement>(RICH_EDITOR)?.focus();
}

/** A pane also holds the hidden editors of recent tabs. */
function surface(pane: Element | null): Element | null {
  return pane?.querySelector(VISIBLE_SURFACE) ?? pane;
}

function visibleSourceEditor(pane: Element | null): EditorView | null {
  const element = surface(pane)?.querySelector<HTMLElement>(
    ".plain-code-editor .cm-editor, .mdxeditor-source-editor .cm-editor",
  );
  return element ? EditorView.findFromDOM(element) : null;
}

function highlights(): HighlightRegistry | null {
  return typeof CSS !== "undefined" && "highlights" in CSS && typeof Highlight !== "undefined"
    ? CSS.highlights
    : null;
}

export function highlightCurrentMatch(range: AbstractRange): void {
  const highlight = highlights() && new Highlight(range);
  if (!highlight) return;
  highlight.priority = 1;
  highlights()?.set(CURRENT_MATCH, highlight);
}

/** Drops the note text kept for find, once find is done with it. */
export function forgetShownText(): void {
  shownText = null;
  shownHistory = new MarkdownParseHistory();
}

export function clearMatchHighlights(): void {
  highlights()?.delete(ALL_MATCHES);
  highlights()?.delete(CURRENT_MATCH);
}

/**
 * Marks matches without touching the document, its selection, or its undo
 * history. WebKit updates every live range on every change to the page, so with
 * a thousand matches one edit would take seconds. These ranges do not follow.
 */
export function highlightMatches(pane: Element, query: FindQuery): void {
  const registry = highlights();
  if (!registry) return;
  const sourceEditor = visibleSourceEditor(pane);
  const root = sourceEditor?.contentDOM ?? surface(pane)?.querySelector<HTMLElement>(RICH_EDITOR);
  if (!root) {
    registry.delete(ALL_MATCHES);
    return;
  }
  const rendered = renderedText(root);
  const ranges: StaticRange[] = [];
  let entry = 0;
  for (const match of findMatches(rendered.text, query)) {
    if (ranges.length >= MAX_HIGHLIGHTS) break;
    while (entry < rendered.entries.length && rendered.entries[entry].end <= match.from) entry += 1;
    const bounds = boundsOf({ text: "", entries: rendered.entries.slice(entry, entry + 50) }, match);
    if (bounds && match.to > match.from) ranges.push(new StaticRange(bounds));
  }
  registry.set(ALL_MATCHES, new Highlight(...ranges));
  if (!sourceEditor) return;
  // CodeMirror redraws lines as it scrolls, so its selection says which is current.
  const { from, to } = sourceEditor.state.selection.main;
  const current = ranges.find((range) =>
    sourceEditor.posAtDOM(range.startContainer, range.startOffset) === from &&
    sourceEditor.posAtDOM(range.endContainer, range.endOffset) === to);
  if (current) highlightCurrentMatch(current);
  else registry.delete(CURRENT_MATCH);
}
