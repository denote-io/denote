import {
  ChevronsRightLeft,
  GripVertical,
  Plus,
  Trash2,
} from "lucide-react";
import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type {
  PluginKanbanBoardModel,
  PluginKanbanBoardRequest,
  PluginKanbanCard,
  PluginKanbanEdit,
  PluginKanbanEditRequest,
  PluginKanbanEditResult,
} from "@denote/plugin-sdk";
import {
  getCollapsedKanbanColumns,
  saveCollapsedKanbanColumns,
} from "../lib/kanbanSettings";
import { insertMarkdownLinkInText } from "../lib/markdownLinkInsertion";
import { isLinkShortcut } from "../lib/shortcuts";

type DraggedItem =
  | {
      kind: "column";
      id: string;
    }
  | {
      kind: "card";
      id: string;
    };

type PointerDropTarget =
  | {
      kind: "column";
      beforeColumnId: string | null;
      position: number;
      key: string;
    }
  | {
      kind: "card";
      columnId: string;
      beforeCardId: string | null;
      position: number;
      key: string;
    };

interface PointerDragSession {
  item: DraggedItem;
  pointerId: number;
  startX: number;
  startY: number;
  active: boolean;
}

/** Title, details, and tags together never take more lines than this. */
export const KANBAN_CARD_PREVIEW_LINES = 3;

type EditorState =
  | {
      kind: "migrate";
    }
  | {
      kind: "board-title";
      title: string;
    }
  | {
      kind: "add-column";
      title: string;
    }
  | {
      kind: "rename-column";
      columnId: string;
      title: string;
    }
  | {
      kind: "add-card";
      columnId: string;
      title: string;
      body: string;
      focus: "title";
    }
  | {
      kind: "edit-card";
      columnId: string;
      cardId: string;
      title: string;
      body: string;
      focus: "title" | "body";
    }
  | {
      kind: "delete-column";
      columnId: string;
      title: string;
      cardCount: number;
    }
  | {
      kind: "delete-card";
      columnId: string;
      cardId: string;
      title: string;
    }
  | null;

interface KanbanBoardEditorProps {
  title: string;
  path: string;
  source: string;
  /** Identifies the board when remembering its collapsed columns. */
  boardKey: string;
  cardLimit: number;
  readOnly: boolean;
  parse: (
    request: PluginKanbanBoardRequest,
  ) => Promise<PluginKanbanBoardModel>;
  edit: (
    request: PluginKanbanEditRequest,
  ) => Promise<PluginKanbanEditResult>;
  onChange: (source: string) => void;
  onLinkOpen: (href: string, label: string) => void;
  onError: (error: unknown) => void;
}

