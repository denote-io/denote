/** Formatting and links inside a line of text. */
const PHRASING = words(
  "a b br code del em i img ins kbd mark picture q s samp strike strong sub sup u var",
);
const BLOCKS = words("blockquote details div dl h1 h2 h3 h4 h5 h6 hr ol p pre table ul");
const VOID = words("br hr img source");
const FLOW = new Set([...PHRASING, ...BLOCKS]);
const TABLE_SECTIONS = words("tbody tfoot thead");
const ROWS = words("tr");

/** What each element may hold. The rest holds formatted text. */
const CONTENT = new Map(Object.entries<ReadonlySet<string>>({
  blockquote: FLOW,
  dd: FLOW,
  details: new Set([...FLOW, "summary"]),
  div: FLOW,
  dl: words("dd dt"),
  li: FLOW,
  ol: words("li"),
  picture: words("img source"),
  summary: new Set([...PHRASING, "h1", "h2", "h3", "h4", "h5", "h6"]),
  table: new Set([...TABLE_SECTIONS, ...ROWS, "caption"]),
  tbody: ROWS,
  td: FLOW,
  tfoot: ROWS,
  th: FLOW,
  thead: ROWS,
  tr: words("td th"),
  ul: words("li"),
}));
const WITHOUT_TEXT = words("dl ol picture table tbody tfoot thead tr ul");
const TAGS = new Set([...FLOW, ...CONTENT.keys(), "caption", "dt", "source"]);

const MAX_IMAGE_DIMENSION = 4096;
const MAX_SPAN = 1000;
const isText = () => true;
const isAlignment = oneOf("center justify left right");
const isSpan = (value: string) => /^[1-9]\d{0,3}$/.test(value) && Number(value) <= MAX_SPAN;
const isSize = (value: string) => {
  const match = /^([1-9]\d{0,3})(px|%)?$/.exec(value);
  return match !== null && Number(match[1]) <= (match[2] === "%" ? 100 : MAX_IMAGE_DIMENSION);
};

type AttributeRule = (value: string) => boolean;

const ANY_TAG = { id: isText, title: isText };
const ALIGNED = { align: isAlignment };
const CELL = {
  align: isAlignment,
  colspan: isSpan,
  height: isSize,
  rowspan: isSpan,
  valign: oneOf("baseline bottom middle top"),
  width: isSize,
};

const ATTRIBUTES = new Map(Object.entries<Record<string, AttributeRule>>({
  a: { href: isSafeRichHtmlLinkHref, name: isText, rel: isText, target: isText },
  details: { open: oneOf(" open") },
  div: ALIGNED,
  h1: ALIGNED,
  h2: ALIGNED,
  h3: ALIGNED,
  h4: ALIGNED,
  h5: ALIGNED,
  h6: ALIGNED,
  img: {
    align: oneOf("bottom left middle right top"),
    alt: isText,
    height: isSize,
    src: isSafeRichHtmlImageSrc,
    width: isSize,
  },
  ol: { start: (value) => /^\d{1,9}$/.test(value) },
  p: ALIGNED,
  source: {
    media: (value) => /^[\w\s():.,-]+$/.test(value),
    srcset: (value) => {
      const candidates = imageCandidates(value);
      return candidates.length > 0 && candidates.every(isSafeRichHtmlImageSrc);
    },
    type: (value) => /^image\/[\w.+-]+$/.test(value),
  },
  table: { align: isAlignment, border: (value) => /^\d{1,2}$/.test(value), width: isSize },
  td: CELL,
  th: { ...CELL, scope: oneOf("col colgroup row rowgroup") },
  tr: { align: isAlignment, valign: CELL.valign },
}));

const BLOCKED_LINK_SCHEMES = words("about blob data javascript vbscript");

