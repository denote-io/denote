import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  PluginKanbanBoardModel,
  PluginKanbanEditRequest,
} from "@denote/plugin-sdk";
import {
  KANBAN_CARD_PREVIEW_LINES,
  KanbanBoardEditor,
} from "./KanbanBoardEditor";

const model: PluginKanbanBoardModel = {
  title: "Release board",
  columns: [
    {
      id: "column-backlog",
      title: "Backlog",
      cards: [
        {
          id: "card-spec",
          title: "Write specification",
          body: "See [Specification](Specification.md). #planning",
          tags: ["planning"],
          links: [
            {
              label: "Specification",
              href: "Specification.md",
            },
          ],
        },
        {
          id: "card-review",
          title: "Review change",
          body: "",
          tags: [],
          links: [],
        },
      ],
    },
    {
      id: "column-doing",
      title: "Doing",
      cards: [],
    },
  ],
  error: null,
  notices: [],
  canInitialize: false,
};

function renderBoard(options: {
  initialModel?: PluginKanbanBoardModel;
  edit?: (request: PluginKanbanEditRequest) => Promise<{
    source: string;
    model: PluginKanbanBoardModel;
  }>;
} = {}) {
  const onChange = vi.fn();
  const onLinkOpen = vi.fn();
  const onError = vi.fn();
  const parse = vi.fn(async () => options.initialModel ?? model);
  const edit =
    options.edit ??
    vi.fn(async () => ({
      source: "updated source",
      model: options.initialModel ?? model,
    }));
  const rendered = render(
    <KanbanBoardEditor
      boardKey="vault-alpha"
      cardLimit={5}
      title="Kanban boards"
      path="Release.kanban.md"
      source="synthetic source"
      readOnly={false}
      parse={parse}
      edit={edit}
      onChange={onChange}
      onLinkOpen={onLinkOpen}
      onError={onError}
    />,
  );
  return { ...rendered, edit, onChange, onLinkOpen, onError, parse };
}

function boardWithCards(count: number): PluginKanbanBoardModel {
  return {
    ...model,
    columns: [
      {
        ...model.columns[0],
        cards: Array.from({ length: count }, (_, index) => ({
          id: `card-${index + 1}`,
          title: `Task ${index + 1}`,
          body: "",
          tags: [],
          links: [],
        })),
      },
      model.columns[1],
    ],
  };
}

