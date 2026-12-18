import { useMemo, useRef } from "react";
import type { EditorTab } from "../types";
import { api } from "./api";
import { isParked } from "./diskState";

export interface NoteDrafts {
  /** Stores the tab's content outside its file. False when that failed. */
  keep: (tab: EditorTab) => Promise<boolean>;
  /** Records a draft that is already stored. */
  remember: (path: string, content: string) => void;
  forget: (path: string) => Promise<void>;
  /** Whether everything typed in a parked tab is stored. */
  isKept: (tab: EditorTab) => boolean;
  clear: () => void;
}

export function useNoteDrafts(showError: (error: unknown) => void): NoteDrafts {
  const stored = useRef(new Map<string, string>());
  return useMemo(
    () => ({
      keep: async (tab) => {
        if (stored.current.get(tab.path) === tab.content) {
          return true;
        }
        try {
          await api.saveNoteDraft(
            tab.path,
            tab.content,
            tab.encoding,
            tab.lineEnding,
            tab.savedHash,
          );
          stored.current.set(tab.path, tab.content);
          return true;
        } catch (caught) {
          showError(caught);
          return false;
        }
      },
      remember: (path, content) => {
        stored.current.set(path, content);
      },
      forget: async (path) => {
        if (!stored.current.delete(path)) {
          return;
        }
        try {
          await api.discardNoteDraft(path);
        } catch (caught) {
          showError(caught);
        }
      },
      isKept: (tab) =>
        isParked(tab) && stored.current.get(tab.path) === tab.content,
      clear: () => stored.current.clear(),
    }),
    [showError],
  );
}
