import { $createLinkNode, $isLinkNode, LinkNode } from "@lexical/link";
import { $isListItemNode } from "@lexical/list";
import {
  addComposerChild$,
  addExportVisitor$,
  addImportVisitor$,
  addLexicalNode$,
  addMdastExtension$,
  addNestedEditorChild$,
  addSyntaxExtension$,
  addTableCellEditorChild$,
  addToMarkdownExtension$,
  NESTED_EDITOR_UPDATED_COMMAND,
  type LexicalExportVisitor,
  type MdastImportVisitor,
  realmPlugin,
} from "@mdxeditor/editor";
import {
  $applyNodeReplacement,
  $createParagraphNode,
  $createTextNode,
  $getNodeByKey,
  $getSelection,
  $getState,
  $isElementNode,
  $isLineBreakNode,
  $isParagraphNode,
  $isRangeSelection,
  $isTextNode,
  $setState,
  COMMAND_PRIORITY_CRITICAL,
  createState,
  DecoratorNode,
  ElementNode,
  IS_BOLD,
  IS_CODE,
  IS_HIGHLIGHT,
  IS_ITALIC,
  IS_STRIKETHROUGH,
  IS_SUBSCRIPT,
  IS_SUPERSCRIPT,
  IS_UNDERLINE,
  KEY_ENTER_COMMAND,
  LineBreakNode,
  type ElementDOMSlot,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type SerializedElementNode,
  type SerializedLexicalNode,
  TextNode,
} from "lexical";
import type { Nodes, Parents, PhrasingContent, RootContent } from "mdast";
import { gfmFootnoteFromMarkdown } from "mdast-util-gfm-footnote";
import { gfmFootnote } from "micromark-extension-gfm-footnote";
import { useEffect, type ReactNode, type RefObject } from "react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $findMatchingParent, mergeRegister } from "@lexical/utils";
import { isDisplayMath, mathFromMarkdown, mathSyntax, typedMath } from "../lib/mathMarkdown";
import { githubFromMarkdown, githubToMarkdown, htmlSource, type Tight } from "../lib/githubMarkdown";
import { $markersOf } from "../lib/markdownSourceMarkers";
import { referenceDefinitionFor, type ReferenceMarkdownSnapshot } from "../lib/referenceMarkdown";
import {
  encodeHtmlText,
  htmlTree,
  isSafeRichHtmlImageSrc,
  isVoidHtmlTag,
  tokenizeHtml,
  type HtmlNode,
  type HtmlToken,
} from "../lib/safeRichHtml";
import { MathFormula, registerMathKeys } from "./MathFormula";
import { htmlDomAttributes, SafeHtml } from "./SafeHtml";

type Mdast<Type extends Nodes["type"]> = Extract<Nodes, { type: Type }>;
type Tag = Extract<HtmlToken, { type: "open" }>;
type ExportActions = Parameters<NonNullable<LexicalExportVisitor<LexicalNode, Nodes>["visitLexicalNode"]>>[0]["actions"];

/** Formatting around a node that has none of its own, such as the bold in `**<kbd>x</kbd>**`. */
const outerFormat = createState("denoteOuterFormat", { parse: (value) => typeof value === "number" ? value : 0 });
const escaped = createState("denoteEscaped", { parse: (value) => value === true });
const autolink = createState("denoteAutolink", { parse: (value) => value === true });
const tight = createState("denoteTight", {
  parse: (value): Tight | undefined => {
    if (typeof value !== "object" || value === null) return undefined;
    const { before, after } = value as Tight;
    return { before: before === true, after: after === true };
  },
  isEqual: (left, right) => left?.before === right?.before && left?.after === right?.after,
});

const FORMATS: ReadonlyArray<{ flag: number; type: "emphasis" | "strong" | "delete" | "highlight" | "mdxJsxTextElement"; name?: string }> = [
  { flag: IS_UNDERLINE, type: "mdxJsxTextElement", name: "u" },
  { flag: IS_SUPERSCRIPT, type: "mdxJsxTextElement", name: "sup" },
  { flag: IS_SUBSCRIPT, type: "mdxJsxTextElement", name: "sub" },
  { flag: IS_ITALIC, type: "emphasis" },
  { flag: IS_BOLD, type: "strong" },
  { flag: IS_STRIKETHROUGH, type: "delete" },
  { flag: IS_HIGHLIGHT, type: "highlight" },
];

