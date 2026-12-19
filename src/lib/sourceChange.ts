import { Text } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { textChange } from "./markdownParser";

export type SourceUpdate = (next: string) => boolean;
export type RegisterSourceUpdate = (path: string, update: SourceUpdate) => () => void;

export function lineBreakOf(source: string): string {
  return source.includes("\r\n") ? "\r\n" : source.includes("\r") ? "\r" : "\n";
}

/**
 * The smallest single change that makes the editor show this text, so the
 * caret, the scroll position, and what is drawn stay. Null when it already does.
 */
export function sourceChange(editor: EditorView, source: string) {
  const shown = editor.state.doc.toString();
  const next = source.replace(/\r\n?/g, "\n");
  if (shown === next) return null;
  const { start, oldEnd, newEnd } = textChange(shown, next);
  return { from: start, to: oldEnd, insert: Text.of(next.slice(start, newEnd).split("\n")) };
}
