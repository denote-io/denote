import type { Nodes, Paragraph, Parents, PhrasingContent, Root, RootContent, Text } from "mdast";
import type { CompileContext, Extension as FromMarkdownExtension, Token } from "mdast-util-from-markdown";
import { gfmFootnoteToMarkdown } from "mdast-util-gfm-footnote";
import {
  defaultHandlers,
  type Handle,
  type Join,
  type Options as ToMarkdownExtension,
} from "mdast-util-to-markdown";
import { inlineMath, mathTex, type RichMath } from "./mathMarkdown";
import { autolinkText, isAutolink, isRichSafeStandardMarkdownAngle, visitMarkdown } from "./mdxCompatibility";
import {
  htmlTree,
  interruptsParagraph,
  isPhrasingHtmlTag,
  isVoidHtmlTag,
  tokenizeHtml,
  type HtmlAttributes,
  type HtmlNode,
  type HtmlToken,
} from "./safeRichHtml";

type Point = NonNullable<Root["position"]>["start"];

/** Whether a block follows or precedes another without a blank line. */
export interface Tight {
  before?: boolean;
  after?: boolean;
}

/** HTML that is shown, or an HTML comment, which is not. */
interface RichHtml {
  type: "denoteHtml";
  value: string;
  html: HtmlNode[];
  inline: boolean;
}

/** Markup that Rich view cannot show. It stays on the page as source. */
interface RichSource {
  type: "denoteSource";
  value: string;
  reason: string;
  inline: boolean;
  /** An opening or closing tag without its other half. */
  unpaired?: boolean;
}

/** An inline element around Markdown, such as `<kbd>**Ctrl**</kbd>`. */
interface RichHtmlElement {
  type: "denoteHtmlElement";
  tag: string;
  attributes: HtmlAttributes;
  open: string;
  close: string;
  children: PhrasingContent[];
}

/** A block element with blank lines around the Markdown inside it. */
interface RichHtmlBlock {
  type: "denoteHtmlBlock";
  tag: string;
  attributes: HtmlAttributes;
  open: string;
  close: string;
  /** What separates the tags from the content. */
  lead: string;
  trail: string;
  children: RootContent[];
}

/** The `<summary>` of a details block, which is HTML also when it holds formatting. */
interface RichHtmlSummary {
  type: "denoteHtmlSummary";
  open: string;
  close: string;
  /** The HTML between the tags. */
  source: string;
}

/** A `#` or `$` that a backslash keeps from starting a tag or a formula. */
interface RichEscape {
  type: "denoteEscape";
  value: string;
}

/** A `<br>`, with the line break right after it. */
interface RichHtmlBreak {
  type: "denoteHtmlBreak";
  value: string;
}

type BlockNode = RichHtml | RichSource | RichHtmlBlock | RichHtmlSummary;

declare module "mdast" {
  interface Data {
    denoteTight?: Tight;
    /** The exact source of a node that cannot be written back from its content. */
    denoteRaw?: string;
    denoteAutolink?: boolean;
    /** Where a text has an escaped `#` or `$`, and where that is in the source. */
    denoteEscapes?: Array<{ index: number; point: Point }>;
  }
  interface RootContentMap {
    denoteHtml: RichHtml & { data?: Data; position?: Root["position"] };
    denoteSource: RichSource & { data?: Data; position?: Root["position"] };
    denoteHtmlBlock: RichHtmlBlock & { data?: Data; position?: Root["position"] };
    denoteHtmlSummary: RichHtmlSummary & { data?: Data; position?: Root["position"] };
    denoteHtmlElement: RichHtmlElement & { data?: Data; position?: Root["position"] };
    denoteHtmlBreak: RichHtmlBreak & { data?: Data; position?: Root["position"] };
    denoteEscape: RichEscape & { data?: Data; position?: Root["position"] };
  }
  interface PhrasingContentMap {
    denoteHtml: RichHtml & { data?: Data; position?: Root["position"] };
    denoteSource: RichSource & { data?: Data; position?: Root["position"] };
    denoteHtmlElement: RichHtmlElement & { data?: Data; position?: Root["position"] };
    denoteHtmlBreak: RichHtmlBreak & { data?: Data; position?: Root["position"] };
    denoteEscape: RichEscape & { data?: Data; position?: Root["position"] };
  }
}