const formatOf = (node: LexicalNode) => $isTextNode(node) ? node.getFormat() : $getState(node, outerFormat);

/** Opens the formatting around an inline node, or goes on with that of the node before it. */
function $formattedParent(node: LexicalNode, parent: Parents, actions: ExportActions): Parents {
  const markers = $markersOf(node);
  let remaining = FORMATS.filter(({ flag }) => formatOf(node) & flag);
  let current = parent;
  for (;;) {
    const last = current.children[current.children.length - 1] as Nodes | undefined;
    const format = last && remaining.find(({ type, name }) => last.type === type && (!name || "name" in last && last.name === name));
    if (!last || !format) break;
    const marker = format.type === "emphasis" || format.type === "strong" ? markers[format.type] : null;
    if (marker && last.data?.denoteMarker && last.data.denoteMarker !== marker) break;
    remaining = remaining.filter((item) => item !== format);
    current = last as Parents;
  }
  const run = (flag: number) => {
    let length = 0;
    for (let next = node.getNextSibling(); next && formatOf(next) & flag; next = next.getNextSibling()) length += 1;
    return length;
  };
  remaining.sort((left, right) => Number(Boolean(right.name)) - Number(Boolean(left.name)) || run(right.flag) - run(left.flag));
  for (const { type, name } of remaining) {
    const marker = type === "emphasis" || type === "strong" ? markers[type] : null;
    current = actions.appendToParent(current as never, {
      type, children: [],
      ...(name ? { name, attributes: [] } : {}),
      ...(marker ? { data: { denoteMarker: marker } } : {}),
    } as never) as Parents;
  }
  return current;
}

interface SerializedAtomNode extends SerializedLexicalNode {
  mdast: AtomMdast;
}

type AtomMdast = Mdast<"denoteHtml" | "denoteMath" | "denoteSource" | "footnoteReference" | "imageReference">;

/** The image behind `![alt][label]`, whose address is elsewhere in the note. */
declare module "mdast" {
  interface Data {
    denoteImage?: { src: string; title: string | null };
  }
}

/** Markup that is shown as a whole and written back exactly as it was. */
export class MarkdownAtomNode extends DecoratorNode<ReactNode> {
  __mdast: AtomMdast;

  static getType(): string {
    return "markdown-atom";
  }

  static clone(node: MarkdownAtomNode): MarkdownAtomNode {
    return new MarkdownAtomNode(node.__mdast, node.__key);
  }

  static importJSON(serialized: SerializedLexicalNode & Record<string, unknown>): MarkdownAtomNode {
    const { mdast } = serialized as unknown as SerializedAtomNode;
    const node = mdast.type === "denoteHtml" ? checkedHtml(mdast) : mdast;
    return $applyNodeReplacement(new MarkdownAtomNode(node)).updateFromJSON(serialized as never);
  }

  constructor(mdast: AtomMdast, key?: NodeKey) {
    super(key);
    this.__mdast = mdast;
  }

  exportJSON(): SerializedAtomNode {
    return { ...super.exportJSON(), mdast: this.__mdast };
  }

  getMdast(): AtomMdast {
    return this.getLatest().__mdast;
  }

  getTextContent(): string {
    return this.getMath()?.value ?? "";
  }

  getMath(): Mdast<"denoteMath"> | null {
    const node = this.getMdast();
    return node.type === "denoteMath" ? node : null;
  }

  setMath(change: Partial<Pick<Mdast<"denoteMath">, "value" | "display">>): void {
    const math = this.getMath();
    if (math) this.getWritable().__mdast = { ...math, ...change };
  }

  isInline(): boolean {
    return this.__mdast.type === "denoteHtml" || this.__mdast.type === "denoteSource" ? this.__mdast.inline : true;
  }

  private changeMath = (editor: LexicalEditor, value: string | null) => {
    editor.update(() => {
      const node = $getNodeByKey(this.__key);
      if (!(node instanceof MarkdownAtomNode)) return;
      if (value === null) node.remove();
      else node.setMath({ value });
    }, { discrete: true });
    // A table cell or callout passes the change on to the note.
    editor.dispatchCommand(NESTED_EDITOR_UPDATED_COMMAND, undefined);
  };

