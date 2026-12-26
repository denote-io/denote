import { EditorView } from "@codemirror/view";
import { useCallback, useEffect, useRef } from "react";
import { locateSelection, type AssistantSelection } from "./assistant";

interface EditorSelection {
  paneId: string;
  source: EditorView | null;
  text: string;
}

/**
 * Remembers the last text selected in an editor pane, because opening the
 * command palette or typing in the sidebar takes the browser selection away.
 */
export function useEditorSelection(enabled: boolean) {
  const last = useRef<EditorSelection | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const remember = () => {
      const selection = document.getSelection();
      const node = selection?.anchorNode;
      const element = node instanceof Element ? node : node?.parentElement;
      const pane = element?.closest<HTMLElement>("[data-pane-id]");
      if (!selection || !element || !pane?.dataset.paneId) return;
      const editor = element.closest<HTMLElement>(".cm-editor");
      const source = editor ? EditorView.findFromDOM(editor) : null;
      last.current = { paneId: pane.dataset.paneId, source, text: source ? "" : selection.toString() };
    };
    document.addEventListener("selectionchange", remember);
    return () => {
      document.removeEventListener("selectionchange", remember);
      last.current = null;
    };
  }, [enabled]);

  return useCallback((paneId: string, path: string, content: string): AssistantSelection | null => {
    const selection = last.current;
    if (!selection || selection.paneId !== paneId) return null;
    if (!selection.source) {
      const located = locateSelection(content, selection.text);
      return located ? { path, ...located } : null;
    }
    const { state, dom } = selection.source;
    const range = state.selection.main;
    if (!dom.isConnected || range.empty) return null;
    const text = state.sliceDoc(range.from, range.to);
    // A code block inside the rich editor has its own document.
    if (state.doc.toString() === content) {
      return text.trim() ? { path, text, startLine: state.doc.lineAt(range.from).number } : null;
    }
    const located = locateSelection(content, text);
    return located ? { path, ...located } : null;
  }, []);
}