declare module "mdast-util-to-markdown" {
  interface ConstructNameMap {
    denoteHtmlBlock: "denoteHtmlBlock";
    denoteHtmlElement: "denoteHtmlElement";
  }
}

/** Elements that can hold Markdown between their tags. */
const CONTAINERS = new Set(["blockquote", "details", "div", "p"]);
const PHRASING_PARENTS = new Set([
  "delete", "emphasis", "heading", "highlight", "link", "linkReference", "paragraph", "strong", "tableCell",
]);
/** MDXEditor has a text format for these, so its toolbar can switch them. */
const TEXT_FORMATS = new Set(["sub", "sup", "u"]);
const UNSUPPORTED_HTML = "HTML that Rich view cannot show";

interface UnsupportedMarkup {
  line: number;
  node: Nodes;
}

/** The HTML in a Markdown tree that Rich view can only show as source. */
export function unsupportedHtml(root: Root): UnsupportedMarkup[] {
  const unsupported: UnsupportedMarkup[] = [];
  group(root, unsupported);
  return unsupported;
}

/**
 * Pairs up the HTML in a Markdown tree and marks what Rich view cannot show. It
 * leaves the given tree as it is, because other readers share it.
 */
function group<T extends Nodes>(node: T, unsupported: UnsupportedMarkup[]): T {
  if (!("children" in node)) return node;
  const parent: Parents = node;
  const original = parent.children as Nodes[];
  const children = (PHRASING_PARENTS.has(parent.type)
    ? groupPhrasing(original as PhrasingContent[], parent.type, unsupported)
    : groupFlow(original as RootContent[], unsupported)) as Nodes[];
  return children.length === original.length && children.every((child, index) => child === original[index])
    ? node
    : { ...node, children };
}

/** A part of an HTML block: a whole element, or one tag of a container. */
type Piece = { start: Point; end: Point; gap: string } & (
  | { type: "html"; raw: string; html: HtmlNode[] }
  | { type: "summary"; open: string; close: string; source: string }
  | { type: "open"; tag: string; attributes: HtmlAttributes; raw: string }
  | { type: "close"; tag: string; raw: string }
);

type FlowItem = { origin: number; gap: string } & (
  | { type: "node"; node: RootContent }
  | { type: "piece"; piece: Piece }
);

function groupFlow(children: RootContent[], unsupported: UnsupportedMarkup[]): RootContent[] {
  if (!children.some(({ type, data }) =>
    type === "html" || type === "footnoteDefinition" || data?.denoteRaw !== undefined)) {
    return children.map((child) => group(child, unsupported));
  }
  const pieces = children.map((child) => child.type === "html" ? htmlPieces(child) : null);
  const unpaired = new Set<number>();
  for (let found = unpairedPieces(pieces); found.size > 0; found = unpairedPieces(pieces)) {
    for (const index of found) {
      pieces[index] = null;
      unpaired.add(index);
    }
  }
  const items = children.flatMap((node, origin): FlowItem[] => {
    const gap = origin > 0 && isTight(children[origin - 1], node) ? "\n" : "\n\n";
    const parts = pieces[origin];
    return parts
      ? parts.map((piece, index) => ({ type: "piece", piece, origin, gap: index === 0 ? gap : piece.gap }))
      : [{ type: "node", node, origin, gap }];
  });
  let cursor = 0;
  const read = (): RootContent[] => {
    const output: RootContent[] = [];
    for (; cursor < items.length; cursor += 1) {
      const item = items[cursor];
      if (item.type === "piece" && item.piece.type === "close") break;
      const next = items[cursor + 1];
      const tight: Tight = {
        before: output.length > 0 && item.gap === "\n",
        after: next !== undefined && next.gap === "\n",
      };
      if (item.type === "node") {
        const { node, origin } = item;
        if (node.type === "html" && !isLiteral(node.value) || node.data?.denoteRaw !== undefined) {
          const html = node.type === "html";
          output.push(sourceNode(node, html ? UNSUPPORTED_HTML : sourceReason(node), {
            inline: false, tight, unpaired: html && unpaired.has(origin), unsupported,
          }));
        } else {
          output.push(withTight(group(node, unsupported), tight));
        }
        continue;
      }
      const { piece } = item;
      const { start } = piece;
      const block = (node: BlockNode, end = piece.end) =>
        output.push({ ...node, data: { denoteTight: tight }, position: { start, end } } as RootContent);
      if (piece.type === "html") {
        block({ type: "denoteHtml", value: piece.raw, html: piece.html, inline: false });
      } else if (piece.type === "summary") {
        block({ type: "denoteHtmlSummary", open: piece.open, close: piece.close, source: piece.source });
      } else if (piece.type === "open") {
        cursor += 1;
        const content = read();
        const closing = items[cursor] as FlowItem & { type: "piece" };
        const { raw, end } = closing.piece as Piece & { type: "close" };
        const following = items[cursor + 1];
        tight.after = following !== undefined && following.gap === "\n";
        block({
          type: "denoteHtmlBlock",
          tag: piece.tag,
          attributes: piece.attributes,
          open: piece.raw,
          close: raw,
          lead: next.gap,
          trail: closing.gap,
          children: content,
        }, end);
      }
    }
    return output;
  };
  return read();
}

