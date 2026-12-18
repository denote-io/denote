import {
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  FileImage,
  FilePlus2,
  FileText,
  FileUp,
  Folder,
  FolderCheck,
  FolderInput,
  FolderPlus,
  FolderOpen,
  FolderX,
  Pencil,
  Pin,
  Search,
  Trash2,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MutableRefObject,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefCallback,
} from "react";
import { createPortal } from "react-dom";
import type { FileNode, ProjectRoot, ProjectWorkspace } from "../types";
import {
  projectRootAtPath,
  projectWorkspaceAtPath,
  visibleWorkspaceRows,
} from "../lib/workspaceTree";
import { canMoveNodes, parentPath, selectionRange } from "../lib/treeSelection";
import {
  FileActionMenuItems,
  type FileActionHandlers,
} from "./FileActionsMenu";
import {
  SelectionMenuItems,
  type SelectionActionHandlers,
} from "./SelectionActions";

const CONTEXT_MENU_WIDTH = 184;
const CONTEXT_MENU_COMPACT_HEIGHT = 232;
const CONTEXT_MENU_ENTRY_HEIGHT = 642;
const FILE_TREE_ROW_HEIGHT = 29;
const FILE_TREE_TOP_PADDING = 6;
const FILE_TREE_OVERSCAN = 6;
const FILE_TREE_FULL_RENDER_THRESHOLD = 32;
const FILE_TREE_FALLBACK_VIEWPORT_HEIGHT = FILE_TREE_ROW_HEIGHT * 12;

interface CreateDraft {
  parentPath: string;
  directory: boolean;
  value: string;
}

interface FileTreeProps {
  nodes: FileNode[];
  selectedPath: string | null;
  /** Rows picked for a group action, separate from the open file's row. */
  selection?: ReadonlySet<string>;
  /** The picked entries, without those inside a picked folder. */
  selectedNodes?: FileNode[];
  onSelectionChange?: (paths: ReadonlySet<string>) => void;
  onMoveSelection?: (targetParentPath: string) => void;
  selectionActions?: SelectionActionHandlers;
  expandedPaths: Set<string>;
  onSelect: (node: FileNode) => void;
  onToggleFolder: (path: string) => void;
  /** Creates a file or folder named by the inline draft row in the tree. */
  onCreate: (parentPath: string, directory: boolean, name: string) => void;
  onRename: (node: FileNode) => void;
  onDelete: (node: FileNode) => void;
  onMove: (node: FileNode, targetParentPath: string) => void;
  onRequestMove: (node: FileNode) => void;
  onFindInFolder?: (path: string) => void;
  /** Pastes the files or image on the system clipboard into a folder. */
  onPasteFiles?: (parentPath: string) => void;
  /** Adds a file chosen in the system file picker to a folder. */
  onAddFile?: (parentPath: string) => void;
  /** Copies files dropped from the operating system into a folder. */
  onDropFiles?: (parentPath: string) => void;
  /** Subscribes to operating-system file drags over the window. */
  subscribeExternalDrops?: (
    listener: (event: ExternalFileDropEvent) => void,
  ) => () => void;
  fileActions?: FileActionHandlers;
  projectRoots?: ProjectRoot[];
  projectWorkspaces?: ProjectWorkspace[];
  onMarkProject?: (path: string) => void;
  onUnmarkProject?: (projectRoot: ProjectRoot) => void;
  onMarkWorkspace?: (path: string) => void;
  onUnmarkWorkspace?: (projectWorkspace: ProjectWorkspace) => void;
  showDotfiles?: boolean;
  projectPaths?: readonly string[];
  ignoredPaths?: ReadonlySet<string>;
}

const EMPTY_PATHS: ReadonlySet<string> = new Set<string>();
const NO_NODES: FileNode[] = [];

/** An operating-system file drag at a viewport position in CSS pixels. */
export type ExternalFileDropEvent =
  | { type: "over"; clientX: number; clientY: number }
  | { type: "drop"; clientX: number; clientY: number }
  | { type: "leave" };

function isPasteShortcut(event: KeyboardEvent<HTMLElement>): boolean {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.altKey &&
    !event.shiftKey &&
    event.key.toLowerCase() === "v"
  );
}

interface FileTreeDropTarget {
  parentPath: string;
  rowPath: string | null;
}

type FileTreePointerPosition = Pick<PointerEvent, "clientX" | "clientY">;

