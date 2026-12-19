import { describe, expect, it } from "vitest";
import type { EditorTab, WorkspacePane } from "../types";
import { RecentEditors } from "./recentEditors";

const tab = (path: string, content = path, editorRevision = 0) =>
  ({ path, content, editorRevision }) as EditorTab;
const pane = (activePath: string | null, ...tabs: EditorTab[]) =>
  ({ id: "pane-1", activePath, tabs }) as WorkspacePane;

function harness() {
  const editors = new RecentEditors();
  return {
    editors,
    show: (shown: WorkspacePane, scope = "vault", keeps: (tab: EditorTab) => boolean = () => true) => {
      const surfaces = editors.update([shown], scope, keeps).get(shown.id)!;
      return {
        visible: surfaces.find(({ visible }) => visible)!.key,
        paths: surfaces.map(({ path }) => path),
      };
    },
  };
}

describe("RecentEditors", () => {
  it("returns to the same editor while its text is the same", () => {
    const { show } = harness();
    const first = show(pane("a.md", tab("a.md"), tab("b.md")));
    const second = show(pane("b.md", tab("a.md"), tab("b.md")));
    expect(second.visible).not.toBe(first.visible);
    expect(second.paths).toEqual(["a.md", "b.md"]);
    expect(show(pane("a.md", tab("a.md"), tab("b.md"))).visible).toBe(first.visible);
  });

  it("keeps the visible editor through its own edits", () => {
    const { show } = harness();
    const first = show(pane("a.md", tab("a.md")));
    expect(show(pane("a.md", tab("a.md", "typed"))).visible).toBe(first.visible);
  });

  it.each([
    ["content", tab("a.md", "changed elsewhere")],
    ["revision", tab("a.md", "a.md", 1)],
  ])("drops a hidden editor when its %s changes", (_name, changed) => {
    const { show } = harness();
    const first = show(pane("a.md", tab("a.md"), tab("b.md")));
    show(pane("b.md", tab("a.md"), tab("b.md")));
    expect(show(pane("b.md", changed, tab("b.md"))).paths).toEqual(["b.md"]);
    expect(show(pane("a.md", changed, tab("b.md"))).visible).not.toBe(first.visible);
  });

  it("opens a new editor when the text changes in the same step as the tab", () => {
    const { show } = harness();
    const first = show(pane("a.md", tab("a.md"), tab("b.md")));
    show(pane("b.md", tab("a.md"), tab("b.md")));
    expect(show(pane("a.md", tab("a.md", "changed elsewhere"), tab("b.md"))).visible)
      .not.toBe(first.visible);
  });

  it("drops the editor of a closed tab, another workspace, and a tab that is not kept", () => {
    const { show } = harness();
    const both = [tab("a.md"), tab("b.md")];
    show(pane("a.md", ...both));
    expect(show(pane("b.md", tab("b.md"))).paths).toEqual(["b.md"]);
    show(pane("a.md", ...both));
    expect(show(pane("b.md", ...both), "other vault").paths).toEqual(["b.md"]);
    show(pane("a.md", ...both), "other vault");
    expect(show(pane("b.md", ...both), "other vault", () => false).paths).toEqual(["b.md"]);
  });

  it("keeps only the four editors hidden last", () => {
    const { show } = harness();
    const tabs = ["a", "b", "c", "d", "e", "f"].map((path) => tab(path));
    for (const { path } of tabs) show(pane(path, ...tabs));
    expect(show(pane("f", ...tabs)).paths.sort()).toEqual(["b", "c", "d", "e", "f"]);
  });

  it("does not reuse an editor that failed", () => {
    const { editors, show } = harness();
    const both = [tab("a.md"), tab("b.md")];
    const first = show(pane("a.md", ...both));
    editors.forget("pane-1", "a.md");
    show(pane("b.md", ...both));
    expect(show(pane("a.md", ...both)).visible).not.toBe(first.visible);
  });

  it("shows an empty surface without an open tab", () => {
    expect(harness().show(pane(null))).toEqual({ visible: "empty", paths: [null] });
  });
});
