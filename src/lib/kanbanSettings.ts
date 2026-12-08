const CARD_LIMIT_KEY = "denote-kanban-cards-per-column";
const COLLAPSED_KEY = "denote-kanban-collapsed-columns";
const MAX_REMEMBERED_BOARDS = 200;

export const DEFAULT_KANBAN_CARD_LIMIT = 5;
export const MIN_KANBAN_CARD_LIMIT = 1;
export const MAX_KANBAN_CARD_LIMIT = 50;

export function normalizeKanbanCardLimit(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.min(MAX_KANBAN_CARD_LIMIT, Math.max(MIN_KANBAN_CARD_LIMIT, Math.round(value)))
    : DEFAULT_KANBAN_CARD_LIMIT;
}

export function getKanbanCardLimit(): number {
  try {
    const stored = localStorage.getItem(CARD_LIMIT_KEY);
    return stored ? normalizeKanbanCardLimit(Number(stored)) : DEFAULT_KANBAN_CARD_LIMIT;
  } catch {
    return DEFAULT_KANBAN_CARD_LIMIT;
  }
}

export function saveKanbanCardLimit(limit: number): number {
  const normalized = normalizeKanbanCardLimit(limit);
  localStorage.setItem(CARD_LIMIT_KEY, String(normalized));
  return normalized;
}

function collapsedBoards(): [string, string[]][] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? "[]");
    return Array.isArray(parsed)
      ? parsed.filter((entry): entry is [string, string[]] =>
          Array.isArray(entry) && typeof entry[0] === "string" && Array.isArray(entry[1]) &&
          entry[1].every((id: unknown) => typeof id === "string"))
      : [];
  } catch (error) {
    console.error("Unable to read collapsed Kanban columns:", error);
    return [];
  }
}

export function getCollapsedKanbanColumns(boardKey: string): ReadonlySet<string> {
  return new Set(collapsedBoards().find(([key]) => key === boardKey)?.[1]);
}

export function saveCollapsedKanbanColumns(boardKey: string, columns: ReadonlySet<string>): void {
  const others = collapsedBoards().filter(([key]) => key !== boardKey);
  const next = columns.size ? [...others, [boardKey, [...columns]]] : others;
  localStorage.setItem(COLLAPSED_KEY, JSON.stringify(next.slice(-MAX_REMEMBERED_BOARDS)));
}