  /** HTML comments are in the note, but not on the page. */
  isHidden(): boolean {
    return this.__mdast.type === "denoteHtml" &&
      this.__mdast.html.every((node) => node.type === "comment" || node.type === "text" && !node.value.trim());
  }

  isIsolated(): boolean {
    return this.isHidden();
  }

  isKeyboardSelectable(): boolean {
    return !this.isHidden();
  }

  createDOM(): HTMLElement {
    const element = document.createElement(this.isInline() ? "span" : "div");
    const { __mdast: node } = this;
    element.className = node.type === "denoteMath"
      ? `markdown-math-node${node.display ? " markdown-math-node--display" : ""}`
      : `safe-rich-html${this.isInline() ? " safe-rich-html--inline" : ""}`;
    element.dataset.denoteMarkdownAtom = this.__mdast.type;
    if (this.isHidden()) {
      element.hidden = true;
      element.setAttribute("aria-hidden", "true");
    }
    applyOuterFormat(element, this);
    return element;
  }

  updateDOM(previous: this): boolean {
    const { __mdast: node } = this;
    return node.type === "denoteMath" && previous.__mdast.type === "denoteMath" && node.display !== previous.__mdast.display;
  }

  decorate(): ReactNode {
    const node = this.__mdast;
    if (node.type === "denoteMath") {
      return <MathFormula nodeKey={this.__key} value={node.value} display={node.display} onChange={this.changeMath} />;
    }
    if (node.type === "denoteHtml") return this.isHidden() ? null : <SafeHtml nodes={node.html} />;
    if (node.type === "denoteSource") return <SourceMarkup value={node.value} reason={node.reason} inline={node.inline} />;
    if (node.type === "footnoteReference") {
      const label = node.label ?? node.identifier;
      return (
        <sup>
          <a href={`#${label}`} data-denote-footnote={node.identifier} aria-label={`Footnote ${label}`}>{label}</a>
        </sup>
      );
    }
    const image = node.data?.denoteImage;
    if (!image || !isSafeRichHtmlImageSrc(image.src)) {
      return <SourceMarkup value={node.data?.denoteRaw ?? ""} reason="an image without a usable address" inline />;
    }
    const attributes = { src: image.src, alt: node.alt ?? "", ...(image.title ? { title: image.title } : {}) };
    return <SafeHtml nodes={[{ type: "element", tag: "img", attributes, open: "", close: "", children: [] }]} />;
  }
}

function SourceMarkup({ value, reason, inline }: { value: string; reason: string; inline: boolean }) {
  const title = `Shown as source: ${reason}`;
  return inline
    ? <code className="markdown-source" title={title}>{value}</code>
    : <pre className="markdown-source" title={title}><code>{value}</code></pre>;
}

/** Copied content can come from anywhere, so it is checked again. */
function checkedHtml(node: Mdast<"denoteHtml">): AtomMdast {
  const tokens = tokenizeHtml(node.value);
  const html = tokens && htmlTree(tokens);
  return html
    ? { ...node, html }
    : { type: "denoteSource", value: node.value, reason: "unsupported HTML", inline: node.inline };
}

function applyOuterFormat(element: HTMLElement, node: LexicalNode) {
  const format = $getState(node, outerFormat);
  if (format & IS_BOLD) element.style.fontWeight = "bold";
  if (format & IS_ITALIC) element.style.fontStyle = "italic";
  const lines = [format & IS_UNDERLINE ? "underline" : "", format & IS_STRIKETHROUGH ? "line-through" : ""].join(" ").trim();
  if (lines) element.style.textDecoration = lines;
}

interface SerializedHtmlNode extends SerializedElementNode {
  open: string;
  close: string;
}

/** An element whose opening and closing tags are written back as they were. */
abstract class HtmlContainerNode extends ElementNode {
  __tag: Tag;
  __open: string;
  __close: string;

  constructor(open: string, close: string, key?: NodeKey) {
    super(key);
    const tokens = tokenizeHtml(open.trim());
    const tag = tokens?.length === 1 ? tokens[0] : null;
    const end = tokenizeHtml(close.trim());
    if (tag?.type !== "open" || end?.length !== 1 || end[0].type !== "close" || end[0].tag !== tag.tag) {
      throw new Error("An HTML element needs an allowed opening tag and its closing tag.");
    }
    this.__tag = tag;
    this.__open = open;
    this.__close = close;
  }

