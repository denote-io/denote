import type { EditorTab, WorkspacePane } from "../types";

/** Enough to go back and forth between a few notes without rebuilding them. */
const MAX_HIDDEN_EDITORS = 4;

/** The part of a pane that is showing, without the editors kept behind it. */
export const VISIBLE_SURFACE = ".pane-surface:not([hidden])";

export interface EditorSurface {
  key: string;
  path: string | null;
  visible: boolean;
}

interface Entry {
  paneId: string;
  path: string;
  content: string;
  revision: number;
  visible: boolean;
  generation: number;
  hiddenAt: number;
}

/**
 * Decides which editors stay mounted, but hidden, after another tab is shown.
 * A hidden editor is only reused for exactly the text it was hidden with, so a
 * note that changed elsewhere always opens in a new editor.
 */
export class RecentEditors {
  private scope: string | null = null;
  private entries = new Map<string, Entry>();
  private clock = 0;

  update(
    panes: readonly WorkspacePane[],
    scope: string,
    keeps: (tab: EditorTab) => boolean,
  ): Map<string, EditorSurface[]> {
    if (scope !== this.scope) this.clear();
    this.scope = scope;
    const surfaces = new Map<string, EditorSurface[]>();
    const tabs = new Map<string, { tab: EditorTab; visible: boolean }>();
    for (const pane of panes) {
      surfaces.set(pane.id, []);
      for (const tab of pane.tabs) {
        tabs.set(entryKey(pane.id, tab.path), { tab, visible: tab.path === pane.activePath });
      }
    }
    for (const [key, entry] of this.entries) {
      const current = tabs.get(key);
      const same = current?.tab.content === entry.content &&
        current.tab.editorRevision === entry.revision;
      if (!current || (!current.visible && (!keeps(current.tab) || !same))) {
        this.entries.delete(key);
      } else if (current.visible) {
        if (!entry.visible && !same) entry.generation = ++this.clock;
        entry.visible = true;
        entry.content = current.tab.content;
        entry.revision = current.tab.editorRevision;
      } else if (entry.visible) {
        entry.visible = false;
        entry.hiddenAt = ++this.clock;
      }
    }
    for (const [key, { tab, visible }] of tabs) {
      if (!visible || this.entries.has(key)) continue;
      this.entries.set(key, {
        paneId: key.slice(0, key.indexOf("\u0000")),
        path: tab.path,
        content: tab.content,
        revision: tab.editorRevision,
        visible: true,
        generation: ++this.clock,
        hiddenAt: 0,
      });
    }
    [...this.entries]
      .filter(([, entry]) => !entry.visible)
      .sort(([, left], [, right]) => right.hiddenAt - left.hiddenAt)
      .slice(MAX_HIDDEN_EDITORS)
      .forEach(([key]) => this.entries.delete(key));
    for (const { paneId, path, generation, visible } of this.entries.values()) {
      surfaces.get(paneId)?.push({ key: `${path}\u0000${generation}`, path, visible });
    }
    for (const list of surfaces.values()) {
      if (!list.some((surface) => surface.visible)) {
        list.push({ key: "empty", path: null, visible: true });
      }
    }
    return surfaces;
  }

  /** Lets go of one editor, for example because it failed. */
  forget(paneId: string, path: string): void {
    const entry = this.entries.get(entryKey(paneId, path));
    // It no longer matches its tab, so it is dropped or rebuilt when that counts.
    if (entry) entry.revision = -1;
  }

  clear(): void {
    this.entries.clear();
  }
}

function entryKey(paneId: string, path: string): string {
  return `${paneId}\u0000${path}`;
}
