import { describe, expect, it } from "vitest";
import { fitKanbanEdit, kanbanBoardForPath } from "./kanbanBoards";
import type { PluginKanbanBoardContribution } from "./workerRuntime";

const board = {
  pluginId: "denote.kanban",
  id: "denote.kanban.board",
  title: "Kanban boards",
  fileSuffixes: [".kanban.md", ".kanban.markdown"],
  defaultFileName: "Board.kanban.md",
};

describe("Kanban board path matching", () => {
  it("matches declared Markdown suffixes case-insensitively", () => {
    expect(kanbanBoardForPath([board], "Planning/Release.KANBAN.MD")).toEqual(
      board,
    );
    expect(kanbanBoardForPath([board], "Planning/Release.md")).toBeNull();
    expect(kanbanBoardForPath([board], "Planning/Release.kanban.mdx")).toBeNull();
  });

  it("matches explicit legacy and native content without renaming ordinary Markdown", () => {
    const contentBoard: PluginKanbanBoardContribution = {
      ...board,
      sourceFormats: ["denote-kanban-v1", "obsidian-kanban"],
    };
    const escaped = String.raw`\---

kanban-plugin: board

\---

\## Planned
\- \[ ] Write a synthetic example`;
    const native = "<!-- denote-kanban:board:v1:start -->\n# Example";

    expect(kanbanBoardForPath([contentBoard], "Example.md", escaped)).toBe(contentBoard);
    expect(kanbanBoardForPath(
      [contentBoard],
      "Example.MARKDOWN",
      escaped.replace(/\\/g, ""),
    )).toBe(contentBoard);
    expect(kanbanBoardForPath([contentBoard], "Example.md", native)).toBe(contentBoard);
    expect(kanbanBoardForPath([board], "Example.md", escaped)).toBeNull();
    expect(kanbanBoardForPath([contentBoard], "Example.mdx", escaped)).toBeNull();
    expect(kanbanBoardForPath([contentBoard], "Example.md", "kanban-plugin: board")).toBeNull();
    expect(kanbanBoardForPath([contentBoard], "Example.md", `~~~markdown\n${native}\n~~~`))
      .toBeNull();
  });
});

describe("Kanban title limit", () => {
  const long = `https://example.test/${"a".repeat(200)}`;
  const add = (title: string, body = "") =>
    fitKanbanEdit({ type: "add-card", columnId: "column-a", title, body, beforeCardId: null });

  it("leaves titles at the limit alone", () => {
    const title = "a".repeat(200);
    expect(add(title)).toMatchObject({ title, body: "" });
  });

  it("shortens card titles and keeps the full text in the details once", () => {
    expect(add(long, "Notes")).toMatchObject({ title: `${long.slice(0, 199)}…`, body: `${long}\n\nNotes` });
    expect(add(long, `See ${long}`)).toMatchObject({ body: `See ${long}` });
    expect(
      fitKanbanEdit({ type: "edit-card", cardId: "card-a", title: long, body: "" }),
    ).toMatchObject({ body: long });
  });

  it("uses the label of a long Markdown link and keeps the checkbox out of the details", () => {
    expect(add(`[ ] [Earrings](${long})`)).toMatchObject({
      title: "[ ] Earrings",
      body: `[Earrings](${long})`,
    });
  });

  it("does not split a surrogate pair", () => {
    const { title } = add(`${"a".repeat(198)}\u{1f600}${"b".repeat(20)}`) as { title: string };
    expect(title).toBe(`${"a".repeat(198)}…`);
  });

  it("refuses board and column titles over the limit with their length", () => {
    expect(() => fitKanbanEdit({ type: "rename-board", title: long })).toThrow(/200 characters.*221/);
    expect(() => fitKanbanEdit({ type: "initialize", title: "Board", initialColumnTitle: long })).toThrow(/200 characters/);
  });
});
