import type { PluginKanbanBoardContribution } from "./workerRuntime";
import {
  detectPluginKanbanSourceFormat,
  type PluginKanbanEdit,
} from "@denote/plugin-sdk";

/** Title limit that plugin API 1 enforces for boards, columns, and cards. */
const KANBAN_TITLE_LIMIT = 200;
const CHECKBOX_PREFIX = /^\[[ xX]\]\s+/;
const MARKDOWN_LINK = /(?<!!)\[([^\]\r\n]+)\]\([^)\r\n]+\)/g;

export function kanbanBoardForPath(
  boards: PluginKanbanBoardContribution[],
  path: string,
  source = "",
): PluginKanbanBoardContribution | null {
  const normalized = path.toLowerCase();
  const suffixMatch = boards.find((board) =>
    board.fileSuffixes.some((suffix) => normalized.endsWith(suffix)),
  );
  if (suffixMatch || boards.length === 0 || !/\.(?:md|markdown)$/.test(normalized)) {
    return suffixMatch ?? null;
  }
  const format = detectPluginKanbanSourceFormat(source);
  return format
    ? boards.find((board) => board.sourceFormats?.includes(format)) ?? null
    : null;
}

/**
 * Makes an edit fit the title limit before it reaches the plugin. A long card
 * title, such as a pasted URL, is shortened and kept in full in the details, as
 * legacy boards already do. Boards and columns have no details, so their long
 * titles are refused.
 */
export function fitKanbanEdit(edit: PluginKanbanEdit): PluginKanbanEdit {
  if (edit.type === "add-card" || edit.type === "edit-card") {
    const title = edit.title.trim();
    if (title.length <= KANBAN_TITLE_LIMIT) {
      return edit;
    }
    const full = title.replace(CHECKBOX_PREFIX, "");
    return {
      ...edit,
      title: shortenTitle(title.replace(MARKDOWN_LINK, "$1")),
      body: edit.body.includes(full)
        ? edit.body
        : [full, edit.body].filter(Boolean).join("\n\n"),
    };
  }
  if ("title" in edit) {
    assertTitleFits(edit.title);
  }
  if (edit.type === "initialize") {
    assertTitleFits(edit.initialColumnTitle);
  }
  return edit;
}

function shortenTitle(title: string): string {
  if (title.length <= KANBAN_TITLE_LIMIT) {
    return title;
  }
  const kept = title
    .slice(0, KANBAN_TITLE_LIMIT - 1)
    .replace(/[\uD800-\uDBFF]$/, "");
  return `${kept}…`;
}

function assertTitleFits(title: string): void {
  if (title.length > KANBAN_TITLE_LIMIT) {
    throw new Error(
      `Board and column titles can have up to ${KANBAN_TITLE_LIMIT} characters. This one has ${title.length}.`,
    );
  }
}