function withTight(node: RootContent, tight: Tight): RootContent {
  return node.type === "footnoteDefinition" && tight.before
    ? { ...node, data: { ...node.data, denoteTight: tight } }
    : node;
}

function isTight(previous: Nodes, next: Nodes): boolean {
  return previous.position!.end.line + 1 === next.position!.start.line;
}

/** The blocks with a tag that no other block opens or closes. */
function unpairedPieces(pieces: ReadonlyArray<Piece[] | null>): Set<number> {
  const unpaired = new Set<number>();
  const open: Array<{ tag: string; origin: number }> = [];
  pieces.forEach((parts, origin) => {
    for (const piece of parts ?? []) {
      if (piece.type === "open") open.push({ tag: piece.tag, origin });
      if (piece.type !== "close") continue;
      const match = open.map(({ tag }) => tag).lastIndexOf(piece.tag);
      if (match < 0) {
        unpaired.add(origin);
        continue;
      }
      for (const inner of open.splice(match).slice(1)) unpaired.add(inner.origin);
    }
  });
  for (const { origin } of open) unpaired.add(origin);
  return unpaired;
}

/** Splits an HTML block where a container opens or closes. Returns null when it cannot be shown. */
function htmlPieces({ value, position }: Extract<Nodes, { type: "html" }>): Piece[] | null {
  const tokens = tokenizeHtml(value);
  if (!tokens) return null;
  const single = unpairedTags(tokens);
  if (single.size === 0) {
    const html = htmlTree(tokens);
    return html && [{ type: "html", raw: value, html, start: position!.start, end: position!.end, gap: "" }];
  }
  const pieces: Piece[] = [];
  let part = "";
  let gap = "";
  let offset = 0;
  const at = (index: number) => pointIn(position!.start, value, index);
  const add = (piece: Piece) => {
    const previous = pieces[pieces.length - 1];
    // Two blocks on one line have no separator that Markdown can write between them.
    const separate = !previous || previous.type === "open" || piece.type === "close" || piece.gap.includes("\n");
    pieces.push(piece);
    return separate;
  };
  /** Adds the elements read so far. Their indentation stays with them. */
  const addPart = (): boolean => {
    const [, lead, content, trail] = /^((?:\s*\n)?)([\s\S]*?)(\s*)$/.exec(part)!;
    let start = offset - part.length + lead.length;
    part = "";
    gap += lead;
    if (content === "") {
      gap += trail;
      return true;
    }
    const last = pieces[pieces.length - 1];
    const container = last?.type === "open" ? last.tag : undefined;
    const contentTokens = tokenizeHtml(content)!;
    const html = htmlTree(contentTokens, container);
    if (!html) return false;
    const first = html.findIndex((node) => node.type === "element");
    const summary = html[first];
    let rest = html;
    if (summary?.type === "element" && summary.tag === "summary") {
      const before = html.slice(0, first).map(htmlSource).join("");
      if (before.trim() !== "") return false;
      const end = start + before.length + htmlSource(summary).length;
      const { close, children } = summary;
      if (!add({ type: "summary", open: before + summary.open, close, source: children.map(htmlSource).join(""), start: at(start), end: at(end), gap })) {
        return false;
      }
      rest = html.slice(first + 1);
      const [, between] = /^((?:\s*\n)?)/.exec(rest.map(htmlSource).join(""))!;
      gap = between;
      start = end + between.length;
    }
    const raw = value.slice(start, offset - trail.length);
    if (raw.trim() !== "") {
      const body = htmlTree(tokenizeHtml(raw)!, container);
      if (!body || !add({ type: "html", raw, html: body, start: at(start), end: at(start + raw.length), gap })) return false;
      gap = "";
    }
    gap += trail;
    return true;
  };
  for (const token of tokens) {
    if (token.type === "text" || token.type === "comment" || !single.has(token)) {
      part += token.raw;
      offset += token.raw.length;
      continue;
    }
    if (!CONTAINERS.has(token.tag) || !addPart()) return null;
    const indent = /[ \t]*$/.exec(gap)![0];
    const shared = {
      tag: token.tag,
      raw: indent + token.raw,
      start: at(offset - indent.length),
      end: at(offset + token.raw.length),
      gap: gap.slice(0, gap.length - indent.length),
    };
    offset += token.raw.length;
    gap = "";
    if (!add(token.type === "open"
      ? { ...shared, type: "open", attributes: token.attributes }
      : { ...shared, type: "close" })) return null;
  }
  return addPart() ? pieces : null;
}

