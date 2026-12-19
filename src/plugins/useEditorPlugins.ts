import { useEffect, useMemo, useReducer, useRef } from "react";

interface Contribution {
  id: string;
  pluginId?: string;
}

type Contributions<T> = { [Kind in keyof T]: T[Kind][] };

const EDITOR = ".markdown-editor-shell, .cm-editor, .mdxeditor-popup-container";

function editing(): boolean {
  return document.activeElement?.closest(EDITOR) != null;
}

/**
 * A new plugin rebuilds the open editor, which drops the caret and the next keys.
 * While someone is in an editor, new contributions wait until the focus leaves it.
 * Removed ones go at once.
 */
export function useEditorPlugins<T extends Record<string, Contribution>>(
  current: Contributions<T>,
): Contributions<T> {
  const shown = useRef<ReadonlySet<string>>(new Set());
  const [, refresh] = useReducer((count: number) => count + 1, 0);
  const kinds: Array<keyof T & string> = Object.keys(current);
  const ids = kinds.flatMap((kind) => current[kind].map((item) => contributionKey(kind, item)));
  const waiting = ids.some((id) => !shown.current.has(id)) && editing();
  shown.current = new Set(waiting ? ids.filter((id) => shown.current.has(id)) : ids);

  useEffect(() => {
    if (!waiting) return;
    const onFocusOut = () => window.setTimeout(() => { if (!editing()) refresh(); }, 0);
    document.addEventListener("focusout", onFocusOut);
    // The focus can leave between the render and this effect.
    if (!editing()) refresh();
    return () => document.removeEventListener("focusout", onFocusOut);
  }, [waiting]);

  return useMemo(() => {
    if (!waiting) return current;
    const held = { ...current };
    for (const kind of kinds) {
      held[kind] = current[kind].filter((item) => shown.current.has(contributionKey(kind, item)));
    }
    return held;
  }, [waiting, ...Object.values(current)]);
}

function contributionKey(kind: string, item: Contribution): string {
  return `${kind}\u0000${item.pluginId ?? ""}\u0000${item.id}`;
}
