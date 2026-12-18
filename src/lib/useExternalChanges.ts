import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
} from "react";
import type { DiskConflictAction } from "../components/DiskConflictBanner";
import type { DiskVersionDialogState } from "../components/DiskVersionDialog";
import type {
  EditorTab,
  FileNode,
  GitNotePreview,
  GitRestoreSource,
  VaultChangedEvent,
  WorkspaceSnapshot,
} from "../types";
import { api, errorMessage } from "./api";
import {
  diskDifference,
  inspectPaths,
  inspectSettledPaths,
  reloadedTab,
  tabWithDraft,
} from "./diskState";
import { kindFromPath } from "./fileKind";
import { focusedPaneOf, updatePane, type PaneWorkspaceState } from "./panes";
import { MAX_TAB_SESSION_TABS, tabHasUnsavedChanges } from "./tabs";
import type { NoteDrafts } from "./useNoteDrafts";

const BUSY_RETRY_MS = 500;
const MIN_REFRESH_GAP_MS = 2_000;

interface ExternalChangesOptions {
  workspace: WorkspaceSnapshot | null;
  workspaceLocked: boolean;
  workspaceRef: MutableRefObject<WorkspaceSnapshot | null>;
  workspaceLockedRef: MutableRefObject<boolean>;
  vaultGeneration: MutableRefObject<number>;
  closingWindow: MutableRefObject<boolean>;
  restoringTabSession: MutableRefObject<boolean>;
  /** Set when a vault opens, so its stored drafts are put back once. */
  pendingDraftRestore: MutableRefObject<boolean>;
  tabsRef: MutableRefObject<EditorTab[]>;
  saveQueues: MutableRefObject<Map<string, Promise<boolean>>>;
  drafts: NoteDrafts;
  findNode: (nodes: FileNode[], path: string | null) => FileNode | null;
  commitTabs: (updater: (current: EditorTab[]) => EditorTab[]) => void;
  commitPaneState: (updater: (current: PaneWorkspaceState) => PaneWorkspaceState) => void;
  acquireWorkspaceLock: () => Promise<void>;
  setWorkspaceLock: (locked: boolean) => void;
  cancelPendingPath: (path: string) => void;
  saveTab: (path: string, content: string, reason?: string) => Promise<boolean>;
  readEditorTab: (
    path: string,
    kind: EditorTab["kind"],
    title: string,
    read?: typeof api.readNote,
  ) => Promise<EditorTab>;
  reloadTab: (path: string) => Promise<void>;
  reloadOpenTabsFromDisk: (
    snapshot: WorkspaceSnapshot | null,
    reason: "external",
    only?: ReadonlySet<string>,
  ) => Promise<void>;
  closeTabs: (paths: string[]) => Promise<void>;
  refreshAndReindex: (paths?: string[]) => Promise<WorkspaceSnapshot | null>;
  scheduleIndexRebuild: (paths: string[]) => void;
  setStatus: Dispatch<SetStateAction<string>>;
  showError: (error: unknown) => void;
}

/**
 * Keeps the open vault in step with changes made by other applications, and
 * lets the user settle the ones that collide with a draft.
 */
