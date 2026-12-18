import type { DiskPathStatus, EditorTab, NoteDraft, TabDiskState } from "../types";
import { api } from "./api";
import { kindFromPath } from "./fileKind";
import { tabHasUnsavedChanges } from "./tabs";

const MAX_INSPECTED_PATHS = 256;
/** Other editors replace a file in two steps, so it can be gone for a moment. */
const MISSING_RECHECK_MS = 400;

export async function inspectPaths(
  paths: string[],
  hashedPaths: string[],
): Promise<Map<string, DiskPathStatus>> {
  const statuses = new Map<string, DiskPathStatus>();
  const hashed = new Set(hashedPaths);
  for (let start = 0; start < paths.length; start += MAX_INSPECTED_PATHS) {
    const batch = paths.slice(start, start + MAX_INSPECTED_PATHS);
    for (const status of await api.inspectVaultPaths(
      batch,
      batch.filter((path) => hashed.has(path)),
    )) {
      statuses.set(status.path, status);
    }
  }
  return statuses;
}

/** Like `inspectPaths`, but asks twice before it reports a file as missing. */
export async function inspectSettledPaths(
  paths: string[],
  hashedPaths: string[],
): Promise<Map<string, DiskPathStatus>> {
  const statuses = await inspectPaths(paths, hashedPaths);
  const missing = paths.filter((path) => statuses.get(path)?.state === "missing");
  if (missing.length > 0) {
    await new Promise((resolve) => window.setTimeout(resolve, MISSING_RECHECK_MS));
    for (const [path, status] of await inspectPaths(missing, hashedPaths)) {
      statuses.set(path, status);
    }
  }
  return statuses;
}

/** How the file differs from the version a tab is based on, if it does. */
export function diskDifference(
  status: DiskPathStatus | undefined,
  savedHash: string | undefined,
): Exclude<TabDiskState, "unwritable"> | null {
  switch (status?.state) {
    case undefined:
      return null;
    case "missing":
      return "missing";
    case "file":
      return status.contentHash !== null && status.contentHash !== savedHash
        ? "changed"
        : null;
    default:
      return "unreadable";
  }
}

/** A tab whose draft cannot reach its file until the user decides. */
export function isParked(tab: EditorTab): boolean {
  return tab.diskState !== undefined && tabHasUnsavedChanges(tab);
}

/**
 * Puts a kept draft into a tab. `disk` is the tab as the file now reads, or
 * null when the file is missing or unreadable.
 */
export function tabWithDraft(
  draft: NoteDraft,
  disk: EditorTab | null,
  diskState: TabDiskState | undefined,
): EditorTab {
  const title = draft.path.split("/").slice(-1)[0] ?? draft.path;
  const pathKind = kindFromPath(draft.path);
  const kind = pathKind === "pdf" ? "text" : pathKind;
  const base: EditorTab = disk ?? {
    path: draft.path,
    title,
    kind,
    content: "",
    savedContent: "",
    encoding: draft.encoding,
    lineEnding: draft.lineEnding,
    placeholder: false,
    groupId: null,
    navigationHistory: [draft.path],
    navigationIndex: 0,
    rawEditing: false,
    readOnly: false,
    editorRevision: 0,
    editRecorded: false,
    saveState: "saved",
  };
  return {
    ...base,
    content: draft.content,
    // An empty hash matches no file, so a draft without a known base can never
    // replace one silently.
    savedHash: draft.baseHash ?? "",
    encoding: draft.encoding,
    lineEnding: draft.lineEnding,
    rawEditing: base.kind === "image" || base.rawEditing,
    readOnly: false,
    editorRevision: base.editorRevision + 1,
    editRecorded: true,
    saveState: diskState ? "error" : "dirty",
    diskState,
  };
}

/** A tab showing a freshly read version of its file. */
export function reloadedTab(tab: EditorTab, fresh: EditorTab): EditorTab {
  const changed = fresh.kind === "pdf" || fresh.content !== tab.content;
  return {
    ...tab,
    content: fresh.content,
    savedContent: fresh.savedContent,
    savedHash: fresh.savedHash,
    encoding: fresh.encoding,
    lineEnding: fresh.lineEnding,
    stats: fresh.stats,
    imageDataUrl: fresh.imageDataUrl,
    pdfData: fresh.pdfData,
    pdfViewState: fresh.pdfViewState && (tab.pdfViewState ?? fresh.pdfViewState),
    readOnly: fresh.kind === "pdf" ? true : tab.readOnly,
    editorRevision: tab.editorRevision + (changed ? 1 : 0),
    editRecorded: false,
    saveState: "saved",
    diskState: undefined,
    gitRestorable: undefined,
    sanitizeAttempt: undefined,
  };
}

export interface DiffLine {
  kind: "added" | "removed" | "same" | "gap";
  text: string;
}

const DIFF_CONTEXT = 3;
const MAX_DIFF_LINES = 2_000;
const DIFF_TIMEOUT_MS = 2_000;

/** Changed lines with a little context, or null when they cannot be compared. */
export async function diffVersions(
  before: string,
  after: string,
): Promise<DiffLine[] | null> {
  const { diffLines } = await import("diff");
  const changes = diffLines(before, after, { timeout: DIFF_TIMEOUT_MS });
  if (!changes) {
    return null;
  }
  const lines: DiffLine[] = [];
  for (const [index, change] of changes.entries()) {
    const text = change.value.replace(/\n$/, "").split("\n");
    if (change.added || change.removed) {
      const kind = change.added ? ("added" as const) : ("removed" as const);
      for (const line of text) lines.push({ kind, text: line });
    } else {
      const head = index === 0 ? 0 : DIFF_CONTEXT;
      const tail = index === changes.length - 1 ? 0 : DIFF_CONTEXT;
      const hidden = text.length - head - tail;
      text.forEach((line, position) => {
        if (hidden <= 1 || position < head || position >= text.length - tail) {
          lines.push({ kind: "same", text: line });
        } else if (position === head) {
          lines.push({ kind: "gap", text: `${hidden} unchanged lines` });
        }
      });
    }
    if (lines.length > MAX_DIFF_LINES) {
      return [
        ...lines.slice(0, MAX_DIFF_LINES),
        { kind: "gap", text: "More changes are not shown" },
      ];
    }
  }
  return lines;
}