export function KanbanBoardEditor({
  title,
  path,
  source,
  boardKey,
  cardLimit,
  readOnly,
  parse,
  edit,
  onChange,
  onLinkOpen,
  onError,
}: KanbanBoardEditorProps) {
  const [model, setModel] = useState<PluginKanbanBoardModel | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [editor, setEditor] = useState<EditorState>(null);
  const [grabbedItem, setGrabbedItem] = useState<DraggedItem | null>(null);
  const [pointerDragging, setPointerDragging] = useState<DraggedItem | null>(
    null,
  );
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [collapsedColumns, setCollapsedColumns] = useState(() =>
    getCollapsedKanbanColumns(boardKey),
  );
  const [fullColumns, setFullColumns] = useState<ReadonlySet<string>>(new Set());
  const [initializeTitle, setInitializeTitle] = useState(() =>
    defaultBoardTitle(path),
  );
  const [initialColumnTitle, setInitialColumnTitle] = useState("Backlog");
  const parseRequest = useRef(0);
  const parseRef = useRef(parse);
  const editRef = useRef(edit);
  const onChangeRef = useRef(onChange);
  const onErrorRef = useRef(onError);
  const currentPathRef = useRef(path);
  const currentSourceRef = useRef(source);
  const currentReadOnlyRef = useRef(readOnly);
  const mountedRef = useRef(true);
  const lastAppliedSource = useRef<string | null>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const editorFocus = useRef<HTMLElement | null>(null);
  const boardRef = useRef<HTMLElement | null>(null);
  const pointerDrag = useRef<PointerDragSession | null>(null);
  const pointerDropTarget = useRef<PointerDropTarget | null>(null);
  const focusTargets = useRef(new Map<string, HTMLElement>());
  const focusAfterUpdate = useRef<string | null>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const legacy = model?.sourceFormat === "obsidian-kanban";
  const editingDisabled = readOnly || busy || legacy;
  parseRef.current = parse;
  editRef.current = edit;
  onChangeRef.current = onChange;
  onErrorRef.current = onError;
  currentPathRef.current = path;
  currentSourceRef.current = source;
  currentReadOnlyRef.current = readOnly;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      parseRequest.current += 1;
    };
  }, []);

  useEffect(() => {
    if (lastAppliedSource.current === source) {
      lastAppliedSource.current = null;
      return;
    }
    const current = ++parseRequest.current;
    const timer = window.setTimeout(() => {
      void parseRef.current({ path, source })
        .then((next) => {
          if (parseRequest.current !== current) {
            return;
          }
          setModel(next);
          setParseError(null);
        })
        .catch((error) => {
          if (parseRequest.current !== current) {
            return;
          }
          setModel(null);
          setParseError(error instanceof Error ? error.message : String(error));
        });
    }, 100);
    return () => {
      window.clearTimeout(timer);
      parseRequest.current += 1;
    };
  }, [path, source]);

  const editorSession = editorSessionKey(editor);
  useEffect(() => {
    editorFocus.current?.focus();
  }, [editorSession]);

  useLayoutEffect(() => {
    const key = focusAfterUpdate.current;
    if (!key) {
      return;
    }
    focusAfterUpdate.current = null;
    focusTargets.current.get(key)?.focus();
  }, [focusRequest, model]);

  const rememberTrigger = (element: HTMLElement) => {
    returnFocus.current = element;
  };

  const closeEditor = () => {
    setEditor(null);
    window.setTimeout(() => returnFocus.current?.focus(), 0);
  };

  const registerFocusTarget =
    (key: string) => (element: HTMLElement | null) => {
      if (element) {
        focusTargets.current.set(key, element);
      } else {
        focusTargets.current.delete(key);
      }
    };

  const requestFocus = (key: string) => {
    focusAfterUpdate.current = key;
    setFocusRequest((current) => current + 1);
  };

  const setColumnFull = (columnId: string, full: boolean) =>
    setFullColumns((current) => withMembership(current, columnId, full));

  const setColumnCollapsed = (columnId: string, collapsed: boolean) => {
    const next = withMembership(collapsedColumns, columnId, collapsed);
    setCollapsedColumns(next);
    if (!collapsed) {
      setColumnFull(columnId, true);
    }
    requestFocus(
      collapsed ? `column:${columnId}` : `column-collapse:${columnId}`,
    );
    try {
      saveCollapsedKanbanColumns(boardKey, next);
    } catch (error) {
      onErrorRef.current(error);
    }
  };

  /** Shows a card that the column limit hides, or falls back to its collapsed column. */
  const revealFocusTarget = (next: PluginKanbanBoardModel, key: string) => {
    const column = next.columns.find((candidate) =>
      candidate.cards.some((card) => key === `card:${card.id}`),
    );
    if (!column) {
      return key;
    }
    if (collapsedColumns.has(column.id)) {
      return `column:${column.id}`;
    }
    if (column.cards.findIndex((card) => key === `card:${card.id}`) >= cardLimit) {
      setColumnFull(column.id, true);
    }
    return key;
  };

  const performEdit = async (
    operation: PluginKanbanEdit,
    message: string,
    focusKey?: string | ((next: PluginKanbanBoardModel) => string | null),
  ) => {
    if (readOnly || busy || (legacy && operation.type !== "migrate")) {
      return;
    }
    setBusy(true);
    parseRequest.current += 1;
    const expectedPath = path;
    const expectedSource = source;
    try {
      const result = await editRef.current({
        path: expectedPath,
        source: expectedSource,
        edit: operation,
      });
      if (!mountedRef.current) {
        return;
      }
      if (
        currentPathRef.current !== expectedPath ||
        currentSourceRef.current !== expectedSource
      ) {
        throw new Error(
          "The Kanban board changed before this edit completed. Try again.",
        );
      }
      if (currentReadOnlyRef.current) {
        throw new Error(
          "The Kanban board became read-only before this edit completed. The source is unchanged.",
        );
      }
      if (
        operation.type === "migrate" &&
        (result.model.sourceFormat !== "denote-kanban-v1" ||
          result.model.error !== null ||
          result.model.canInitialize)
      ) {
        throw new Error(
          "The plugin did not return a native Kanban board. The original source is unchanged.",
        );
      }
      lastAppliedSource.current = result.source;
      setModel(result.model);
      setParseError(null);
      setEditor(null);
      setAnnouncement(message);
      const nextFocus =
        typeof focusKey === "function" ? focusKey(result.model) : focusKey;
      if (nextFocus) {
        requestFocus(revealFocusTarget(result.model, nextFocus));
      }
      onChangeRef.current(result.source);
    } catch (error) {
      if (mountedRef.current) {
        onErrorRef.current(error);
        setAnnouncement(
          error instanceof Error ? error.message : "Kanban board edit failed.",
        );
      }
    } finally {
      if (mountedRef.current) {
        setBusy(false);
      }
    }
  };

  const moveColumn = (columnId: string, targetIndex: number) => {
    if (!model) {
      return;
    }
    const without = model.columns.filter((column) => column.id !== columnId);
    const bounded = Math.max(0, Math.min(without.length, targetIndex));
    const beforeColumnId = without[bounded]?.id ?? null;
    void performEdit(
      { type: "move-column", columnId, beforeColumnId },
      `Moved column ${columnTitle(model, columnId)} to position ${bounded + 1}`,
      `column:${columnId}`,
    );
  };

  const moveColumnBefore = (
    columnId: string,
    beforeColumnId: string,
    position: number,
  ) => {
    if (!model) {
      return;
    }
    void performEdit(
      { type: "move-column", columnId, beforeColumnId },
      `Moved column ${columnTitle(model, columnId)} to position ${position}`,
      `column:${columnId}`,
    );
  };

  const moveCard = (
    cardId: string,
    targetColumnId: string,
    targetIndex: number,
  ) => {
    if (!model) {
      return;
    }
    const target = model.columns.find(
      (column) => column.id === targetColumnId,
    );
    if (!target) {
      return;
    }
    const without = target.cards.filter((card) => card.id !== cardId);
    const bounded = Math.max(0, Math.min(without.length, targetIndex));
    const beforeCardId = without[bounded]?.id ?? null;
    void performEdit(
      { type: "move-card", cardId, targetColumnId, beforeCardId },
      `Moved card ${cardTitle(model, cardId)} to ${target.title}, position ${bounded + 1}`,
      `card:${cardId}`,
    );
  };

  const moveCardBefore = (
    cardId: string,
    targetColumnId: string,
    beforeCardId: string,
    position: number,
  ) => {
    if (!model) {
      return;
    }
    const target = model.columns.find(
      (column) => column.id === targetColumnId,
    );
    if (!target) {
      return;
    }
    void performEdit(
      { type: "move-card", cardId, targetColumnId, beforeCardId },
      `Moved card ${cardTitle(model, cardId)} to ${target.title}, position ${position}`,
      `card:${cardId}`,
    );
  };

  const startPointerDrag = (
    event: React.PointerEvent<HTMLButtonElement>,
    item: DraggedItem,
  ) => {
    if (editingDisabled || event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.currentTarget.focus();
    if (typeof event.currentTarget.setPointerCapture === "function") {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    pointerDrag.current = {
      item,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    };
    pointerDropTarget.current = null;
    setGrabbedItem(null);
  };

  const updatePointerDrag = (
    event: React.PointerEvent<HTMLButtonElement>,
  ) => {
    const session = pointerDrag.current;
    if (!session || session.pointerId !== event.pointerId) {
      return;
    }
    const distance = Math.hypot(
      event.clientX - session.startX,
      event.clientY - session.startY,
    );
    if (!session.active && distance < 5) {
      return;
    }
    event.preventDefault();
    if (!session.active) {
      session.active = true;
      setPointerDragging(session.item);
    }
    const target = pointerTarget(
      boardRef.current,
      session.item,
      event.clientX,
      event.clientY,
    );
    pointerDropTarget.current = target;
    setDropTarget(target?.key ?? null);
  };

  const finishPointerDrag = () => {
    pointerDrag.current = null;
    pointerDropTarget.current = null;
    setPointerDragging(null);
    setDropTarget(null);
  };

  const completePointerDrag = (
    event: React.PointerEvent<HTMLButtonElement>,
  ) => {
    const session = pointerDrag.current;
    if (!session || session.pointerId !== event.pointerId) {
      return;
    }
    const target =
      session.active &&
      (pointerTarget(
        boardRef.current,
        session.item,
        event.clientX,
        event.clientY,
      ) ??
        pointerDropTarget.current);
    if (
      typeof event.currentTarget.releasePointerCapture === "function" &&
      event.currentTarget.hasPointerCapture?.(event.pointerId)
    ) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    finishPointerDrag();
    if (!target) {
      return;
    }
    if (target.kind === "column" && session.item.kind === "column") {
      if (target.beforeColumnId) {
        moveColumnBefore(
          session.item.id,
          target.beforeColumnId,
          target.position,
        );
      } else {
        moveColumn(session.item.id, model?.columns.length ?? 0);
      }
    } else if (target.kind === "card" && session.item.kind === "card") {
      if (target.beforeCardId) {
        moveCardBefore(
          session.item.id,
          target.columnId,
          target.beforeCardId,
          target.position,
        );
      } else {
        const column = model?.columns.find(
          (candidate) => candidate.id === target.columnId,
        );
        moveCard(
          session.item.id,
          target.columnId,
          column?.cards.length ?? 0,
        );
      }
    }
  };

  const toggleKeyboardGrab = (item: DraggedItem, label: string) => {
    const grabbed =
      grabbedItem?.kind === item.kind && grabbedItem.id === item.id;
    setGrabbedItem(grabbed ? null : item);
    setAnnouncement(
      grabbed
        ? `Dropped ${label}`
        : `Picked up ${label}. Use arrow keys to move it, then press Space to drop.`,
    );
  };

  const onColumnReorderKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    columnId: string,
    columnTitle: string,
    columnIndex: number,
  ) => {
    if (!model) {
      return;
    }
    const item: DraggedItem = { kind: "column", id: columnId };
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      toggleKeyboardGrab(item, `column ${columnTitle}`);
      return;
    }
    const grabbed =
      grabbedItem?.kind === "column" && grabbedItem.id === columnId;
    if (!grabbed) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setGrabbedItem(null);
      setAnnouncement(`Cancelled moving column ${columnTitle}`);
    } else if (event.key === "ArrowLeft" && columnIndex > 0) {
      event.preventDefault();
      moveColumn(columnId, columnIndex - 1);
    } else if (
      event.key === "ArrowRight" &&
      columnIndex < model.columns.length - 1
    ) {
      event.preventDefault();
      moveColumn(columnId, columnIndex + 1);
    } else if (event.key === "Home" && columnIndex > 0) {
      event.preventDefault();
      moveColumn(columnId, 0);
    } else if (
      event.key === "End" &&
      columnIndex < model.columns.length - 1
    ) {
      event.preventDefault();
      moveColumn(columnId, model.columns.length - 1);
    }
  };

  const onCardReorderKeyDown = (
    event: React.KeyboardEvent<HTMLButtonElement>,
    card: PluginKanbanCard,
    cardIndex: number,
    columnIndex: number,
  ) => {
    if (!model) {
      return;
    }
    const column = model.columns[columnIndex];
    const item: DraggedItem = { kind: "card", id: card.id };
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      toggleKeyboardGrab(item, `card ${cardHeading(card).label}`);
      return;
    }
    const grabbed =
      grabbedItem?.kind === "card" && grabbedItem.id === card.id;
    if (!grabbed) {
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      setGrabbedItem(null);
      setAnnouncement(`Cancelled moving card ${cardHeading(card).label}`);
    } else if (event.key === "ArrowUp" && cardIndex > 0) {
      event.preventDefault();
      moveCard(card.id, column.id, cardIndex - 1);
    } else if (
      event.key === "ArrowDown" &&
      cardIndex < column.cards.length - 1
    ) {
      event.preventDefault();
      moveCard(card.id, column.id, cardIndex + 1);
    } else if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const candidates =
        event.key === "ArrowLeft"
          ? model.columns.slice(0, columnIndex).reverse()
          : model.columns.slice(columnIndex + 1);
      const target = candidates.find(
        (candidate) => !collapsedColumns.has(candidate.id),
      );
      if (target) {
        moveCard(card.id, target.id, target.cards.length);
      }
    } else if (event.key === "Home" && cardIndex > 0) {
      event.preventDefault();
      moveCard(card.id, column.id, 0);
    } else if (
      event.key === "End" &&
      cardIndex < column.cards.length - 1
    ) {
      event.preventDefault();
      moveCard(card.id, column.id, column.cards.length - 1);
    }
  };

  const parseFailure =
    model?.error ?? (parseError ? { message: parseError } : null);
  const boardHeadingId = `kanban-board-${safeDomId(path)}`;

  if (parseFailure) {
    return (
      <section
        className="kanban-board-editor"
        aria-label={title}
        aria-busy={busy}
      >
        <div className="kanban-board-editor__error" role="alert">
          <strong>Board view unavailable.</strong>
          <span>{parseFailure.message}</span>
          {parseFailure.line ? <span>Line {parseFailure.line}</span> : null}
          <span>Switch to Markdown to inspect and repair the exact source.</span>
        </div>
      </section>
    );
  }

  if (model?.canInitialize) {
    return (
      <section
        className="kanban-board-editor kanban-board-editor--empty"
        aria-label={title}
        aria-busy={busy}
      >
        <form
          className="kanban-board-editor__initialize"
          onSubmit={(event) => {
            event.preventDefault();
            void performEdit(
              {
                type: "initialize",
                title: initializeTitle,
                initialColumnTitle,
              },
              `Initialized ${initializeTitle}`,
              "board",
            );
          }}
        >
          <div>
            <span className="dialog-kicker">Portable Markdown</span>
            <h2>Initialize Kanban board</h2>
            <p>
              Denote appends the board after existing Markdown and preserves
              that content.
            </p>
          </div>
          {model.notices.map((notice) => (
            <p key={notice} className="kanban-board-editor__notice" role="note">
              {notice}
            </p>
          ))}
          <label>
            Board title
            <input
              ref={(element) => {
                editorFocus.current = element;
              }}
              value={initializeTitle}
              onChange={(event) => setInitializeTitle(event.currentTarget.value)}
              disabled={readOnly || busy}
              required
            />
          </label>
          <label>
            First column
            <input
              value={initialColumnTitle}
              onChange={(event) =>
                setInitialColumnTitle(event.currentTarget.value)
              }
              disabled={readOnly || busy}
              required
            />
          </label>
          <button
            type="submit"
            className="primary-button"
            disabled={
              readOnly ||
              busy ||
              initializeTitle.trim().length === 0 ||
              initialColumnTitle.trim().length === 0
            }
          >
            Initialize board
          </button>
        </form>
      </section>
    );
  }

  if (!model) {
    return (
      <section className="kanban-board-editor" aria-label={title} aria-busy="true">
        <div className="kanban-board-editor__loading" role="status">
          Loading board locally…
        </div>
      </section>
    );
  }

  return (
    <section
      ref={boardRef}
      className="kanban-board-editor"
      aria-labelledby={boardHeadingId}
      aria-busy={busy}
    >
      <header className="kanban-board-editor__header">
        {editor?.kind === "board-title" ? (
          <form
            className="kanban-inline-form kanban-inline-form--title"
            onSubmit={(event) => {
              event.preventDefault();
              void performEdit(
                { type: "rename-board", title: editor.title },
                `Renamed board to ${editor.title}`,
                "board",
              );
            }}
          >
            <label>
              Board title
              <input
                ref={(element) => {
                  editorFocus.current = element;
                }}
                value={editor.title}
                onChange={(event) =>
                  setEditor({ ...editor, title: event.currentTarget.value })
                }
                disabled={busy}
                required
              />
            </label>
            <InlineFormActions
              disabled={editor.title.trim().length === 0 || busy}
              onCancel={closeEditor}
              confirmLabel="Save title"
            />
          </form>
        ) : (
          <div className="kanban-board-editor__title">
            <div>
              <span className="dialog-kicker">
                {legacy ? "Legacy Kanban board" : "Kanban board"}
              </span>
              <h1 id={boardHeadingId}>
                <button
                  ref={registerFocusTarget("board")}
                  type="button"
                  className="kanban-title-button"
                  title="Edit board title"
                  disabled={editingDisabled}
                  onClick={(event) => {
                    rememberTrigger(event.currentTarget);
                    setEditor({ kind: "board-title", title: model.title });
                  }}
                >
                  {model.title}
                </button>
              </h1>
            </div>
          </div>
        )}
        <div className="kanban-board-editor__toolbar">
          <span>
            {model.columns.length}{" "}
            {model.columns.length === 1 ? "column" : "columns"}
          </span>
          <button
            type="button"
            className="secondary-button"
            disabled={editingDisabled}
            onClick={(event) => {
              rememberTrigger(event.currentTarget);
              setEditor({ kind: "add-column", title: "" });
            }}
          >
            <Plus aria-hidden="true" size={15} />
            Add column
          </button>
          {legacy ? (
            <button
              type="button"
              className={
                editor?.kind === "migrate" ? "secondary-button" : "primary-button"
              }
              disabled={readOnly || busy || editor?.kind === "migrate"}
              aria-expanded={editor?.kind === "migrate"}
              onClick={(event) => {
                rememberTrigger(event.currentTarget);
                setEditor({ kind: "migrate" });
              }}
            >
              Migrate to native
            </button>
          ) : null}
        </div>
        {legacy && editor?.kind === "migrate" ? (
          <form
            className="kanban-inline-form"
            role="group"
            aria-label="Migrate legacy board"
            onKeyDown={(event) => {
              if (event.key === "Escape" && !busy) {
                event.preventDefault();
                closeEditor();
              }
            }}
            onSubmit={(event) => {
              event.preventDefault();
              void performEdit(
                { type: "migrate", title: model.title },
                "Migrated board to native",
                "board",
              );
            }}
          >
            <p>
              Convert this board in place, keeping cards, checked states, links,
              and details. The original source and Obsidian settings stay in a
              recovery block below the native board.
            </p>
            <div className="kanban-inline-form__actions">
              <button
                ref={(element) => {
                  editorFocus.current = element;
                }}
                type="button"
                className="secondary-button"
                disabled={busy}
                onClick={closeEditor}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="primary-button"
                disabled={readOnly || busy}
              >
                {busy ? "Migrating…" : "Migrate to native"}
              </button>
            </div>
          </form>
        ) : null}
        {editor?.kind === "add-column" ? (
          <form
            className="kanban-inline-form"
            onSubmit={(event) => {
              event.preventDefault();
              const previousIds = new Set(
                model.columns.map((column) => column.id),
              );
              void performEdit(
                {
                  type: "add-column",
                  title: editor.title,
                  beforeColumnId: null,
                },
                `Added column ${editor.title}`,
                (next) => {
                  const added = next.columns.find(
                    (column) => !previousIds.has(column.id),
                  );
                  return added ? `column:${added.id}` : "board";
                },
              );
            }}
          >
            <label>
              New column title
              <input
                ref={(element) => {
                  editorFocus.current = element;
                }}
                value={editor.title}
                onChange={(event) =>
                  setEditor({ ...editor, title: event.currentTarget.value })
                }
                disabled={busy}
                required
              />
            </label>
            <InlineFormActions
              disabled={editor.title.trim().length === 0 || busy}
              onCancel={closeEditor}
              confirmLabel="Add column"
            />
          </form>
        ) : null}
        {model.notices.map((notice) => (
          <p key={notice} className="kanban-board-editor__notice" role="note">
            {notice}
          </p>
        ))}
      </header>

      <ol className="kanban-board-editor__columns" aria-label="Board columns">
        {model.columns.map((column, columnIndex) => {
          const full = fullColumns.has(column.id);
          const visibleCards = full ? column.cards : column.cards.slice(0, cardLimit);
          const hiddenCount = column.cards.length - visibleCards.length;
          if (collapsedColumns.has(column.id)) {
            return (
              <Fragment key={column.id}>
                <li
                  className="kanban-column-drop-zone"
                  data-active={dropTarget === `column-slot:${column.id}`}
                  aria-hidden="true"
                />
                <li
                  className="kanban-column kanban-column--collapsed"
                  data-kanban-column-id={column.id}
                  data-kanban-next-card-id={column.cards[0]?.id}
                  data-active={dropTarget === `card-slot:${column.id}:end`}
                >
                  <button
                    ref={registerFocusTarget(`column:${column.id}`)}
                    type="button"
                    className="kanban-column__expand"
                    title={`Expand ${column.title}`}
                    aria-label={`Expand ${column.title}, ${cardCountLabel(column.cards.length)}`}
                    aria-expanded={false}
                    onClick={() => setColumnCollapsed(column.id, false)}
                  >
                    <span>{column.title}</span>
                  </button>
                </li>
              </Fragment>
            );
          }
          return (
          <Fragment key={column.id}>
            <li
              className="kanban-column-drop-zone"
              data-active={dropTarget === `column-slot:${column.id}`}
              aria-hidden="true"
            />
            <li
              className="kanban-column"
              data-full={full}
              data-kanban-column-id={column.id}
              data-kanban-next-card-id={column.cards[visibleCards.length]?.id}
              data-grabbed={
                grabbedItem?.kind === "column" &&
                grabbedItem.id === column.id
              }
              data-dragging={
                pointerDragging?.kind === "column" &&
                pointerDragging.id === column.id
              }
            >
              <section
                aria-labelledby={`kanban-column-${safeDomId(column.id)}`}
              >
              <header className="kanban-column__header">
                <button
                  ref={registerFocusTarget(`column:${column.id}`)}
                  type="button"
                  className="kanban-drag-handle"
                  aria-label={`Reorder column ${column.title}`}
                  aria-pressed={
                    grabbedItem?.kind === "column" &&
                    grabbedItem.id === column.id
                  }
                  title="Drag to reorder. Press Space, then use Left or Right."
                  disabled={editingDisabled}
                  onPointerDown={(event) =>
                    startPointerDrag(event, {
                      kind: "column",
                      id: column.id,
                    })
                  }
                  onPointerMove={updatePointerDrag}
                  onPointerUp={completePointerDrag}
                  onPointerCancel={finishPointerDrag}
                  onKeyDown={(event) =>
                    onColumnReorderKeyDown(
                      event,
                      column.id,
                      column.title,
                      columnIndex,
                    )
                  }
                >
                  <GripVertical aria-hidden="true" size={15} />
                </button>
                {editor?.kind === "rename-column" &&
                editor.columnId === column.id ? (
                  <form
                    className="kanban-inline-form kanban-inline-form--compact"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void performEdit(
                        {
                          type: "rename-column",
                          columnId: column.id,
                          title: editor.title,
                        },
                        `Renamed column to ${editor.title}`,
                        `column:${column.id}`,
                      );
                    }}
                  >
                    <label>
                      Column title
                      <input
                        ref={(element) => {
                          editorFocus.current = element;
                        }}
                        value={editor.title}
                        onChange={(event) =>
                          setEditor({
                            ...editor,
                            title: event.currentTarget.value,
                          })
                        }
                        disabled={busy}
                        required
                      />
                    </label>
                    <InlineFormActions
                      disabled={editor.title.trim().length === 0 || busy}
                      onCancel={closeEditor}
                      confirmLabel="Save"
                    />
                  </form>
                ) : (
                  <>
                    <div className="kanban-column__title">
                      <h2 id={`kanban-column-${safeDomId(column.id)}`}>
                        <button
                          type="button"
                          className="kanban-title-button"
                          title={`Rename ${column.title}`}
                          disabled={editingDisabled}
                          onClick={(event) => {
                            rememberTrigger(event.currentTarget);
                            setEditor({
                              kind: "rename-column",
                              columnId: column.id,
                              title: column.title,
                            });
                          }}
                        >
                          {column.title}
                        </button>
                      </h2>
                      <span>
                        {cardCountLabel(column.cards.length)}
                      </span>
                    </div>
                    <div className="kanban-item-actions">
                      <button
                        ref={registerFocusTarget(`column-collapse:${column.id}`)}
                        type="button"
                        className="icon-button"
                        title={`Collapse ${column.title}`}
                        aria-label={`Collapse ${column.title}`}
                        aria-expanded
                        onClick={() => setColumnCollapsed(column.id, true)}
                      >
                        <ChevronsRightLeft aria-hidden="true" size={14} />
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        title={`Delete ${column.title}`}
                        aria-label={`Delete ${column.title}`}
                        disabled={editingDisabled}
                        onClick={(event) => {
                          rememberTrigger(event.currentTarget);
                          setEditor({
                            kind: "delete-column",
                            columnId: column.id,
                            title: column.title,
                            cardCount: column.cards.length,
                          });
                        }}
                      >
                        <Trash2 aria-hidden="true" size={14} />
                      </button>
                    </div>
                  </>
                )}
              </header>

              {editor?.kind === "delete-column" &&
              editor.columnId === column.id ? (
                <DeleteConfirmation
                  focusRef={(element) => {
                    editorFocus.current = element;
                  }}
                  message={`Delete ${editor.title} and ${cardCountLabel(editor.cardCount)}?`}
                  onCancel={closeEditor}
                  onDelete={() => {
                    const next =
                      model.columns[columnIndex + 1] ??
                      model.columns[columnIndex - 1];
                    void performEdit(
                      {
                        type: "delete-column",
                        columnId: column.id,
                      },
                      `Deleted column ${column.title}`,
                      next ? `column:${next.id}` : "board",
                    );
                  }}
                  disabled={busy}
                />
              ) : null}

              {editor?.kind === "add-card" &&
              editor.columnId === column.id ? (
                <CardForm
                  editor={editor}
                  busy={busy}
                  focusRef={(element) => {
                    editorFocus.current = element;
                  }}
                  onChange={setEditor}
                  onCancel={closeEditor}
                  onSubmit={() => {
                    const previousIds = new Set(
                      model.columns.flatMap((candidate) =>
                        candidate.cards.map((card) => card.id),
                      ),
                    );
                    void performEdit(
                      {
                        type: "add-card",
                        columnId: column.id,
                        title: editor.title,
                        body: editor.body,
                        beforeCardId: column.cards[0]?.id ?? null,
                      },
                      `Added card ${editor.title} to ${column.title}`,
                      (next) => {
                        const added = next.columns
                          .flatMap((candidate) => candidate.cards)
                          .find((card) => !previousIds.has(card.id));
                        return added
                          ? `card:${added.id}`
                          : `column-add:${column.id}`;
                      },
                    );
                  }}
                />
              ) : (
                <button
                  ref={registerFocusTarget(`column-add:${column.id}`)}
                  type="button"
                  className="kanban-column__add-card"
                  aria-label={`Add card to ${column.title}`}
                  disabled={editingDisabled}
                  onClick={(event) => {
                    rememberTrigger(event.currentTarget);
                    setEditor({
                      kind: "add-card",
                      columnId: column.id,
                      title: "",
                      body: "",
                      focus: "title",
                    });
                  }}
                >
                  <Plus aria-hidden="true" size={15} />
                  Add card
                </button>
              )}

              <ol
                className="kanban-column__cards"
                aria-label={`${column.title} cards`}
              >
                {visibleCards.map((card, cardIndex) => (
                  <Fragment key={card.id}>
                    <li
                      className="kanban-drop-zone"
                      data-active={
                        dropTarget ===
                        `card-slot:${column.id}:${card.id}`
                      }
                      aria-hidden="true"
                    />
                    <li
                      className="kanban-card"
                      data-kanban-card-id={card.id}
                      data-grabbed={
                        grabbedItem?.kind === "card" &&
                        grabbedItem.id === card.id
                      }
                      data-dragging={
                        pointerDragging?.kind === "card" &&
                        pointerDragging.id === card.id
                      }
                    >
                    {editor?.kind === "edit-card" &&
                    editor.cardId === card.id ? (
                      <CardForm
                        editor={editor}
                        busy={busy}
                        focusRef={(element) => {
                          editorFocus.current = element;
                        }}
                        onChange={setEditor}
                        onCancel={closeEditor}
                        onSubmit={() =>
                          void performEdit(
                            {
                              type: "edit-card",
                              cardId: card.id,
                              title: editor.title,
                              body: editor.body,
                            },
                            `Updated card ${editor.title}`,
                            `card:${card.id}`,
                          )
                        }
                      />
                    ) : (
                      <CardView
                        card={card}
                        busy={busy}
                        readOnly={readOnly || legacy}
                        registerCompletion={registerFocusTarget(`card-completed:${card.id}`)}
                        handle={
                          <button
                            ref={registerFocusTarget(`card:${card.id}`)}
                            type="button"
                            className="kanban-drag-handle"
                            aria-label={`Reorder card ${cardHeading(card).label}`}
                            aria-pressed={
                              grabbedItem?.kind === "card" &&
                              grabbedItem.id === card.id
                            }
                            title="Drag to move. Press Space, then use arrow keys."
                            disabled={editingDisabled}
                            onPointerDown={(event) =>
                              startPointerDrag(event, {
                                kind: "card",
                                id: card.id,
                              })
                            }
                            onPointerMove={updatePointerDrag}
                            onPointerUp={completePointerDrag}
                            onPointerCancel={finishPointerDrag}
                            onKeyDown={(event) =>
                              onCardReorderKeyDown(
                                event,
                                card,
                                cardIndex,
                                columnIndex,
                              )
                            }
                          >
                            <GripVertical aria-hidden="true" size={14} />
                          </button>
                        }
                        onEdit={(trigger, focus) => {
                          rememberTrigger(trigger);
                          setEditor({
                            kind: "edit-card",
                            columnId: column.id,
                            cardId: card.id,
                            title: card.title,
                            body: card.body,
                            focus,
                          });
                        }}
                        onComplete={(completed) =>
                          void performEdit(
                            {
                              type: "edit-card",
                              cardId: card.id,
                              title: `[${completed ? "x" : " "}] ${cardHeading(card).text}`,
                              body: card.body,
                            },
                            `Marked ${cardHeading(card).label} ${completed ? "complete" : "incomplete"}`,
                            `card-completed:${card.id}`,
                          )
                        }
                        onDelete={(trigger) => {
                          rememberTrigger(trigger);
                          setEditor({
                            kind: "delete-card",
                            columnId: column.id,
                            cardId: card.id,
                            title: cardHeading(card).label,
                          });
                        }}
                        onLinkOpen={onLinkOpen}
                      />
                    )}
                    {editor?.kind === "delete-card" &&
                    editor.cardId === card.id ? (
                      <DeleteConfirmation
                        focusRef={(element) => {
                          editorFocus.current = element;
                        }}
                        message={`Delete ${editor.title}?`}
                        onCancel={closeEditor}
                        onDelete={() => {
                          const next =
                            column.cards[cardIndex + 1] ??
                            column.cards[cardIndex - 1];
                          void performEdit(
                            { type: "delete-card", cardId: card.id },
                            `Deleted card ${cardHeading(card).label}`,
                            next
                              ? `card:${next.id}`
                              : `column-add:${column.id}`,
                          );
                        }}
                        disabled={busy}
                      />
                    ) : null}
                    </li>
                  </Fragment>
                ))}
                <li
                  className="kanban-drop-zone"
                  data-active={
                    dropTarget === `card-slot:${column.id}:end`
                  }
                  aria-hidden="true"
                />
              </ol>
              {column.cards.length > cardLimit ? (
                <button
                  type="button"
                  className="kanban-column__more"
                  aria-expanded={full}
                  aria-label={
                    full
                      ? `Show fewer cards in ${column.title}`
                      : `Show ${hiddenCount} more in ${column.title}`
                  }
                  onClick={() => setColumnFull(column.id, !full)}
                >
                  {full ? "Show less" : `Show ${hiddenCount} more`}
                </button>
              ) : null}
            </section>
            </li>
          </Fragment>
          );
        })}
        <li
          className="kanban-column-drop-zone"
          data-active={dropTarget === "column-slot:end"}
          aria-hidden="true"
        />
      </ol>
      <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {announcement}
      </span>
    </section>
  );
}

