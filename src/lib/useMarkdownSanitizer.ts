import { useMemo, type RefObject } from "react";
import type { EditorTab } from "../types";
import { findRichMarkdownBlockers, UNSUPPORTED_HTML } from "./markdown";
import { sanitizeMarkdown } from "./sanitizeMarkdown";

interface SanitizerOptions {
  tabsRef: RefObject<EditorTab[]>;
  workspaceLockedRef: RefObject<boolean>;
  commitTabs: (update: (tabs: EditorTab[]) => EditorTab[]) => void;
  flushTab: (path: string) => Promise<boolean>;
  saveTab: (path: string, content: string, reason?: string) => Promise<boolean>;
  clearMarkdownError: (path: string) => void;
  setStatus: (status: string) => void;
  showError: (error: unknown) => void;
}

export interface MarkdownSanitizer {
  /** Shows a sanitized version without saving it. */
  sanitize: (path: string) => Promise<void>;
  /** The editor has read the sanitized version. Saves it when that worked. */
  imported: (path: string, error: string | null) => void;
  keep: (path: string) => void;
  reset: (path: string) => void;
}

/** The tab as it was before an undecided sanitize attempt. */
export function withoutSanitizeAttempt(tab: EditorTab): EditorTab {
  return tab.sanitizeAttempt
    ? {
        ...tab,
        content: tab.sanitizeAttempt.original,
        saveState:
          tab.sanitizeAttempt.original === tab.savedContent ? "saved" : "dirty",
        sanitizeAttempt: undefined,
        editorRevision: tab.editorRevision + 1,
      }
    : tab;
}

export function useMarkdownSanitizer({
  tabsRef,
  workspaceLockedRef,
  commitTabs,
  flushTab,
  saveTab,
  clearMarkdownError,
  setStatus,
  showError,
}: SanitizerOptions): MarkdownSanitizer {
  return useMemo(() => {
    const find = (path: string) =>
      tabsRef.current.find((tab) => tab.path === path);
    const update = (path: string, change: (tab: EditorTab) => EditorTab) =>
      commitTabs((tabs) =>
        tabs.map((tab) => (tab.path === path ? change(tab) : tab)),
      );
    const save = async (path: string) => {
      const content = find(path)?.content;
      if (content === undefined) return;
      update(path, (tab) => ({ ...tab, sanitizeAttempt: undefined }));
      if (await saveTab(path, content, "sanitize")) {
        setStatus("Sanitized and saved");
      }
    };
    return {
      sanitize: async (path) => {
        if (workspaceLockedRef.current || find(path)?.sanitizeAttempt) return;
        // The version to return to must be in the file first.
        if (!(await flushTab(path))) return;
        const tab = find(path);
        if (!tab || tab.readOnly || workspaceLockedRef.current) return;
        try {
          const content = sanitizeMarkdown(tab.content);
          const blocker = findRichMarkdownBlockers(content).find(({ reason, sourceOnly }) =>
            sourceOnly || reason === UNSUPPORTED_HTML);
          const reason = blocker
            ? `Line ${blocker.line} contains ${blocker.reason}.`
            : undefined;
          if (content === tab.content) {
            showError(
              `Sanitize found nothing it can clean in ${tab.title}. ${reason ?? ""}`.trim(),
            );
            return;
          }
          update(path, (current) => ({
            ...current,
            content,
            saveState: "dirty",
            sanitizeAttempt: { original: tab.content, failure: reason },
            editorRevision: current.editorRevision + 1,
          }));
          setStatus(reason ? "Sanitize incomplete" : "Checking sanitized note…");
        } catch (caught) {
          showError(caught);
        }
      },
      imported: (path, error) => {
        const attempt = find(path)?.sanitizeAttempt;
        if (!attempt || attempt.failure) return;
        if (error === null) {
          void save(path);
          return;
        }
        update(path, (tab) => ({
          ...tab,
          sanitizeAttempt: { ...attempt, failure: error.replace(/\.?$/, ".") },
        }));
        setStatus("Sanitize failed");
      },
      keep: (path) => void save(path),
      reset: (path) => {
        update(path, withoutSanitizeAttempt);
        clearMarkdownError(path);
        setStatus("File reset");
      },
    };
  }, [
    clearMarkdownError,
    commitTabs,
    flushTab,
    saveTab,
    setStatus,
    showError,
    tabsRef,
    workspaceLockedRef,
  ]);
}