export function htmlSource(node: HtmlNode): string {
  return node.type === "element" ? node.open + node.children.map(htmlSource).join("") + node.close : node.raw;
}

/** The tags whose other half is not in the same HTML. */
function unpairedTags(tokens: readonly HtmlToken[]): Set<HtmlToken> {
  const unpaired = new Set<HtmlToken>();
  const open: Array<Extract<HtmlToken, { type: "open" }>> = [];
  for (const token of tokens) {
    if (token.type === "open" && !isVoidHtmlTag(token.tag)) open.push(token);
    if (token.type !== "close") continue;
    const match = open.map(({ tag }) => tag).lastIndexOf(token.tag);
    if (match < 0) unpaired.add(token);
    else for (const inner of open.splice(match).slice(1)) unpaired.add(inner);
  }
  for (const token of open) unpaired.add(token);
  return unpaired;
}

function pointIn(start: Point, value: string, index: number): Point {
  const lines = value.slice(0, index).split(/\r\n|\r|\n/);
  const last = lines[lines.length - 1].length;
  return {
    line: start.line + lines.length - 1,
    column: lines.length === 1 ? start.column + last : last + 1,
    offset: start.offset! + index,
  };
}

/** Text in angle brackets that Denote shows as it is, such as `<placeholder>`. */
function isLiteral(value: string): boolean {
  return isRichSafeStandardMarkdownAngle(value.trim());
}

function sourceReason(node: Nodes): string {
  return node.type === "containerDirective" ? "an unknown ::: block" : "a math block";
}

function sourceNode(
  node: Nodes,
  reason: string,
  { inline, tight, unpaired, unsupported }: {
    inline: boolean;
    tight?: Tight;
    unpaired?: boolean;
    unsupported: UnsupportedMarkup[];
  },
): Extract<RootContent, { type: "denoteSource" }> {
  unsupported.push({ line: node.position?.start.line ?? 1, node });
  return {
    type: "denoteSource",
    value: node.data?.denoteRaw ?? (node.type === "html" ? node.value : ""),
    reason,
    inline,
    ...(unpaired ? { unpaired } : {}),
    data: { denoteTight: tight },
    position: node.position,
  };
}