function InlineFormActions({
  disabled,
  onCancel,
  confirmLabel,
}: {
  disabled: boolean;
  onCancel: () => void;
  confirmLabel: string;
}) {
  return (
    <div className="kanban-inline-form__actions">
      <button type="button" className="secondary-button" onClick={onCancel}>
        Cancel
      </button>
      <button type="submit" className="primary-button" disabled={disabled}>
        {confirmLabel}
      </button>
    </div>
  );
}

function CardForm({
  editor,
  busy,
  focusRef,
  onChange,
  onCancel,
  onSubmit,
}: {
  editor: Extract<EditorState, { kind: "add-card" | "edit-card" }>;
  busy: boolean;
  focusRef: (element: HTMLInputElement | HTMLTextAreaElement | null) => void;
  onChange: (editor: EditorState) => void;
  onCancel: () => void;
  onSubmit: () => void;
}) {
  return (
    <form
      className="kanban-inline-form kanban-card-form"
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <label>
        Card title
        <input
          ref={editor.focus === "title" ? focusRef : undefined}
          value={editor.title}
          onChange={(event) =>
            onChange({ ...editor, title: event.currentTarget.value })
          }
          onKeyDown={(event) =>
            insertLinkOnShortcut(event, (title) => onChange({ ...editor, title }))
          }
          disabled={busy}
          required
        />
      </label>
      <label>
        Card details (Markdown)
        <textarea
          ref={editor.focus === "body" ? focusRef : undefined}
          value={editor.body}
          onChange={(event) =>
            onChange({ ...editor, body: event.currentTarget.value })
          }
          onKeyDown={(event) =>
            insertLinkOnShortcut(event, (body) => onChange({ ...editor, body }))
          }
          disabled={busy}
          rows={6}
          placeholder="Link notes with [Title](Note.md) and add #tags."
        />
      </label>
      <InlineFormActions
        disabled={editor.title.trim().length === 0 || busy}
        onCancel={onCancel}
        confirmLabel={editor.kind === "add-card" ? "Add card" : "Save card"}
      />
    </form>
  );
}

