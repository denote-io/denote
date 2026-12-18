import { describe, expect, it } from "vitest";
import type { FileNode } from "../types";
import {
  canMoveNodes,
  entriesLabel,
  selectedEntries,
  selectionRange,
} from "./treeSelection";

function node(path: string, children?: FileNode[]): FileNode {
  return {
    path,
    name: path.split("/").slice(-1)[0] ?? path,
    kind: children ? "folder" : "markdown",
    children: children ?? [],
    size: 0,
    modifiedAt: null,
    bookmarked: false,
    pinned: false,
  };
}

const drafts = node("drafts", [node("drafts/a.md"), node("drafts/b.md")]);
const tree = [drafts, node("z.md")];

describe("tree selection", () => {
  it("selects the same range in either direction", () => {
    const paths = ["a", "b", "c", "d"];
    expect(selectionRange(paths, "b", "d")).toEqual(["b", "c", "d"]);
    expect(selectionRange(paths, "d", "b")).toEqual(["b", "c", "d"]);
  });

  it("selects only the target when the anchor is no longer visible", () => {
    expect(selectionRange(["a", "b"], "gone", "b")).toEqual(["b"]);
    expect(selectionRange(["a", "b"], null, "a")).toEqual(["a"]);
  });

  it("leaves out entries already covered by a selected folder", () => {
    const entries = selectedEntries(
      tree,
      new Set(["z.md", "drafts/a.md", "drafts", "gone.md"]),
    );
    expect(entries.map(({ path }) => path)).toEqual(["drafts", "z.md"]);
    expect(entriesLabel(entries)).toBe("2 items");
    expect(entriesLabel(entries.slice(0, 1))).toBe("“drafts”");
  });

  it("allows a move that changes something and never into a moved folder", () => {
    const [a, b] = drafts.children;
    expect(canMoveNodes([a, tree[1]], "drafts")).toBe(true);
    expect(canMoveNodes([a, b], "drafts")).toBe(false);
    expect(canMoveNodes([drafts, tree[1]], "drafts")).toBe(false);
  });
});
