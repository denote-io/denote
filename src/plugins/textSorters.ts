import {
  isCalendarFolder,
  isCalendarNotePath,
  MAX_PLUGIN_TEXT_SORTER_EXCERPT_BYTES,
  MAX_PLUGIN_TEXT_SORTER_FOLDERS,
  MAX_PLUGIN_TEXT_SORTER_INDEX_BYTES,
  MAX_PLUGIN_TEXT_SORTER_NOTES,
  truncateUtf8,
  type PluginTextSorterEdit,
  type PluginTextSorterNote,
  type PluginTextSorterTarget,
} from "@denote/plugin-sdk";
import { yamlFrontmatterEnd } from "../lib/linkRewriter";
import type { DocumentBatch, FileNode } from "../types";
import { sanitizeSingleLine } from "./taskLists";

export interface TextSorterVault {
  notes: PluginTextSorterNote[];
  folders: string[];
}

const SEPARATOR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const FENCE = /^(?:`{3,}|~{3,})$/;

/** Every folder and Markdown note in the tree, with the start of each indexed note. */
export function textSorterVault(
  files: readonly FileNode[],
  batch: DocumentBatch | null,
): TextSorterVault {
  const folders = files
    .filter((file) => file.kind === "folder" && file.path !== "" && isCalendarFolder(file.path))
    .slice(0, MAX_PLUGIN_TEXT_SORTER_FOLDERS)
    .map((file) => file.path);
  const paths = files
    .filter((file) => file.kind !== "folder" && isCalendarNotePath(file.path))
    .slice(0, MAX_PLUGIN_TEXT_SORTER_NOTES)
    .map((file) => file.path);
  const excerptBytes = Math.min(
    MAX_PLUGIN_TEXT_SORTER_EXCERPT_BYTES,
    Math.floor(MAX_PLUGIN_TEXT_SORTER_INDEX_BYTES / Math.max(1, paths.length)),
  );
  const documents = new Map(
    batch?.documents.map((document) => [document.path, document] as const),
  );
  return {
    folders,
    notes: paths.map((path) => {
      const document = documents.get(path);
      const name = path.slice(path.lastIndexOf("/") + 1).replace(/\.(?:md|markdown)$/i, "");
      const content = document?.content ?? "";
      const start = yamlFrontmatterEnd(content);
      return {
        path,
        title: sanitizeSingleLine(document?.title ?? "", 200) || sanitizeSingleLine(name, 200) || "Note",
        excerpt: truncateUtf8(content.slice(start, start + excerptBytes), excerptBytes),
      };
    }),
  };
}

/**
 * Checks that a plugin's rewrite of the inbox only separated, moved, added, or
 * removed what the edit allows, so a faulty plugin cannot lose or change text.
 */
export function verifyTextSorterEdit(
  previous: string,
  next: string,
  edit: PluginTextSorterEdit,
): boolean {
  if (edit.type === "assign") return previous === next;
  const counts = textLineCounts(next);
  for (const [line, count] of textLineCounts(previous)) {
    counts.set(line, (counts.get(line) ?? 0) - count);
  }
  const captured = edit.type === "capture" ? textLineCounts(edit.text) : new Map<string, number>();
  let closingFences = edit.type === "capture" ? 1 : 0;
  for (const [line, count] of counts) {
    if (edit.type === "remove") {
      if (count > 0) return false;
      continue;
    }
    const difference = count - (captured.get(line) ?? 0);
    captured.delete(line);
    if (difference === 0) continue;
    if (difference !== 1 || !FENCE.test(line) || closingFences === 0) return false;
    closingFences -= 1;
  }
  return captured.size === 0;
}

export function appendText(source: string, text: string): string {
  const body = source.trimEnd();
  return `${body === "" ? "" : `${body}\n\n`}${text}\n`;
}

/** A new note may get another free name, but never another folder or an existing note. */
export function sameTextSorterDestination(
  left: PluginTextSorterTarget,
  right: PluginTextSorterTarget,
): boolean {
  const folder = (path: string) => path.slice(0, path.lastIndexOf("/") + 1);
  return left.create
    ? right.create && folder(left.path) === folder(right.path)
    : !right.create && left.path === right.path;
}

function textLineCounts(source: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const raw of source.split(/\r\n?|\n/)) {
    const line = raw.trimEnd();
    if (line !== "" && !SEPARATOR.test(line)) counts.set(line, (counts.get(line) ?? 0) + 1);
  }
  return counts;
}
