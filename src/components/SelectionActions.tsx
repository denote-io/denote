import {
  Bookmark,
  BookmarkCheck,
  FolderInput,
  Pin,
  PinOff,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import type { FileNode } from "../types";

export interface SelectionActionHandlers {
  onBookmark: (nodes: FileNode[], bookmarked: boolean) => void;
  onPin: (nodes: FileNode[], pinned: boolean) => void;
  onMove: (nodes: FileNode[]) => void;
  onDelete: (nodes: FileNode[]) => void;
}

interface SelectionAction {
  label: string;
  icon: LucideIcon;
  danger?: boolean;
  disabled?: boolean;
  run: () => void;
}

function selectionActions(
  nodes: FileNode[],
  handlers: SelectionActionHandlers,
): SelectionAction[] {
  const files = nodes.filter((node) => node.kind !== "folder");
  const bookmarked = files.length > 0 && files.every((node) => node.bookmarked);
  const pinned = nodes.length > 0 && nodes.every((node) => node.pinned);
  return [
    {
      label: bookmarked ? "Remove bookmarks" : "Add bookmarks",
      icon: bookmarked ? BookmarkCheck : Bookmark,
      disabled: files.length === 0,
      run: () => handlers.onBookmark(files, !bookmarked),
    },
    {
      label: pinned ? "Unpin" : "Pin to top of folder",
      icon: pinned ? PinOff : Pin,
      run: () => handlers.onPin(nodes, !pinned),
    },
    {
      label: "Move to folder…",
      icon: FolderInput,
      run: () => handlers.onMove(nodes),
    },
    {
      label: "Delete",
      icon: Trash2,
      danger: true,
      run: () => handlers.onDelete(nodes),
    },
  ];
}

interface SelectionToolbarProps {
  nodes: FileNode[];
  count: number;
  handlers: SelectionActionHandlers;
  onClear: () => void;
}

/** Replaces the file toolbar while the tree has a selection. */
export function SelectionToolbar({
  nodes,
  count,
  handlers,
  onClear,
}: SelectionToolbarProps) {
  return (
    <div className="sidebar-toolbar" role="group" aria-label="Selection actions">
      <span className="sidebar-toolbar__count" role="status">
        {count} selected
      </span>
      <span className="toolbar-spacer" />
      {selectionActions(nodes, handlers).map(
        ({ label, icon: Icon, danger, disabled, run }) => (
          <button
            key={label}
            type="button"
            className={danger ? "icon-button icon-button--danger" : "icon-button"}
            title={label}
            aria-label={label}
            disabled={disabled}
            onClick={run}
          >
            <Icon aria-hidden="true" size={15} />
          </button>
        ),
      )}
      <button
        type="button"
        className="icon-button"
        title="Clear selection"
        aria-label="Clear selection"
        onClick={onClear}
      >
        <X aria-hidden="true" size={15} />
      </button>
    </div>
  );
}

interface SelectionMenuItemsProps {
  nodes: FileNode[];
  handlers: SelectionActionHandlers;
  onBeforeAction: () => void;
}

export function SelectionMenuItems({
  nodes,
  handlers,
  onBeforeAction,
}: SelectionMenuItemsProps) {
  return selectionActions(nodes, handlers).map(
    ({ label, icon: Icon, danger, disabled, run }) => (
      <button
        key={label}
        type="button"
        role="menuitem"
        className={danger ? "file-tree-context-menu__danger" : undefined}
        disabled={disabled}
        onClick={() => {
          onBeforeAction();
          run();
        }}
      >
        <Icon aria-hidden="true" size={15} />
        {label}
      </button>
    ),
  );
}