/** Command-K / Ctrl-K wraps the selection as a Markdown link, as in the note editor. */
function insertLinkOnShortcut(
  event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>,
  onValue: (value: string) => void,
): void {
  if (event.nativeEvent.isComposing || !isLinkShortcut(event, navigator.platform)) {
    return;
  }
  event.preventDefault();
  event.stopPropagation();
  const field = event.currentTarget;
  const edit = insertMarkdownLinkInText(
    field.value,
    field.selectionStart ?? field.value.length,
    field.selectionEnd ?? field.value.length,
  );
  // The DOM already holds the new value, so React keeps the caret when it re-renders.
  field.value = edit.value;
  field.setSelectionRange(edit.cursor, edit.cursor);
  onValue(edit.value);
}

const DeleteConfirmation = ({
  focusRef,
  message,
  onCancel,
  onDelete,
  disabled,
}: {
  focusRef: (element: HTMLButtonElement | null) => void;
  message: string;
  onCancel: () => void;
  onDelete: () => void;
  disabled: boolean;
}) => (
  <div className="kanban-delete-confirmation" role="group" aria-label={message}>
    <p>{message}</p>
    <div>
      <button
        ref={focusRef}
        type="button"
        className="secondary-button"
        onClick={onCancel}
      >
        Cancel
      </button>
      <button
        type="button"
        className="danger-button"
        onClick={onDelete}
        disabled={disabled}
      >
        Delete
      </button>
    </div>
  </div>
);