  exportJSON(): SerializedHtmlNode {
    return { ...super.exportJSON(), open: this.__open, close: this.__close };
  }

  getTag(): string {
    return this.__tag.tag;
  }

  createDOM(): HTMLElement {
    const element = document.createElement(this.__tag.tag);
    for (const [name, value] of Object.entries(htmlDomAttributes(this.__tag.tag, this.__tag.attributes))) {
      element.setAttribute(name, value);
    }
    return element;
  }

  updateDOM(): boolean {
    return false;
  }
}

/** An inline element around text that can be edited, such as `<kbd>`. */
export class HtmlElementNode extends HtmlContainerNode {
  static getType(): string {
    return "html-element";
  }

  static clone(node: HtmlElementNode): HtmlElementNode {
    return new HtmlElementNode(node.__open, node.__close, node.__key);
  }

  static importJSON(serialized: SerializedElementNode & Record<string, unknown>): HtmlElementNode {
    const { open, close } = serialized as unknown as SerializedHtmlNode;
    return $applyNodeReplacement(new HtmlElementNode(open, close)).updateFromJSON(serialized);
  }

  createDOM(): HTMLElement {
    const element = super.createDOM();
    applyOuterFormat(element, this);
    return element;
  }

  isInline(): true {
    return true;
  }

  canBeEmpty(): false {
    return false;
  }

  canInsertTextBefore(): false {
    return false;
  }

  canInsertTextAfter(): false {
    return false;
  }
}

interface SerializedHtmlBlockNode extends SerializedHtmlNode {
  lead: string;
  trail: string;
}

/** A block element with Markdown inside it, such as `<details>`. */
export class HtmlBlockNode extends HtmlContainerNode {
  __lead: string;
  __trail: string;

  static getType(): string {
    return "html-block";
  }

  static clone(node: HtmlBlockNode): HtmlBlockNode {
    return new HtmlBlockNode(node.__open, node.__close, node.__lead, node.__trail, node.__key);
  }

  static importJSON(serialized: SerializedElementNode & Record<string, unknown>): HtmlBlockNode {
    const { open, close, lead, trail } = serialized as unknown as SerializedHtmlBlockNode;
    return $applyNodeReplacement(new HtmlBlockNode(open, close, lead, trail)).updateFromJSON(serialized);
  }

  constructor(open: string, close: string, lead: string, trail: string, key?: NodeKey) {
    super(open, close, key);
    this.__lead = lead;
    this.__trail = trail;
  }

  exportJSON(): SerializedHtmlBlockNode {
    return { ...super.exportJSON(), lead: this.__lead, trail: this.__trail };
  }

  /** The Markdown node without its children. */
  getMdast() {
    const { tag, attributes } = this.__tag;
    return { tag, attributes, open: this.__open, close: this.__close, lead: this.__lead, trail: this.__trail };
  }
}

interface SerializedHtmlSummaryNode extends SerializedHtmlNode {
  source: string;
  unchanged: string;
}

/** The line that opens a details block. Its source is HTML, also after an edit. */
export class HtmlSummaryNode extends HtmlContainerNode {
  __source: string;
  /** What the content is written as while nobody edits it. */
  __unchanged: string;

  static getType(): string {
    return "html-summary";
  }

  static clone(node: HtmlSummaryNode): HtmlSummaryNode {
    return new HtmlSummaryNode(node.__open, node.__close, node.__source, node.__unchanged, node.__key);
  }

  static importJSON(serialized: SerializedElementNode & Record<string, unknown>): HtmlSummaryNode {
    const { open, close, source, unchanged } = serialized as unknown as SerializedHtmlSummaryNode;
    return $applyNodeReplacement(new HtmlSummaryNode(open, close, source, unchanged)).updateFromJSON(serialized);
  }

  constructor(open: string, close: string, source: string, unchanged: string, key?: NodeKey) {
    super(open, close, key);
    this.__source = source;
    this.__unchanged = unchanged;
  }

  exportJSON(): SerializedHtmlSummaryNode {
    return { ...super.exportJSON(), source: this.__source, unchanged: this.__unchanged };
  }

