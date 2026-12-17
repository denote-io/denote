import type { Nodes, Parents, Root, Text } from "mdast";
import { defaultHandlers, type Handle, type State } from "mdast-util-to-markdown";

/** Hides an underscore from the escaper. Text that already contains it is left alone. */
const PLAIN_UNDERSCORE = "";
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

function hidePlainUnderscores(node: Text, info: { before: string; after: string }, plain: PlainText): string {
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
    const leading = plain.leading.has(node) && WORD_AFTER.test(after) &&
      !/[\\*_]$/.test(before) && !CLOSING_UNDERSCORE.test(value.slice(end));
    return trailing || leading ? PLAIN_UNDERSCORE.repeat(run.length) : run;
  });
}

/**
 * Writes words such as `snake_case__` without backslashes. The serializer
 * escapes every underscore outside a word, even where Markdown cannot read it
 * as emphasis.
 */
export function withPlainUnderscores(root: Root, state: State, render: () => string): string {
  const plain: PlainText = { trailing: new Set(), leading: new Set() };
  collectPlainText(root, false, plain);
  const native: Handle = state.handlers.text ?? defaultHandlers.text;
  state.handlers.text = Object.assign((...args: Parameters<Handle>) => {
    const [node, parent, current, info]: [Text, ...unknown[]] & Parameters<Handle> = args;
    if (!plain.trailing.has(node) || !node.value.includes("_") || node.value.includes(PLAIN_UNDERSCORE)) {
      return native(...args);
    }
    const value = hidePlainUnderscores(node, info, plain);
    return native({ ...node, value }, parent, current, info).split(PLAIN_UNDERSCORE).join("_");
  }, native);
  try { return render(); }
  finally { state.handlers.text = native; }
}
