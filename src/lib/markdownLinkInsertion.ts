export interface MarkdownLinkEdit {
  value: string;
  cursor: number;
}

/** Wraps the selection as `[label]()` and places the cursor inside the destination. */
export function markdownLinkInsertion(selected: string): {
  insert: string;
  cursorOffset: number;
} {
  const text = selected
    .replace(/\\/g, "\\\\")
    .replace(/\[/g, "\\[")
    .replace(/\]/g, "\\]");
  return selected
    ? { insert: `[${text}]()`, cursorOffset: text.length + 3 }
    : { insert: "[]()", cursorOffset: 1 };
}

export function insertMarkdownLinkInText(
  value: string,
  selectionStart: number,
  selectionEnd: number,
): MarkdownLinkEdit {
  const from = Math.min(selectionStart, selectionEnd);
  const to = Math.max(selectionStart, selectionEnd);
  const { insert, cursorOffset } = markdownLinkInsertion(value.slice(from, to));
  return {
    value: `${value.slice(0, from)}${insert}${value.slice(to)}`,
    cursor: from + cursorOffset,
  };
}