  getMdast(): Mdast<"denoteHtmlSummary"> {
    const source = this.__source;
    const content = $childrenHtml(this);
    const [, lead, trail] = /^(\s*)[\s\S]*?(\s*)$/.exec(source)!;
    return {
      type: "denoteHtmlSummary",
      open: this.__open,
      close: this.__close,
      source: content === this.__unchanged ? source : lead + content + trail,
    };
  }

  insertNewAfter(_selection: unknown, restoreSelection = true): LexicalNode {
    return this.insertAfter($createParagraphNode(), restoreSelection);
  }

  collapseAtStart(): true {
    return true;
  }
}

function $createSummary(open: string, close: string, source: string): HtmlSummaryNode {
  const summary = $applyNodeReplacement(new HtmlSummaryNode(open, close, source, ""));
  const tokens = tokenizeHtml(source);
  $appendHtml(summary, (tokens && htmlTree(tokens, "summary")) ?? []);
  const first = summary.getFirstDescendant();
  if ($isTextNode(first)) first.setTextContent(first.getTextContent().trimStart());
  const last = summary.getLastDescendant();
  if ($isTextNode(last)) last.setTextContent(last.getTextContent().trimEnd());
  summary.__unchanged = $childrenHtml(summary);
  return summary;
}

function $appendHtml(parent: ElementNode, nodes: readonly HtmlNode[]) {
  for (const node of nodes) {
    if (node.type === "text") {
      parent.append($createTextNode(node.value.replace(/\s+/g, " ")));
    } else if (node.type === "element" && node.tag === "br") {
      parent.append($createBreak(node.open));
    } else if (node.type === "comment" || isVoidHtmlTag(node.tag) || node.tag === "picture" || node.children.length === 0) {
      parent.append($createAtom({ type: "denoteHtml", value: htmlSource(node), html: [node], inline: true }));
    } else {
      const element = $applyNodeReplacement(new HtmlElementNode(node.open, node.close));
      $appendHtml(element, node.children);
      parent.append(element);
    }
  }
}

const HTML_FORMATS: ReadonlyArray<[flag: number, tag: string]> = [
  [IS_CODE, "code"],
  [IS_BOLD, "strong"],
  [IS_ITALIC, "em"],
  [IS_STRIKETHROUGH, "s"],
  [IS_UNDERLINE, "u"],
  [IS_SUBSCRIPT, "sub"],
  [IS_SUPERSCRIPT, "sup"],
  [IS_HIGHLIGHT, "mark"],
];

function $childrenHtml(parent: ElementNode): string {
  return parent.getChildren().map((node): string => {
    if ($isTextNode(node)) {
      return HTML_FORMATS.reduce((html, [flag, tag]) => node.getFormat() & flag ? `<${tag}>${html}</${tag}>` : html,
        encodeHtmlText(node.getTextContent()));
    }
    if (node instanceof HtmlBreakNode) return node.getValue();
    if ($isLineBreakNode(node)) return "<br>";
    if (node instanceof MarkdownAtomNode) {
      const mdast = node.getMdast();
      return mdast.type === "denoteHtml" ? mdast.value : encodeHtmlText(node.getTextContent());
    }
    if (!$isElementNode(node)) return encodeHtmlText(node.getTextContent());
    if (node instanceof HtmlElementNode) return node.__open + $childrenHtml(node) + node.__close;
    return $isLinkNode(node)
      ? `<a href="${encodeHtmlText(node.getURL()).replace(/"/g, "&quot;")}">${$childrenHtml(node)}</a>`
      : $childrenHtml(node);
  }).join("");
}

interface SerializedBreakNode extends SerializedLexicalNode {
  value: string;
}

export class HtmlBreakNode extends LineBreakNode {
  __value: string;

  static getType(): string {
    return "html-break";
  }

  static clone(node: HtmlBreakNode): HtmlBreakNode {
    return new HtmlBreakNode(node.__value, node.__key);
  }

  static importJSON(serialized: SerializedLexicalNode & Record<string, unknown>): HtmlBreakNode {
    const { value } = serialized as unknown as SerializedBreakNode;
    return $createBreak(/^<br\s*\/?>\n?$/i.test(value) ? value : "<br>").updateFromJSON(serialized as never);
  }

  constructor(value: string, key?: NodeKey) {
    super(key);
    this.__value = value;
  }

  exportJSON(): SerializedBreakNode {
    return { ...super.exportJSON(), value: this.__value };
  }