function groupPhrasing(
  children: PhrasingContent[],
  parentType: Nodes["type"],
  unsupported: UnsupportedMarkup[],
): PhrasingContent[] {
  const tags = children.map((child) => {
    const tokens = child.type === "html" ? tokenizeHtml(child.value) : null;
    const token = tokens?.length === 1 ? tokens[0] : null;
    return token && (token.type === "comment" || token.type !== "text" && isPhrasingHtmlTag(token.tag)) ? token : null;
  });
  const closing = new Map<number, number>();
  const open: number[] = [];
  tags.forEach((token, index) => {
    if (token?.type === "open" && !isVoidHtmlTag(token.tag)) open.push(index);
    if (token?.type !== "close") return;
    const match = open.map((start) => (tags[start] as { tag: string }).tag).lastIndexOf(token.tag);
    if (match >= 0) closing.set(open.splice(match)[0], index);
  });

  const read = (from: number, to: number, inLink: boolean, nested: boolean): PhrasingContent[] => {
    const output: PhrasingContent[] = [];
    let skipLineBreak = false;
    for (let index = from; index < to; index += 1) {
      const child = children[index];
      const token = tags[index];
      const { position } = child;
      const asSource = () => output.push(sourceNode(child, UNSUPPORTED_HTML, { inline: true, unsupported }));
      const asHtml = (value: string, html: HtmlNode[], end = position?.end) => output.push({
        type: "denoteHtml", value, html, inline: true,
        ...(position && end ? { position: { start: position.start, end } } : {}),
      });
      if (child.type !== "html") {
        if (child.type === "text" && (skipLineBreak || child.data?.denoteEscapes)) {
          output.push(...textParts(child, skipLineBreak));
        }
        else if (isAutolink(child)) output.push({ ...child, data: { ...child.data, denoteAutolink: true } });
        else output.push(group(child, unsupported));
        skipLineBreak = false;
        continue;
      }
      if (!token) {
        if (isLiteral(child.value)) output.push(child);
        else asSource();
      } else if (token.type === "comment") {
        asHtml(child.value, [{ type: "comment", raw: child.value }]);
      } else if (token.type === "open" && token.tag === "br") {
        // The line ends here already, so a line break in the source must not show as another one.
        const next = children[index + 1];
        skipLineBreak = index + 1 < to && next.type === "text" && /^\r?\n/.test(next.value);
        output.push({ type: "denoteHtmlBreak", value: child.value + (skipLineBreak ? "\n" : ""), position });
      } else if (token.type === "open" && isVoidHtmlTag(token.tag)) {
        const html = htmlTree([token]);
        if (html) asHtml(child.value, html);
        else asSource();
      } else if (token.type === "open" && closing.has(index) && !(token.tag === "a" && inLink)) {
        const end = closing.get(index)!;
        const inner = children.slice(index + 1, end);
        const { value: close, position: closePosition } = children[end] as Extract<PhrasingContent, { type: "html" }>;
        if (inner.length === 0 || token.tag === "picture") {
          const source = [child, ...inner, children[end]].map((node) =>
            node.type === "html" || node.type === "text" ? node.value : null);
          const tokens = source.includes(null) ? null : tokenizeHtml(source.join(""));
          const html = tokens && htmlTree(tokens);
          if (html) {
            asHtml(source.join(""), html, closePosition?.end);
            index = end;
          } else {
            asSource();
          }
          continue;
        }
        const span = position && closePosition ? { position: { start: position.start, end: closePosition.end } } : {};
        const { tag, attributes, raw } = token;
        const previous = output[output.length - 1] as PhrasingContent | { type: "mdxJsxTextElement"; name: string } | undefined;
        // Text formats have no tags of their own, so two in a row would become one.
        const continues = previous?.type === "mdxJsxTextElement" && "name" in previous && previous.name === tag;
        if (!nested && !continues && ["heading", "paragraph", "tableCell"].includes(parentType) && TEXT_FORMATS.has(tag) &&
            raw === `<${tag}>` && close === `</${tag}>` &&
            inner.every((node) => node.type === "text" && !node.data?.denoteEscapes)) {
          output.push({ type: "mdxJsxTextElement", name: tag, attributes: [], children: inner, ...span } as unknown as PhrasingContent);
        } else {
          output.push({
            type: "denoteHtmlElement", tag, attributes, open: raw, close,
            children: read(index + 1, end, inLink || tag === "a", true), ...span,
          });
        }
        index = end;
      } else {
        asSource();
      }
    }
    return output;
  };
  return read(0, children.length, parentType === "link" || parentType === "linkReference", false);
}

/** Separates each escaped character that has a meaning without its backslash. */
function textParts({ data, value, position }: Text, skipLineBreak: boolean): PhrasingContent[] {
  const lineBreak = skipLineBreak ? /^\r?\n/.exec(value)![0].length : 0;
  const parts: PhrasingContent[] = [];
  let cursor = lineBreak;
  let start = position && lineBreak > 0
    ? { line: position.start.line + 1, column: 1, offset: position.start.offset! + lineBreak }
    : position?.start;
  const add = (index: number, end: Point | undefined) => {
    if (index > cursor) {
      parts.push({ type: "text", value: value.slice(cursor, index), ...(start && end ? { position: { start, end } } : {}) });
    }
  };
  for (const { index, point } of data?.denoteEscapes ?? []) {
    add(index, point);
    start = { ...point, column: point.column + 2, offset: point.offset! + 2 };
    parts.push({ type: "denoteEscape", value: value[index], position: { start: point, end: start } });
    cursor = index + 1;
  }
  add(value.length, position?.end);
  return parts;
}