const TAG =
  /<(\/?)([a-z][a-z0-9]*)((?:\s+[a-z_:@][\w:.-]*(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'=<>`]+))?)*)\s*(\/?)>/iy;
const ATTRIBUTE = /\s+([a-z_:@][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gi;
const COMMENT = /<!--(?:>|->|[\s\S]*?-->)/y;

export type HtmlAttributes = Readonly<Record<string, string>>;

export type HtmlToken =
  | { type: "text"; raw: string }
  | { type: "comment"; raw: string }
  | { type: "open"; tag: string; attributes: HtmlAttributes; raw: string }
  | { type: "close"; tag: string; raw: string };

/** Each node keeps its exact source, so it can be written back unchanged. */
export type HtmlNode =
  | { type: "text"; value: string; raw: string }
  | { type: "comment"; raw: string }
  | {
      type: "element";
      tag: string;
      attributes: HtmlAttributes;
      open: string;
      close: string;
      children: HtmlNode[];
    };

export type HtmlElement = Extract<HtmlNode, { type: "element" }>;

/**
 * Splits HTML into its tags and text. Returns null when a tag, an attribute, or
 * a URL is not on the allowlist, or when the syntax is not complete.
 */
export function tokenizeHtml(source: string): HtmlToken[] | null {
  const tokens: HtmlToken[] = [];
  let text = 0;
  let offset = source.indexOf("<");
  const add = (token: HtmlToken, start: number) => {
    if (start > text) tokens.push({ type: "text", raw: source.slice(text, start) });
    tokens.push(token);
    text = start + token.raw.length;
  };
  while (offset >= 0) {
    COMMENT.lastIndex = offset;
    const comment = COMMENT.exec(source);
    TAG.lastIndex = offset;
    const tag = comment ? null : TAG.exec(source);
    if (comment) {
      add({ type: "comment", raw: comment[0] }, offset);
    } else if (tag) {
      const token = tagToken(tag);
      if (!token) return null;
      add(token, offset);
    } else if (/[a-z/!?]/i.test(source[offset + 1] ?? "")) {
      return null;
    }
    offset = source.indexOf("<", Math.max(text, offset + 1));
  }
  if (text < source.length) tokens.push({ type: "text", raw: source.slice(text) });
  return tokens;
}

function tagToken([raw, slash, name, source, selfClosing]: RegExpExecArray): HtmlToken | null {
  const tag = name.toLowerCase();
  if (!TAGS.has(tag)) return null;
  if (slash) return source || selfClosing || VOID.has(tag) ? null : { type: "close", tag, raw };
  if (selfClosing && !VOID.has(tag)) return null;
  const rules = new Map(Object.entries<AttributeRule>({ ...ANY_TAG, ...ATTRIBUTES.get(tag) }));
  const attributes: Record<string, string> = {};
  for (const [, attribute, double, single, bare] of source.matchAll(ATTRIBUTE)) {
    const key = attribute.toLowerCase();
    const value = decodeHtmlText(double ?? single ?? bare ?? "");
    // Deleting the rule also rejects an attribute that is given twice.
    if (!rules.get(key)?.(value)) return null;
    rules.delete(key);
    attributes[key] = value;
  }
  if (tag === "img" && attributes.src === undefined) return null;
  if (tag === "source" && attributes.srcset === undefined) return null;
  return { type: "open", tag, attributes, raw };
}

/**
 * Builds the elements, or returns null when they are not nested or closed as
 * HTML requires. `container` names the element around them, if there is one.
 */
export function htmlTree(tokens: readonly HtmlToken[], container?: string): HtmlNode[] | null {
  const root: HtmlNode[] = [];
  const open: HtmlElement[] = [];
  for (const token of tokens) {
    const parent = open[open.length - 1];
    const siblings = parent?.children ?? root;
    if (token.type === "text") {
      if (parent && WITHOUT_TEXT.has(parent.tag) && token.raw.trim()) return null;
      siblings.push({ type: "text", value: decodeHtmlText(token.raw), raw: token.raw });
    } else if (token.type === "comment") {
      siblings.push({ type: "comment", raw: token.raw });
    } else if (token.type === "close") {
      if (parent?.tag !== token.tag) return null;
      parent.close = token.raw;
      open.pop();
    } else {
      if (!allowsHtmlChild([container ?? "div", ...open.map(({ tag }) => tag)], token.tag)) return null;
      if (token.tag === "summary" && siblings.some((node) => node.type === "element")) return null;
      const { tag, attributes, raw } = token;
      const element: HtmlElement = { type: "element", tag, attributes, open: raw, close: "", children: [] };
      siblings.push(element);
      if (!VOID.has(tag)) open.push(element);
    }
  }
  return open.length === 0 ? root : null;
}

export function parseSafeRichHtml(source: string): HtmlNode[] | null {
  const tokens = tokenizeHtml(source);
  return tokens && htmlTree(tokens);
}

export function isVoidHtmlTag(tag: string): boolean {
  return VOID.has(tag);
}

/** Whether text inside this element is shown. Between table rows, for one, it is not. */
export function htmlHoldsText(tag: string): boolean {
  return !WITHOUT_TEXT.has(tag);
}

export function isPhrasingHtmlTag(tag: string): boolean {
  return PHRASING.has(tag);
}

function allowsHtmlChild(ancestors: readonly string[], tag: string): boolean {
  if (tag === "a" && ancestors.includes("a")) return false;
  const parent = ancestors[ancestors.length - 1];
  return (CONTENT.get(parent) ?? PHRASING).has(tag);
}

/** Whether HTML that starts like this ends a paragraph without a blank line. */
export function interruptsParagraph(source: string): boolean {
  const tag = /^\s*<\/?([a-z][a-z0-9]*)/i.exec(source)?.[1].toLowerCase();
  return tag === undefined ? /^\s*<!/.test(source) : !PHRASING.has(tag);
}

const decodedReferences = new Map<string, string>();

export function decodeHtmlText(source: string): string {
  return source.replace(/&(?:#\d{1,7}|#x[\da-f]{1,6}|[a-z][a-z\d]{1,31});/gi, (reference) => {
    let text = decodedReferences.get(reference);
    if (text === undefined) {
      const element = document.createElement("textarea");
      element.innerHTML = reference;
      text = element.value;
      if (decodedReferences.size < 512) decodedReferences.set(reference, text);
    }
    return text;
  });
}

export function encodeHtmlText(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** The URLs in a `srcset`. */
export function imageCandidates(srcset: string): string[] {
  return srcset.split(/,\s+|,$/).map((candidate) => candidate.trim().split(/\s+/)[0]).filter(Boolean);
}

export function isSafeRichHtmlLinkHref(href: string): boolean {
  if (!isCleanUrlValue(href)) {
    return false;
  }
  if (href.startsWith("//")) {
    return true;
  }
  const scheme = href.match(/^([a-z][a-z0-9+.-]*):/i)?.[1].toLowerCase();
  if (!scheme) {
    return true;
  }
  if (BLOCKED_LINK_SCHEMES.has(scheme)) {
    return false;
  }
  if (scheme !== "file") {
    return true;
  }
  try {
    const url = new URL(href);
    return url.protocol === "file:" && url.host === "";
  } catch {
    return false;
  }
}

export function isSafeRichHtmlImageSrc(src: string): boolean {
  if (!isCleanUrlValue(src)) {
    return false;
  }
  if (/^https?:\/\//i.test(src)) {
    return true;
  }
  return (
    !src.startsWith("//") &&
    !src.startsWith("/") &&
    !src.startsWith("\\") &&
    !/^[a-z][a-z0-9+.-]*:/i.test(src)
  );
}

function isCleanUrlValue(value: string): boolean {
  return (
    value.length > 0 &&
    value === value.trim() &&
    !/[\u0000-\u001f\u007f]/.test(value)
  );
}

function words(list: string): ReadonlySet<string> {
  return new Set(list.split(" "));
}

function oneOf(list: string): AttributeRule {
  const values = words(list);
  return (value) => values.has(value.toLowerCase());
}

/** Where the source has the element that a link such as `#name` goes to. */
export function namedAnchorRange(source: string, name: string): { from: number; to: number } | null {
  for (const match of source.matchAll(/<[a-z][^<>]*>/gi)) {
    const token = tokenizeHtml(match[0])?.[0];
    if (token?.type === "open" && [token.attributes.id, token.attributes.name].includes(name)) {
      return { from: match.index, to: match.index + match[0].length };
    }
  }
  return null;
}
