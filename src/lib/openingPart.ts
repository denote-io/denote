import type { Root } from "mdast";

const MIN_SOURCE_LENGTH = 48 * 1024;
/** More text than a tall window shows. */
const OPENING_LINES = 140;
const LINE_LENGTH = 90;
const LAST_BLOCKS = new Set(["blockquote", "heading", "list", "paragraph"]);

export interface OpeningPart {
  /** The first blocks, then the link definitions they may need. */
  source: string;
  /** Where the first blocks end in the whole source. */
  end: number;
}

/**
 * The start of a long note, for a first paint that does not wait for the rest.
 * Returns null for a note that is short, or whose start cannot stand alone.
 */
export function openingPart(source: string, root: Root): OpeningPart | null {
  if (source.length < MIN_SOURCE_LENGTH || /^\s/.test(source)) return null;
  const blocks = root.children;
  let lines = 0;
  for (const [index, block] of blocks.entries()) {
    const start = block.position?.start.offset;
    const end = block.position?.end.offset;
    const next = blocks[index + 1]?.position?.start.offset;
    if (start === undefined || end === undefined || next === undefined || end > source.length / 2) return null;
    lines += source.slice(start, next).split("\n").length - 1 + (end - start) / LINE_LENGTH;
    if (lines < OPENING_LINES || !LAST_BLOCKS.has(block.type) || !/\n[ \t]*\r?\n/.test(source.slice(end, next))) continue;
    const first = source.slice(0, end);
    // A callout or an HTML element can end further on, and so can the text of a footnote.
    if (/^[ \t>]*:::|<(?!!-- \/?toc -->)|\[\^/m.test(first)) return null;
    const definitions = blocks.slice(index + 1).flatMap(({ type, position }) =>
      type === "definition" ? [source.slice(position?.start.offset, position?.end.offset)] : []);
    return { source: [first, ...definitions].join("\n\n"), end };
  }
  return null;
}

/** Runs the callback once what is on the page now was painted. Returns a function that cancels it. */
export function afterPaint(callback: () => void): () => void {
  let timer = 0;
  const run = () => {
    cancel();
    callback();
  };
  const frame = requestAnimationFrame(() => {
    window.clearTimeout(timer);
    timer = window.setTimeout(run, 0);
  });
  // A hidden window has no frames.
  timer = window.setTimeout(run, 250);
  const cancel = () => {
    cancelAnimationFrame(frame);
    window.clearTimeout(timer);
  };
  return cancel;
}