  getValue(): string {
    return this.__value;
  }
}

interface SerializedFootnoteNode extends SerializedElementNode {
  identifier: string;
  label: string;
}

/** The text of a footnote, with a link back to where it is used. */
export class FootnoteDefinitionNode extends ElementNode {
  __identifier: string;
  __label: string;

  static getType(): string {
    return "footnote-definition";
  }

  static clone(node: FootnoteDefinitionNode): FootnoteDefinitionNode {
    return new FootnoteDefinitionNode(node.__identifier, node.__label, node.__key);
  }

  static importJSON(serialized: SerializedElementNode & Record<string, unknown>): FootnoteDefinitionNode {
    const { identifier, label } = serialized as unknown as SerializedFootnoteNode;
    return $applyNodeReplacement(new FootnoteDefinitionNode(identifier, label)).updateFromJSON(serialized);
  }

  constructor(identifier: string, label: string, key?: NodeKey) {
    super(key);
    this.__identifier = identifier;
    this.__label = label;
  }

  exportJSON(): SerializedFootnoteNode {
    return { ...super.exportJSON(), identifier: this.__identifier, label: this.__label };
  }

  getMdast() {
    return { identifier: this.__identifier, label: this.__label };
  }

  createDOM(): HTMLElement {
    const element = document.createElement("div");
    element.className = "denote-footnote";
    element.dataset.denoteFootnoteDefinition = this.__identifier;
    const back = document.createElement("a");
    back.href = `#${this.__label}`;
    back.contentEditable = "false";
    back.className = "denote-footnote__back";
    back.dataset.denoteFootnoteBack = this.__identifier;
    back.textContent = `${this.__label} ↩`;
    back.setAttribute("aria-label", `Back to footnote reference ${this.__label}`);
    element.append(back, document.createElement("div"));
    return element;
  }

  getDOMSlot(element: HTMLElement): ElementDOMSlot<HTMLElement> {
    return super.getDOMSlot(element).withElement(element.lastElementChild as HTMLElement);
  }

  updateDOM(): false {
    return false;
  }
}

function $createAtom(mdast: AtomMdast): MarkdownAtomNode {
  return $applyNodeReplacement(new MarkdownAtomNode(mdast));
}

function $createBreak(value: string): HtmlBreakNode {
  return $applyNodeReplacement(new HtmlBreakNode(value));
}

const blockData = (node: LexicalNode) => {
  const value = $getState(node, tight);
  return value ? { data: { denoteTight: value } } : {};
};

function importVisitors(snapshot: () => ReferenceMarkdownSnapshot): Array<MdastImportVisitor<never>> {
  const visitor = <Type extends Nodes["type"]>(
    type: Type,
    visitNode: MdastImportVisitor<Mdast<Type>>["visitNode"],
    testNode: (node: Mdast<Type>) => boolean = () => true,
  ) => ({
    testNode: (node: Nodes) => node.type === type && testNode(node as Mdast<Type>),
    visitNode,
    priority: 500,
  }) as unknown as MdastImportVisitor<never>;
  const atom = <Type extends AtomMdast["type"]>(type: Type, prepare = (node: Mdast<Type>): AtomMdast => node as AtomMdast) =>
    visitor(type, ({ mdastNode, lexicalParent, actions }) => {
      const { position: _, ...mdast } = prepare(mdastNode);
      const node = $createAtom(mdast as AtomMdast);
      $setState(node, outerFormat, actions.getParentFormatting());
      $setState(node, tight, (mdastNode as AtomMdast).data?.denoteTight);
      (lexicalParent as ElementNode).append(node);
    });
  return [
    atom("denoteHtml"),
    atom("denoteMath"),
    atom("denoteSource"),
    atom("footnoteReference"),
    atom("imageReference", (node) => {
      const definition = referenceDefinitionFor(snapshot(), node);
      const image = definition?.resolvedUrl ? { src: definition.resolvedUrl, title: definition.title } : undefined;
      return { ...node, data: { ...node.data, denoteImage: image } };
    }),
    visitor("denoteHtmlElement", ({ mdastNode, actions }) => {
      const node = $applyNodeReplacement(new HtmlElementNode(mdastNode.open, mdastNode.close));
      $setState(node, outerFormat, actions.getParentFormatting());
      actions.removeFormatting(actions.getParentFormatting() as never);
      actions.addAndStepInto(node);
    }),
    visitor("denoteHtmlBlock", ({ mdastNode, actions }) => {
      const { open, close, lead, trail } = mdastNode;
      const node = $applyNodeReplacement(new HtmlBlockNode(open, close, lead, trail));
      $setState(node, tight, mdastNode.data?.denoteTight);
      actions.addAndStepInto(node);
    }),
    visitor("denoteHtmlSummary", ({ mdastNode: { open, close, source }, lexicalParent }) => {
      (lexicalParent as ElementNode).append($createSummary(open, close, source));
    }),
    visitor("denoteHtmlBreak", ({ mdastNode, lexicalParent, actions }) => {
      const node = $createBreak(mdastNode.value);
      $setState(node, outerFormat, actions.getParentFormatting());
      (lexicalParent as ElementNode).append(node);
    }),
    visitor("denoteEscape", ({ mdastNode, lexicalParent, actions }) => {
      const node = $createTextNode(mdastNode.value).setFormat(actions.getParentFormatting());
      $setState(node, escaped, true);
      (lexicalParent as ElementNode).append(node);
    }),
    visitor("footnoteDefinition", ({ mdastNode, actions }) => {
      const { identifier, label } = mdastNode;
      const node = $applyNodeReplacement(new FootnoteDefinitionNode(identifier, label ?? identifier));
      $setState(node, tight, mdastNode.data?.denoteTight);
      actions.addAndStepInto(node);
    }),
    visitor("link", ({ mdastNode, actions }) => {
      const node = $createLinkNode(mdastNode.url);
      $setState(node, autolink, true);
      $setState(node, outerFormat, actions.getParentFormatting());
      actions.removeFormatting(actions.getParentFormatting() as never);
      actions.addAndStepInto(node);
    }, (node) => node.data?.denoteAutolink === true),
  ];
}