describe("KanbanBoardEditor", () => {
  beforeEach(() => localStorage.clear());

  it("shows more cards only when a column has more than its limit", async () => {
    const user = userEvent.setup();
    const exact = renderBoard({ initialModel: boardWithCards(5) });
    const cards = await screen.findByRole("list", { name: "Backlog cards" });
    expect(within(cards).getAllByRole("article")).toHaveLength(5);
    expect(screen.queryByRole("button", { name: /^Show 1 more/ })).not.toBeInTheDocument();
    exact.unmount();

    renderBoard({ initialModel: boardWithCards(6) });
    const limited = await screen.findByRole("list", { name: "Backlog cards" });
    expect(within(limited).getAllByRole("article")).toHaveLength(5);
    const column = limited.closest(".kanban-column");
    expect(column).toHaveAttribute("data-full", "false");
    await user.click(screen.getByRole("button", { name: "Show 1 more in Backlog" }));
    expect(within(limited).getAllByRole("article")).toHaveLength(6);
    expect(column).toHaveAttribute("data-full", "true");
    await user.click(screen.getByRole("button", { name: "Show fewer cards in Backlog" }));
    expect(within(limited).getAllByRole("article")).toHaveLength(5);
  });

  it("collapses a column to its title, remembers it, and opens it with every card", async () => {
    const user = userEvent.setup();
    const first = renderBoard({ initialModel: boardWithCards(7) });
    await user.click(await screen.findByRole("button", { name: "Collapse Backlog" }));
    const expand = screen.getByRole("button", { name: "Expand Backlog, 7 cards" });
    expect(expand).toHaveFocus();
    expect(expand).toHaveTextContent(/^Backlog$/);
    expect(screen.queryByRole("list", { name: "Backlog cards" })).not.toBeInTheDocument();
    first.unmount();

    renderBoard({ initialModel: boardWithCards(7) });
    await user.click(await screen.findByRole("button", { name: "Expand Backlog, 7 cards" }));
    expect(screen.getByRole("button", { name: "Collapse Backlog" })).toHaveFocus();
    expect(within(screen.getByRole("list", { name: "Backlog cards" })).getAllByRole("article"))
      .toHaveLength(7);
  });

  it("reveals a card that a keyboard move puts past the column limit", async () => {
    const before = boardWithCards(6);
    const [one, two, three, four, five, six] = before.columns[0].cards;
    const edit = vi.fn(async () => ({
      source: "moved source",
      model: {
        ...before,
        columns: [
          { ...before.columns[0], cards: [one, two, three, four, six, five] },
          before.columns[1],
        ],
      },
    }));
    renderBoard({ initialModel: before, edit });
    const handle = await screen.findByRole("button", { name: "Reorder card Task 5" });
    fireEvent.keyDown(handle, { key: " " });
    fireEvent.keyDown(handle, { key: "ArrowDown" });
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Reorder card Task 5" })).toHaveFocus(),
    );
    expect(screen.getByRole("button", { name: "Show fewer cards in Backlog" }))
      .toBeInTheDocument();
  });

  it("drops a card below the last visible one before the hidden cards", async () => {
    const before = boardWithCards(6);
    const { container, edit } = renderBoard({ initialModel: before });
    const handle = await screen.findByRole("button", { name: "Reorder card Task 1" });
    mockRect(container.querySelector<HTMLElement>(".kanban-board-editor__columns")!, 0, 0, 800, 600);
    const columns = container.querySelectorAll<HTMLElement>(".kanban-column");
    mockRect(columns[0], 20, 20, 280, 520);
    mockRect(columns[1], 320, 20, 280, 520);
    container.querySelectorAll<HTMLElement>(".kanban-card").forEach((card, index) =>
      mockRect(card, 40, 60 + index * 50, 240, 40));
    fireEvent.pointerDown(handle, { pointerId: 4, button: 0, clientX: 60, clientY: 80 });
    fireEvent.pointerMove(handle, { pointerId: 4, clientX: 60, clientY: 500 });
    fireEvent.pointerUp(handle, { pointerId: 4, clientX: 60, clientY: 500 });
    await act(async () => {});
    expect(edit).toHaveBeenCalledWith(expect.objectContaining({
      edit: {
        type: "move-card",
        cardId: "card-1",
        targetColumnId: "column-backlog",
        beforeCardId: "card-6",
      },
    }));
  });

  it("does not repeat a title or tags that the details start with", async () => {
    const card = model.columns[0].cards[0];
    renderBoard({
      initialModel: {
        ...model,
        columns: [{
          ...model.columns[0],
          cards: [{ ...card, body: `${card.title}\n#planning`, links: [] }],
        }],
      },
    });
    await screen.findByRole("heading", { name: card.title });
    expect(screen.getAllByText(card.title)).toHaveLength(1);
    expect(screen.getAllByText("#planning")).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /Open and edit details/ })).not.toBeInTheDocument();
  });

  it("shows legacy boards read-only while keeping full details and note links available", async () => {
    const user = userEvent.setup();
    const legacy: PluginKanbanBoardModel = {
      ...model,
      sourceFormat: "obsidian-kanban",
      notices: ["Legacy board is read-only. Migrate to native to edit it."],
      columns: [{
        ...model.columns[0],
        cards: [{
          ...model.columns[0].cards[0],
          completed: true,
          body: [
            model.columns[0].cards[0].body,
            ...Array.from({ length: 8 }, (_, index) => `Invented detail ${index + 1}`),
          ].join("\n"),
        }],
      }],
    };
    const { edit, onChange, onLinkOpen } = renderBoard({ initialModel: legacy });

    await screen.findByRole("heading", { name: "Release board" });
    expect(screen.getByText("Legacy Kanban board")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add column" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Write specification" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Reorder card Write specification" }))
      .toBeDisabled();
    const details = screen.getByRole("button", {
      name: /Show full details for Write specification/,
    });
    await user.click(details);
    expect(details).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("textbox", { name: "Card details (Markdown)" }))
      .not.toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Specification" }));
    expect(onLinkOpen).toHaveBeenCalledWith("Specification.md", "Specification");
    expect(edit).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("migrates a legacy board only after confirmation and restores native keyboard focus", async () => {
    const user = userEvent.setup();
    const edit = vi.fn(async () => ({
      source: "synthetic migrated source",
      model: { ...model, sourceFormat: "denote-kanban-v1" as const },
    }));
    const { onChange } = renderBoard({
      initialModel: { ...model, sourceFormat: "obsidian-kanban" },
      edit,
    });
    const migrate = await screen.findByRole("button", { name: "Migrate to native" });
    expect(edit).not.toHaveBeenCalled();

    await user.click(migrate);
    let confirmation = screen.getByRole("group", { name: "Migrate legacy board" });
    expect(within(confirmation).getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(confirmation).toHaveTextContent("original source");
    expect(edit).not.toHaveBeenCalled();
    await user.click(within(confirmation).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(migrate).toHaveFocus());
    expect(onChange).not.toHaveBeenCalled();

    await user.keyboard("{Enter}");
    confirmation = screen.getByRole("group", { name: "Migrate legacy board" });
    await user.tab();
    expect(within(confirmation).getByRole("button", { name: "Migrate to native" }))
      .toHaveFocus();
    await user.keyboard("{Enter}");
    expect(edit).toHaveBeenCalledWith({
      path: "Release.kanban.md",
      source: "synthetic source",
      edit: { type: "migrate", title: "Release board" },
    });
    expect(onChange).toHaveBeenCalledWith("synthetic migrated source");
    expect(screen.queryByText("Legacy Kanban board")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Release board" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Release board" })).toHaveFocus();
    expect(screen.getByRole("status")).toHaveTextContent("Migrated board to native");
  });

  it("shows a checkbox only for a title that starts with one", async () => {
    const user = userEvent.setup();
    const withTitle = (title: string, completed?: boolean): PluginKanbanBoardModel => ({
      ...model,
      sourceFormat: "denote-kanban-v1",
      columns: [{
        ...model.columns[0],
        cards: [{ ...model.columns[0].cards[0], title, completed }],
      }],
    });
    const imported = renderBoard({ initialModel: withTitle("Write specification", true) });
    expect(await screen.findByText("Done")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    imported.unmount();

    const edit = vi.fn(async () => ({
      source: "synthetic checked source",
      model: withTitle("[x] Write specification"),
    }));
    const native = renderBoard({ initialModel: withTitle("[ ] Write specification"), edit });
    const checkbox = await screen.findByRole("checkbox", {
      name: "Complete Write specification",
    });
    expect(checkbox).not.toBeChecked();
    expect(screen.queryByText(/\[ \]/)).not.toBeInTheDocument();
    await user.click(checkbox);
    expect(edit).toHaveBeenCalledWith(expect.objectContaining({
      edit: {
        type: "edit-card",
        cardId: "card-spec",
        title: "[x] Write specification",
        body: model.columns[0].cards[0].body,
      },
    }));
    expect(checkbox).toBeChecked();
    expect(checkbox).toHaveFocus();
    native.unmount();

    renderBoard({
      initialModel: { ...withTitle("[x] Write specification"), sourceFormat: "obsidian-kanban" },
    });
    expect(await screen.findByRole("checkbox", { name: "Complete Write specification" }))
      .toBeDisabled();
  });

  it("keeps the legacy source when a migration does not return a native board", async () => {
    const user = userEvent.setup();
    const legacy: PluginKanbanBoardModel = { ...model, sourceFormat: "obsidian-kanban" };
    const edit = vi.fn(async () => ({
      source: "invalid replacement source",
      model: legacy,
    }));
    const { onChange, onError } = renderBoard({ initialModel: legacy, edit });
    await user.click(await screen.findByRole("button", { name: "Migrate to native" }));
    await user.click(within(
      screen.getByRole("group", { name: "Migrate legacy board" }),
    ).getByRole("button", { name: "Migrate to native" }));

    expect(onChange).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({
      message: expect.stringMatching(/did not return a native Kanban board/),
    }));
    expect(screen.getByText("Legacy Kanban board")).toBeInTheDocument();
  });

  it("discards a migration if the board becomes read-only while the worker is running", async () => {
    const user = userEvent.setup();
    let finish: ((result: { source: string; model: PluginKanbanBoardModel }) => void) | null =
      null;
    const pending = new Promise<{ source: string; model: PluginKanbanBoardModel }>(
      (resolve) => { finish = resolve; },
    );
    const props = {
      boardKey: "vault-alpha",
      cardLimit: 5,
      title: "Kanban boards",
      path: "Example.md",
      source: "synthetic source",
      readOnly: false,
      parse: vi.fn(async () => ({ ...model, sourceFormat: "obsidian-kanban" as const })),
      edit: vi.fn(() => pending),
      onChange: vi.fn(),
      onLinkOpen: vi.fn(),
      onError: vi.fn(),
    };
    const rendered = render(<KanbanBoardEditor {...props} />);
    await user.click(await screen.findByRole("button", { name: "Migrate to native" }));
    await user.click(within(
      screen.getByRole("group", { name: "Migrate legacy board" }),
    ).getByRole("button", { name: "Migrate to native" }));
    expect(props.edit).toHaveBeenCalledOnce();
    rendered.rerender(<KanbanBoardEditor {...props} readOnly />);
    await act(async () => {
      finish?.({
        source: "stale migrated source",
        model: { ...model, sourceFormat: "denote-kanban-v1" },
      });
    });

    expect(props.onChange).not.toHaveBeenCalled();
    expect(props.onError).toHaveBeenCalledWith(expect.objectContaining({
      message: expect.stringMatching(/read-only before this edit completed/),
    }));
  });

  it("renders semantic columns, cards, tags, and host-opened note links", async () => {
    const user = userEvent.setup();
    const { onLinkOpen } = renderBoard();

    expect(
      await screen.findByRole("heading", { name: "Release board" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Board columns" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Backlog cards" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Tags for Write specification" }),
    ).toHaveTextContent("#planning");

    const link = screen.getByRole("link", { name: "Specification" });
    expect(link.closest(".kanban-card__body")).toBeInTheDocument();
    await user.click(link);
    expect(onLinkOpen).toHaveBeenCalledWith(
      "Specification.md",
      "Specification",
    );
  });

  it("uses grip controls for pointer and keyboard movement without arrow buttons", async () => {
    const { container } = renderBoard();
    await screen.findByRole("heading", { name: "Release board" });

    expect(
      screen.getByRole("button", { name: "Reorder column Backlog" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", {
        name: "Reorder card Write specification",
      }),
    ).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: /^Move / }),
    ).not.toBeInTheDocument();
    expect(container.querySelector(".lucide-pencil")).not.toBeInTheDocument();
  });

  it("moves a card across columns and restores focus to the moved card", async () => {
    const moved: PluginKanbanBoardModel = {
      ...model,
      columns: [
        {
          ...model.columns[0],
          cards: [model.columns[0].cards[1]],
        },
        {
          ...model.columns[1],
          cards: [model.columns[0].cards[0]],
        },
      ],
    };
    const edit = vi.fn(async () => ({
      source: "moved source",
      model: moved,
    }));
    renderBoard({ edit });

    const handle = await screen.findByRole("button", {
      name: "Reorder card Write specification",
    });
    handle.focus();
    fireEvent.keyDown(handle, { key: " " });
    fireEvent.keyDown(handle, { key: "ArrowRight" });

    expect(edit).toHaveBeenCalledWith({
      path: "Release.kanban.md",
      source: "synthetic source",
      edit: {
        type: "move-card",
        cardId: "card-spec",
        targetColumnId: "column-doing",
        beforeCardId: null,
      },
    });
    await waitFor(() =>
      expect(
        screen.getByRole("button", {
          name: "Reorder card Write specification",
        }),
      ).toHaveFocus(),
    );
    expect(screen.getByRole("status")).toHaveTextContent(
      "Moved card Write specification to Doing",
    );
  });

  it("edits titles and bodies by clicking the text without moving focus while typing", async () => {
    const user = userEvent.setup();
    const { container } = renderBoard();

    await user.click(
      await screen.findByRole("button", {
        name: "Open and edit details for Write specification",
      }),
    );
    const body = screen.getByRole("textbox", {
      name: "Card details (Markdown)",
    });
    expect(body).toHaveFocus();
    await user.type(body, " more");
    expect(body).toHaveFocus();
    expect(
      screen.getByRole("textbox", { name: "Card title" }),
    ).not.toHaveFocus();

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Backlog" }));
    expect(
      screen.getByRole("textbox", { name: "Column title" }),
    ).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(
      screen.getByRole("button", { name: "Write specification" }),
    );
    expect(
      screen.getByRole("textbox", { name: "Card title" }),
    ).toHaveFocus();
    expect(container.querySelector(".lucide-pencil")).not.toBeInTheDocument();
  });

  it("keeps a card within three lines until it is opened", async () => {
    const user = userEvent.setup();
    const body = Array.from(
      { length: 8 },
      (_, index) => `Detail line ${index + 1}`,
    ).join("\n");
    renderBoard({
      initialModel: {
        ...model,
        columns: [
          {
            ...model.columns[0],
            cards: [
              {
                ...model.columns[0].cards[0],
                body,
              },
            ],
          },
          model.columns[1],
        ],
      },
    });

    const preview = await screen.findByRole("button", {
      name: /Open and edit details for Write specification/,
    });
    expect(KANBAN_CARD_PREVIEW_LINES).toBe(3);
    // One line goes to the details and one to the tags.
    const cardTitle = screen.getByRole("button", { name: "Write specification" });
    expect(cardTitle.style.getPropertyValue("--kanban-title-lines")).toBe("1");
    expect(cardTitle).toHaveAttribute("data-lines", "1");
    await user.click(preview);
    expect(
      screen.getByRole("textbox", {
        name: "Card details (Markdown)",
      }),
    ).toHaveValue(body);
  });

  it("opens a title link and edits the title from the rest of the heading", async () => {
    const user = userEvent.setup();
    const { onLinkOpen } = renderBoard({
      initialModel: {
        ...model,
        columns: [
          {
            ...model.columns[0],
            cards: [
              {
                id: "card-linked",
                title: "[ ] Draft [Outline](Outline.md)",
                body: "",
                tags: [],
                links: [{ label: "Outline", href: "Outline.md" }],
              },
            ],
          },
          model.columns[1],
        ],
      },
    });

    const link = await screen.findByRole("link", { name: "Outline" });
    expect(link.closest("h3")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Complete Draft Outline" }))
      .not.toBeChecked();
    expect(screen.queryByText(/\[Outline\]/)).not.toBeInTheDocument();
    await user.click(link);
    expect(onLinkOpen).toHaveBeenCalledWith("Outline.md", "Outline");
    expect(screen.queryByRole("textbox", { name: "Card title" }))
      .not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Edit Draft Outline" }));
    expect(screen.getByRole("textbox", { name: "Card title" }))
      .toHaveValue("[ ] Draft [Outline](Outline.md)");
  });

  it("wraps selected card text in a Markdown link with Command-K or Ctrl-K", async () => {
    const user = userEvent.setup();
    renderBoard();
    await user.click(
      await screen.findByRole("button", { name: "Write specification" }),
    );
    const title = screen.getByRole("textbox", { name: "Card title" });
    (title as HTMLInputElement).setSelectionRange(6, 19);
    fireEvent.keyDown(title, { key: "k", code: "KeyK", ctrlKey: true, metaKey: true });
    expect(title).toHaveValue("Write specification");
    const mac = /Mac|iPhone|iPad|iPod/i.test(navigator.platform);
    fireEvent.keyDown(title, { key: "k", code: "KeyK", ctrlKey: !mac, metaKey: mac });
    expect(title).toHaveValue("Write [specification]()");
    expect((title as HTMLInputElement).selectionStart).toBe(22);

    const details = screen.getByRole("textbox", { name: "Card details (Markdown)" });
    (details as HTMLTextAreaElement).setSelectionRange(0, 0);
    fireEvent.keyDown(details, { key: "k", code: "KeyK", ctrlKey: !mac, metaKey: mac });
    expect(details).toHaveValue("[]()" + model.columns[0].cards[0].body);
    expect((details as HTMLTextAreaElement).selectionStart).toBe(1);
  });

  it("opens an inline link without opening the card editor", async () => {
    const user = userEvent.setup();
    const body = "[Specification](Specification.md)";
    const { onLinkOpen } = renderBoard({
      initialModel: {
        ...model,
        columns: [
          {
            ...model.columns[0],
            cards: [
              {
                ...model.columns[0].cards[0],
                body,
                links: [
                  {
                    label: "Specification",
                    href: "Specification.md",
                  },
                ],
              },
            ],
          },
          model.columns[1],
        ],
      },
    });

    await user.click(
      await screen.findByRole("link", { name: "Specification" }),
    );
    expect(onLinkOpen).toHaveBeenCalledWith(
      "Specification.md",
      "Specification",
    );
    expect(
      screen.queryByRole("textbox", {
        name: "Card details (Markdown)",
      }),
    ).not.toBeInTheDocument();

    screen.getByRole("link", { name: "Specification" }).focus();
    await user.keyboard("{Enter}");
    expect(onLinkOpen).toHaveBeenCalledTimes(2);

    await user.click(
      screen.getByRole("button", {
        name: "Open and edit details for Write specification",
      }),
    );
    expect(
      screen.getByRole("textbox", {
        name: "Card details (Markdown)",
      }),
    ).toHaveValue(body);
  });

  it("adds cards through a focused inline Markdown form", async () => {
    const edit = vi.fn(async () => ({
      source: "added source",
      model: {
        ...model,
        columns: [
          {
            ...model.columns[0],
            cards: [
              ...model.columns[0].cards,
              {
                id: "card-new",
                title: "Publish notes",
                body: "[Release notes](Release.md) #release",
                tags: ["release"],
                links: [
                  {
                    label: "Release notes",
                    href: "Release.md",
                  },
                ],
              },
            ],
          },
          model.columns[1],
        ],
      },
    }));
    renderBoard({ edit });
    const user = userEvent.setup();

    await screen.findByRole("heading", { name: "Release board" });
    await user.click(
      screen.getByRole("button", { name: "Add card to Backlog" }),
    );
    const title = screen.getByRole("textbox", { name: "Card title" });
    expect(title).toHaveFocus();
    await user.type(title, "Publish notes");
    fireEvent.change(
      screen.getByRole("textbox", { name: "Card details (Markdown)" }),
      {
        target: {
          value: "[Release notes](Release.md) #release",
        },
      },
    );
    await user.click(screen.getByRole("button", { name: "Add card" }));

    expect(edit).toHaveBeenCalledWith(
      expect.objectContaining({
        edit: {
          type: "add-card",
          columnId: "column-backlog",
          title: "Publish notes",
          body: "[Release notes](Release.md) #release",
          beforeCardId: "card-spec",
        },
      }),
    );
  });

  it("initializes an ordinary Markdown file without hiding preservation guidance", async () => {
    const initializable: PluginKanbanBoardModel = {
      title: "",
      columns: [],
      error: null,
      notices: ["Existing Markdown will remain above the board."],
      canInitialize: true,
    };
    const edit = vi.fn(async () => ({
      source: "initialized source",
      model,
    }));
    renderBoard({ initialModel: initializable, edit });
    const user = userEvent.setup();

    expect(
      await screen.findByRole("heading", { name: "Initialize Kanban board" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("note")).toHaveTextContent(
      "Existing Markdown will remain above the board.",
    );
    await user.click(screen.getByRole("button", { name: "Initialize board" }));
    expect(edit).toHaveBeenCalledWith(
      expect.objectContaining({
        edit: {
          type: "initialize",
          title: "Release",
          initialColumnTitle: "Backlog",
        },
      }),
    );
  });

  it("supports pointer card dragging between columns", async () => {
    const moved: PluginKanbanBoardModel = {
      ...model,
      columns: [
        {
          ...model.columns[0],
          cards: [model.columns[0].cards[1]],
        },
        {
          ...model.columns[1],
          cards: [model.columns[0].cards[0]],
        },
      ],
    };
    const edit = vi.fn(async () => ({ source: "dragged source", model: moved }));
    const { container } = renderBoard({ edit });
    await screen.findByRole("heading", { name: "Release board" });
    const handle = screen.getByRole("button", {
      name: "Reorder card Write specification",
    });
    const doing = screen
      .getByRole("button", { name: "Doing" })
      .closest(".kanban-column") as HTMLElement;
    const board = container.querySelector<HTMLElement>(
      ".kanban-board-editor__columns",
    );
    const backlog = screen
      .getByRole("button", { name: "Backlog" })
      .closest(".kanban-column") as HTMLElement;
    mockRect(board!, 0, 0, 800, 600);
    mockRect(backlog!, 20, 20, 280, 520);
    mockRect(doing!, 320, 20, 280, 520);

    fireEvent.pointerDown(handle, {
      pointerId: 1,
      button: 0,
      clientX: 100,
      clientY: 150,
    });
    fireEvent.pointerMove(handle, {
      pointerId: 1,
      clientX: 420,
      clientY: 300,
    });
    fireEvent.pointerUp(handle, {
      pointerId: 1,
      clientX: 420,
      clientY: 300,
    });

    await act(async () => {});
    expect(edit).toHaveBeenCalledWith(
      expect.objectContaining({
        edit: {
          type: "move-card",
          cardId: "card-spec",
          targetColumnId: "column-doing",
          beforeCardId: null,
        },
      }),
    );
    expect(container.querySelector(".lucide-arrow-left")).not.toBeInTheDocument();
  });

  it("reorders a card into any slot within the same column", async () => {
    const moved: PluginKanbanBoardModel = {
      ...model,
      columns: [
        {
          ...model.columns[0],
          cards: [model.columns[0].cards[1], model.columns[0].cards[0]],
        },
        model.columns[1],
      ],
    };
    const edit = vi.fn(async () => ({ source: "reordered source", model: moved }));
    const { container } = renderBoard({ edit });
    await screen.findByRole("heading", { name: "Release board" });
    const handle = screen.getByRole("button", {
      name: "Reorder card Review change",
    });
    const board = container.querySelector<HTMLElement>(
      ".kanban-board-editor__columns",
    );
    const columns = container.querySelectorAll<HTMLElement>(".kanban-column");
    const cards = container.querySelectorAll<HTMLElement>(".kanban-card");
    mockRect(board!, 0, 0, 800, 600);
    mockRect(columns[0], 20, 20, 280, 520);
    mockRect(columns[1], 320, 20, 280, 520);
    mockRect(cards[0], 40, 100, 240, 100);
    mockRect(cards[1], 40, 220, 240, 100);

    fireEvent.pointerDown(handle, {
      pointerId: 2,
      button: 0,
      clientX: 100,
      clientY: 260,
    });
    fireEvent.pointerMove(handle, {
      pointerId: 2,
      clientX: 100,
      clientY: 80,
    });
    fireEvent.pointerUp(handle, {
      pointerId: 2,
      clientX: 100,
      clientY: 80,
    });

    await act(async () => {});
    expect(edit).toHaveBeenCalledWith(
      expect.objectContaining({
        edit: {
          type: "move-card",
          cardId: "card-review",
          targetColumnId: "column-backlog",
          beforeCardId: "card-spec",
        },
      }),
    );
  });

  it("supports pointer column reordering", async () => {
    const moved: PluginKanbanBoardModel = {
      ...model,
      columns: [model.columns[1], model.columns[0]],
    };
    const edit = vi.fn(async () => ({ source: "dragged source", model: moved }));
    renderBoard({ edit });
    await screen.findByRole("heading", { name: "Release board" });
    const handle = screen.getByRole("button", {
      name: "Reorder column Doing",
    });
    const backlog = screen
      .getByRole("button", { name: "Backlog" })
      .closest(".kanban-column") as HTMLElement;
    const board = document.querySelector<HTMLElement>(
      ".kanban-board-editor__columns",
    );
    const doing = screen
      .getByRole("button", { name: "Doing" })
      .closest(".kanban-column") as HTMLElement;
    mockRect(board!, 0, 0, 800, 600);
    mockRect(backlog!, 20, 20, 280, 520);
    mockRect(doing!, 320, 20, 280, 520);

    fireEvent.pointerDown(handle, {
      pointerId: 3,
      button: 0,
      clientX: 450,
      clientY: 80,
    });
    fireEvent.pointerMove(handle, {
      pointerId: 3,
      clientX: 80,
      clientY: 80,
    });
    fireEvent.pointerUp(handle, {
      pointerId: 3,
      clientX: 80,
      clientY: 80,
    });

    await act(async () => {});
    expect(edit).toHaveBeenCalledWith(
      expect.objectContaining({
        edit: {
          type: "move-column",
          columnId: "column-doing",
          beforeColumnId: "column-backlog",
        },
      }),
    );
  });

  it("refuses a stale worker edit after the open source changes", async () => {
    let finishEdit:
      | ((value: { source: string; model: PluginKanbanBoardModel }) => void)
      | null = null;
    const edit = vi.fn(
      () =>
        new Promise<{ source: string; model: PluginKanbanBoardModel }>(
          (resolve) => {
            finishEdit = resolve;
          },
        ),
    );
    const onChange = vi.fn();
    const onError = vi.fn();
    const parse = vi.fn(async () => model);
    const rendered = render(
      <KanbanBoardEditor
        boardKey="vault-alpha"
        cardLimit={5}
        title="Kanban boards"
        path="Release.kanban.md"
        source="first source"
        readOnly={false}
        parse={parse}
        edit={edit}
        onChange={onChange}
        onLinkOpen={vi.fn()}
        onError={onError}
      />,
    );
    const handle = await screen.findByRole("button", {
      name: "Reorder card Write specification",
    });
    fireEvent.keyDown(handle, { key: " " });
    fireEvent.keyDown(handle, { key: "ArrowDown" });

    rendered.rerender(
      <KanbanBoardEditor
        boardKey="vault-alpha"
        cardLimit={5}
        title="Kanban boards"
        path="Release.kanban.md"
        source="second source"
        readOnly={false}
        parse={parse}
        edit={edit}
        onChange={onChange}
        onLinkOpen={vi.fn()}
        onError={onError}
      />,
    );
    await act(async () => {
      finishEdit?.({ source: "stale result", model });
    });

    expect(onChange).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringMatching(/changed before this edit completed/i),
      }),
    );
  });
});

function mockRect(
  element: HTMLElement,
  left: number,
  top: number,
  width: number,
  height: number,
) {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue({
    x: left,
    y: top,
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
    toJSON: () => ({}),
  });
}