export function FileTree({
  nodes,
  selectedPath,
  selection = EMPTY_PATHS,
  selectedNodes = NO_NODES,
  onSelectionChange,
  onMoveSelection,
  selectionActions,
  expandedPaths,
  onSelect,
  onToggleFolder,
  onCreate,
  onRename,
  onDelete,
  onMove,
  onRequestMove,
  onFindInFolder,
  onPasteFiles,
  onAddFile,
  onDropFiles,
  subscribeExternalDrops,
  fileActions,
  projectRoots = [],
  projectWorkspaces = [],
  onMarkProject,
  onUnmarkProject,
  onMarkWorkspace,
  onUnmarkWorkspace,
  showDotfiles = true,
  projectPaths,
  ignoredPaths = EMPTY_PATHS,
}: FileTreeProps) {
  const navRef = useRef<HTMLElement>(null);
  const scrollFrame = useRef<number | null>(null);
  const pendingScrollTop = useRef(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    parentPath: string;
    node: FileNode | null;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const contextOpener = useRef<HTMLElement | null>(null);
  const pointerDrag = useRef<{
    node: FileNode;
    nodes: FileNode[];
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    dragging: boolean;
  } | null>(null);
  const suppressClickPath = useRef<string | null>(null);
  const selectionAnchor = useRef<string | null>(null);
  const rowElements = useRef(new Map<string, HTMLButtonElement>());
  const [focusedRowPath, setFocusedRowPath] = useState<string | null>(null);
  const [pendingFocusPath, setPendingFocusPath] = useState<string | null>(null);
  const [createDraft, setCreateDraft] = useState<CreateDraft | null>(null);
  const [draggedPath, setDraggedPath] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<FileTreeDropTarget | null>(null);
  const rows = useMemo(
    () => visibleWorkspaceRows(nodes, expandedPaths, showDotfiles, projectPaths),
    [expandedPaths, nodes, projectPaths, showDotfiles],
  );
  const rowIndexByPath = useMemo(
    () => new Map(rows.map(({ node }, index) => [node.path, index])),
    [rows],
  );
  const virtualized = rows.length > FILE_TREE_FULL_RENDER_THRESHOLD;
  const effectiveViewportHeight =
    viewportHeight > 0 ? viewportHeight : FILE_TREE_FALLBACK_VIEWPORT_HEIGHT;
  const maximumScrollTop = Math.max(
    0,
    FILE_TREE_TOP_PADDING +
      rows.length * FILE_TREE_ROW_HEIGHT -
      effectiveViewportHeight,
  );
  const effectiveScrollTop = Math.min(scrollTop, maximumScrollTop);
  const firstVisibleIndex = virtualized
    ? Math.floor(
        Math.max(0, effectiveScrollTop - FILE_TREE_TOP_PADDING) /
          FILE_TREE_ROW_HEIGHT,
      )
    : 0;
  const startIndex = virtualized
    ? Math.max(0, firstVisibleIndex - FILE_TREE_OVERSCAN)
    : 0;
  const endIndex = virtualized
    ? Math.min(
        rows.length,
        Math.ceil(
          Math.max(
            0,
            effectiveScrollTop -
              FILE_TREE_TOP_PADDING +
              effectiveViewportHeight,
          ) / FILE_TREE_ROW_HEIGHT,
        ) + FILE_TREE_OVERSCAN,
      )
    : rows.length;
  const renderedRowIndices = useMemo(() => {
    if (!virtualized) {
      return rows.map((_, index) => index);
    }
    const indices = new Set<number>();
    for (let index = startIndex; index < endIndex; index += 1) {
      indices.add(index);
    }
    const retainedPaths = new Set(
      [
        focusedRowPath,
        pendingFocusPath,
        draggedPath,
        dropTarget?.rowPath ?? null,
        contextMenu?.node?.path ?? null,
      ].filter((path): path is string => path !== null),
    );
    for (const path of retainedPaths) {
      const index = rowIndexByPath.get(path);
      if (index !== undefined) {
        indices.add(index);
      }
    }
    return [...indices].sort((left, right) => left - right);
  }, [
    contextMenu?.node?.path,
    draggedPath,
    dropTarget?.rowPath,
    endIndex,
    focusedRowPath,
    pendingFocusPath,
    rowIndexByPath,
    rows,
    startIndex,
    virtualized,
  ]);
  const contextProjectPath =
    contextMenu?.node?.kind === "folder"
      ? contextMenu.node.path
      : contextMenu?.node === null
        ? ""
        : null;
  const contextProjectRoot =
    contextProjectPath === null
      ? null
      : projectRootAtPath(projectRoots, contextProjectPath);
  const contextExplicitProjectRoot =
    contextProjectRoot?.explicit === true ? contextProjectRoot : null;
  const contextProjectWorkspace =
    contextProjectPath === null
      ? null
      : projectWorkspaceAtPath(projectWorkspaces, contextProjectPath);
  const contextMenuNode = contextMenu?.node ?? null;

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) {
      return;
    }
    const measure = (height = nav.clientHeight) => {
      if (height > 0) {
        setViewportHeight(height);
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(() => measure());
    observer.observe(nav);
    return () => observer.disconnect();
  }, []);

  useEffect(
    () => () => {
      if (scrollFrame.current !== null) {
        cancelAnimationFrame(scrollFrame.current);
      }
    },
    [],
  );

  useEffect(() => {
    const nav = navRef.current;
    if (!nav || !virtualized || selectedPath === null) {
      return;
    }
    const selectedIndex = rowIndexByPath.get(selectedPath);
    if (selectedIndex === undefined) {
      return;
    }
    const rowTop = FILE_TREE_TOP_PADDING + selectedIndex * FILE_TREE_ROW_HEIGHT;
    const rowBottom = rowTop + FILE_TREE_ROW_HEIGHT;
    let nextScrollTop = nav.scrollTop;
    if (rowTop < nav.scrollTop) {
      nextScrollTop = rowTop;
    } else if (rowBottom > nav.scrollTop + effectiveViewportHeight) {
      nextScrollTop = rowBottom - effectiveViewportHeight;
    }
    if (nextScrollTop !== nav.scrollTop) {
      nav.scrollTop = nextScrollTop;
      pendingScrollTop.current = nextScrollTop;
      setScrollTop(nextScrollTop);
    }
  }, [
    effectiveViewportHeight,
    rowIndexByPath,
    selectedPath,
    virtualized,
  ]);

  useLayoutEffect(() => {
    if (pendingFocusPath === null) {
      return;
    }
    if (!rowIndexByPath.has(pendingFocusPath)) {
      setPendingFocusPath(null);
      return;
    }
    const row = rowElements.current.get(pendingFocusPath);
    if (!row) {
      return;
    }
    row.focus({ preventScroll: true });
    setPendingFocusPath(null);
  }, [pendingFocusPath, renderedRowIndices, rowIndexByPath]);

  const clearSelection = () => {
    if (selection.size > 0) {
      onSelectionChange?.(EMPTY_PATHS);
    }
  };

  const currentAnchor = () =>
    [selectionAnchor.current, selectedPath].find(
      (path): path is string => path !== null && rowIndexByPath.has(path),
    ) ?? null;

  const selectRange = (targetPath: string, keepExisting: boolean) => {
    const anchor = currentAnchor() ?? targetPath;
    selectionAnchor.current = anchor;
    const range = selectionRange(
      rows.map(({ node }) => node.path),
      anchor,
      targetPath,
    );
    onSelectionChange?.(new Set(keepExisting ? [...selection, ...range] : range));
  };

  const toggleSelected = (path: string) => {
    const next = new Set(selection);
    // The open file's highlighted row is the start of a new selection.
    if (
      next.size === 0 &&
      selectedPath !== null &&
      selectedPath !== path &&
      rowIndexByPath.has(selectedPath)
    ) {
      next.add(selectedPath);
    }
    if (!next.delete(path)) {
      next.add(path);
    }
    selectionAnchor.current = path;
    onSelectionChange?.(next);
  };

  const handleRowClick = (event: MouseEvent, node: FileNode) => {
    const toggle = event.metaKey || event.ctrlKey;
    if (onSelectionChange && event.shiftKey) {
      selectRange(node.path, toggle);
      return;
    }
    if (onSelectionChange && toggle) {
      toggleSelected(node.path);
      return;
    }
    clearSelection();
    selectionAnchor.current = node.path;
    onSelect(node);
    if (node.kind === "folder") {
      onToggleFolder(node.path);
    }
  };

  const closeContextMenu = (restoreFocus: boolean) => {
    setContextMenu(null);
    const opener = contextOpener.current;
    contextOpener.current = null;
    if (restoreFocus) {
      opener?.focus();
    }
  };

  useEffect(() => {
    if (!contextMenu) {
      return;
    }
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')?.focus();
    const close = () => closeContextMenu(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("blur", close);
    };
  }, [contextMenu]);

  const openContextMenu = (
    event: MouseEvent,
    node: FileNode | null,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    if (!node || !selection.has(node.path)) {
      clearSelection();
    }
    contextOpener.current = event.currentTarget as HTMLElement;
    const menuHeight = node
      ? CONTEXT_MENU_ENTRY_HEIGHT
      : CONTEXT_MENU_COMPACT_HEIGHT;
    setContextMenu({
      x: Math.max(
        4,
        Math.min(event.clientX, window.innerWidth - CONTEXT_MENU_WIDTH),
      ),
      y: Math.max(4, Math.min(event.clientY, window.innerHeight - menuHeight)),
      parentPath: creationParent(node),
      node,
    });
  };

  const openKeyboardContextMenu = (
    event: KeyboardEvent<HTMLElement>,
    node: FileNode | null,
  ) => {
    if (
      !(
        (event.shiftKey && event.key === "F10") ||
        event.key === "ContextMenu"
      )
    ) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (!node || !selection.has(node.path)) {
      clearSelection();
    }
    const opener = event.currentTarget;
    const bounds = opener.getBoundingClientRect();
    const menuHeight = node
      ? CONTEXT_MENU_ENTRY_HEIGHT
      : CONTEXT_MENU_COMPACT_HEIGHT;
    contextOpener.current = opener;
    setContextMenu({
      x: Math.max(
        4,
        Math.min(bounds.left + 18, window.innerWidth - CONTEXT_MENU_WIDTH),
      ),
      y: Math.max(
        4,
        Math.min(bounds.top + 18, window.innerHeight - menuHeight),
      ),
      parentPath: creationParent(node),
      node,
    });
  };

  const pasteFilesFromShortcut = (
    event: KeyboardEvent<HTMLElement>,
    parentPath: string,
  ): boolean => {
    if (!onPasteFiles || !isPasteShortcut(event)) {
      return false;
    }
    event.preventDefault();
    event.stopPropagation();
    onPasteFiles(parentPath);
    return true;
  };

  const focusRowAtIndex = (rowIndex: number) => {
    const row = rows[rowIndex];
    const nav = navRef.current;
    if (!row || !nav) {
      return;
    }
    const rowTop = FILE_TREE_TOP_PADDING + rowIndex * FILE_TREE_ROW_HEIGHT;
    const rowBottom = rowTop + FILE_TREE_ROW_HEIGHT;
    let nextScrollTop = nav.scrollTop;
    if (virtualized) {
      if (rowTop < nav.scrollTop) {
        nextScrollTop = rowTop;
      } else if (rowBottom > nav.scrollTop + effectiveViewportHeight) {
        nextScrollTop = rowBottom - effectiveViewportHeight;
      }
      nextScrollTop = Math.max(0, Math.min(nextScrollTop, maximumScrollTop));
      if (nextScrollTop !== nav.scrollTop) {
        nav.scrollTop = nextScrollTop;
        pendingScrollTop.current = nextScrollTop;
        setScrollTop(nextScrollTop);
      }
    }
    setPendingFocusPath(row.node.path);
  };

  const handleSelectionKey = (
    event: KeyboardEvent<HTMLElement>,
    path: string,
    rowIndex: number,
  ): boolean => {
    if (!onSelectionChange || event.altKey) {
      return false;
    }
    const modified = event.metaKey || event.ctrlKey;
    if (event.key === "Escape" && selection.size > 0) {
      clearSelection();
    } else if (modified && !event.shiftKey && event.key.toLowerCase() === "a") {
      selectionAnchor.current = path;
      onSelectionChange(new Set(rows.map(({ node }) => node.path)));
    } else if (!modified && event.shiftKey && event.key === " ") {
      toggleSelected(path);
    } else if (
      !modified &&
      event.shiftKey &&
      (event.key === "ArrowDown" || event.key === "ArrowUp")
    ) {
      const target = rows[rowIndex + (event.key === "ArrowDown" ? 1 : -1)];
      if (target) {
        if (selection.size === 0) {
          selectionAnchor.current = path;
        }
        selectRange(target.node.path, false);
        focusRowAtIndex(rowIndexByPath.get(target.node.path) ?? rowIndex);
      }
    } else {
      return false;
    }
    event.preventDefault();
    event.stopPropagation();
    return true;
  };

  const handleRowKeyDown = (
    event: KeyboardEvent<HTMLElement>,
    node: FileNode,
    rowIndex: number,
  ) => {
    openKeyboardContextMenu(event, node);
    if (event.defaultPrevented) {
      return;
    }
    if (
      pasteFilesFromShortcut(event, creationParent(node)) ||
      handleSelectionKey(event, node.path, rowIndex)
    ) {
      return;
    }
    const targetIndex =
      event.key === "ArrowDown"
        ? rowIndex + 1
        : event.key === "ArrowUp"
          ? rowIndex - 1
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? rows.length - 1
              : event.key === "Tab" &&
                  !event.altKey &&
                  !event.ctrlKey &&
                  !event.metaKey
                ? rowIndex + (event.shiftKey ? -1 : 1)
                : -1;
    if (targetIndex < 0 || targetIndex >= rows.length) {
      return;
    }
    const targetPath = rows[targetIndex].node.path;
    const mustMountTabTarget =
      event.key === "Tab" && !rowElements.current.has(targetPath);
    if (event.key !== "Tab" || mustMountTabTarget) {
      event.preventDefault();
      focusRowAtIndex(targetIndex);
    }
  };

  const clearPointerDrag = () => {
    pointerDrag.current = null;
    setDraggedPath(null);
    setDropTarget(null);
  };

  const dropTargetAtPointer = useCallback(
    (point: FileTreePointerPosition): FileTreeDropTarget | null => {
      const nav = navRef.current;
      const element = document.elementFromPoint?.(point.clientX, point.clientY);
      if (!nav || !element || !nav.contains(element)) {
        return null;
      }
      const bounds = nav.getBoundingClientRect();
      const x = point.clientX - bounds.left - nav.clientLeft;
      const y = point.clientY - bounds.top - nav.clientTop;
      if (
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        x < 0 ||
        x >= nav.clientWidth ||
        y < 0 ||
        y >= nav.clientHeight
      ) {
        return null;
      }
      const rowElement = element.closest<HTMLElement>("[data-tree-row-path]");
      if (rowElement) {
        const rowIndex = rowIndexByPath.get(rowElement.dataset.treeRowPath ?? "");
        const row = rowIndex === undefined ? undefined : rows[rowIndex];
        return row
          ? { parentPath: creationParent(row.node), rowPath: row.node.path }
          : null;
      }
      // Pointer-transparent virtual spacers still belong to their logical rows.
      const rowIndex = Math.floor(
        (y + nav.scrollTop - FILE_TREE_TOP_PADDING) / FILE_TREE_ROW_HEIGHT,
      );
      const row = rows[rowIndex];
      return {
        parentPath: creationParent(row?.node ?? null),
        rowPath: row?.node.path ?? null,
      };
    },
    [rowIndexByPath, rows],
  );

  const updateDropTarget = useCallback(
    (dragged: FileNode[], point: FileTreePointerPosition) => {
      const target = dropTargetAtPointer(point);
      const nextTarget = target && canMoveNodes(dragged, target.parentPath)
        ? target
        : null;
      setDropTarget((current) =>
        current?.parentPath === nextTarget?.parentPath &&
        current?.rowPath === nextTarget?.rowPath
          ? current
          : nextTarget,
      );
    },
    [dropTargetAtPointer],
  );

  useLayoutEffect(() => {
    const drag = pointerDrag.current;
    if (drag?.dragging) {
      updateDropTarget(drag.nodes, { clientX: drag.lastX, clientY: drag.lastY });
    }
  }, [scrollTop, viewportHeight, updateDropTarget]);

  const handleExternalDrop = useRef<(event: ExternalFileDropEvent) => void>(
    () => {},
  );
  handleExternalDrop.current = (event) => {
    if (event.type === "leave" || !onDropFiles) {
      setDropTarget(null);
      return;
    }
    const target = dropTargetAtPointer(event);
    if (event.type === "drop") {
      setDropTarget(null);
      if (target) {
        onDropFiles(target.parentPath);
      }
      return;
    }
    setDropTarget((current) =>
      current?.parentPath === target?.parentPath &&
      current?.rowPath === target?.rowPath
        ? current
        : target,
    );
  };

  useEffect(
    () => subscribeExternalDrops?.((event) => handleExternalDrop.current(event)),
    [subscribeExternalDrops],
  );

  /** The whole selection when the entry is part of one, otherwise null. */
  const groupFor = (node: FileNode | null): FileNode[] | null =>
    node && selection.size > 1 && selection.has(node.path) ? selectedNodes : null;

  const startPointerDrag = (
    event: PointerEvent<HTMLButtonElement>,
    node: FileNode,
  ) => {
    if (event.button !== 0 || event.pointerType === "touch") {
      return;
    }
    pointerDrag.current = {
      node,
      nodes: groupFor(node) ?? [node],
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      dragging: false,
    };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const updatePointerDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = pointerDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
    if (
      !drag.dragging &&
      Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6
    ) {
      return;
    }
    event.preventDefault();
    drag.dragging = true;
    setDraggedPath(drag.node.path);
    updateDropTarget(drag.nodes, event);
  };

  const finishPointerDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = pointerDrag.current;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    const target = dropTargetAtPointer(event);
    if (drag.dragging) {
      suppressClickPath.current = drag.node.path;
      window.setTimeout(() => {
        if (suppressClickPath.current === drag.node.path) {
          suppressClickPath.current = null;
        }
      }, 0);
      if (target !== null && canMoveNodes(drag.nodes, target.parentPath)) {
        event.preventDefault();
        if (groupFor(drag.node) && onMoveSelection) {
          onMoveSelection(target.parentPath);
        } else {
          onMove(drag.node, target.parentPath);
        }
      }
    }
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    clearPointerDrag();
  };

  const contextGroup = groupFor(contextMenuNode);
  const renderedTreeRows: ReactNode[] = [];
  if (createDraft?.parentPath === "") {
    renderedTreeRows.push(createDraftRow(0));
  }
  let previousRowIndex = -1;
  for (const rowIndex of renderedRowIndices) {
    const gapSize = rowIndex - previousRowIndex - 1;
    if (virtualized && gapSize > 0) {
      renderedTreeRows.push(
        <div
          key={`spacer-${previousRowIndex + 1}`}
          aria-hidden="true"
          className="file-tree__spacer"
          style={{ height: gapSize * FILE_TREE_ROW_HEIGHT }}
        />,
      );
    }
    const { node, depth } = rows[rowIndex];
    renderedTreeRows.push(
      <FileTreeRow
        key={node.path}
        node={node}
        depth={depth}
        selected={
          selection.size > 0
            ? selection.has(node.path)
            : selectedPath === node.path
        }
        current={selectedPath === node.path}
        inSelection={selection.has(node.path)}
        expanded={node.kind === "folder" && expandedPaths.has(node.path)}
        onClick={handleRowClick}
        onContextMenu={openContextMenu}
        onKeyDown={(event) => handleRowKeyDown(event, node, rowIndex)}
        rowIndex={rowIndex}
        rowRef={(element) => {
          if (element) {
            rowElements.current.set(node.path, element);
          } else {
            rowElements.current.delete(node.path);
          }
        }}
        onFocus={() => setFocusedRowPath(node.path)}
        onBlur={() =>
          setFocusedRowPath((current) =>
            current === node.path ? null : current,
          )
        }
        dragging={
          draggedPath === node.path ||
          (draggedPath !== null &&
            selection.has(draggedPath) &&
            selection.has(node.path))
        }
        dropTarget={dropTarget}
        onPointerDown={startPointerDrag}
        onPointerMove={updatePointerDrag}
        onPointerUp={finishPointerDrag}
        onPointerCancel={clearPointerDrag}
        suppressClickPath={suppressClickPath}
        ignored={ignoredPaths.has(node.path)}
      />,
    );
    if (createDraft !== null && createDraft.parentPath === node.path) {
      renderedTreeRows.push(createDraftRow(depth + 1));
    }
    previousRowIndex = rowIndex;
  }
  const trailingGapSize = rows.length - previousRowIndex - 1;
  if (virtualized && trailingGapSize > 0) {
    renderedTreeRows.push(
      <div
        key={`spacer-${previousRowIndex + 1}`}
        aria-hidden="true"
        className="file-tree__spacer"
        style={{ height: trailingGapSize * FILE_TREE_ROW_HEIGHT }}
      />,
    );
  }

  function startCreate(parentPath: string, directory: boolean) {
    if (parentPath !== "" && !expandedPaths.has(parentPath)) {
      onToggleFolder(parentPath);
    }
    setCreateDraft({ parentPath, directory, value: "" });
  }

  function cancelCreate() {
    setCreateDraft(null);
    navRef.current?.focus();
  }

  function submitCreate() {
    const draft = createDraft;
    setCreateDraft(null);
    const name = draft?.value.trim() ?? "";
    if (draft && name) {
      onCreate(draft.parentPath, draft.directory, name);
    }
    navRef.current?.focus();
  }

  function createDraftRow(depth: number) {
    const label = createDraft?.directory ? "New folder name" : "New file name";
    return (
      <div
        key="create-draft"
        className="file-tree__draft"
        data-create-draft=""
        style={{ "--tree-depth": depth } as CSSProperties}
      >
        <input
          aria-label={label}
          autoFocus
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          placeholder={createDraft?.directory ? "folder-name" : "file-name.md"}
          value={createDraft?.value ?? ""}
          onChange={(event) => {
            const value = event.currentTarget.value;
            setCreateDraft((current) => (current ? { ...current, value } : current));
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) {
              return;
            }
            if (event.key === "Enter") {
              event.preventDefault();
              submitCreate();
            } else if (event.key === "Escape") {
              event.preventDefault();
              event.stopPropagation();
              cancelCreate();
            }
          }}
          onBlur={() => setCreateDraft(null)}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        />
      </div>
    );
  }

  return (
    <>
      <nav
        ref={navRef}
        className="file-tree"
        aria-label="Vault files"
        data-drop-target={dropTarget?.parentPath === ""}
        tabIndex={rows.length === 0 ? 0 : -1}
        onKeyDown={(event) => {
          openKeyboardContextMenu(event, null);
          if (!event.defaultPrevented) {
            pasteFilesFromShortcut(event, "");
          }
        }}
        onContextMenu={(event) => {
          if (event.target === event.currentTarget) {
            openContextMenu(event, null);
          }
        }}
        onScroll={(event) => {
          pendingScrollTop.current = event.currentTarget.scrollTop;
          if (scrollFrame.current !== null) {
            return;
          }
          scrollFrame.current = requestAnimationFrame(() => {
            scrollFrame.current = null;
            setScrollTop(pendingScrollTop.current);
          });
        }}
      >
        {renderedTreeRows}
      </nav>
      {contextMenu
        ? createPortal(
            <div
              ref={menuRef}
              className="file-tree-context-menu"
              role="menu"
              aria-label={
                contextGroup ? `Actions for ${selection.size} selected` : "File actions"
              }
              style={{ left: contextMenu.x, top: contextMenu.y }}
              onPointerDown={(event) => event.stopPropagation()}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  closeContextMenu(true);
                } else if (event.key === "Tab") {
                  event.preventDefault();
                  closeContextMenu(true);
                } else {
                  moveMenuFocus(event);
                }
              }}
            >
              {contextGroup && selectionActions ? (
                <SelectionMenuItems
                  nodes={contextGroup}
                  handlers={selectionActions}
                  onBeforeAction={() => closeContextMenu(true)}
                />
              ) : (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeContextMenu(true);
                      startCreate(contextMenu.parentPath, false);
                    }}
                  >
                    <FilePlus2 aria-hidden="true" size={15} />
                    New file
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      closeContextMenu(true);
                      startCreate(contextMenu.parentPath, true);
                    }}
                  >
                    <FolderPlus aria-hidden="true" size={15} />
                    New folder
                  </button>
                  {onPasteFiles ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        closeContextMenu(true);
                        onPasteFiles(contextMenu.parentPath);
                      }}
                    >
                      <ClipboardPaste aria-hidden="true" size={15} />
                      Paste files
                    </button>
                  ) : null}
                  {onAddFile ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        closeContextMenu(true);
                        onAddFile(contextMenu.parentPath);
                      }}
                    >
                      <FileUp aria-hidden="true" size={15} />
                      Add file…
                    </button>
                  ) : null}
                  {contextProjectPath !== null &&
                  onMarkProject &&
                  onUnmarkProject ? (
                    <>
                      <div className="file-tree-context-menu__separator" role="separator" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          closeContextMenu(true);
                          if (contextExplicitProjectRoot) {
                            onUnmarkProject(contextExplicitProjectRoot);
                          } else {
                            onMarkProject(contextProjectPath);
                          }
                        }}
                      >
                        {contextExplicitProjectRoot ? (
                          <FolderX aria-hidden="true" size={15} />
                        ) : (
                          <FolderCheck aria-hidden="true" size={15} />
                        )}
                        {contextExplicitProjectRoot
                          ? "Unmark project"
                          : "Mark as project"}
                      </button>
                    </>
                  ) : null}
                  {contextProjectPath !== null &&
                  onMarkWorkspace &&
                  onUnmarkWorkspace ? (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        closeContextMenu(true);
                        if (contextProjectWorkspace) {
                          onUnmarkWorkspace(contextProjectWorkspace);
                        } else {
                          onMarkWorkspace(contextProjectPath);
                        }
                      }}
                    >
                      {contextProjectWorkspace ? (
                        <FolderX aria-hidden="true" size={15} />
                      ) : (
                        <FolderCheck aria-hidden="true" size={15} />
                      )}
                      {contextProjectWorkspace
                        ? "Unmark workspace"
                        : "Mark as workspace"}
                    </button>
                  ) : null}
                  {contextMenu.node ? (
                    <>
                      <div className="file-tree-context-menu__separator" role="separator" />
                      {contextMenu.node.kind !== "folder" && fileActions ? (
                       <FileActionMenuItems
                         node={contextMenu.node}
                         handlers={fileActions}
                         onBeforeAction={() => closeContextMenu(true)}
                       />
                      ) : (
                       <>
                         {contextMenuNode?.kind === "folder" ? (
                           <>
                             {onFindInFolder ? (
                               <button
                                 type="button"
                                 role="menuitem"
                                 onClick={() => {
                                   closeContextMenu(true);
                                   onFindInFolder(contextMenuNode.path);
                                 }}
                               >
                                 <Search aria-hidden="true" size={15} />
                                 Find in folder
                               </button>
                             ) : null}
                             <button
                               type="button"
                               role="menuitem"
                               onClick={() => {
                                 closeContextMenu(true);
                                 onToggleFolder(contextMenuNode.path);
                               }}
                             >
                               {expandedPaths.has(contextMenuNode.path) ? (
                                 <ChevronDown aria-hidden="true" size={15} />
                               ) : (
                                 <ChevronRight aria-hidden="true" size={15} />
                               )}
                               {expandedPaths.has(contextMenuNode.path)
                                 ? "Collapse folder"
                                 : "Expand folder"}
                             </button>
                           </>
                         ) : null}
                         <button
                           type="button"
                           role="menuitem"
                           onClick={() => {
                             closeContextMenu(true);
                             onRename(contextMenu.node as FileNode);
                           }}
                         >
                           <Pencil aria-hidden="true" size={15} />
                           Rename
                         </button>
                         <button
                           type="button"
                           role="menuitem"
                           onClick={() => {
                             closeContextMenu(true);
                             onRequestMove(contextMenu.node as FileNode);
                           }}
                         >
                           <FolderInput aria-hidden="true" size={15} />
                           Move to folder…
                         </button>
                         <button
                           type="button"
                           role="menuitem"
                           className="file-tree-context-menu__danger"
                           onClick={() => {
                             closeContextMenu(true);
                             onDelete(contextMenu.node as FileNode);
                           }}
                         >
                           <Trash2 aria-hidden="true" size={15} />
                           Delete
                         </button>
                       </>
                      )}
                    </>
                  ) : null}
                </>
              )}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