function exportVisitors(): Array<LexicalExportVisitor<never, never>> {
  const visitor = <Node extends LexicalNode>(
    testLexicalNode: (node: LexicalNode) => node is Node,
    visitLexicalNode: (node: Node, parent: Parents, actions: ExportActions) => void,
  ) => ({
    testLexicalNode,
    visitLexicalNode: ({ lexicalNode, mdastParent, actions }: {
      lexicalNode: Node; mdastParent: Parents; actions: ExportActions;
    }) => visitLexicalNode(lexicalNode, mdastParent, actions),
    priority: 600,
  }) as unknown as LexicalExportVisitor<never, never>;
  const append = (actions: ExportActions, parent: Parents, node: RootContent | PhrasingContent) =>
    actions.appendToParent(parent as never, node as never);
  return [
    visitor((node) => node instanceof MarkdownAtomNode, (node, parent, actions) => {
      const mdast = node.getMdast();
      append(actions, node.isInline() ? $formattedParent(node, parent, actions) : parent, {
        ...mdast,
        data: { ...mdast.data, denoteTight: $getState(node, tight) },
      });
    }),
    visitor((node) => node instanceof HtmlElementNode, (node, parent, actions) => {
      const { tag, attributes } = node.__tag;
      const element: Mdast<"denoteHtmlElement"> = {
        type: "denoteHtmlElement", tag, attributes, open: node.__open, close: node.__close, children: [],
      };
      append(actions, $formattedParent(node, parent, actions), element);
      actions.visitChildren(node, element as never);
    }),
    visitor((node) => node instanceof HtmlBlockNode, (node, _parent, actions) => {
      actions.addAndStepInto("denoteHtmlBlock", { ...node.getMdast(), ...blockData(node) });
    }),
    visitor((node) => node instanceof HtmlSummaryNode, (node, parent, actions) => {
      append(actions, parent, node.getMdast());
    }),
    visitor((node) => node instanceof HtmlBreakNode, (node, parent, actions) => {
      append(actions, $formattedParent(node, parent, actions), { type: "denoteHtmlBreak", value: node.getValue() });
    }),
    visitor((node) => node instanceof FootnoteDefinitionNode, (node, _parent, actions) => {
      actions.addAndStepInto("footnoteDefinition", { ...node.getMdast(), ...blockData(node) });
    }),
    visitor((node): node is TextNode =>
      $isTextNode(node) && $getState(node, escaped) && /^[#$]/.test(node.getTextContent()) && !node.hasFormat("code"),
    (node, parent, actions) => {
      const formatted = $formattedParent(node, parent, actions);
      append(actions, formatted, { type: "denoteEscape", value: node.getTextContent()[0] });
      const rest = node.getTextContent().slice(1);
      if (rest) append(actions, formatted, { type: "text", value: rest });
    }),
    visitor((node): node is LinkNode => $isLinkNode(node) && $getState(node, autolink), (node, parent, actions) => {
      const link: Mdast<"link"> = {
        type: "link", url: node.getURL(), title: node.getTitle(), children: [], data: { denoteAutolink: true },
      };
      append(actions, $formattedParent(node, parent, actions), link);
      actions.visitChildren(node, link as never);
    }),
  ];
}

function TypedMath() {
  const [editor] = useLexicalComposerContext();
  useEffect(() => mergeRegister(
    editor.registerNodeTransform(TextNode, (node) => $replaceTypedMath(node, false)),
    editor.registerNodeTransform(MarkdownAtomNode, (node) => {
      const math = node.getMath();
      if (!math) return;
      const parent = node.getParent();
      const display = isDisplayMath(math.value) && ($isParagraphNode(parent) || $isListItemNode(parent)) && parent.getChildrenSize() === 1;
      if (display !== math.display) node.setMath({ display });
    }),
    editor.registerCommand(KEY_ENTER_COMMAND, () => {
      const selection = $getSelection();
      const node = $isRangeSelection(selection) && selection.isCollapsed() ? selection.anchor.getNode() : null;
      if ($isTextNode(node) && node.getNextSibling() === null) $replaceTypedMath(node, true);
      return false;
    }, COMMAND_PRIORITY_CRITICAL),
    registerMathKeys(editor),
  ), [editor]);
  return null;
}

/** Turns a formula that was just typed or pasted as text into a drawn one. */
function $replaceTypedMath(node: TextNode, ended: boolean): void {
  if (!node.isSimpleText() || node.hasFormat("code") || $getState(node, escaped)) return;
  if ($findMatchingParent(node, (parent) => parent instanceof HtmlSummaryNode || $isLinkNode(parent))) return;
  const text = node.getTextContent();
  const found = text.includes("$") ? typedMath(text, ended || node.getNextSibling() !== null) : null;
  if (!found) return;
  const selection = $getSelection();
  const { index, value } = found;
  const end = index + value.length;
  const caret = $isRangeSelection(selection) && selection.isCollapsed() && selection.anchor.key === node.getKey()
    ? selection.anchor.offset : null;
  const formula = $createAtom({ type: "denoteMath", value, display: false });
  $setState(formula, outerFormat, node.getFormat());
  const parts = node.splitText(index, end);
  const source = parts[index > 0 ? 1 : 0];
  source.replace(formula);
  if (caret === null || caret < end) return;
  const rest = formula.getNextSibling();
  if ($isTextNode(rest)) rest.select(caret - end, caret - end);
  else formula.selectNext(0, 0);
}

/** Shows the HTML and extended Markdown that GitHub renders, and writes it back unchanged. */
export const githubMarkdownPlugin = realmPlugin<{ snapshot: RefObject<ReferenceMarkdownSnapshot>; math: boolean }>({
  init(realm, params) {
    realm.pub(addSyntaxExtension$, gfmFootnote());
    realm.pub(addMdastExtension$, gfmFootnoteFromMarkdown());
    realm.pub(addMdastExtension$, githubFromMarkdown({ math: params!.math }));
    if (params!.math) {
      realm.pub(addSyntaxExtension$, mathSyntax());
      realm.pub(addMdastExtension$, mathFromMarkdown());
      realm.pub(addComposerChild$, TypedMath);
      realm.pub(addNestedEditorChild$, TypedMath);
      realm.pub(addTableCellEditorChild$, TypedMath);
    }
    realm.pub(addToMarkdownExtension$, githubToMarkdown());
    realm.pub(addLexicalNode$, [
      FootnoteDefinitionNode, HtmlBlockNode, HtmlBreakNode, HtmlElementNode, HtmlSummaryNode, MarkdownAtomNode,
    ]);
    realm.pub(addImportVisitor$, importVisitors(() => params!.snapshot.current));
    realm.pub(addExportVisitor$, exportVisitors());
  },
});
