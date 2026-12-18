import type { FileEncoding, FileLineEnding, SearchMatch } from "../types";

/** `files` narrows the vault to paths that match a regular expression. */
export type ReplaceScope = "current" | "vault" | "files";

export interface FindQuery {
  find: string;
  matchCase: boolean;
  wholeWord: boolean;
  regex: boolean;
}

export interface ReplaceRequest extends FindQuery {
  replacement: string;
  preserveCase: boolean;
  scope: ReplaceScope;
  pathPattern: string;
}

export interface ReplaceSource {
  path: string;
  content: string;
  contentHash?: string;
  encoding: FileEncoding;
  lineEnding: FileLineEnding;
}

export interface ReplacePreview {
  path: string;
  occurrences: number;
  originalContent: string;
  replacedContent: string;
  contentHash?: string;
  encoding: FileEncoding;
  lineEnding: FileLineEnding;
  beforeSnippet: string;
  afterSnippet: string;
}

/** A file as a replacement left it, with the text to put back. */
export interface ReplaceUndo {
  path: string;
  occurrences: number;
  content: string;
  /** The file is restored only while it still has this version. */
  contentHash: string;
  encoding: FileEncoding;
  lineEnding: FileLineEnding;
}

export interface ReplaceApplySummary {
  appliedFiles: number;
  failedFiles: number;
  replacedOccurrences: number;
  /** How much longer the files got; negative when they got shorter. */
  addedCharacters: number;
  undo: ReplaceUndo[];
}

const MAX_REPLACEMENTS_PER_FILE = 100_000;
const MAX_PREVIEW_CHARACTERS = 64 * 1024 * 1024;
/** More than a snippet shows, because it collapses runs of white space. */
const SNIPPET_CONTEXT = 1_000;
const MAX_WHOLE_WORD_CHARACTERS = 8 * 1024 * 1024;

export function findPattern({ find, matchCase, regex }: FindQuery): RegExp {
  return compilePattern(
    regex ? find : escapePattern(find),
    matchCase ? "gmu" : "gimu",
  );
}