function CardView({
  card,
  busy,
  readOnly,
  handle,
  registerCompletion,
  onEdit,
  onComplete,
  onDelete,
  onLinkOpen,
}: {
  card: PluginKanbanCard;
  busy: boolean;
  readOnly: boolean;
  handle: React.ReactNode;
  registerCompletion: (element: HTMLElement | null) => void;
  onEdit: (trigger: HTMLButtonElement, focus: "title" | "body") => void;
  onComplete: (completed: boolean) => void;
  onDelete: (trigger: HTMLButtonElement) => void;
  onLinkOpen: (href: string, label: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const { text: titleSource, label: title, checkbox, completed } = cardHeading(card);
  const titleContent = renderLinkedText(card, titleSource, onLinkOpen);
  const titleHasLinks = titleContent.some((part) => typeof part !== "string");
  const titleLimit = (lines: number) => ({
    style: detailsExpanded ? undefined : titleClamp(lines),
    "data-lines": detailsExpanded ? undefined : lines,
  });
  const detailsExpanded = readOnly && expanded;
  const preview = cardPreview(card, titleSource);
  const titleLines =
    KANBAN_CARD_PREVIEW_LINES - (preview ? 1 : 0) - (card.tags.length > 0 ? 1 : 0);
  const label = readOnly
    ? `${detailsExpanded ? "Hide" : "Show"} full details for ${title}`
    : `Open and edit details for ${title}`;
  const editingDisabled = readOnly || busy;

  return (
    <article data-completed={completed}>
      {handle}
      {checkbox ? (
        <input
          ref={registerCompletion}
          type="checkbox"
          className="kanban-card__completion"
          aria-label={`Complete ${title}`}
          checked={completed}
          disabled={editingDisabled}
          onChange={(event) => onComplete(event.currentTarget.checked)}
        />
      ) : null}
      <div className="kanban-card__content">
        {titleHasLinks ? (
          // Links cannot sit inside the edit button, so the button lies under the title text.
          <h3 className="kanban-card__title-shell">
            <button
              type="button"
              className="kanban-card__title-open"
              title={title}
              aria-label={`Edit ${title}`}
              disabled={editingDisabled}
              onClick={(event) => onEdit(event.currentTarget, "title")}
            />
            <span className="kanban-card__title-text" {...titleLimit(titleLines)}>
              {titleContent}
            </span>
            {completed && !checkbox ? <span className="sr-only">Done</span> : null}
          </h3>
        ) : (
          <h3>
            <button
              type="button"
              className="kanban-title-button"
              title={title}
              {...titleLimit(titleLines)}
              disabled={editingDisabled}
              onClick={(event) => onEdit(event.currentTarget, "title")}
            >
              <span>{title}</span>
            </button>
            {completed && !checkbox ? <span className="sr-only">Done</span> : null}
          </h3>
        )}
        {preview ? (
          <div className="kanban-card__body-shell">
            <button
              type="button"
              className="kanban-card__body-open"
              title={label}
              aria-label={label}
              aria-expanded={readOnly ? detailsExpanded : undefined}
              disabled={busy}
              onClick={(event) => {
                if (readOnly) {
                  setExpanded((current) => !current);
                } else {
                  onEdit(event.currentTarget, "body");
                }
              }}
            />
            <div className="kanban-card__body" data-expanded={detailsExpanded}>
              {renderLinkedText(card, detailsExpanded ? card.body : preview, onLinkOpen)}
            </div>
          </div>
        ) : null}
        {card.tags.length > 0 ? (
          <ul className="kanban-card__tags" aria-label={`Tags for ${title}`}>
            {card.tags.map((tag) => (
              <li key={tag}>#{tag}</li>
            ))}
          </ul>
        ) : null}
      </div>
      <button
        type="button"
        className="icon-button kanban-card__delete"
        title={`Delete ${title}`}
        aria-label={`Delete ${title}`}
        disabled={editingDisabled}
        onClick={(event) => onDelete(event.currentTarget)}
      >
        <Trash2 aria-hidden="true" size={13} />
      </button>
    </article>
  );
}

/** The title button and its text share one line limit. */
function titleClamp(lines: number): React.CSSProperties {
  return { "--kanban-title-lines": lines } as React.CSSProperties;
}

/** A checkbox shows only for a title written as `[ ] Title` or `[x] Title`. */
function cardHeading(card: PluginKanbanCard): {
  text: string;
  label: string;
  checkbox: boolean;
  completed: boolean;
} {
  const match = /^\[([ xX])\]\s+(\S.*)$/u.exec(card.title);
  const heading = match
    ? { text: match[2], checkbox: true, completed: match[1] !== " " }
    : { text: card.title, checkbox: false, completed: card.completed === true };
  return { ...heading, label: plainLinkedText(card, heading.text) };
}

/** Title text with each recognized `[label](href)` reduced to its label. */
function plainLinkedText(card: PluginKanbanCard, text: string): string {
  return linkedTextParts(card, text)
    .map((part) => (typeof part === "string" ? part : part.label || part.href))
    .join("");
}

/** Card details without the tags shown below them or a repeated title. */
function cardPreview(card: PluginKanbanCard, title: string): string {
  const [firstLine, ...rest] = card.body.trim().split(/\r\n?|\n/);
  const repeated = [title, card.title].includes(
    firstLine.replace(/^#{1,6}\s+/, "").trim(),
  );
  const tags = new Set(card.tags.map((tag) => tag.toLowerCase()));
  return (repeated ? rest.join("\n") : card.body)
    .replace(/(^|\s)#([^\s#]+)(?=\s|$)/gu, (match, space: string, tag: string) =>
      tags.has(tag.toLowerCase()) ? space : match,
    )
    .trim();
}

function cardCountLabel(count: number): string {
  return `${count} ${count === 1 ? "card" : "cards"}`;
}

function withMembership(
  current: ReadonlySet<string>,
  id: string,
  member: boolean,
): ReadonlySet<string> {
  const next = new Set(current);
  if (member) {
    next.add(id);
  } else {
    next.delete(id);
  }
  return next;
}

type LinkedTextPart = string | { start: number; label: string; href: string };

/** Splits text at the Markdown links the plugin reported for this card. */
function linkedTextParts(card: PluginKanbanCard, text: string): LinkedTextPart[] {
  const links = new Set(
    card.links.map((link) => `${link.label}\u0000${link.href}`),
  );
  const pattern =
    /(?<!!)\[([^\]\r\n]{1,160})\]\(([^)\r\n]{1,1024})\)/g;
  const parts: LinkedTextPart[] = [];
  let offset = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > offset) {
      parts.push(text.slice(offset, start));
    }
    const label = match[1].trim();
    const href = match[2].trim();
    parts.push(
      links.has(`${label}\u0000${href}`) ? { start, label, href } : match[0],
    );
    offset = start + match[0].length;
  }
  if (offset < text.length) {
    parts.push(text.slice(offset));
  }
  return parts;
}

