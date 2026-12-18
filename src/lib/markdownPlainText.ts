import type { Nodes, Parents, Root, Text } from "mdast";
import { defaultHandlers, type Handle, type State } from "mdast-util-to-markdown";

/** These hide a character from the escaper. Text that already contains one is left alone. */
const PLAIN_UNDERSCORE = "\uE000";
const PLAIN_DASH = "\uE001";
const WORD_BEFORE = /[\p{L}\p{M}\p{N}]$/u;
const WORD_AFTER = /^[\p{L}\p{M}\p{N}]/u;
/** An underscore that could end emphasis, because no word continues after it. */
const CLOSING_UNDERSCORE = /_(?![\p{L}\p{M}\p{N}_])/u;

interface PlainText {
  /** Underscores after a word can stay plain: they cannot start emphasis. */
  trailing: Set<Text>;
  /** Underscores before a word can stay plain: nothing later can end emphasis. */
  leading: Set<Text>;
}

const isAttention = (node: Nodes | undefined) => node?.type === "emphasis" || node?.type === "strong";

function collectPlainText(parent: Parents, inAttention: boolean, found: PlainText): void {
  let underscoreFollows = false;
  for (let index = parent.children.length - 1; index >= 0; index -= 1) {
    const child = parent.children[index];
    if (child.type === "text") {
      found.trailing.add(child);
      if (!inAttention && !underscoreFollows) found.leading.add(child);
      underscoreFollows ||= child.value.includes("_");
      continue;
    }
    if ("children" in child) {
      const attention = isAttention(child);
      // Inside `_` emphasis every underscore may end it. Nested or adjacent
      // emphasis may be written with either marker, so it keeps its escapes.
      if (!attention || (!inAttention && child.data?.denoteMarker !== "_" &&
          !isAttention(parent.children[index - 1]) && !isAttention(parent.children[index + 1]))) {
        collectPlainText(child, inAttention || attention, found);
      }
    }
    underscoreFollows ||= JSON.stringify(child).includes("_");
  }
}

function hidePlainUnderscores(node: Text, info: { before: string; after: string }, canLead: boolean): string {
  const { value } = node;
  return value.replace(/_+/g, (run, index: number) => {
    const end = index + run.length;
    const before = value.slice(Math.max(0, index - 2), index) || info.before;
    const after = value.slice(end, end + 2) || info.after;
    // A following marker would join this run, and `_@` belongs to an address.
    if (/^[_@]/.test(after)) return run;
    const trailing = index > 0 && WORD_BEFORE.test(before) &&
      // A character beside a marker may be written as a character reference.
      !(index === 1 && /[*_]$/.test(info.before));
    const leading = canLead && WORD_AFTER.test(after) &&
      !/[\\*_]$/.test(before) && !CLOSING_UNDERSCORE.test(value.slice(end));
    return trailing || leading ? PLAIN_UNDERSCORE.repeat(run.length) : run;
  });
}

function hidePlainDashes(node: Text, parent: Parents | undefined, state: State): string {
  const siblings: Nodes[] = parent?.children ?? [];
  const startsBlock = parent?.type === "paragraph" && siblings[0] === node && !state.stack.includes("listItem");
  const endsBlock = siblings[siblings.length - 1] === node;
  return node.value.replace(/^([ \t]*)(--+)(.*)$/gm, (line, indent: string, dashes: string, rest: string, index: number) => {
    // Other text on the line rules out a separator, heading underline, or table.
    const hasText = /[^-:|\s]/.test(rest);
    // Two dashes alone are only a heading underline, which needs a line above.
    const isAlone = startsBlock && index === 0 && dashes === "--" && rest.trim() === "" &&
      (endsBlock || line.length < node.value.length);
    return hasText || isAlone ? `${indent}${PLAIN_DASH.repeat(dashes.length)}${rest}` : line;
  });
}

/**
 * Writes text such as `snake_case__` and `--flag` without backslashes. The
 * serializer escapes every underscore outside a word and every dash that starts
 * a line with another, even where Markdown cannot read them as formatting.
 */
export function withPlainText(root: Root, state: State, render: () => string): string {
  const plain: PlainText = { trailing: new Set(), leading: new Set() };
  collectPlainText(root, false, plain);
  const native: Handle = state.handlers.text ?? defaultHandlers.text;
  state.handlers.text = Object.assign((...args: Parameters<Handle>) => {
    const [source, parent, current, info]: [Text, ...unknown[]] & Parameters<Handle> = args;
    if (!/_|--/.test(source.value) || source.value.includes(PLAIN_UNDERSCORE) || source.value.includes(PLAIN_DASH)) {
      return native(...args);
    }
    const value = hidePlainDashes(source, parent, current);
    const node = { ...source, value };
    if (plain.trailing.has(source)) node.value = hidePlainUnderscores(node, info, plain.leading.has(source));
    return native(node, parent, current, info)
      .split(PLAIN_UNDERSCORE).join("_")
      .split(PLAIN_DASH).join("-");
  }, native);
  try { return render(); }
  finally { state.handlers.text = native; }
}