export function escapePattern(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Matches vault-relative paths such as `docs/plan.md`, in any letter case. */
export function pathMatcher(pattern: string): (path: string) => boolean {
  if (!pattern.trim()) {
    throw new Error("Enter a pattern for the files to change.");
  }
  const expression = compilePattern(pattern, "iu");
  return (path) => expression.test(path);
}

function compilePattern(source: string, flags: string): RegExp {
  try {
    return new RegExp(source, flags);
  } catch (caught) {
    const reason = caught instanceof Error ? caught.message : String(caught);
    throw new Error(
      `Invalid regular expression: ${reason.slice(reason.lastIndexOf(": ") + 1).trim()}.`,
    );
  }
}

/** Every match in order, up to the number one file can have replaced. */
export function findMatches(content: string, query: FindQuery): SearchMatch[] {
  if (!query.find) {
    return [];
  }
  const matches: SearchMatch[] = [];
  for (const match of matchesOf(content, query)) {
    matches.push({ from: match.index, to: match.index + match[0].length });
    if (matches.length >= MAX_REPLACEMENTS_PER_FILE) {
      break;
    }
  }
  return matches;
}

function* matchesOf(content: string, query: FindQuery): Generator<RegExpExecArray> {
  if (query.wholeWord && content.length > MAX_WHOLE_WORD_CHARACTERS) {
    throw new Error(
      "Whole-word matching is limited to 8 MB per file. Turn it off for larger files.",
    );
  }
  const pattern = findPattern(query);
  const isGraphemeBoundary = query.wholeWord ? graphemeBoundaryTest(content) : null;
  for (let match = pattern.exec(content); match; match = pattern.exec(content)) {
    if (!match[0]) {
      pattern.lastIndex += (content.codePointAt(match.index) ?? 0) > 0xffff ? 2 : 1;
    }
    if (
      !isGraphemeBoundary ||
      isWholeWordMatch(
        content,
        { index: match.index, length: match[0].length },
        isGraphemeBoundary,
      )
    ) {
      yield match;
    }
  }
}

/** `only` limits the replacement to the one match that starts there. */
export function previewReplacements(
  sources: ReplaceSource[],
  request: ReplaceRequest,
  only?: number,
): ReplacePreview[] {
  if (!request.find) {
    return [];
  }
  const previews: ReplacePreview[] = [];
  let previewCharacters = 0;
  for (const source of sources) {
    const remainingOutputCharacters = Math.max(
      0,
      MAX_PREVIEW_CHARACTERS - previewCharacters - source.content.length,
    );
    const replacement = replaceContent(
      source.content,
      request,
      remainingOutputCharacters,
      only,
    );
    if (replacement.occurrences === 0) {
      continue;
    }
    previewCharacters += source.content.length + replacement.content.length;
    if (previewCharacters > MAX_PREVIEW_CHARACTERS) {
      throw new Error(
        "Replace preview exceeds the 64 MB safety limit. Narrow the scope or search text.",
      );
    }
    previews.push({
      path: source.path,
      occurrences: replacement.occurrences,
      originalContent: source.content,
      replacedContent: replacement.content,
      contentHash: source.contentHash,
      encoding: source.encoding,
      lineEnding: source.lineEnding,
      beforeSnippet: snippetAround(
        source.content,
        replacement.firstIndex,
        replacement.firstLength,
      ),
      afterSnippet: snippetAround(
        replacement.content,
        replacement.firstIndex,
        replacement.firstReplacementLength,
      ),
    });
  }
  return previews;
}

interface ReplacementResult {
  content: string;
  occurrences: number;
  firstIndex: number;
  firstLength: number;
  firstReplacementLength: number;
}

function replaceContent(
  content: string,
  request: ReplaceRequest,
  maxOutputCharacters: number,
  only?: number,
): ReplacementResult {
  const parts: string[] = [];
  let cursor = 0;
  let occurrences = 0;
  let firstIndex = 0;
  let firstLength = 0;
  let firstReplacementLength = 0;
  let projectedLength = content.length;
  for (const match of matchesOf(content, request)) {
    if (only !== undefined && match.index !== only) {
      continue;
    }
    occurrences += 1;
    if (occurrences > MAX_REPLACEMENTS_PER_FILE) {
      throw new Error(
        `More than ${MAX_REPLACEMENTS_PER_FILE.toLocaleString()} replacements match in one file. Narrow the search text.`,
      );
    }
    const replacement = replacementText(match, request);
    if (occurrences === 1) {
      firstIndex = match.index;
      firstLength = match[0].length;
      firstReplacementLength = replacement.length;
    }
    projectedLength += replacement.length - match[0].length;
    if (projectedLength > maxOutputCharacters) {
      throw new Error(
        "Replace preview exceeds the 64 MB safety limit. Narrow the scope, search text, or replacement.",
      );
    }
    parts.push(content.slice(cursor, match.index), replacement);
    cursor = match.index + match[0].length;
    if (only !== undefined) {
      break;
    }
  }
  parts.push(content.slice(cursor));
  return {
    content: parts.join(""),
    occurrences,
    firstIndex,
    firstLength,
    firstReplacementLength,
  };
}

function replacementText(match: RegExpExecArray, request: ReplaceRequest): string {
  const text = request.regex
    ? expandReplacement(match, request.replacement)
    : request.replacement;
  return request.preserveCase ? withCaseOf(match[0], text) : text;
}

/** `$1`, `$<name>`, `$&`, and `$$` as in JavaScript, plus `\n` and `\t`. */
function expandReplacement(match: RegExpExecArray, template: string): string {
  return template.replace(
    /\\([nt\\])|\$(?:([$&])|(\d{1,2})|<([^>]+)>)/g,
    (token, escape: string, symbol: string, digits: string, name: string) => {
      if (escape) return escape === "n" ? "\n" : escape === "t" ? "\t" : "\\";
      if (symbol) return symbol === "$" ? "$" : match[0];
      if (name) return match.groups ? (match.groups[name] ?? "") : token;
      if (Number(digits) > 0 && Number(digits) < match.length) {
        return match[Number(digits)] ?? "";
      }
      // `$12` with fewer groups is `$1` followed by a 2.
      return digits.length === 2 && Number(digits[0]) > 0 && Number(digits[0]) < match.length
        ? (match[Number(digits[0])] ?? "") + digits[1]
        : token;
    },
  );
}

function withCaseOf(found: string, text: string): string {
  const upper = found.toLocaleUpperCase();
  const lower = found.toLocaleLowerCase();
  if (upper === lower) return text;
  const [first = ""] = found;
  if (found === upper && [...found].length > 1) return text.toLocaleUpperCase();
  if (found === lower) return text.toLocaleLowerCase();
  const [initial = ""] = text;
  return first !== first.toLocaleLowerCase()
    ? initial.toLocaleUpperCase() + text.slice(initial.length)
    : text;
}

interface MatchRange {
  index: number;
  length: number;
}

function isWholeWordMatch(
  content: string,
  match: MatchRange,
  isGraphemeBoundary: (index: number) => boolean,
): boolean {
  const end = match.index + match.length;
  return (
    !isWordCharacter(codePointBefore(content, match.index)) &&
    !isWordCharacter(codePointAt(content, end)) &&
    isGraphemeBoundary(match.index) &&
    isGraphemeBoundary(end)
  );
}

/** Looks only around the index it is asked about, so text without matches is free. */
function graphemeBoundaryTest(content: string): (index: number) => boolean {
  if ("Segmenter" in Intl) {
    let segments: Intl.Segments | undefined;
    return (index) => {
      if (index === 0 || index === content.length) return true;
      segments ??= new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(content);
      return segments.containing(index)?.index === index;
    };
  }
  let boundaries: Set<number> | undefined;
  return (index) => (boundaries ??= createGraphemeBoundaries(content)).has(index);
}

function createGraphemeBoundaries(content: string): Set<number> {
  const boundaries = new Set<number>([0, content.length]);
  let index = 0;
  for (const character of content) {
    const next = index + character.length;
    if (
      !isGraphemeContinuation(character) &&
      codePointBefore(content, index) !== "\u200d"
    ) {
      boundaries.add(index);
    }
    index = next;
  }
  return boundaries;
}

function isWordCharacter(value: string): boolean {
  return value ? /[\p{L}\p{M}\p{N}_]/u.test(value) : false;
}

function isGraphemeContinuation(value: string): boolean {
  return /[\p{M}\u200d\u{1f3fb}-\u{1f3ff}\ufe0e\ufe0f]/u.test(value);
}

function codePointBefore(content: string, index: number): string {
  if (index === 0) {
    return "";
  }
  const lastUnit = content.charCodeAt(index - 1);
  const start =
    lastUnit >= 0xdc00 && lastUnit <= 0xdfff && index > 1 ? index - 2 : index - 1;
  const value = content.codePointAt(start);
  return value === undefined ? "" : String.fromCodePoint(value);
}

function codePointAt(content: string, index: number): string {
  const value = content.codePointAt(index);
  return value === undefined ? "" : String.fromCodePoint(value);
}

function snippetAround(
  content: string,
  matchIndex: number,
  matchLength: number,
): string {
  const from = Math.max(0, matchIndex - SNIPPET_CONTEXT);
  const to = Math.min(content.length, matchIndex + matchLength + SNIPPET_CONTEXT);
  const compact = content.slice(from, to).replace(/\s+/g, " ");
  const prefixLength = content.slice(from, matchIndex).replace(/\s+/g, " ").length;
  const start = Math.max(0, prefixLength - 55);
  const end = Math.min(compact.length, prefixLength + matchLength + 75);
  return `${from > 0 || start > 0 ? "…" : ""}${compact.slice(start, end)}${
    to < content.length || end < compact.length ? "…" : ""
  }`;
}