function renderLinkedText(
  card: PluginKanbanCard,
  text: string,
  onLinkOpen: (href: string, label: string) => void,
): React.ReactNode[] {
  return linkedTextParts(card, text).map((part) =>
    typeof part === "string" ? (
      part
    ) : (
      // A button is laid out as one box and would leave the line it cannot fit on.
      <span
        key={`${part.start}:${part.label}:${part.href}`}
        role="link"
        tabIndex={0}
        className="kanban-card__inline-link"
        onClick={() => onLinkOpen(part.href, part.label)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            onLinkOpen(part.href, part.label);
          }
        }}
      >
        {part.label || part.href}
      </span>
    ),
  );
}

function columnTitle(model: PluginKanbanBoardModel, columnId: string): string {
  return (
    model.columns.find((column) => column.id === columnId)?.title ?? "column"
  );
}

function cardTitle(model: PluginKanbanBoardModel, cardId: string): string {
  for (const column of model.columns) {
    const card = column.cards.find((candidate) => candidate.id === cardId);
    if (card) {
      return cardHeading(card).label;
    }
  }
  return "card";
}

function editorSessionKey(editor: EditorState): string {
  if (!editor) {
    return "";
  }
  switch (editor.kind) {
    case "migrate":
    case "board-title":
    case "add-column":
      return editor.kind;
    case "rename-column":
    case "delete-column":
      return `${editor.kind}:${editor.columnId}`;
    case "add-card":
      return `${editor.kind}:${editor.columnId}:${editor.focus}`;
    case "edit-card":
      return `${editor.kind}:${editor.cardId}:${editor.focus}`;
    case "delete-card":
      return `${editor.kind}:${editor.cardId}`;
  }
}