const GITHUB_ALERT_TYPES = ["note", "tip", "important", "warning", "caution"] as const;
export const ALERT_TYPES = [...GITHUB_ALERT_TYPES, "info", "danger"] as const;
export const isGitHubAlertType = (name: string) => (GITHUB_ALERT_TYPES as readonly string[]).includes(name);
export const isAlertType = (name: string) => (ALERT_TYPES as readonly string[]).includes(name);

/**
 * Keeps the exact source of constructs that Markdown does not rebuild from
 * their content, then groups the HTML. Create one per editor.
 */
export function githubFromMarkdown({ math = false } = {}): FromMarkdownExtension {
  let slice: CompileContext["sliceSerialize"] | null = null;
  const starts = new Map<number, Token["start"]>();
  const ends = new Map<number, Token["end"]>();
  const rememberEnd = (token: Token) => {
    if (slice) ends.set(token.end.offset, token.end);
  };
  return {
    enter: {
      escapeMarker(token) {
        const text = this.stack[this.stack.length - 1];
        // The marker is one character long, and the escaped one follows it.
        const character = this.sliceSerialize({ start: token.end, end: afterPoint(token.end) });
        if (text.type === "text" && (character === "#" || math && character === "$")) {
          const { line, column, offset } = token.start;
          text.data = {
            ...text.data,
            denoteEscapes: [...(text.data?.denoteEscapes ?? []), { index: text.value.length, point: { line, column, offset } }],
          };
        }
      },
      labelImage(token) {
        slice = this.sliceSerialize;
        starts.set(token.start.offset, token.start);
      },
      // Task lists use the exit of a paragraph.
      paragraph(token) {
        const raw = this.sliceSerialize(token);
        const math = /(?:^|\n)[ \t]*\$\$[\s\S]*?\$\$/.test(raw);
        this.enter({ type: "paragraph", children: [], ...(math ? { data: { denoteRaw: raw } } : {}) }, token);
      },
    },
    exit: {
      directiveContainer(token) {
        const node = this.stack[this.stack.length - 1];
        if (node.type === "containerDirective" && !isAlertType(node.name)) {
          node.data = { ...node.data, denoteRaw: this.sliceSerialize(token) };
        }
        this.exit(token);
      },
      labelMarker: rememberEnd,
      referenceMarker: rememberEnd,
    },
    transforms: [(root) => {
      const read = slice;
      visitMarkdown(root, (node) => {
        if (node.type === "paragraph" && node.data?.denoteRaw !== undefined && !hasDisplayMath(node)) delete node.data;
      });
      if (read) {
        visitMarkdown(root, (node) => {
          if (node.type !== "imageReference") return;
          const start = starts.get(node.position!.start.offset!);
          const end = ends.get(node.position!.end.offset!);
          if (start && end) node.data = { ...node.data, denoteRaw: read({ start, end }) };
        });
      }
      slice = null;
      starts.clear();
      ends.clear();
      return group(root, []);
    }],
  };
}

function hasDisplayMath(node: Paragraph): boolean {
  return node.children.some((child) => child.type === "text" && child.value.includes("$$"));
}

function afterPoint(point: Token["end"]): Token["end"] {
  return { ...point, column: point.column + 1, offset: point.offset + 1, _bufferIndex: point._bufferIndex + 1 };
}

/** Whether a tree has a tag whose other half is further away in the note. */
export function hasUnpairedHtml(nodes: readonly Nodes[]): boolean {
  let found = false;
  for (const node of nodes) visitMarkdown(node, (item) => { found ||= item.type === "denoteSource" && item.unpaired === true; });
  return found;
}

/** The source of a block that is written back as it was. */
function rawBlock(node: Nodes): string | null {
  if (node.type === "html" || node.type === "denoteHtml" || node.type === "denoteSource") return node.value;
  return node.type === "denoteHtmlBlock" || node.type === "denoteHtmlSummary" ? node.open : null;
}