export function useExternalChanges(options: ExternalChangesOptions) {
  const latest = useRef(options);
  latest.current = options;
  const [dialog, setDialog] = useState<DiskVersionDialogState | null>(null);
  const dialogRequest = useRef(0);
  const pending = useRef({ paths: new Set<string>(), rescan: false });
  const drainTimer = useRef<number | null>(null);
  const draining = useRef(false);
  const nextRefreshAt = useRef(0);
  /** Changed paths that the file tree leaves out, so they cause no rescans. */
  const unlisted = useRef(new Set<string>());

  const { workspace, workspaceLocked } = options;
  const vaultPath =
    workspace && (!workspace.encryption.enabled || workspace.encryption.unlocked)
      ? workspace.vaultPath
      : null;

  const closeDialog = useCallback(() => {
    dialogRequest.current += 1;
    setDialog(null);
  }, []);

  const refreshAll = useCallback(async (paths?: string[]): Promise<boolean> => {
    const { current } = latest;
    if (
      !current.workspace ||
      current.workspaceLockedRef.current ||
      current.closingWindow.current ||
      (current.workspace.encryption.enabled &&
        !current.workspace.encryption.unlocked)
    ) {
      return false;
    }
    const generation = current.vaultGeneration.current;
    const started = Date.now();
    const snapshot = await current.refreshAndReindex(paths);
    nextRefreshAt.current =
      Date.now() + Math.max(MIN_REFRESH_GAP_MS, (Date.now() - started) * 4);
    if (
      !snapshot ||
      generation !== current.vaultGeneration.current ||
      current.workspaceLockedRef.current
    ) {
      return false;
    }
    for (const path of paths ?? []) {
      if (!current.findNode(snapshot.tree, path)) {
        unlisted.current.add(path);
      }
    }
    await latest.current.reloadOpenTabsFromDisk(snapshot, "external");
    return true;
  }, []);

  const scheduleDrain = useCallback((delay: number) => {
    if (drainTimer.current === null) {
      drainTimer.current = window.setTimeout(() => {
        drainTimer.current = null;
        void drainRef.current();
      }, delay);
    }
  }, []);

  const drain = useCallback(async () => {
    const { current } = latest;
    const hasPending = () =>
      pending.current.rescan || pending.current.paths.size > 0;
    if (draining.current || !current.workspace || !hasPending()) {
      return;
    }
    if (
      current.workspaceLockedRef.current ||
      current.restoringTabSession.current
    ) {
      scheduleDrain(BUSY_RETRY_MS);
      return;
    }
    draining.current = true;
    const generation = current.vaultGeneration.current;
    const changes = pending.current;
    pending.current = { paths: new Set(), rescan: false };
    const postpone = (delay: number) => {
      for (const path of changes.paths) pending.current.paths.add(path);
      pending.current.rescan ||= changes.rescan;
      scheduleDrain(delay);
    };
    try {
      // Denote's own saves are reported too. Once they settle, the tab's hash
      // matches the file and the event means nothing.
      await Promise.allSettled([...current.saveQueues.current.values()]);
      const openPaths = new Set(
        current.tabsRef.current
          .filter((tab) => !tab.placeholder && !tab.transient)
          .map((tab) => tab.path),
      );
      const openChanged = new Set<string>();
      const contentChanged: string[] = [];
      let treeChanged = changes.rescan;
      if (!changes.rescan) {
        const tree = current.workspaceRef.current?.tree ?? [];
        const paths = [...changes.paths];
        const statuses = await inspectPaths(
          paths,
          paths.filter((path) => openPaths.has(path)),
        );
        if (generation !== current.vaultGeneration.current) {
          return;
        }
        for (const path of paths) {
          const status = statuses.get(path);
          const tab = current.tabsRef.current.find(
            (candidate) => candidate.path === path,
          );
          const node = current.findNode(tree, path);
          if (tab && (tab.diskState || diskDifference(status, tab.savedHash))) {
            openChanged.add(path);
          }
          if (status?.state === "missing") {
            unlisted.current.delete(path);
            treeChanged ||= node !== null;
          } else if (!node) {
            treeChanged ||= !unlisted.current.has(path);
          } else if (status?.state === "file" && (!tab || openChanged.has(path))) {
            contentChanged.push(path);
          }
        }
      }
      if (openChanged.size > 0) {
        await latest.current.reloadOpenTabsFromDisk(null, "external", openChanged);
      }
      if (treeChanged) {
        const wait = nextRefreshAt.current - Date.now();
        if (wait > 0) {
          postpone(wait);
        } else if (!(await refreshAll(changes.rescan ? undefined : [...changes.paths]))) {
          nextRefreshAt.current = Date.now() + MIN_REFRESH_GAP_MS;
          if (current.workspaceLockedRef.current) postpone(BUSY_RETRY_MS);
        }
      } else if (contentChanged.length > 0) {
        latest.current.scheduleIndexRebuild(contentChanged);
      }
    } catch (caught) {
      if (generation === current.vaultGeneration.current) {
        current.showError(caught);
      }
    } finally {
      draining.current = false;
      if (hasPending()) {
        scheduleDrain(BUSY_RETRY_MS);
      }
    }
  }, [refreshAll, scheduleDrain]);
  const drainRef = useRef(drain);
  drainRef.current = drain;

  const watch = useCallback(async () => {
    try {
      await api.watchVault();
    } catch (caught) {
      console.error("Unable to watch the vault:", caught);
      latest.current.setStatus(
        "Live refresh is unavailable. Denote refreshes when you return to it.",
      );
    }
  }, []);

  useEffect(() => {
    if (vaultPath === null) {
      return;
    }
    let active = true;
    let unlisten: (() => void) | undefined;
    unlisted.current.clear();
    pending.current = { paths: new Set(), rescan: false };
    void api
      .onVaultChanged((event: VaultChangedEvent) => {
        if (!active || event.vaultPath !== vaultPath) {
          return;
        }
        pending.current.rescan ||= event.rescan;
        for (const path of event.paths) pending.current.paths.add(path);
        scheduleDrain(0);
      })
      .then((cleanup) => {
        if (active) unlisten = cleanup;
        else cleanup();
      })
      .catch((caught) => latest.current.showError(caught));
    void watch();
    return () => {
      active = false;
      unlisten?.();
      if (drainTimer.current !== null) {
        window.clearTimeout(drainTimer.current);
        drainTimer.current = null;
      }
    };
  }, [scheduleDrain, vaultPath, watch]);

  const restoreDrafts = useCallback(async () => {
    const { current } = latest;
    const generation = current.vaultGeneration.current;
    const stale = () => generation !== current.vaultGeneration.current;
    await current.acquireWorkspaceLock();
    try {
      const stored = stale() ? [] : await api.listNoteDrafts();
      if (stored.length === 0 || stale()) {
        return;
      }
      const paths = stored.map((draft) => draft.path);
      const statuses = await inspectSettledPaths(paths, paths);
      const unopened: string[] = [];
      let restored = 0;
      for (const draft of stored) {
        const { path } = draft;
        const open = current.tabsRef.current.find((tab) => tab.path === path);
        if (open && tabHasUnsavedChanges(open)) {
          continue;
        }
        const status = statuses.get(path);
        let disk: EditorTab | null = null;
        if (status?.state === "file" && status.contentHash !== null) {
          const node = current.findNode(
            current.workspaceRef.current?.tree ?? [],
            path,
          );
          const kind =
            node && node.kind !== "folder" ? node.kind : kindFromPath(path);
          const title = path.split("/").slice(-1)[0] ?? path;
          const fresh = await current.readEditorTab(
            path,
            kind,
            title,
            api.rereadNote,
          );
          disk = open ? reloadedTab(open, fresh) : fresh;
        }
        if (stale()) {
          return;
        }
        if (draft.content === (disk?.content ?? "")) {
          await api.discardNoteDraft(path);
          continue;
        }
        if (!open && current.tabsRef.current.length >= MAX_TAB_SESSION_TABS) {
          unopened.push(path);
          continue;
        }
        const difference =
          diskDifference(status, draft.baseHash ?? "") ?? undefined;
        const tab: EditorTab = {
          ...tabWithDraft(draft, disk, difference),
          gitRestorable: status?.inGitRepository,
        };
        current.drafts.remember(path, draft.content);
        current.commitPaneState((state) =>
          open
            ? {
                ...state,
                panes: state.panes.map((pane) => ({
                  ...pane,
                  tabs: pane.tabs.map((candidate) =>
                    candidate.path === path
                      ? { ...tab, groupId: candidate.groupId }
                      : candidate,
                  ),
                })),
              }
            : {
                ...state,
                panes: updatePane(state.panes, focusedPaneOf(state).id, (pane) => ({
                  ...pane,
                  tabs: [...pane.tabs, tab],
                  activePath: pane.activePath ?? path,
                })),
              },
        );
        restored += 1;
        if (!difference) {
          // The file is still the version this draft started from.
          void current.saveTab(path, draft.content, "restored draft");
        }
      }
      if (restored > 0) {
        current.setStatus(
          `Restored ${restored} unsaved draft${restored === 1 ? "" : "s"}`,
        );
      }
      if (unopened.length > 0) {
        current.showError(
          `Close some tabs and refresh to open the unsaved drafts of ${unopened.join(", ")}.`,
        );
      }
    } catch (caught) {
      if (!stale()) current.showError(caught);
    } finally {
      current.setWorkspaceLock(false);
    }
  }, []);

  useEffect(() => {
    const { pendingDraftRestore, restoringTabSession } = latest.current;
    if (
      vaultPath === null ||
      workspaceLocked ||
      restoringTabSession.current ||
      !pendingDraftRestore.current
    ) {
      return;
    }
    pendingDraftRestore.current = false;
    void restoreDrafts();
  }, [restoreDrafts, vaultPath, workspace, workspaceLocked]);

  const refreshNow = useCallback(async () => {
    latest.current.setStatus("Refreshing…");
    await watch();
    if (await refreshAll()) {
      latest.current.setStatus("Vault refreshed");
      await restoreDrafts();
    }
  }, [refreshAll, restoreDrafts, watch]);

  /** Runs one decision about a tab while nothing else can change it. */
  const settle = useCallback(
    async (path: string, run: (tab: EditorTab) => Promise<string>) => {
      const { current } = latest;
      if (current.workspaceLockedRef.current) {
        return;
      }
      const generation = current.vaultGeneration.current;
      await current.acquireWorkspaceLock();
      try {
        await current.saveQueues.current.get(path);
        const tab = current.tabsRef.current.find(
          (candidate) => candidate.path === path,
        );
        if (!tab || generation !== current.vaultGeneration.current) {
          return;
        }
        if (tabHasUnsavedChanges(tab) && !(await current.drafts.keep(tab))) {
          return;
        }
        current.cancelPendingPath(path);
        const status = await run(tab);
        await current.drafts.forget(path);
        current.setStatus(status);
      } catch (caught) {
        current.showError(caught);
        await latest.current.reloadOpenTabsFromDisk(
          null,
          "external",
          new Set([path]),
        );
      } finally {
        current.setWorkspaceLock(false);
      }
    },
    [],
  );

  const commitSaved = useCallback(
    async (
      tab: EditorTab,
      saved: Pick<EditorTab, "content" | "encoding" | "lineEnding" | "savedHash" | "stats">,
    ) => {
      const { current } = latest;
      const imageDataUrl =
        tab.kind === "image" ? await api.readImageDataUrl(tab.path) : undefined;
      current.commitTabs((tabs) =>
        tabs.map((candidate) =>
          candidate.path === tab.path
            ? reloadedTab(candidate, {
                ...candidate,
                ...saved,
                savedContent: saved.content,
                imageDataUrl,
              })
            : candidate,
        ),
      );
    },
    [],
  );

  const recreate = useCallback(
    async (
      tab: EditorTab,
      version: Pick<EditorTab, "content" | "encoding" | "lineEnding">,
    ): Promise<string> => {
      const note = await api.recreateNote(
        tab.path,
        version.content,
        version.encoding,
        version.lineEnding,
      );
      await commitSaved(tab, {
        content: version.content,
        encoding: version.encoding,
        lineEnding: version.lineEnding,
        savedHash: note.contentHash,
        stats: note.stats,
      });
      return note.setAside
        ? ` The unreadable file is now ${note.setAside}.`
        : "";
    },
    [commitSaved],
  );

  const keepMine = useCallback(
    (path: string) =>
      settle(path, async (tab) => {
        const { current } = latest;
        const status = (await inspectSettledPaths([path], [path])).get(path);
        if (status?.state === "missing") {
          const note = await recreate(tab, tab);
          await current.refreshAndReindex([path]);
          return `Recreated ${path}.${note}`;
        }
        if (!status?.contentHash) {
          throw new Error(`Denote cannot read ${path}, so it was not replaced.`);
        }
        const copy =
          status.contentHash === tab.savedHash
            ? null
            : await api.duplicateFile(path);
        const outcome = await api.saveNote(
          path,
          tab.content,
          tab.encoding,
          tab.lineEnding,
          "keep draft",
          status.contentHash,
        );
        await commitSaved(tab, {
          content: tab.content,
          encoding: tab.encoding,
          lineEnding: tab.lineEnding,
          savedHash: outcome.contentHash,
          stats: outcome.stats,
        });
        await current.refreshAndReindex(copy ? [path, copy.path] : [path]);
        return copy
          ? `Kept your version. The other one is in ${copy.path}.`
          : "Saved";
      }),
    [commitSaved, recreate, settle],
  );

  const saveCopy = useCallback(
    (path: string) =>
      settle(path, async (tab) => {
        const { current } = latest;
        const copy = await api.saveNoteDraftCopy(
          path,
          tab.content,
          tab.encoding,
          tab.lineEnding,
        );
        const fresh = await current.readEditorTab(
          path,
          tab.kind,
          tab.title,
          api.rereadNote,
        );
        current.commitTabs((tabs) =>
          tabs.map((candidate) =>
            candidate.path === path ? reloadedTab(candidate, fresh) : candidate,
          ),
        );
        await current.refreshAndReindex([path, copy]);
        return `Saved your version as ${copy}.`;
      }),
    [settle],
  );

  const compare = useCallback(
    async (path: string) => {
      const tab = latest.current.tabsRef.current.find(
        (candidate) => candidate.path === path,
      );
      if (!tab) {
        return;
      }
      const request = ++dialogRequest.current;
      const base: DiskVersionDialogState = {
        title: tab.title,
        source: "On disk",
        loading: true,
        message: null,
        current: tab.content,
        other: null,
        binary: tab.encoding === "base64",
        primary: null,
        secondary: null,
      };
      setDialog(base);
      try {
        const disk = await api.rereadNote(path);
        if (request !== dialogRequest.current) {
          return;
        }
        setDialog({
          ...base,
          loading: false,
          other: disk.content,
          binary: base.binary || disk.encoding === "base64",
          primary: {
            label: "Keep mine",
            run: () => {
              closeDialog();
              void keepMine(path);
            },
          },
          secondary: {
            label: "Use disk version",
            run: () => {
              closeDialog();
              void latest.current.reloadTab(path);
            },
          },
        });
      } catch (caught) {
        if (request === dialogRequest.current) {
          setDialog({ ...base, loading: false, message: errorMessage(caught) });
        }
      }
    },
    [closeDialog, keepMine],
  );

  const restoreFromGit = useCallback(
    (path: string, preview: GitNotePreview) =>
      settle(path, async (tab) => {
        const copy =
          tabHasUnsavedChanges(tab) && tab.content !== preview.content
            ? await api.saveNoteDraftCopy(
                path,
                tab.content,
                tab.encoding,
                tab.lineEnding,
              )
            : null;
        const note = await recreate(tab, preview);
        await latest.current.refreshAndReindex(copy ? [path, copy] : [path]);
        return `Restored ${path} from Git.${copy ? ` Your draft is in ${copy}.` : ""}${note}`;
      }),
    [recreate, settle],
  );

  const lookUpInGit = useCallback(
    async (path: string, source: GitRestoreSource) => {
      const tab = latest.current.tabsRef.current.find(
        (candidate) => candidate.path === path,
      );
      if (!tab) {
        return;
      }
      const request = ++dialogRequest.current;
      const base: DiskVersionDialogState = {
        title: `Restore ${tab.title}`,
        source: source === "local" ? "Last local commit" : "Remote default branch",
        loading: true,
        message: null,
        current: tab.content,
        other: null,
        binary: tab.encoding === "base64",
        primary: null,
        // Only this button contacts the remote.
        secondary:
          source === "local"
            ? {
                label: "Look in remote default branch",
                run: () => void lookUpInGit(path, "remote"),
              }
            : null,
      };
      setDialog(base);
      try {
        const preview = await api.previewNoteFromGit(path, source);
        if (request !== dialogRequest.current) {
          return;
        }
        setDialog(
          preview
            ? {
                ...base,
                loading: false,
                source: `${preview.branch ?? base.source} · ${preview.commit.slice(0, 7)} · ${new Date(preview.committedAt).toLocaleString()}`,
                other: preview.content,
                binary: base.binary || preview.encoding === "base64",
                primary: {
                  label: "Restore this version",
                  run: () => {
                    closeDialog();
                    void restoreFromGit(path, preview);
                  },
                },
              }
            : {
                ...base,
                loading: false,
                message: `${base.source} does not contain ${path}.`,
              },
        );
      } catch (caught) {
        if (request === dialogRequest.current) {
          setDialog({ ...base, loading: false, message: errorMessage(caught) });
        }
      }
    },
    [closeDialog, restoreFromGit],
  );

  const resolve = useCallback(
    async (path: string, action: DiskConflictAction) => {
      const { current } = latest;
      switch (action) {
        case "compare":
          return compare(path);
        case "keep-mine":
          return keepMine(path);
        case "use-disk":
          return current.reloadTab(path);
        case "save-copy":
          return saveCopy(path);
        case "restore-git":
          return lookUpInGit(path, "local");
        case "close":
          return current.closeTabs([path]);
        case "recreate":
          return settle(path, async (tab) => {
            const note = await recreate(tab, tab);
            await current.refreshAndReindex([path]);
            return `Recreated ${path}.${note}`;
          });
        case "retry": {
          const tab = current.tabsRef.current.find(
            (candidate) => candidate.path === path,
          );
          if (tab && tabHasUnsavedChanges(tab)) {
            await current.saveTab(path, tab.content, "manual save");
          } else {
            await current.reloadOpenTabsFromDisk(
              null,
              "external",
              new Set([path]),
            );
          }
        }
      }
    },
    [compare, keepMine, lookUpInGit, recreate, saveCopy, settle],
  );

  return { dialog, closeDialog, refreshAll, refreshNow, resolve };
}
