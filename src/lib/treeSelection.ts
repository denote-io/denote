import type { FileNode } from "../types";
import { workspacePathMatches } from "./workspaceTree";

export function parentPath(path: string): string {
  return path.split("/").slice(0, -1).join("/");
}

/** Visible paths from the anchor to the target, inclusive, in tree order. */
export function selectionRange(
  visiblePaths: readonly string[],
  anchor: string | null,
  target: string,
): string[] {
  const targetIndex = visiblePaths.indexOf(target);
  const anchorIndex = anchor === null ? -1 : visiblePaths.indexOf(anchor);
  if (targetIndex < 0 || anchorIndex < 0) {
    return [target];
  }
  return visiblePaths.slice(
    Math.min(anchorIndex, targetIndex),
    Math.max(anchorIndex, targetIndex) + 1,
  );
}

/**
 * Selected entries in tree order, without entries inside a selected folder:
 * acting on the folder already covers them.
 */
export function selectedEntries(
  nodes: readonly FileNode[],
  selection: ReadonlySet<string>,
): FileNode[] {
  if (selection.size === 0) {
    return [];
  }
  return nodes.flatMap((node) =>
    selection.has(node.path) ? [node] : selectedEntries(node.children, selection),
  );
}

export function entriesLabel(nodes: readonly FileNode[]): string {
  return nodes.length === 1 ? `“${nodes[0].name}”` : `${nodes.length} items`;
}

export function canMoveNode(node: FileNode, targetParentPath: string): boolean {
  return (
    targetParentPath !== parentPath(node.path) &&
    !(node.kind === "folder" && workspacePathMatches(targetParentPath, node.path))
  );
}

/** A drop is valid when it moves something and no dragged folder holds the target. */
export function canMoveNodes(
  nodes: readonly FileNode[],
  targetParentPath: string,
): boolean {
  return (
    nodes.some((node) => canMoveNode(node, targetParentPath)) &&
    !nodes.some(
      (node) =>
        node.kind === "folder" && workspacePathMatches(targetParentPath, node.path),
    )
  );
}