function defaultBoardTitle(path: string): string {
  const parts = path.split("/");
  const name = parts[parts.length - 1] ?? "Board";
  return (
    name
      .replace(/\.kanban\.(?:md|markdown)$/i, "")
      .replace(/[-_]+/g, " ")
      .trim() || "Board"
  );
}

function safeDomId(value: string): string {
  return value.replace(/[^a-z0-9_-]/gi, "-");
}

function pointerTarget(
  root: HTMLElement | null,
  item: DraggedItem,
  clientX: number,
  clientY: number,
): PointerDropTarget | null {
  if (!root) {
    return null;
  }
  const board = root.querySelector<HTMLElement>(
    ".kanban-board-editor__columns",
  );
  if (!board) {
    return null;
  }
  const boardRect = board.getBoundingClientRect();
  if (
    clientX < boardRect.left ||
    clientX > boardRect.right ||
    clientY < boardRect.top ||
    clientY > boardRect.bottom
  ) {
    return null;
  }
  const columns = Array.from(
    root.querySelectorAll<HTMLElement>("[data-kanban-column-id]"),
  );
  if (item.kind === "column") {
    const remaining = columns.filter(
      (column) => column.dataset.kanbanColumnId !== item.id,
    );
    const beforeIndex = remaining.findIndex((column) => {
      const rect = column.getBoundingClientRect();
      return clientX < rect.left + rect.width / 2;
    });
    const before =
      beforeIndex >= 0
        ? remaining[beforeIndex]?.dataset.kanbanColumnId ?? null
        : null;
    return {
      kind: "column",
      beforeColumnId: before,
      position: beforeIndex >= 0 ? beforeIndex + 1 : remaining.length + 1,
      key: before ? `column-slot:${before}` : "column-slot:end",
    };
  }

  const targetColumn =
    columns.find((column) => {
      const rect = column.getBoundingClientRect();
      return clientX >= rect.left && clientX <= rect.right;
    }) ??
    columns.reduce<HTMLElement | null>((nearest, column) => {
      if (!nearest) {
        return column;
      }
      const columnRect = column.getBoundingClientRect();
      const nearestRect = nearest.getBoundingClientRect();
      return Math.abs(clientX - (columnRect.left + columnRect.width / 2)) <
        Math.abs(clientX - (nearestRect.left + nearestRect.width / 2))
        ? column
        : nearest;
    }, null);
  const columnId = targetColumn?.dataset.kanbanColumnId;
  if (!targetColumn || !columnId) {
    return null;
  }
  const cards = Array.from(
    targetColumn.querySelectorAll<HTMLElement>("[data-kanban-card-id]"),
  ).filter((card) => card.dataset.kanbanCardId !== item.id);
  const beforeIndex = cards.findIndex((card) => {
    const rect = card.getBoundingClientRect();
    return clientY < rect.top + rect.height / 2;
  });
  const before =
    beforeIndex >= 0
      ? cards[beforeIndex]?.dataset.kanbanCardId ?? null
      : null;
  return {
    kind: "card",
    columnId,
    beforeCardId: before ?? targetColumn.dataset.kanbanNextCardId ?? null,
    position: beforeIndex >= 0 ? beforeIndex + 1 : cards.length + 1,
    key: before
      ? `card-slot:${columnId}:${before}`
      : `card-slot:${columnId}:end`,
  };
}