interface FileTreeRowProps {
  node: FileNode;
  depth: number;
  selected: boolean;
  current: boolean;
  inSelection: boolean;
  expanded: boolean;
  ignored: boolean;
  dragging: boolean;
  onClick: (event: MouseEvent, node: FileNode) => void;
  onContextMenu: (event: MouseEvent, node: FileNode) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  rowIndex: number;
  rowRef: RefCallback<HTMLButtonElement>;
  onFocus: () => void;
  onBlur: () => void;
  dropTarget: FileTreeDropTarget | null;
  onPointerDown: (event: PointerEvent<HTMLButtonElement>, node: FileNode) => void;
  onPointerMove: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLButtonElement>) => void;
  onPointerCancel: () => void;
  suppressClickPath: MutableRefObject<string | null>;
}

function FileTreeRow({
  node,
  depth,
  selected,
  current,
  inSelection,
  expanded,
  ignored,
  dragging,
  onClick,
  onContextMenu,
  onKeyDown,
  rowIndex,
  rowRef,
  onFocus,
  onBlur,
  dropTarget,
  onPointerDown,
  onPointerMove,
  onPointerUp,
  onPointerCancel,
  suppressClickPath,
}: FileTreeRowProps) {
  const isFolder = node.kind === "folder";
  const Icon = isFolder
    ? expanded
      ? FolderOpen
      : Folder
    : node.kind === "image"
      ? FileImage
      : FileText;
  const style = { "--tree-depth": depth } as CSSProperties;

  return (
    <button
      ref={rowRef}
      type="button"
      data-tree-row-index={rowIndex}
      data-tree-row-path={node.path}
      data-selected={selected}
      data-dragging={dragging}
      data-drop-target={
        dropTarget?.rowPath === node.path ||
        (isFolder && dropTarget?.parentPath === node.path)
      }
      data-ignored={ignored ? "true" : undefined}
      aria-current={current ? "true" : undefined}
      aria-expanded={isFolder ? expanded : undefined}
      className="file-tree__row"
      style={style}
      onContextMenu={(event) => onContextMenu(event, node)}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
      onPointerDown={(event) => onPointerDown(event, node)}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onClick={(event) => {
        if (suppressClickPath.current === node.path) {
          suppressClickPath.current = null;
          return;
        }
        onClick(event, node);
      }}
    >
      <span className="file-tree__chevron" aria-hidden="true">
        {isFolder ? (
          expanded ? (
            <ChevronDown size={14} />
          ) : (
            <ChevronRight size={14} />
          )
        ) : null}
      </span>
      <Icon
        className={`file-tree__icon file-tree__icon--${node.kind}`}
        aria-hidden="true"
        size={16}
        strokeWidth={1.8}
      />
      <span className="file-tree__name">{node.name}</span>
      {inSelection ? <span className="sr-only">, Selected</span> : null}
      {ignored ? (
        <span className="sr-only">, Ignored by .gitignore</span>
      ) : null}
      {node.pinned || node.bookmarked ? (
        <span className="file-tree__markers">
          {node.pinned ? (
            <span className="file-tree__pin">
              <Pin aria-hidden="true" size={11} />
              <span className="sr-only">, Pinned</span>
            </span>
          ) : null}
          {node.bookmarked ? (
            <span className="file-tree__bookmark">
              <span aria-hidden="true">•</span>
              <span className="sr-only">, Bookmarked</span>
            </span>
          ) : null}
        </span>
      ) : null}
    </button>
  );
}

function creationParent(node: FileNode | null): string {
  if (!node) {
    return "";
  }
  return node.kind === "folder"
    ? node.path
    : parentPath(node.path);
}

function moveMenuFocus(event: KeyboardEvent<HTMLDivElement>) {
  const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(
    '[role="menuitem"]:not(:disabled)',
  )];
  const current = items.indexOf(document.activeElement as HTMLButtonElement);
  const next =
    event.key === "ArrowDown"
      ? (current + 1) % items.length
      : event.key === "ArrowUp"
        ? (current - 1 + items.length) % items.length
        : event.key === "Home"
          ? 0
          : event.key === "End"
            ? items.length - 1
            : -1;
  if (next >= 0) {
    event.preventDefault();
    items[next]?.focus();
  }
}