const isHtmlBlock = (node: Nodes) => /^\s*</.test(rawBlock(node) ?? "");

/** Adds no blank line between blocks that had none, where that still means the same. */
const joinTight: Join = (left, right) => {
  if (right.data?.denoteTight?.before) {
    if (right.type === "footnoteDefinition") return left.type === right.type ? 0 : undefined;
    const ended = isHtmlBlock(left) || ["code", "heading", "thematicBreak"].includes(left.type);
    if (ended || interruptsParagraph(rawBlock(right) ?? "")) return 0;
  }
  // Other HTML goes on until a blank line.
  return left.data?.denoteTight?.after && /-->\s*$/.test(rawBlock(left) ?? "") ? 0 : undefined;
};

function raw(write: (node: any) => string): Handle {
  return Object.assign((node: unknown) => write(node), { peek: (node: unknown) => write(node).charAt(0) });
}

const writeLink: Handle = Object.assign((...args: Parameters<Handle>) => {
  const [node] = args;
  const [text] = node.children;
  return node.data?.denoteAutolink && text?.type === "text" && autolinkText(node.url, text.value)
    ? `<${text.value}>`
    : defaultHandlers.link(...(args as Parameters<typeof defaultHandlers.link>));
}, { peek: defaultHandlers.link.peek });

const writeElement: Handle = Object.assign((...[node, , state, info]: Parameters<Handle>) => {
  const tracker = state.createTracker(info);
  const exit = state.enter("denoteHtmlElement");
  const open = tracker.move(node.open);
  const content = tracker.move(state.containerPhrasing(node, { ...tracker.current(), before: ">", after: "<" }));
  exit();
  return open + content + node.close;
}, { peek: () => "<" });

const writeBlock: Handle = (node: RichHtmlBlock, _parent, state, info) => {
  const tracker = state.createTracker(info);
  const exit = state.enter("denoteHtmlBlock");
  const [first] = node.children;
  // Without a blank line, Markdown after the tag would be read as HTML.
  const lead = first && !isHtmlBlock(first) ? "\n\n" : node.lead;
  tracker.move(node.open + lead);
  const content = state.containerFlow(node as never, tracker.current());
  exit();
  return node.open + lead + (content === "" ? "" : content + node.trail) + node.close;
};

const writeMath: Handle = Object.assign((...[node, , state, info]: Parameters<Handle>) => {
  let { value } = node as RichMath;
  if (state.stack.includes("headingAtx") || state.stack.includes("tableCell")) value = value.replace(/\s*[\r\n]\s*/g, " ");
  // Only a formula in backticks can have a letter or digit right after it.
  if (/^[\p{L}\p{N}_]/u.test(info.after) && /^\$[^$`]/.test(value)) value = inlineMath(mathTex(value), false);
  return state.stack.includes("tableCell") ? value.replace(/\|/g, "\\|") : value;
}, { peek: () => "$" });

export function githubToMarkdown(): ToMarkdownExtension {
  return {
    // The serializer looks at one node at a time and misses a backslash right before HTML.
    unsafe: [{ character: "\\", after: "<", inConstruct: "phrasing" }],
    join: [joinTight],
    handlers: {
      ...gfmFootnoteToMarkdown().handlers,
      denoteEscape: raw(({ value }: RichEscape) => `\\${value}`),
      denoteHtml: raw(({ value }: RichHtml) => value),
      denoteHtmlBlock: writeBlock,
      denoteHtmlBreak: (node: RichHtmlBreak, _parent, state) =>
        state.stack.includes("headingAtx") || state.stack.includes("tableCell") ? node.value.trimEnd() : node.value,
      denoteHtmlElement: writeElement,
      denoteHtmlSummary: ({ open, source, close }: RichHtmlSummary) => open + source + close,
      denoteMath: writeMath,
      denoteSource: raw(({ value }: RichSource) => value),
      imageReference: Object.assign((...args: Parameters<Handle>) =>
        args[0].data?.denoteRaw ?? defaultHandlers.imageReference(...(args as Parameters<typeof defaultHandlers.imageReference>)),
      { peek: () => "!" }),
      link: writeLink,
    } as Record<string, Handle>,
  };
}
