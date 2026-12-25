import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { calendarDates, emptyClockModel, type PluginCalendarRequest, type PluginSourceControlViewModel, type PluginTimeTrackingModel } from "@denote/plugin-sdk";
import catalogJson from "../plugins/catalog.json";
import { gitCommitNewFiles } from "./lib/booleanPreference";
import { assertValidPluginCatalogEntry } from "./lib/pluginCatalog";
import { CodeIntelligenceHost } from "./plugins/codeHost";
import type {
  PluginCalendarContribution,
  PluginEmojiPickerContribution,
  PluginAutomaticLocalCommitContribution,
  PluginDiagramRendererContribution,
  PluginKanbanBoardContribution,
  PluginSensitiveToolContribution,
  PluginNoteGraphContribution,
  PluginReminderContribution,
  PluginSourceControlContribution,
  PluginStructuredViewerContribution,
  PluginTaskListContribution,
  PluginTimeTrackingContribution,
  PluginClockContribution,
} from "./plugins/workerRuntime";
import type {
  DiskPathStatus,
  FileNode,
  PluginView,
  SearchDocument,
  VaultChangedEvent,
  WorkspaceSnapshot,
} from "./types";
import type { AssistantChange } from "./lib/assistant";
import { $getRoot, $getSelection, $isRangeSelection, KEY_DOWN_COMMAND, type LexicalEditor } from "lexical";
import { syntheticEmojiPicker, syntheticEmojiPluginView } from "./lib/emoji.testFixtures";
import type { RegisterSourceUpdate } from "./lib/sourceChange";

const mockApi = vi.hoisted(() => ({
  onSyncApplied: vi.fn(async (_handler: (event: unknown) => void) => () => {}),
  onSyncStatus: vi.fn(async (_handler: (status: unknown) => void) => () => {}),
  syncStatus: vi.fn(),
  syncPutPreferences: vi.fn(),
  getAppLockStatus: vi.fn(),
  unlockAppWithPassword: vi.fn(),
  unlockAppWithDevice: vi.fn(),
  lockApp: vi.fn(),
  configureAppLock: vi.fn(),
  getRuntimeInfo: vi.fn(),
  checkForUpdate: vi.fn(),
  downloadUpdate: vi.fn(),
  discardPreparedUpdate: vi.fn(),
  installPreparedUpdate: vi.fn(),
  prepareExit: vi.fn(),
  completeExit: vi.fn(),
  getLastVault: vi.fn(),
  resolveAppLink: vi.fn(),
  importAppLinkVault: vi.fn(),
  openKnownVault: vi.fn(),
  listKnownVaultFiles: vi.fn(),
  listSearchDocuments: vi.fn(),
  listEditableDocuments: vi.fn(),
  markProjectRoot: vi.fn(),
  refreshVault: vi.fn(),
  refreshGitignoreStatus: vi.fn(),
  readNote: vi.fn(),
  readPdf: vi.fn(),
  rereadNote: vi.fn(),
  watchVault: vi.fn(),
  onVaultChanged: vi.fn(),
  inspectVaultPaths: vi.fn(),
  saveNoteDraft: vi.fn(),
  listNoteDrafts: vi.fn(),
  discardNoteDraft: vi.fn(),
  recreateNote: vi.fn(),
  saveNoteDraftCopy: vi.fn(),
  previewNoteFromGit: vi.fn(),
  duplicateFile: vi.fn(),
  recordEdit: vi.fn(),
  saveNote: vi.fn(),
  saveTabSession: vi.fn(),
  assistantState: vi.fn(),
  assistantAsk: vi.fn(),
  assistantCancel: vi.fn(),
  assistantSaveChat: vi.fn(),
  assistantReviewChanges: vi.fn(),
  assistantApplyChange: vi.fn(),
  createEntry: vi.fn(),
  renameEntry: vi.fn(),
  moveEntry: vi.fn(),
  listLinkRewriteDocuments: vi.fn(),
  finishLinkRewrite: vi.fn(),
  pluginCalendarOpenDailyNote: vi.fn(),
  pluginTimeTrackingClock: vi.fn(),
  pluginClockSample: vi.fn(),
  pluginShowNotification: vi.fn(),
  trashEntry: vi.fn(),
  setBookmark: vi.fn(),
  restoreTrashItem: vi.fn(),
  emptyTrash: vi.fn(),
  openExternalUri: vi.fn(),
  pluginAutomaticCommit: vi.fn(),
  choosePluginGitCloneDestination: vi.fn(),
  releasePluginGitCloneDestination: vi.fn().mockResolvedValue(undefined),
}));

const mockPluginController = vi.hoisted(() => ({
  plugins: [] as PluginView[],
  bundles: [],
  commands: [],
  sidebarViews: [],
  statusItems: [],
  decorations: [],
  sourceControlProviders: [] as PluginSourceControlContribution[],
  automaticLocalCommits: [] as PluginAutomaticLocalCommitContribution[],
  emojiPickers: [] as PluginEmojiPickerContribution[],
  structuredViewers: [] as PluginStructuredViewerContribution[],
  kanbanBoards: [] as PluginKanbanBoardContribution[],
  sensitiveTools: [] as PluginSensitiveToolContribution[],
  noteGraphs: [] as PluginNoteGraphContribution[],
  reminders: [] as PluginReminderContribution[],
  timeTrackers: [] as PluginTimeTrackingContribution[],
  requestTimeTracking: vi.fn(),
  clocks: [] as PluginClockContribution[],
  requestClocks: vi.fn(),
  parseReminderTargets: vi.fn(),
  queryReminders: vi.fn(),
  mutateReminders: vi.fn(),
  taskLists: [] as PluginTaskListContribution[],
  indexTaskList: vi.fn(),
  queryTaskList: vi.fn(),
  toggleTaskListItem: vi.fn(),
  calendars: [] as PluginCalendarContribution[],
  queryCalendar: vi.fn(),
  diagramRenderers: [] as PluginDiagramRendererContribution[],
  saveEmojiPreferences: vi.fn().mockResolvedValue(undefined),
  loading: false,
  busyPluginIds: new Set<string>(),
  refresh: vi.fn(),
  enable: vi.fn(),
  disable: vi.fn(),
  disableAll: vi.fn(),
  clearData: vi.fn(),
  clearCredentials: vi.fn(),
  updateSettings: vi.fn(),
  importSettings: vi.fn(),
  reloadSyncedPlugins: vi.fn().mockResolvedValue(undefined),
  reloadPlugin: vi.fn().mockResolvedValue(undefined),
  runCommand: vi.fn(),
  runSourceControlAction: vi.fn().mockResolvedValue(undefined),
  parseStructuredView: vi.fn(),
  parseKanbanBoard: vi.fn(),
  editKanbanBoard: vi.fn(),
  indexNoteGraph: vi.fn(),
  queryNoteGraph: vi.fn(),
  renderDiagram: vi.fn(),
  releaseDiagramScope: vi.fn(),
  emitNoteEvent: vi.fn(),
  invalidateActionLeases: vi.fn(),
  shutdown: vi.fn(),
  openClonedVault: (async () => {}) as (
    snapshot: unknown,
  ) => void | Promise<void>,
}));

const mockDeepLinks = vi.hoisted(() => ({
  getCurrent: vi.fn<() => Promise<string[] | null>>(),
  listener: null as ((uris: string[]) => void) | null,
  onOpenUrl: vi.fn(
    async (listener: (uris: string[]) => void): Promise<() => void> => {
      mockDeepLinks.listener = listener;
      return () => {};
    },
  ),
}));

const mockAppWindow = vi.hoisted(() => ({
  focusListener: null as ((event: { payload: boolean }) => void) | null,
  close: vi.fn().mockResolvedValue(undefined),
  onCloseRequested: vi.fn().mockResolvedValue(() => {}),
  onFocusChanged: vi.fn(),
}));

vi.mock("./lib/api", () => ({
  api: {
    ...mockApi,
    listSearchDocuments: async (paths?: string[], maxBytes?: number) => {
      const batch = paths ? await mockApi.listSearchDocuments(paths, maxBytes) : await mockApi.listSearchDocuments();
      return paths ? { ...batch, documents: batch.documents.filter((document: SearchDocument) =>
        paths.some((path) => document.path === path || document.path.startsWith(`${path}/`))) } : batch;
    },
  },
  errorMessage: (value: unknown) =>
    value instanceof Error ? value.message : String(value),
}));
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn().mockResolvedValue(() => {}),
}));
vi.mock("@tauri-apps/plugin-deep-link", () => ({
  getCurrent: mockDeepLinks.getCurrent,
  onOpenUrl: mockDeepLinks.onOpenUrl,
}));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => mockAppWindow,
}));
const mockOpener = vi.hoisted(() => ({
  openPath: vi.fn(),
  revealItemInDir: vi.fn(),
}));
const trackAppRender = vi.hoisted(() => vi.fn());
const observePdfData = vi.hoisted(() => vi.fn());
const mockComputeLinkRewriteUpdates = vi.hoisted(() => vi.fn());

vi.mock("@tauri-apps/plugin-opener", () => mockOpener);
vi.mock("./lib/linkRewriteWorker", () => ({
  computeLinkRewriteUpdates: mockComputeLinkRewriteUpdates,
}));
vi.mock("./plugins/usePlugins", () => ({
  usePlugins: (
    _reportError: unknown,
    _projectContext: unknown,
    _workspaceIdentity: unknown,
    onVaultCloned: (snapshot: unknown) => void | Promise<void>,
  ) => {
    trackAppRender();
    // The host's clone callback is captured so a test can drive the exact
    // renderer signal a cloned vault produces.
    mockPluginController.openClonedVault = onVaultCloned;
    return mockPluginController;
  },
}));
const sourceUpdate = vi.hoisted(() => vi.fn((_next: string) => false));
vi.mock("./components/PlainTextEditor", () => ({
  PlainTextEditor: ({
    filePath,
    registerSourceUpdate,
    ariaLabel,
    value,
    readOnly,
    spellCheck,
    languageOverride,
    projectMode,
    onViewportChange,
    onChange,
  }: {
    filePath: string;
    registerSourceUpdate?: RegisterSourceUpdate;
    ariaLabel: string;
    value: string;
    readOnly: boolean;
    spellCheck: boolean;
    languageOverride?: string | null;
    projectMode?: boolean;
    onViewportChange?: (viewport: unknown) => void;
    onChange: (value: string) => void;
  }) => {
    useEffect(() => registerSourceUpdate?.(filePath, sourceUpdate), [filePath, registerSourceUpdate]);
    return (
    <>
      <output data-testid="plain-editor-language">
        {languageOverride ?? "auto"}:{String(spellCheck)}:
        {projectMode ? "project" : "standard"}:
        {onViewportChange ? "tracked" : "untracked"}
      </output>
      <output aria-label={`Content of ${ariaLabel}`}>{value}</output>
      <button
        type="button"
        aria-label={`Change ${ariaLabel}`}
        disabled={readOnly}
        onClick={() => onChange(`${value} changed`)}
      >
        Change content
      </button>
    </>
    );
  },
}));
vi.mock("./components/PdfReader", () => ({
  PdfReader: ({
    title,
    data,
    searchFocusRequest,
  }: {
    title: string;
    data: Uint8Array;
    searchFocusRequest: number;
  }) => {
    observePdfData(data);
    return (
      <section aria-label={`PDF reader for ${title}`}>
        PDF bytes: {data.byteLength}
        <output aria-label="PDF search focus request">
          {searchFocusRequest}
        </output>
      </section>
    );
  },
}));
vi.mock("./components/StructuredDataViewer", () => ({
  StructuredDataViewer: ({
    path,
    source,
    expandedNodeIds,
    onExpandedNodeIdsChange,
  }: {
    path: string;
    source: string;
    expandedNodeIds?: string[];
    onExpandedNodeIdsChange: (ids: string[]) => void;
  }) => (
    <section aria-label={`Structured ${path}`}>
      <output aria-label={`Structured source ${path}`}>{source}</output>
      <output aria-label={`Expanded nodes ${path}`}>
        {(expandedNodeIds ?? []).join(",")}
      </output>
      <button
        type="button"
        onClick={() => onExpandedNodeIdsChange(["root", "root/nested"])}
      >
        Expand nested
      </button>
    </section>
  ),
}));
vi.mock("./components/KanbanBoardEditor", () => ({
  KanbanBoardEditor: ({
    path,
    source,
    onChange,
  }: {
    path: string;
    source: string;
    onChange: (source: string) => void;
  }) => (
    <section aria-label={`Kanban ${path}`}>
      <output aria-label={`Kanban source ${path}`}>{source}</output>
      <button type="button" onClick={() => onChange(`${source}\nupdated`)}>
        Update board
      </button>
    </section>
  ),
}));
vi.mock("./components/FileTree", () => ({
  FileTree: ({
    expandedPaths,
    showDotfiles,
    onMarkProject,
    nodes,
    onSelect,
    onDelete,
    onRename,
    onRequestMove,
    onSelectionChange,
  }: {
    nodes: FileNode[];
    expandedPaths: Set<string>;
    showDotfiles: boolean;
    onMarkProject?: (path: string) => void;
    onSelect?: (node: FileNode) => void;
    onDelete?: (node: FileNode) => void;
    onRename?: (node: FileNode) => void;
    onRequestMove?: (node: FileNode) => void;
    onSelectionChange?: (paths: ReadonlySet<string>) => void;
  }) => {
    const entries = [...nodes];
    for (const node of entries) {
      entries.push(...node.children);
    }
    return (
      <>
        <output data-testid="file-tree-expanded">
          {[...expandedPaths].join(",")}
        </output>
        <output data-testid="file-tree-dotfiles">
          {String(showDotfiles)}
        </output>
        {onMarkProject ? (
          <button type="button" onClick={() => onMarkProject("code")}>
            Mark synthetic project
          </button>
        ) : null}
        <button
          type="button"
          onClick={() =>
            onSelectionChange?.(new Set(entries.map((node) => node.path)))
          }
        >
          Select every synthetic entry
        </button>
        {onSelect && nodes[0] ? (
          <button type="button" onClick={() => onSelect(nodes[0])}>
            Select synthetic entry
          </button>
        ) : null}
        {entries.map((node) => (
          <div key={node.path}>
            {onSelect ? (
              <button
                type="button"
                aria-label={`Open ${node.name}`}
                onClick={() => onSelect(node)}
              >
                Open synthetic file
              </button>
            ) : null}
            {onRename ? (
              <button
                type="button"
                aria-label={`Rename ${node.name}`}
                onClick={() => onRename(node)}
              >
                Rename synthetic entry
              </button>
            ) : null}
            {onRequestMove ? (
              <button
                type="button"
                aria-label={`Move ${node.name}`}
                onClick={() => onRequestMove(node)}
              >
                Move synthetic entry
              </button>
            ) : null}
          </div>
        ))}
        {onDelete && nodes[0] ? (
          <button type="button" onClick={() => onDelete(nodes[0])}>
            Delete synthetic entry
          </button>
        ) : null}
      </>
    );
  },
}));

vi.mock("./lib/searchWorker", async () => {
  const { VaultSearchIndex } = await import("./lib/search");
  return { VaultSearchWorker: class extends VaultSearchIndex { dispose() {} } };
});

import App from "./App";

// Preload lazy editors during collection, outside hook and UI deadlines.
import "./components/MarkdownEditor";
import "@pierre/diffs/react";

const vaultChanged: { emit: ((event: VaultChangedEvent) => void) | null } = {
  emit: null,
};

function diskStatus(
  path: string,
  changes: Partial<DiskPathStatus> = {},
): DiskPathStatus {
  return {
    path,
    state: "file",
    contentHash: `${path}-hash`,
    inGitRepository: false,
    ...changes,
  };
}

function resetApp() {
  localStorage.clear();
  vi.clearAllMocks();
  mockApi.getAppLockStatus.mockResolvedValue({
    enabled: false,
    locked: false,
    passwordEnabled: false,
    deviceAuthenticationEnabled: false,
    inactivityMinutes: null,
    deviceAuthentication: { available: false, name: "Device authentication", unavailableReason: "Synthetic unsupported device." },
  });
  mockApi.getRuntimeInfo.mockResolvedValue({
    operatingSystem: "macos",
    architecture: "aarch64",
    bundleType: "app",
    updateChannel: "stable",
    updaterConfigured: false,
  });
  mockDeepLinks.listener = null;
  mockDeepLinks.getCurrent.mockResolvedValue(null);
  mockAppWindow.focusListener = null;
  mockAppWindow.onFocusChanged.mockImplementation(
    async (listener: (event: { payload: boolean }) => void) => {
      mockAppWindow.focusListener = listener;
      return () => {
        if (mockAppWindow.focusListener === listener) {
          mockAppWindow.focusListener = null;
        }
      };
    },
  );
  mockApi.listSearchDocuments.mockResolvedValue({
    documents: [],
    skippedCount: 0,
    truncated: false,
  });
  mockApi.markProjectRoot.mockResolvedValue({
    projectRoots: [],
    projectWorkspaces: [],
    suggestGitProject: false,
  });
  mockApi.refreshVault.mockResolvedValue(workspaceSnapshot([]));
  mockApi.refreshGitignoreStatus.mockResolvedValue({
    scopePaths: [],
    ignoredPaths: [],
    complete: true,
  });
  mockApi.readNote.mockImplementation(async (path: string) => ({
    path,
    content: `${path} content`,
    contentHash: `${path}-hash`,
    encoding: "utf8",
    lineEnding: "lf",
    stats: noteStats(),
  }));
  mockApi.readPdf.mockImplementation(async (path: string) => ({
    path,
    dataBase64: btoa("%PDF-1.7\nsynthetic"),
    contentHash: `${path}-hash`,
    stats: noteStats(),
  }));
  mockApi.rereadNote.mockReset().mockImplementation((path: string) => mockApi.readNote(path));
  mockApi.watchVault.mockReset().mockResolvedValue(undefined);
  mockApi.onVaultChanged.mockReset().mockImplementation(async (handler) => {
    vaultChanged.emit = handler;
    return () => {};
  });
  mockApi.inspectVaultPaths.mockReset().mockImplementation(async (paths: string[]) =>
    paths.map((path) => diskStatus(path)),
  );
  mockApi.saveNoteDraft.mockReset().mockResolvedValue(undefined);
  mockApi.listNoteDrafts.mockReset().mockResolvedValue([]);
  mockApi.discardNoteDraft.mockReset().mockResolvedValue(undefined);
  mockApi.recreateNote.mockReset();
  mockApi.saveNoteDraftCopy.mockReset();
  mockApi.previewNoteFromGit.mockReset();
  mockApi.duplicateFile.mockReset();
  mockApi.recordEdit.mockResolvedValue(noteStats());
  mockApi.saveNote.mockResolvedValue({
    path: "synthetic.txt",
    changed: true,
    savedAt: "2026-01-01T00:00:00Z",
    contentHash: "saved-hash",
    historyCount: 1,
    stats: noteStats(),
  });
  mockApi.saveTabSession.mockResolvedValue(undefined);
  mockApi.prepareExit.mockResolvedValue(undefined);
  mockApi.createEntry.mockResolvedValue(fileNode(".gitignore"));
  mockApi.renameEntry.mockReset();
  mockApi.moveEntry.mockReset();
  mockApi.setBookmark.mockReset();
  mockApi.listLinkRewriteDocuments.mockReset().mockResolvedValue({
    documents: [],
    availablePaths: [],
    skippedCount: 0,
    truncated: false,
  });
  mockApi.finishLinkRewrite.mockReset().mockResolvedValue(undefined);
  mockComputeLinkRewriteUpdates.mockReset().mockResolvedValue([]);
  mockApi.trashEntry.mockResolvedValue({
    id: 7,
    originalPath: ".gitignore",
    deletedAt: "2026-01-01T00:00:00Z",
    isDirectory: false,
  });
  mockApi.restoreTrashItem.mockResolvedValue(fileNode(".gitignore"));
  mockApi.openExternalUri.mockResolvedValue(undefined);
  mockPluginController.sourceControlProviders = [];
  mockPluginController.automaticLocalCommits = [];
  mockPluginController.emojiPickers = [];
  mockPluginController.structuredViewers = [];
  mockPluginController.kanbanBoards = [];
  mockPluginController.sensitiveTools = [];
  mockPluginController.noteGraphs = [];
  mockPluginController.taskLists = [];
  mockPluginController.indexTaskList.mockReset().mockResolvedValue(undefined);
  mockPluginController.queryTaskList.mockReset();
  mockPluginController.toggleTaskListItem.mockReset();
  mockPluginController.calendars = [];
  mockPluginController.timeTrackers = [];
  mockPluginController.clocks = [];
  mockPluginController.requestClocks.mockReset().mockResolvedValue(emptyClockModel());
  mockApi.pluginClockSample.mockReset().mockImplementation(async () => ({
    bootId: "synthetic-boot", wallTimeMs: Date.now(), monotonicMs: 0,
  }));
  mockApi.pluginShowNotification.mockReset().mockResolvedValue(undefined);
  mockPluginController.requestTimeTracking.mockReset();
  mockApi.pluginTimeTrackingClock.mockReset();
  mockPluginController.queryCalendar.mockReset();
  mockApi.pluginCalendarOpenDailyNote.mockReset();
  mockPluginController.plugins = [];
  mockPluginController.busyPluginIds = new Set();
  mockApi.listKnownVaultFiles.mockResolvedValue({ files: [], truncated: false });
  mockPluginController.runSourceControlAction.mockResolvedValue(undefined);
  mockPluginController.parseStructuredView.mockResolvedValue({
    rootId: null,
    nodes: [],
    error: null,
    notices: [],
    truncated: false,
  });
  mockPluginController.parseKanbanBoard.mockResolvedValue({
    title: "Synthetic board",
    columns: [],
    error: null,
    notices: [],
    canInitialize: false,
  });
  mockPluginController.editKanbanBoard.mockResolvedValue({
    source: "updated Kanban source",
    model: {
      title: "Synthetic board",
      columns: [],
      error: null,
      notices: [],
      canInitialize: false,
    },
  });
  mockPluginController.indexNoteGraph.mockResolvedValue(undefined);
  mockPluginController.queryNoteGraph.mockResolvedValue({
    nodes: [],
    edges: [],
    totalNotes: 0,
    matchingNotes: 0,
    totalEdges: 0,
    activeNodeId: null,
    truncated: false,
    notices: [],
  });
  mockApi.pluginAutomaticCommit.mockResolvedValue({
    status: "committed",
    message: "Committed the tracked changes.",
    commitId: "1111111111111111111111111111111111111111",
    push: null,
  });
}

async function openInNewTab(path: string) {
  const before = screen.queryByRole("button", { name: "New tab" });
  if (before && screen.queryByRole("button", { name: /^Close (?!pane)/ })) {
    await userEvent.click(before);
  }
  await userEvent.click(await screen.findByRole("button", { name: `Open ${path}` }));
  await screen.findByLabelText(`Content of Edit ${path}`);
}

async function editOpenNote(path: string) {
  await userEvent.click(screen.getByRole("button", { name: `Change Edit ${path}` }));
}

async function refocus() {
  await waitFor(() => expect(mockAppWindow.focusListener).not.toBeNull());
  await act(async () => {
    mockAppWindow.focusListener?.({ payload: true });
    await Promise.resolve();
  });
}

/** Another application wrote these files, so saves based on them are refused. */
function changeOutside(paths: string[], changes: Partial<DiskPathStatus>) {
  mockApi.inspectVaultPaths.mockImplementation(async (inspected: string[]) =>
    inspected.map((path) => diskStatus(path, paths.includes(path) ? changes : {})),
  );
  mockApi.saveNote.mockImplementation(async (path: string, ...rest: unknown[]) => {
    if (paths.includes(path) && rest[4] !== changes.contentHash) {
      throw new Error(`Save conflict: ${path} changed on disk. Reopen it before saving.`);
    }
    return {
      path, changed: true, savedAt: "2026-01-01T00:00:00Z",
      contentHash: `${path}-hash`, historyCount: 1, stats: noteStats(),
    };
  });
}

async function openConflict(changes: Partial<DiskPathStatus> = { contentHash: "outside-hash" }) {
  const snapshot = workspaceSnapshot([fileNode("draft.txt", "text"), fileNode("other.txt", "text")]);
  mockApi.getLastVault.mockResolvedValue(snapshot);
  mockApi.refreshVault.mockResolvedValue(snapshot);
  render(<App />);
  await openInNewTab("other.txt");
  await openInNewTab("draft.txt");
  changeOutside(["draft.txt"], changes);
  await editOpenNote("draft.txt");
  return screen.findByRole("region", { name: "File status for draft.txt" });
}

async function openSourceOnly(content: string) {
  const snapshot = workspaceSnapshot([fileNode("messy.md", "markdown")]);
  mockApi.getLastVault.mockResolvedValue(snapshot);
  mockApi.refreshVault.mockResolvedValue(snapshot);
  mockApi.readNote.mockImplementation(async (path: string) => ({
    path, content, contentHash: "messy-hash", encoding: "utf8", lineEnding: "lf", stats: noteStats(),
  }));
  render(<App />);
  await userEvent.click(await screen.findByRole("button", { name: "Open messy.md" }));
  return screen.findByRole("button", { name: "Sanitize" });
}

describe("finding and replacing in the open file", () => {
  beforeEach(resetApp);

  async function openDraft() {
    const snapshot = workspaceSnapshot([fileNode("draft.txt", "text"), fileNode("other.txt", "text")]);
    mockApi.getLastVault.mockResolvedValue(snapshot);
    mockApi.refreshVault.mockResolvedValue(snapshot);
    const disk = new Map([["draft.txt", "one two one"], ["other.txt", "one"]]);
    const hash = (path: string) => `${path}:${disk.get(path)}`;
    mockApi.readNote.mockImplementation(async (path: string) => ({
      path, content: disk.get(path), contentHash: hash(path), encoding: "utf8", lineEnding: "lf", stats: noteStats(),
    }));
    mockApi.saveNote.mockImplementation(async (path: string, content: string, ...rest: unknown[]) => {
      if (rest[3] !== hash(path)) throw new Error(`Save conflict: ${path} changed on disk.`);
      disk.set(path, content);
      return {
        path, changed: true, savedAt: "2026-01-01T00:00:00Z",
        contentHash: hash(path), historyCount: 1, stats: noteStats(),
      };
    });
    mockApi.listEditableDocuments.mockImplementation(async () => ({
      documents: [...disk].map(([path, content]) => ({
        path, content, contentHash: hash(path), encoding: "utf8", lineEnding: "lf",
      })),
      skippedCount: 0,
      truncated: false,
    }));
    render(<App />);
    await openInNewTab("draft.txt");
    return disk;
  }

  it("opens find and vault search from their own shortcuts", async () => {
    await openDraft();
    fireEvent.keyDown(window, { key: "f", code: "KeyF", ctrlKey: true });
    expect(await screen.findByRole("textbox", { name: "Find" })).toHaveFocus();
    expect(screen.queryByRole("textbox", { name: "Replace with" })).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "h", code: "KeyH", ctrlKey: true });
    expect(await screen.findByRole("textbox", { name: "Replace with" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "Find" })).not.toBeInTheDocument();

    fireEvent.keyDown(window, { key: "F", code: "KeyF", ctrlKey: true, shiftKey: true });
    expect(await screen.findByLabelText("Where to search")).toHaveValue("*");
    expect(screen.queryByRole("textbox", { name: "Find" })).not.toBeInTheDocument();
  });

  it("replaces straight away, and undoes it in the file", async () => {
    const disk = await openDraft();
    mockApi.refreshVault.mockClear();
    fireEvent.keyDown(window, { key: "h", code: "KeyH", ctrlKey: true });
    await userEvent.type(await screen.findByRole("textbox", { name: "Find" }), "one");
    await userEvent.type(screen.getByRole("textbox", { name: "Replace with" }), "1");
    await userEvent.click(screen.getByRole("button", { name: "Replace all" }));
    await waitFor(() => expect(disk.get("draft.txt")).toBe("1 two 1"));
    expect(disk.get("other.txt")).toBe("one");
    expect(await screen.findByLabelText("Content of Edit draft.txt")).toHaveTextContent("1 two 1");

    await userEvent.click(await screen.findByRole("button", { name: "Undo replace" }));
    await waitFor(() => expect(disk.get("draft.txt")).toBe("one two one"));
    expect(await screen.findByLabelText("Content of Edit draft.txt")).toHaveTextContent("one two one");
    await screen.findByText(/^Restored/);
    expect(mockApi.refreshVault, "replacing in one file must not read the whole vault").not.toHaveBeenCalled();
  });

  it("keeps the editor of a tab, unless its text changed while another was showing", async () => {
    await openDraft();
    const editor = () => screen.getByLabelText("Content of Edit draft.txt");
    const first = editor();
    await openInNewTab("other.txt");
    expect(first).not.toBeVisible();
    await userEvent.click(screen.getByRole("tab", { name: /draft.txt/ }));
    expect(editor()).toBe(first);
    expect(first).toBeVisible();

    await userEvent.click(screen.getByRole("tab", { name: /other.txt/ }));
    fireEvent.keyDown(window, { key: "h", code: "KeyH", ctrlKey: true });
    await userEvent.type(await screen.findByRole("textbox", { name: "Find" }), "one");
    await userEvent.type(screen.getByRole("textbox", { name: "Replace with" }), "1");
    await userEvent.click(screen.getByRole("button", { name: "Advanced options" }));
    await userEvent.click(screen.getByRole("radio", { name: "Files matching" }));
    await userEvent.type(screen.getByRole("textbox", { name: /File path pattern/ }), "^draft");
    await userEvent.click(screen.getByRole("button", { name: "Replace all" }));
    await waitFor(() => expect(first).not.toBeInTheDocument());
    await userEvent.click(screen.getByRole("tab", { name: /draft.txt/ }));
    expect(editor()).toHaveTextContent("1 two 1");
  });

  it.each([
    ["keeps an editor that can show the replacement", () => true, true],
    ["opens a new editor when the replacement needs one", () => false, false],
    ["opens a new editor when showing the replacement fails", () => { throw new Error("Synthetic failure."); }, false],
  ])("%s", async (_name, update, kept) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    sourceUpdate.mockImplementation(update);
    try {
      const disk = await openDraft();
      const first = screen.getByLabelText("Content of Edit draft.txt");
      fireEvent.keyDown(window, { key: "h", code: "KeyH", ctrlKey: true });
      await userEvent.type(await screen.findByRole("textbox", { name: "Find" }), "one");
      await userEvent.type(screen.getByRole("textbox", { name: "Replace with" }), "1");
      await userEvent.click(screen.getByRole("button", { name: "Replace all" }));
      await waitFor(() => expect(screen.getByLabelText("Content of Edit draft.txt")).toHaveTextContent("1 two 1"));
      expect(disk.get("draft.txt")).toBe("1 two 1");
      expect(sourceUpdate).toHaveBeenCalledWith("1 two 1");
      expect(screen.getByLabelText("Content of Edit draft.txt") === first).toBe(kept);
    } finally {
      sourceUpdate.mockReset().mockReturnValue(false);
      logged.mockRestore();
    }
  });

  it("changes only the files whose path matches, and never undoes over a later edit", async () => {
    const disk = await openDraft();
    fireEvent.keyDown(window, { key: "h", code: "KeyH", ctrlKey: true });
    await userEvent.type(await screen.findByRole("textbox", { name: "Find" }), "one");
    await userEvent.type(screen.getByRole("textbox", { name: "Replace with" }), "1");
    await userEvent.click(screen.getByRole("button", { name: "Advanced options" }));
    await userEvent.click(screen.getByRole("radio", { name: "Files matching" }));
    await userEvent.type(screen.getByRole("textbox", { name: /File path pattern/ }), "^other");
    await userEvent.click(screen.getByRole("button", { name: "Replace all" }));
    await waitFor(() => expect(disk.get("other.txt")).toBe("1"));
    expect(disk.get("draft.txt")).toBe("one two one");

    disk.set("other.txt", "changed later");
    await userEvent.click(await screen.findByRole("button", { name: "Undo replace" }));
    expect(await screen.findByText(/1 file could not be restored/)).toBeInTheDocument();
    expect(disk.get("other.txt")).toBe("changed later");
  });
});

describe("sanitizing a source-only note", () => {
  beforeEach(resetApp);

  it("saves the cleaned note once Rich view can read it", async () => {
    const button = await openSourceOnly("\\- one <big>two</big>\n");
    expect(mockApi.saveNote).not.toHaveBeenCalled();
    await userEvent.click(button);
    await waitFor(() => expect(mockApi.saveNote).toHaveBeenCalledWith(
      "messy.md", "- one two\n", "utf8", "lf", "sanitize", "messy-hash",
    ));
    expect(mockApi.saveNote).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Sanitize" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /Sanitize result/ })).not.toBeInTheDocument();
  });

  it("does not save an incomplete result, and resets it", async () => {
    await userEvent.click(await openSourceOnly("<big>one</big>\n\n<video src=\"a.mp4\"></video>\n"));
    const banner = await screen.findByRole("region", { name: "Sanitize result for messy.md" });
    expect(banner).toHaveTextContent("Line 3 contains unsupported HTML.");
    await act(() => new Promise((resolve) => setTimeout(resolve, 1000)));
    expect(mockApi.saveNote).not.toHaveBeenCalled();

    await userEvent.click(within(banner).getByRole("button", { name: "Reset file" }));
    expect(await screen.findByRole("button", { name: "Sanitize" })).toBeInTheDocument();
    expect(banner).not.toBeInTheDocument();
    expect(mockApi.saveNote).not.toHaveBeenCalled();
  });

  it("saves an incomplete result only when asked to keep it", async () => {
    await userEvent.click(await openSourceOnly("<big>one</big>\n\n<video src=\"a.mp4\"></video>\n"));
    await userEvent.click(await screen.findByRole("button", { name: "Keep changes" }));
    await waitFor(() => expect(mockApi.saveNote).toHaveBeenCalledWith(
      "messy.md", "one\n\n<video src=\"a.mp4\"></video>\n", "utf8", "lf", "sanitize", "messy-hash",
    ));
  });

  it("drops an undecided result when the tab closes", async () => {
    await userEvent.click(await openSourceOnly("<big>one</big>\n\n<video src=\"a.mp4\"></video>\n"));
    await screen.findByRole("button", { name: "Reset file" });
    await userEvent.click(screen.getByRole("button", { name: "Close messy.md" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Close messy.md" })).not.toBeInTheDocument();
    });
    expect(mockApi.saveNote).not.toHaveBeenCalled();
  });

  it("says so when there is nothing it can clean", async () => {
    await userEvent.click(await openSourceOnly("<video src=\"a.mp4\"></video>\n"));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sanitize found nothing it can clean in messy.md. Line 1 contains unsupported HTML.",
    );
    expect(screen.queryByRole("button", { name: "Reset file" })).not.toBeInTheDocument();
  });
});

describe("changes made outside Denote", () => {
  beforeEach(resetApp);

  it("keeps a conflicting draft without blocking other tabs, and asks before discarding it", async () => {
    const banner = await openConflict();
    expect(banner).toHaveTextContent("Your draft is not in the file yet");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mockApi.saveNoteDraft).toHaveBeenCalledWith(
      "draft.txt", "draft.txt content changed", "utf8", "lf", "draft.txt-hash",
    );

    await userEvent.click(screen.getByRole("button", { name: "Close other.txt" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Close other.txt" })).not.toBeInTheDocument();
    });

    await userEvent.click(screen.getByRole("button", { name: "Close draft.txt" }));
    let dialog = await screen.findByRole("dialog", { name: "Discard draft" });
    await userEvent.click(within(dialog).getByText("Cancel"));
    expect(screen.getByLabelText("Content of Edit draft.txt")).toHaveTextContent("content changed");
    expect(mockApi.discardNoteDraft).not.toHaveBeenCalled();

    await waitFor(() => expect(screen.getByRole("button", { name: "Keep mine" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Close draft.txt" }));
    dialog = await screen.findByRole("dialog", { name: "Discard draft" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Discard" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Close draft.txt" })).not.toBeInTheDocument();
    });
    expect(mockApi.discardNoteDraft).toHaveBeenCalledWith("draft.txt");
  });

  it("quits with a conflicting draft stored, but not when storing it fails", async () => {
    await openConflict();
    const requestClose = mockAppWindow.onCloseRequested.mock.lastCall?.[0] as (
      event: { preventDefault: () => void },
    ) => Promise<void>;
    mockApi.saveNoteDraft.mockRejectedValue(new Error("Synthetic disk full"));
    await editOpenNote("draft.txt");
    await act(() => requestClose({ preventDefault: () => {} }));
    expect(mockApi.completeExit).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent("Synthetic disk full");

    mockApi.saveNoteDraft.mockResolvedValue(undefined);
    await act(() => requestClose({ preventDefault: () => {} }));
    expect(mockApi.saveNoteDraft).toHaveBeenLastCalledWith(
      "draft.txt", "draft.txt content changed changed", "utf8", "lf", "draft.txt-hash",
    );
    expect(mockApi.completeExit).toHaveBeenCalledOnce();
  });

  it("keeps my version only after copying the version on disk", async () => {
    await openConflict();
    const order: string[] = [];
    mockApi.duplicateFile.mockImplementation(async () => {
      order.push("copy");
      return fileNode("draft copy.txt", "text");
    });
    const save = mockApi.saveNote.getMockImplementation()!;
    mockApi.saveNote.mockImplementation(async (...args: unknown[]) => {
      order.push(`save ${String(args[5])}`);
      return save(...args);
    });
    await userEvent.click(screen.getByRole("button", { name: "Keep mine" }));
    expect((await screen.findAllByText(/The other one is in draft copy.txt/)).length).toBeGreaterThan(0);
    expect(order).toEqual(["copy", "save outside-hash"]);
    expect(mockApi.discardNoteDraft).toHaveBeenCalledWith("draft.txt");
    expect(screen.queryByRole("region", { name: /File status/ })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Content of Edit draft.txt")).toHaveTextContent("draft.txt content changed");
  });

  it("saves my version as a copy and then shows the version on disk", async () => {
    await openConflict();
    mockApi.saveNoteDraftCopy.mockResolvedValue("draft copy.txt");
    mockApi.readNote.mockImplementation(async (path: string) => ({
      path, content: "outside text", contentHash: "outside-hash", encoding: "utf8", lineEnding: "lf", stats: noteStats(),
    }));
    await userEvent.click(screen.getByRole("button", { name: "Save mine as copy" }));
    await waitFor(() => {
      expect(screen.getByLabelText("Content of Edit draft.txt")).toHaveTextContent("outside text");
    });
    expect(mockApi.saveNoteDraftCopy).toHaveBeenCalledWith("draft.txt", "draft.txt content changed", "utf8", "lf");
    expect(screen.queryByRole("region", { name: /File status/ })).not.toBeInTheDocument();
  });

  it("compares both versions before replacing the draft", async () => {
    await openConflict();
    mockApi.readNote.mockImplementation(async (path: string) => ({
      path, content: "outside text", contentHash: "outside-hash", encoding: "utf8", lineEnding: "lf", stats: noteStats(),
    }));
    await userEvent.click(screen.getByRole("button", { name: "Compare…" }));
    const dialog = await screen.findByRole("dialog", { name: "draft.txt" });
    expect(await within(dialog).findByText(/- draft.txt content changed/)).toHaveAttribute("data-line", "removed");
    expect(within(dialog).getByText(/\+ outside text/)).toHaveAttribute("data-line", "added");
  });

  it("does not put an older read over text typed while the vault refreshed", async () => {
    const snapshot = workspaceSnapshot([fileNode("draft.txt", "text")]);
    mockApi.getLastVault.mockResolvedValue(snapshot);
    mockApi.refreshVault.mockResolvedValue(snapshot);
    render(<App />);
    await openInNewTab("draft.txt");
    changeOutside(["draft.txt"], { contentHash: "outside-hash" });
    let finishRead: () => void = () => {};
    mockApi.rereadNote.mockImplementation((path: string) => new Promise((resolve) => {
      finishRead = () => resolve({
        path, content: "outside text", contentHash: "outside-hash", encoding: "utf8", lineEnding: "lf", stats: noteStats(),
      });
    }));
    await refocus();
    await waitFor(() => expect(mockApi.rereadNote).toHaveBeenCalled());
    await editOpenNote("draft.txt");
    await act(async () => finishRead());
    expect(screen.getByLabelText("Content of Edit draft.txt")).toHaveTextContent("draft.txt content changed");
  });

  it("reloads an open note when the watcher reports a change, and ignores its own saves", async () => {
    const snapshot = workspaceSnapshot([fileNode("draft.txt", "text")]);
    mockApi.getLastVault.mockResolvedValue(snapshot);
    mockApi.refreshVault.mockResolvedValue(snapshot);
    render(<App />);
    await openInNewTab("draft.txt");
    const report = (paths: string[]) => act(async () => {
      vaultChanged.emit?.({ vaultPath: snapshot.vaultPath, paths, rescan: false });
      await new Promise((resolve) => window.setTimeout(resolve, 20));
    });
    await report(["draft.txt"]);
    await waitFor(() => expect(mockApi.inspectVaultPaths).toHaveBeenCalledWith(["draft.txt"], ["draft.txt"]));
    expect(mockApi.rereadNote).not.toHaveBeenCalled();
    expect(mockApi.refreshVault).not.toHaveBeenCalled();

    changeOutside(["draft.txt"], { contentHash: "outside-hash" });
    mockApi.readNote.mockImplementation(async (path: string) => ({
      path, content: "outside text", contentHash: "outside-hash", encoding: "utf8", lineEnding: "lf", stats: noteStats(),
    }));
    await report(["draft.txt"]);
    await waitFor(() => {
      expect(screen.getByLabelText("Content of Edit draft.txt")).toHaveTextContent("outside text");
    });
    expect(mockApi.refreshVault).not.toHaveBeenCalled();

    await report(["added.txt"]);
    await waitFor(() => expect(mockApi.refreshVault).toHaveBeenCalledOnce());
  });

  it("restores stored drafts, saving only the ones whose file did not change", async () => {
    const files = ["same.txt", "safe.txt", "clash.txt"].map((path) => fileNode(path, "text"));
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot(files));
    mockApi.refreshVault.mockResolvedValue(workspaceSnapshot(files));
    const draft = (path: string, content: string, baseHash: string) => ({
      path, content, baseHash, encoding: "utf8", lineEnding: "lf", updatedAt: "2026-01-01T00:00:00Z",
    });
    mockApi.listNoteDrafts.mockResolvedValue([
      draft("same.txt", "same.txt content", "older-hash"),
      draft("safe.txt", "safe draft", "safe.txt-hash"),
      draft("clash.txt", "clash draft", "older-hash"),
      draft("gone.txt", "gone draft", "older-hash"),
    ]);
    changeOutside(["gone.txt"], { state: "missing", contentHash: null, inGitRepository: true });
    const save = mockApi.saveNote.getMockImplementation()!;
    mockApi.saveNote.mockImplementation(async (...args: unknown[]) => {
      if (args[5] !== `${String(args[0])}-hash`) throw new Error("Save conflict: synthetic");
      return save(...args);
    });
    render(<App />);

    expect(await screen.findByRole("button", { name: "Close gone.txt" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close same.txt" })).not.toBeInTheDocument();
    await waitFor(() => expect(mockApi.discardNoteDraft.mock.calls.flat().sort()).toEqual(["safe.txt", "same.txt"]));
    expect(mockApi.saveNote.mock.calls.map(([path, content]) => [path, content])).toEqual([["safe.txt", "safe draft"]]);

    await userEvent.click(screen.getByRole("tab", { name: /clash.txt/ }));
    expect(screen.getByRole("region", { name: "File status for clash.txt" })).toHaveTextContent("changed outside Denote");
    expect(screen.getByLabelText("Content of Edit clash.txt")).toHaveTextContent("clash draft");
    await userEvent.click(screen.getByRole("tab", { name: /gone.txt/ }));
    expect(screen.getByRole("button", { name: "Restore from Git…" })).toBeEnabled();
  });

  it("restores a deleted note from Git only after a preview, and contacts the remote only when asked", async () => {
    await openConflict({ state: "missing", contentHash: null, inGitRepository: true });
    mockApi.previewNoteFromGit.mockImplementation(async (_path: string, source: string) =>
      source === "local" ? null : {
        content: "remote text", encoding: "utf8", lineEnding: "lf",
        commit: "0123456789abcdef0123456789abcdef01234567", committedAt: "2026-01-01T00:00:00Z", branch: "main",
      });
    mockApi.recreateNote.mockResolvedValue({ contentHash: "draft.txt-hash", setAside: null, stats: noteStats() });
    mockApi.saveNoteDraftCopy.mockResolvedValue("draft copy.txt");

    await userEvent.click(screen.getByRole("button", { name: "Restore from Git…" }));
    const dialog = await screen.findByRole("dialog", { name: "Restore draft.txt" });
    expect(await within(dialog).findByText(/does not contain draft.txt/)).toBeInTheDocument();
    expect(mockApi.previewNoteFromGit.mock.calls).toEqual([["draft.txt", "local"]]);

    await userEvent.click(within(dialog).getByRole("button", { name: "Look in remote default branch" }));
    expect(await within(dialog).findByText(/\+ remote text/)).toBeInTheDocument();
    expect(mockApi.recreateNote).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Restore this version" }));
    await waitFor(() => {
      expect(screen.getByLabelText("Content of Edit draft.txt")).toHaveTextContent("remote text");
    });
    expect(mockApi.saveNoteDraftCopy).toHaveBeenCalledWith("draft.txt", "draft.txt content changed", "utf8", "lf");
    expect(mockApi.recreateNote).toHaveBeenCalledWith("draft.txt", "remote text", "utf8", "lf");
  });

  it("refreshes the tree and open notes from the sidebar button", async () => {
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([fileNode("draft.txt", "text")]));
    mockApi.refreshVault.mockResolvedValue(
      workspaceSnapshot([fileNode("draft.txt", "text"), fileNode("added.txt", "text")]),
    );
    render(<App />);
    await openInNewTab("draft.txt");
    changeOutside(["draft.txt"], { contentHash: "outside-hash" });
    mockApi.readNote.mockImplementation(async (path: string) => ({
      path, content: "outside text", contentHash: "outside-hash", encoding: "utf8", lineEnding: "lf", stats: noteStats(),
    }));
    await userEvent.click(screen.getByRole("button", { name: "Refresh vault" }));
    expect(await screen.findByRole("button", { name: "Open added.txt" })).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByLabelText("Content of Edit draft.txt")).toHaveTextContent("outside text");
    });
  });
});

describe("App initial file-tree expansion", () => {
  beforeEach(resetApp);

  it("does not restore vaults, read files, or start plugins before app unlock", async () => {
    const user = userEvent.setup();
    const status = {
      enabled: true,
      locked: true,
      passwordEnabled: true,
      deviceAuthenticationEnabled: false,
      inactivityMinutes: null,
      deviceAuthentication: { available: false, name: "Device authentication", unavailableReason: "Synthetic unsupported device." },
    };
    mockApi.getAppLockStatus.mockResolvedValue(status);
    mockApi.unlockAppWithPassword.mockResolvedValue({ ...status, locked: false });
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([fileNode("private.txt")]));
    render(<App />);

    await waitFor(() => expect(mockApi.getAppLockStatus).toHaveBeenCalled());
    await screen.findByRole("heading", { name: "Denote is locked" });
    expect(mockApi.getLastVault).not.toHaveBeenCalled();
    expect(mockApi.readNote).not.toHaveBeenCalled();
    expect(trackAppRender).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText("App password"), "synthetic app password");
    await user.click(screen.getByRole("button", { name: "Unlock app" }));
    await waitFor(() => expect(mockApi.getLastVault).toHaveBeenCalledTimes(1));
    expect(trackAppRender).toHaveBeenCalled();
  });

  it("does not lock the app when the tab session cannot be persisted", async () => {
    const user = userEvent.setup();
    const status = {
      enabled: true, locked: false, passwordEnabled: true, deviceAuthenticationEnabled: false,
      inactivityMinutes: null,
      deviceAuthentication: { available: false, name: "Device authentication", unavailableReason: "Synthetic unsupported device." },
    };
    mockApi.getAppLockStatus.mockResolvedValue(status);
    mockApi.lockApp.mockResolvedValue({ ...status, locked: true });
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([fileNode("private.txt", "text")]));
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Open private.txt" }));
    await screen.findByRole("button", { name: "Change Edit private.txt" });
    mockApi.saveTabSession.mockRejectedValue(new Error("Synthetic tab-session write failed."));
    await user.click(screen.getByRole("button", { name: "Lock app" }));
    await waitFor(() => expect(mockApi.saveTabSession).toHaveBeenCalled());
    expect(mockApi.lockApp).not.toHaveBeenCalled();
    expect(mockPluginController.shutdown).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Change Edit private.txt" })).toBeEnabled();
  });

  it("flushes unsaved edits and stops plugins before manual app locking", async () => {
    const user = userEvent.setup();
    const status = {
      enabled: true, locked: false, passwordEnabled: true, deviceAuthenticationEnabled: false,
      inactivityMinutes: null,
      deviceAuthentication: { available: false, name: "Device authentication", unavailableReason: "Synthetic unsupported device." },
    };
    mockApi.getAppLockStatus.mockResolvedValue(status);
    mockApi.lockApp.mockResolvedValue({ ...status, locked: true });
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([fileNode("private.txt", "text")]));
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Open private.txt" }));
    // Both clicks stay in one task so autosave cannot run before the lock.
    fireEvent.click(screen.getByRole("button", { name: "Change Edit private.txt" }));
    fireEvent.click(screen.getByRole("button", { name: "Lock app" }));
    await screen.findByRole("heading", { name: "Denote is locked" });
    expect(mockApi.saveNote).toHaveBeenCalledWith(
      "private.txt", "private.txt content changed", "utf8", "lf", "flush", "private.txt-hash",
    );
    expect(mockApi.saveNote.mock.invocationCallOrder[0]).toBeLessThan(mockApi.lockApp.mock.invocationCallOrder[0]);
    expect(mockPluginController.shutdown.mock.invocationCallOrder[0]).toBeLessThan(mockApi.lockApp.mock.invocationCallOrder[0]);
    expect(screen.queryByText("private.txt content changed")).not.toBeInTheDocument();
  });

  it("downloads a signed update after startup and waits for the user to restart", async () => {
    const update = {
      version: "0.3.1",
      notes: "Synthetic release notes.",
    };
    mockApi.getRuntimeInfo.mockResolvedValue({
      operatingSystem: "macos",
      architecture: "aarch64",
      bundleType: "app",
      updateChannel: "stable",
      updaterConfigured: true,
    });
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));
    mockApi.checkForUpdate.mockResolvedValue(update);
    mockApi.downloadUpdate.mockImplementation(
      async (
        channel: string,
        expectedVersion: string,
        onProgress: (progress: {
          event: "started";
          data: { contentLength: number | null };
        }) => void,
      ) => {
        expect(channel).toBe("stable");
        expect(expectedVersion).toBe(update.version);
        onProgress({
          event: "started",
          data: { contentLength: 1024 },
        });
        return update;
      },
    );
    mockApi.installPreparedUpdate.mockResolvedValue(undefined);

    render(<App />);

    await waitFor(() => {
      expect(mockApi.downloadUpdate).toHaveBeenCalledOnce();
    });
    expect(mockApi.checkForUpdate).toHaveBeenCalledExactlyOnceWith("stable");
    expect(mockApi.prepareExit).not.toHaveBeenCalled();
    expect(mockApi.installPreparedUpdate).not.toHaveBeenCalled();
    expect(mockApi.getLastVault.mock.invocationCallOrder[0]).toBeLessThan(
      mockApi.checkForUpdate.mock.invocationCallOrder[0],
    );
    expect(mockApi.checkForUpdate.mock.invocationCallOrder[0]).toBeLessThan(
      mockApi.downloadUpdate.mock.invocationCallOrder[0],
    );

    fireEvent.click(
      await screen.findByRole("button", { name: "Restart to update" }),
    );

    await waitFor(() => {
      expect(mockApi.installPreparedUpdate).toHaveBeenCalledWith(update.version);
    });
    expect(mockApi.prepareExit).toHaveBeenCalledOnce();
    expect(mockApi.downloadUpdate.mock.invocationCallOrder[0]).toBeLessThan(
      mockApi.installPreparedUpdate.mock.invocationCallOrder[0],
    );
  });

  it("checks and downloads beta releases only after the user opts in", async () => {
    localStorage.setItem("denote-update-channel", "beta");
    const update = { version: "1.0.0-rc.1", notes: null };
    mockApi.getRuntimeInfo.mockResolvedValue({
      operatingSystem: "linux",
      architecture: "x86_64",
      bundleType: "appimage",
      updateChannel: "stable",
      updaterConfigured: true,
    });
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));
    mockApi.checkForUpdate.mockResolvedValue(update);
    mockApi.downloadUpdate.mockResolvedValue(update);

    render(<App />);

    await waitFor(() => {
      expect(mockApi.downloadUpdate).toHaveBeenCalledWith(
        "beta",
        update.version,
        expect.any(Function),
      );
    });
    expect(mockApi.checkForUpdate).toHaveBeenCalledExactlyOnceWith("beta");
    expect(
      await screen.findByRole("checkbox", { name: /Include beta releases/ }),
    ).toBeChecked();
    localStorage.removeItem("denote-update-channel");
  });

  it("opens a startup app link after restoring its current vault", async () => {
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("linked note.md", "markdown")]),
    );
    mockDeepLinks.getCurrent.mockResolvedValue([
      "denote:///synthetic-vault/linked%20note.md",
    ]);
    mockApi.resolveAppLink.mockResolvedValue({
      status: "known",
      vaultId: 7,
      vaultPath: "/synthetic-vault",
      path: "linked note.md",
    });

    render(<App />);

    await waitFor(() => {
      expect(mockApi.readNote).toHaveBeenCalledWith("linked note.md");
    });
    await screen.findByRole("tab", { name: /linked note\.md/ });
    await waitFor(() => {
      expect(screen.queryByText("Loading editor...")).not.toBeInTheDocument();
    });
    expect(mockApi.openKnownVault).not.toHaveBeenCalled();
  });

  it("switches to a known vault before opening an app-linked file", async () => {
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));
    mockDeepLinks.getCurrent.mockResolvedValue([
      "denote:///second-vault/folder/linked.md",
    ]);
    mockApi.resolveAppLink.mockResolvedValue({
      status: "known",
      vaultId: 8,
      vaultPath: "/second-vault",
      path: "folder/linked.md",
    });
    mockApi.openKnownVault.mockResolvedValue({
      ...workspaceSnapshot([
        folderNode("folder", [fileNode("folder/linked.md", "markdown")]),
      ]),
      vaultPath: "/second-vault",
      vaultName: "Second vault",
    });

    render(<App />);

    await waitFor(() => {
      expect(mockApi.openKnownVault).toHaveBeenCalledWith(8);
      expect(mockApi.readNote).toHaveBeenCalledWith("folder/linked.md");
    });
    await screen.findByRole("tab", { name: /linked\.md/ });
  });

  it("asks for the vault folder when an app-linked file is not known", async () => {
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));
    mockDeepLinks.getCurrent.mockResolvedValue([
      "denote:///imported-vault/linked.md",
    ]);
    mockApi.resolveAppLink.mockResolvedValue({ status: "importRequired" });
    mockApi.importAppLinkVault.mockResolvedValue({
      snapshot: {
        ...workspaceSnapshot([fileNode("linked.md", "markdown")]),
        vaultPath: "/imported-vault",
        vaultName: "Imported vault",
      },
      path: "linked.md",
    });

    render(<App />);

    await waitFor(() => {
      expect(mockApi.importAppLinkVault).toHaveBeenCalledWith(
        "denote:///imported-vault/linked.md",
      );
      expect(mockApi.readNote).toHaveBeenCalledWith("linked.md");
    });
  });

  it("opens only the first eight eligible top-level folders", async () => {
    const folders = Array.from({ length: 10 }, (_, index) =>
      fileNode(`folder-${index}`, "folder"),
    );
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([
        fileNode("root.md"),
        fileNode(".GIT", "folder"),
        folders[0],
        fileNode("Node_Modules", "folder"),
        ...folders.slice(1),
      ]),
    );

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId("file-tree-expanded")).toHaveTextContent(
        folders
          .slice(0, 8)
          .map(({ path }) => path)
          .join(","),
      );
    });

    expect(screen.getByTestId("file-tree-expanded")).not.toHaveTextContent(
      /\.GIT|Node_Modules/,
    );
    expect(screen.getByTestId("file-tree-dotfiles")).toHaveTextContent("true");
  });

  it("shows the active Windows vault without its verbatim path prefix", async () => {
    mockApi.getLastVault.mockResolvedValue({
      ...workspaceSnapshot([]),
      vaultPath: String.raw`\\?\C:\workspace`,
    });

    render(<App />);

    expect(
      await screen.findByText(String.raw`C:\workspace`),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(String.raw`\\?\C:\workspace`),
    ).not.toBeInTheDocument();
  });

  it("refreshes external file tree changes when the window regains focus", async () => {
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("before.md", "markdown")]),
    );
    mockApi.refreshVault.mockResolvedValue(
      workspaceSnapshot([fileNode("after.md", "markdown")]),
    );

    render(<App />);

    expect(
      await screen.findByRole("button", { name: "Open before.md" }),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(mockAppWindow.onFocusChanged).toHaveBeenCalled();
    });
    await act(async () => {
      mockAppWindow.focusListener?.({ payload: true });
      await Promise.resolve();
    });

    expect(
      await screen.findByRole("button", { name: "Open after.md" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Open before.md" }),
    ).not.toBeInTheDocument();
  });

  it("applies a sync cycle to preferences, the open vault, and affected plugins", async () => {
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("before.md", "markdown")]),
    );
    mockApi.refreshVault.mockResolvedValue(
      workspaceSnapshot([fileNode("synced.md", "markdown")]),
    );
    let applied: ((event: unknown) => void) | null = null;
    mockApi.onSyncApplied.mockImplementation(async (handler: (event: unknown) => void) => {
      applied = handler;
      return () => {};
    });
    localStorage.setItem("denote-theme", "dark");

    render(<App />);
    expect(await screen.findByRole("button", { name: "Open before.md" })).toBeInTheDocument();
    await waitFor(() => expect(applied).not.toBeNull());
    await act(async () => {
      applied?.({
        vaultRoots: ["/synthetic-other-vault", "/synthetic-vault"],
        preferences: { "denote-theme": "light", "denote-update-channel": "beta" },
        pluginIds: ["denote.synthetic"],
      });
      await Promise.resolve();
    });

    expect(await screen.findByRole("button", { name: "Open synced.md" })).toBeInTheDocument();
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem("denote-update-channel")).toBeNull();
    expect(mockPluginController.reloadSyncedPlugins).toHaveBeenCalledWith(["denote.synthetic"]);
    expect(mockApi.syncPutPreferences).not.toHaveBeenCalled();
  });

  it("refreshes a stale tree instead of reporting a removed file read error", async () => {
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("removed.md", "markdown")]),
    );
    mockApi.refreshVault.mockResolvedValue(workspaceSnapshot([]));
    mockApi.readNote.mockRejectedValueOnce(
      new Error(
        "File operation failed: The system cannot find the file specified.",
      ),
    );

    render(<App />);

    await userEvent.click(
      await screen.findByRole("button", { name: "Open removed.md" }),
    );

    expect(
      (await screen.findAllByText(/removed.md is no longer in this vault/))
        .length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByRole("button", { name: "Open removed.md" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/system cannot find the file specified/i),
    ).not.toBeInTheDocument();
  });

  it("preserves unsaved content when an external refresh removes its path", async () => {
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("draft.txt", "text")]),
    );
    mockApi.refreshVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);

    await userEvent.click(
      await screen.findByRole("button", { name: "Open draft.txt" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Change Edit draft.txt" }),
    );
    expect(screen.getByLabelText("Content of Edit draft.txt")).toHaveTextContent(
      "draft.txt content changed",
    );
    await waitFor(() => {
      expect(mockAppWindow.onFocusChanged).toHaveBeenCalled();
    });
    await act(async () => {
      mockAppWindow.focusListener?.({ payload: true });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(
        screen.queryByRole("button", { name: "Open draft.txt" }),
      ).not.toBeInTheDocument();
    });
    expect(screen.getByLabelText("Content of Edit draft.txt")).toHaveTextContent(
      "draft.txt content changed",
    );
  });

  it("closes a background tab and keeps the visible one when their files are removed outside Denote", async () => {
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("removed.txt", "text"), fileNode("visible.txt", "text")]),
    );
    mockApi.refreshVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);
    await openInNewTab("removed.txt");
    await openInNewTab("visible.txt");
    mockApi.inspectVaultPaths.mockImplementation(async (paths: string[]) =>
      paths.map((path) => diskStatus(path, { state: "missing", contentHash: null })),
    );
    await refocus();

    expect(
      (await screen.findAllByText(/whose file is no longer in this vault: removed.txt/)).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Close removed.txt" })).not.toBeInTheDocument();
    expect(screen.getByLabelText("Content of Edit visible.txt")).toHaveTextContent("visible.txt content");
    expect(
      screen.getByRole("region", { name: "File status for visible.txt" }),
    ).toHaveTextContent("This is the last version Denote read");

    mockApi.recreateNote.mockResolvedValue({ contentHash: "new-hash", setAside: null, stats: noteStats() });
    await userEvent.click(screen.getByRole("button", { name: "Recreate file" }));
    await waitFor(() => {
      expect(screen.queryByRole("region", { name: /File status/ })).not.toBeInTheDocument();
    });
    expect(mockApi.recreateNote).toHaveBeenCalledWith("visible.txt", "visible.txt content", "utf8", "lf");
  });

  it("reloads a clean tab edited outside Denote", async () => {
    const snapshot = workspaceSnapshot([fileNode("changed.txt", "text")]);
    mockApi.getLastVault.mockResolvedValue(snapshot);
    mockApi.refreshVault.mockResolvedValue(snapshot);
    mockApi.readNote
      .mockResolvedValueOnce({
        path: "changed.txt",
        content: "before",
        contentHash: "before-hash",
        encoding: "utf8",
        lineEnding: "lf",
        stats: noteStats(),
      })
      .mockResolvedValueOnce({
        path: "changed.txt",
        content: "after",
        contentHash: "after-hash",
        encoding: "utf8",
        lineEnding: "lf",
        stats: noteStats(),
      });

    render(<App />);

    await userEvent.click(
      await screen.findByRole("button", { name: "Open changed.txt" }),
    );
    expect(
      screen.getByLabelText("Content of Edit changed.txt"),
    ).toHaveTextContent("before");
    await waitFor(() => {
      expect(mockAppWindow.onFocusChanged).toHaveBeenCalled();
    });
    await act(async () => {
      mockAppWindow.focusListener?.({ payload: true });
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(
        screen.getByLabelText("Content of Edit changed.txt"),
      ).toHaveTextContent("after");
    });
  });

  it("restores a PDF in a split pane without routing it through the text editor", async () => {
    mockApi.getLastVault.mockResolvedValue(
      splitPaneSnapshot([
        fileNode("first.md"),
        fileNode("second.md"),
        fileNode("reference.pdf", "pdf"),
      ]),
    );

    render(<App />);

    expect(
      await screen.findByRole("region", {
        name: "PDF reader for reference.pdf",
      }),
    ).toHaveTextContent("PDF bytes");
    expect(mockApi.readPdf).toHaveBeenCalledWith("reference.pdf");
    expect(mockApi.readNote).not.toHaveBeenCalledWith("reference.pdf");
    expect(
      screen.getByRole("group", {
        name: "Pane 2 of 2: reference.pdf",
      }),
    ).toContainElement(
      screen.getByRole("region", {
        name: "PDF reader for reference.pdf",
      }            ),
    );
    fireEvent.click(screen.getByRole("tab", { name: /reference\.pdf/i }));
    expect(
      screen.getByRole("button", { name: "Copy active file content" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Copy active file for attachment" }),
    ).toBeEnabled();
    expect(
      screen.getByRole("button", { name: "Reload active file from disk" }),
    ).toBeEnabled();
    const otherPanePrompt = document.createElement("div");
    otherPanePrompt.className = "pdf-reader__password-dialog";
    otherPanePrompt.append(document.createElement("input"));
    document.body.append(otherPanePrompt);
    fireEvent.keyDown(window, { key: "p", code: "KeyP", ctrlKey: true });
    const palette = await screen.findByRole("dialog", {
      name: "Command palette",
    });
    fireEvent.change(within(palette).getByRole("combobox"), {
      target: { value: "Find in current PDF" },
    });
    fireEvent.keyDown(within(palette).getByRole("combobox"), { key: "Enter" });
    await waitFor(() =>
      expect(
        Number(screen.getByLabelText("PDF search focus request").textContent),
      ).toBeGreaterThan(0),
    );
    otherPanePrompt.remove();
    const pdfBytes = observePdfData.mock.calls[
      observePdfData.mock.calls.length - 1
    ]?.[0] as Uint8Array;
    fireEvent.click(
      screen.getByRole("button", { name: "Close reference.pdf" }),
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("region", {
          name: "PDF reader for reference.pdf",
        }),
      ).not.toBeInTheDocument(),
    );
    expect(pdfBytes.every((value) => value === 0)).toBe(true);
  });

  it("generates an editor-only emoji command and preserves selection through the command palette", async () => {
      const picker = syntheticEmojiPicker();
      mockPluginController.emojiPickers = [picker];
      mockPluginController.plugins = [syntheticEmojiPluginView()];
      mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([fileNode("synthetic.md")]));
      const { container } = render(<App />);
      fireEvent.click(await screen.findByRole("button", { name: "Open synthetic.md" }));
      const root = await screen.findByRole("textbox", { name: "editable markdown" });
      const editor = (root as HTMLElement & { __lexicalEditor: LexicalEditor }).__lexicalEditor;
      await act(async () => {
        root.focus();
        editor.update(() => $getRoot().getAllTextNodes()[0].select(0, 9), { discrete: true });
      });
      fireEvent.keyDown(window, { key: "p", code: "KeyP", ctrlKey: true });
      const dialog = await screen.findByRole("dialog", { name: "Command palette" });
      fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "Emoji picker" } });
      fireEvent.keyDown(within(dialog).getByRole("combobox"), { key: "Enter" });
      await screen.findByRole("dialog", { name: "Emoji picker" });
      fireEvent.click(screen.getByRole("button", { name: "Insert Smiling face" }));
      await waitFor(() => expect(container.querySelector(".denote-editor-content")).toHaveTextContent("😀.md content"));
      expect(mockPluginController.runCommand).not.toHaveBeenCalled();
      expect(mockPluginController.saveEmojiPreferences).toHaveBeenCalledWith("test.emoji", "picker", {
        recents: ["😀"], favorites: [], tone: 0,
      });
    });

  it("navigates emoji suggestions without rerendering the workspace", async () => {
    const picker = syntheticEmojiPicker();
    picker.entries[1].shortcodes = ["smirk"];
    mockPluginController.emojiPickers = [picker];
    mockPluginController.plugins = [syntheticEmojiPluginView()];
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([fileNode("synthetic.md")]));
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Open synthetic.md" }));
    const root = await screen.findByRole("textbox", { name: "editable markdown" });
    const editor = (root as HTMLElement & { __lexicalEditor: LexicalEditor }).__lexicalEditor;
    await act(async () => {
      root.focus();
      editor.update(() => $getRoot().getAllTextNodes()[0].selectEnd(), { discrete: true });
      editor.dispatchCommand(KEY_DOWN_COMMAND, new KeyboardEvent("keydown", { key: "m" }));
      editor.update(() => {
        const selection = $getSelection();
        if ($isRangeSelection(selection)) selection.insertText(" :sm");
      }, { discrete: true });
    });
    expect(screen.getByLabelText("Emoji suggestions")).toBeVisible();
    trackAppRender.mockClear();
    for (let index = 0; index < 5; index++) {
      fireEvent.keyDown(root, { key: "ArrowDown" });
      fireEvent.keyDown(root, { key: "ArrowUp" });
    }
    fireEvent.keyDown(root, { key: "Escape" });
    expect(screen.queryByLabelText("Emoji suggestions")).not.toBeInTheDocument();
    expect(trackAppRender).not.toHaveBeenCalled();
  });

  it("renders once per ordinary edit without publishing an unchanged outline", async () => {
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([fileNode("synthetic.md")]));
    const { unmount } = render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Open synthetic.md" }));
    const root = await screen.findByRole("textbox", { name: "editable markdown" });
    const editor = (root as HTMLElement & { __lexicalEditor: LexicalEditor }).__lexicalEditor;
    const type = (text: string) => editor.update(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) selection.insertText(text);
    }, { discrete: true });
    await act(async () => {
      root.focus();
      editor.update(() => $getRoot().getAllTextNodes()[0].selectEnd(), { discrete: true });
      type("a");
    });
    trackAppRender.mockClear();
    act(() => type("b"));
    expect(trackAppRender).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("keeps whole-document word segmentation off the typing path", async () => {
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("synthetic.txt", "text")]),
    );
    const { unmount } = render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Open synthetic.txt" }),
    );
    const change = await screen.findByRole("button", {
      name: "Change Edit synthetic.txt",
    });
    const segment = vi.spyOn(Intl.Segmenter.prototype, "segment");
    try {
      fireEvent.click(change);

      expect(screen.getByLabelText("Content of Edit synthetic.txt"))
        .toHaveTextContent("synthetic.txt content changed");
      expect(segment).not.toHaveBeenCalled();
    } finally {
      segment.mockRestore();
      unmount();
    }
  });

  it("updates word counts after analysis and rejects stale results while keeping edits live", async () => {
    const originalWorker = globalThis.Worker;
    const workers: AnalysisWorker[] = [];
    class AnalysisWorker extends EventTarget {
      onmessage: ((event: MessageEvent) => void) | null = null;
      postMessage = vi.fn();
      terminate = vi.fn();
      constructor() {
        super();
        workers.push(this);
      }
      complete(wordCount: string) {
        this.onmessage?.(new MessageEvent("message", {
          data: {
            wordCount,
            links: [],
            headings: [],
            symbols: [],
            minimap: [],
            incompleteHeading: false,
          },
        }));
      }
    }
    vi.stubGlobal("Worker", AnalysisWorker);
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([
        fileNode("synthetic.txt", "text"),
        fileNode("another.txt", "text"),
      ]),
    );
    const { unmount } = render(<App />);
    try {
      fireEvent.click(
        await screen.findByRole("button", { name: "Open synthetic.txt" }),
      );
      expect(await screen.findByText("counting words")).toBeInTheDocument();
      await waitFor(() => expect(workers).toHaveLength(1));
      act(() => workers[0].complete("2 words"));
      expect(screen.getByText("2 words")).toBeInTheDocument();
      expect(workers[0].terminate).toHaveBeenCalledOnce();

      fireEvent.click(screen.getByRole("button", {
        name: "Change Edit synthetic.txt",
      }));
      expect(screen.getByLabelText("Content of Edit synthetic.txt"))
        .toHaveTextContent("synthetic.txt content changed");
      expect(screen.getByText("2 words")).toBeInTheDocument();
      act(() => workers[0].complete("999 words"));
      expect(screen.queryByText("999 words")).not.toBeInTheDocument();
      await waitFor(() => expect(workers).toHaveLength(2));
      act(() => workers[1].complete("3 words"));
      expect(screen.getByText("3 words")).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: "Open another.txt" }));
      await screen.findByLabelText("Content of Edit another.txt");
      expect(screen.queryByText("3 words")).not.toBeInTheDocument();
      expect(screen.getByText("counting words")).toBeInTheDocument();
    } finally {
      unmount();
      vi.stubGlobal("Worker", originalWorker);
    }
  });

  it("keeps note-event bookkeeping off ordinary edits when no enabled plugin requests it", async () => {
    const user = userEvent.setup();
    mockPluginController.plugins = [syntheticEmojiPluginView()];
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("synthetic.txt", "text")]),
    );
    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Open synthetic.txt" }),
    );
    const change = await screen.findByRole("button", {
      name: "Change Edit synthetic.txt",
    });
    mockPluginController.emitNoteEvent.mockClear();

    await user.click(change);
    await waitFor(() =>
      expect(
        screen.getByLabelText("Content of Edit synthetic.txt"),
      ).toHaveTextContent("changed"),
    );

    expect(mockPluginController.emitNoteEvent).not.toHaveBeenCalled();
  });

  it.each(["autosave", "manual save"])("notifies code tooling only after %s successfully persists source", async (reason) => {
    const user = userEvent.setup();
    const saved = vi.spyOn(CodeIntelligenceHost.prototype, "saved").mockResolvedValue();
    let completeSave: () => void = () => { throw new Error("No synthetic save pending."); };
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([fileNode("sample.rs", "text")]));
    mockApi.saveNote.mockImplementation(() => new Promise((resolve) => {
      completeSave = () => resolve({
        path: "sample.rs", changed: true, savedAt: "2026-01-01T00:00:00Z",
        contentHash: "saved-hash", historyCount: 1, stats: noteStats(),
      });
    }));
    try {
      render(<App />);
      await user.click(await screen.findByRole("button", { name: "Open sample.rs" }));
      await user.click(await screen.findByRole("button", { name: "Change Edit sample.rs" }));
      if (reason === "manual save") {
        fireEvent.keyDown(window, { key: "s", ctrlKey: true, metaKey: true });
      }
      await waitFor(() => expect(mockApi.saveNote).toHaveBeenCalled());
      expect(saved).not.toHaveBeenCalled();
      await act(async () => completeSave());
      await waitFor(() => expect(saved).toHaveBeenCalledWith("sample.rs", "sample.rs content changed"));
    } finally {
      saved.mockRestore();
    }
  });

  it("publishes note changes when an enabled plugin requests note events", async () => {
    const user = userEvent.setup();
    const plugin = syntheticEmojiPluginView();
    plugin.catalog.manifest.permissions = [{ capability: "note-events" }];
    plugin.approvedPermissions = [{ capability: "note-events" }];
    mockPluginController.plugins = [plugin];
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("synthetic.txt", "text")]),
    );
    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Open synthetic.txt" }),
    );
    await waitFor(() =>
      expect(mockPluginController.emitNoteEvent).toHaveBeenCalledWith({
        path: "synthetic.txt",
        kind: "opened",
      }),
    );
    mockPluginController.emitNoteEvent.mockClear();

    await user.click(
      screen.getByRole("button", { name: "Change Edit synthetic.txt" }),
    );

    await waitFor(() =>
      expect(mockPluginController.emitNoteEvent).toHaveBeenCalledWith({
        path: "synthetic.txt",
        kind: "changed",
      }),
    );
  });

  it("cancels deferred save and index work when the app is unmounted", async () => {
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([fileNode("synthetic.txt", "text")]));
    const { unmount } = render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Open synthetic.txt" }));
    const change = await screen.findByRole("button", { name: "Change Edit synthetic.txt" });
    vi.useFakeTimers();
    try {
      await act(async () => fireEvent.click(change));
      unmount();
      mockApi.saveNote.mockClear();
      mockApi.listSearchDocuments.mockClear();
      await act(async () => { await vi.runOnlyPendingTimersAsync(); });
      expect(mockApi.saveNote).not.toHaveBeenCalled();
      expect(mockApi.listSearchDocuments).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not dirty or autosave Markdown when view switches normalize its whitespace", async () => {
    const user = userEvent.setup();
    const source = "# Synthetic \t\n\n[Email](mailto:mock@example.test) \t\n\n \t\n";
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("synthetic.md")]),
    );
    mockApi.readNote.mockResolvedValue({
      path: "synthetic.md",
      content: source,
      contentHash: "synthetic-whitespace-hash",
      encoding: "utf8",
      lineEnding: "crlf",
      stats: noteStats(),
    });
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Open synthetic.md" }));
    await screen.findByRole("link", { name: "Email" });
    await user.click(screen.getByRole("radio", { name: "Source mode" }));
    await user.click(screen.getByRole("radio", { name: "Rich text" }));
    await user.click(screen.getByRole("radio", { name: "Source mode" }));

    await waitFor(() => {
      const sourceView = document.querySelector(".cm-sourceView .cm-content");
      expect(sourceView?.textContent).toContain("[Email](mailto:mock@example.test)");
    });
    expect(screen.queryByLabelText("Unsaved changes")).not.toBeInTheDocument();
    expect(mockApi.recordEdit).not.toHaveBeenCalled();
    expect(mockApi.saveNote).not.toHaveBeenCalled();
  });

  it("opens emoji with the host shortcut and removes surfaces when disabled", async () => {
      mockPluginController.emojiPickers = [syntheticEmojiPicker()];
      mockPluginController.plugins = [syntheticEmojiPluginView()];
      mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([fileNode("synthetic.md")]));
      const { rerender } = render(<App />);
      fireEvent.click(await screen.findByRole("button", { name: "Open synthetic.md" }));
      const root = await screen.findByRole("textbox", { name: "editable markdown" });
      const editor = (root as HTMLElement & { __lexicalEditor: LexicalEditor }).__lexicalEditor;
      await act(async () => { root.focus(); editor.update(() => $getRoot().getAllTextNodes()[0].selectEnd(), { discrete: true }); });
      fireEvent.keyDown(window, { key: "E", ctrlKey: true, shiftKey: true });
      expect(screen.getByRole("dialog", { name: "Emoji picker" })).toBeInTheDocument();
      mockPluginController.emojiPickers = [];
      rerender(<App />);
      expect(screen.queryByRole("dialog", { name: "Emoji picker" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Emoji picker" })).not.toBeInTheDocument();
      fireEvent.keyDown(window, { key: "E", ctrlKey: true, shiftKey: true });
      expect(screen.queryByRole("dialog", { name: "Emoji picker" })).not.toBeInTheDocument();
    });
  it("reports malformed persisted emoji preferences outside render without crashing", async () => {
    const plugin = syntheticEmojiPluginView();
    plugin.settings.favorite = "{";
    mockPluginController.emojiPickers = [syntheticEmojiPicker()];
    mockPluginController.plugins = [plugin];
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([fileNode("synthetic.md")]));
    render(<App />);
    expect(await screen.findByText("Invalid emoji preferences. Reset this plugin's settings.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Open synthetic.md" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Emoji picker" })).not.toBeInTheDocument();
  });

  it("withholds pre-commit emoji contributions and immediately removes busy or disabled pickers", async () => {
    const plugin = syntheticEmojiPluginView();
    mockPluginController.emojiPickers = [syntheticEmojiPicker()];
    mockPluginController.plugins = [{ ...plugin, enabled: false, status: "installing" }];
    mockPluginController.busyPluginIds = new Set(["test.emoji"]);
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([fileNode("synthetic.md")]));
    const { rerender } = render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Open synthetic.md" }));
    await screen.findByRole("textbox", { name: "editable markdown" });
    expect(screen.queryByRole("button", { name: "Emoji picker" })).not.toBeInTheDocument();
    mockPluginController.plugins = [{ ...plugin, status: "update-available" }];
    rerender(<App />);
    expect(screen.queryByRole("button", { name: "Emoji picker" })).not.toBeInTheDocument();
    mockPluginController.busyPluginIds = new Set();
    rerender(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Emoji picker" }));
    expect(screen.getByRole("dialog", { name: "Emoji picker" })).toBeInTheDocument();
    mockPluginController.busyPluginIds = new Set(["test.emoji"]);
    rerender(<App />);
    expect(screen.queryByRole("dialog", { name: "Emoji picker" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Emoji picker" })).not.toBeInTheDocument();
    mockPluginController.busyPluginIds = new Set();
    mockPluginController.plugins = [{ ...plugin, enabled: false, status: "disabled" }];
    rerender(<App />);
    expect(screen.queryByRole("button", { name: "Emoji picker" })).not.toBeInTheDocument();
    expect(mockPluginController.saveEmojiPreferences).not.toHaveBeenCalled();
  });
  it("loads and persists the dotfile preference without reloading the vault", async () => {
    localStorage.setItem("denote-show-dotfiles", "false");
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([
        fileNode(".settings", "folder"),
        fileNode("notes", "folder"),
      ]),
    );

    render(<App />);

    await waitFor(() => {
      expect(screen.getByTestId("file-tree-dotfiles")).toHaveTextContent("false");
    });
    expect(screen.getByTestId("file-tree-expanded")).toHaveTextContent("notes");
    expect(screen.getByTestId("file-tree-expanded")).not.toHaveTextContent(
      ".settings",
    );
    expect(mockApi.getLastVault).toHaveBeenCalledTimes(1);
    const searchLoadCount = mockApi.listSearchDocuments.mock.calls.length;

    const toggle = screen.getByRole("button", {
      name: "Show dotfiles and folders",
    });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    toggle.click();

    await waitFor(() => {
      expect(screen.getByTestId("file-tree-dotfiles")).toHaveTextContent("true");
    });
    expect(localStorage.getItem("denote-show-dotfiles")).toBe("true");
    expect(
      screen.getByRole("button", { name: "Show dotfiles and folders" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(mockApi.getLastVault).toHaveBeenCalledTimes(1);
    expect(mockApi.listSearchDocuments).toHaveBeenCalledTimes(searchLoadCount);
  });

  it("changes a vault's own dotfile choice without touching the global one", async () => {
    const snapshot = workspaceSnapshot([fileNode("note.txt", "text")]);
    mockApi.getLastVault.mockResolvedValue(snapshot);
    localStorage.setItem(
      "denote-vault-dotfiles", JSON.stringify({ [snapshot.vaultPath]: false }),
    );
    render(<App />);
    await waitFor(() =>
      expect(screen.getByTestId("file-tree-dotfiles")).toHaveTextContent("false"));
    fireEvent.click(screen.getByRole("button", { name: "Show dotfiles and folders" }));
    await waitFor(() =>
      expect(screen.getByTestId("file-tree-dotfiles")).toHaveTextContent("true"));
    expect(JSON.parse(localStorage.getItem("denote-vault-dotfiles")!)).toEqual({
      [snapshot.vaultPath]: true,
    });
    expect(localStorage.getItem("denote-show-dotfiles")).toBeNull();
  });

  it("clears a selection that becomes hidden with dotfiles", async () => {
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode(".settings", "folder")]),
    );

    render(<App />);

    await screen.findByRole("button", { name: "Select synthetic entry" });
    fireEvent.click(
      screen.getByRole("button", { name: "Select synthetic entry" }),
    );
    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Rename selected item" }),
      ).toBeEnabled();
    });

    fireEvent.click(
      screen.getByRole("button", { name: "Show dotfiles and folders" }),
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: "Rename selected item" }),
      ).toBeDisabled();
    });
  });

  it("opens another file without saving a dirty tab", async () => {
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([
        fileNode("alpha.txt", "text"),
        fileNode("beta.txt", "text"),
      ]),
    );

    render(<App />);

    fireEvent.click(await screen.findByRole("button", { name: "Open alpha.txt" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Change Edit alpha.txt" }),
    );
    await waitFor(() => {
      expect(mockApi.recordEdit).toHaveBeenCalledWith("alpha.txt");
    });

    fireEvent.click(screen.getByRole("button", { name: "Open beta.txt" }));
    await waitFor(() => {
      expect(mockApi.readNote).toHaveBeenCalledWith("beta.txt");
    });
    expect(mockApi.saveNote).not.toHaveBeenCalled();
    expect(
      screen.getByRole("tab", { name: /alpha\.txt.*unsaved changes/i }),
    ).toBeInTheDocument();
  });

  describe.each(["rename", "move"] as const)("%s entry link feedback", (operation) => {
    it.each([
      {
        description: "a complete scan",
        skippedCount: 0,
        truncated: false,
        updatedCount: 0,
        suffix: "",
      },
      {
        description: "one skipped candidate",
        skippedCount: 1,
        truncated: false,
        updatedCount: 0,
        suffix: "; link scan skipped 1 file",
      },
      {
        description: "a truncated scan without skipped candidates",
        skippedCount: 0,
        truncated: true,
        updatedCount: 0,
        suffix: "; link scan reached its size limit",
      },
      {
        description: "a successful rewrite and one skipped candidate",
        skippedCount: 1,
        truncated: false,
        updatedCount: 1,
        suffix: " and updated 1 linked file; link scan skipped 1 file",
      },
      {
        description: "multiple rewrites, skipped candidates, and truncation",
        skippedCount: 2,
        truncated: true,
        updatedCount: 2,
        suffix: " and updated 2 linked files; link scan skipped 2 files and reached its size limit",
      },
    ])("reports $description without an application error", async ({
      skippedCount,
      truncated,
      updatedCount,
      suffix,
    }) => {
      const fixture = setupSyntheticEntryMutation(operation);
      const documents = Array.from({ length: updatedCount }, (_, index) =>
        linkRewriteDocument(`index-${index}.md`),
      );
      const updates = documents.map((document) => ({
        path: document.path,
        content: `[Note](${fixture.newPath}/note.txt)`,
      }));
      mockApi.listLinkRewriteDocuments.mockResolvedValue({
        documents,
        availablePaths: [
          ...documents.map((document) => document.path),
          `${fixture.newPath}/note.txt`,
        ],
        skippedCount,
        truncated,
      });
      mockComputeLinkRewriteUpdates.mockResolvedValue(updates);

      render(<App />);
      fireEvent.click(
        await screen.findByRole("button", { name: "Open note.txt" }),
      );
      await screen.findByLabelText("Content of Edit note.txt");
      await submitSyntheticEntryMutation(operation);
      if (updatedCount > 0) await answerLinkUpdate("Update links");

      await waitFor(() => {
        expectAppStatus(`${fixture.verb} drafts${suffix}`);
      });
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(screen.getByLabelText("Content of Edit note.txt")).toHaveTextContent(
        "drafts/note.txt content",
      );
      expect(mockApi.finishLinkRewrite).toHaveBeenCalledExactlyOnceWith(
        fixture.rewriteToken,
      );
      expect(fixture.mutation).toHaveBeenCalledExactlyOnceWith(
        "drafts",
        operation === "rename" ? "archive" : "storage",
      );
      for (const update of updates) {
        expect(mockApi.saveNote).toHaveBeenCalledWith(
          update.path,
          update.content,
          "utf8",
          "lf",
          "update links after move",
          `${update.path}-hash`,
        );
      }
      fireEvent.click(screen.getByRole("button", { name: "Change Edit note.txt" }));
      await waitFor(() => {
        expect(mockApi.saveNote).toHaveBeenCalledWith(
          `${fixture.newPath}/note.txt`,
          "drafts/note.txt content changed",
          "utf8",
          "lf",
          "autosave",
          "drafts/note.txt-hash",
        );
      });
    });

    it.each([
      { mode: "ask", saved: false, suffix: "; kept old links in 1 file" },
      { mode: "never", saved: false, suffix: "" },
      { mode: "always", saved: true, suffix: " and updated 1 linked file" },
    ])("follows the $mode link update choice", async ({ mode, saved, suffix }) => {
      if (mode !== "ask") localStorage.setItem("denote-link-updates", mode);
      const fixture = setupSyntheticEntryMutation(operation);
      mockApi.listLinkRewriteDocuments.mockResolvedValue({
        documents: [linkRewriteDocument("index.md")],
        availablePaths: ["index.md", `${fixture.newPath}/note.txt`],
        skippedCount: 0,
        truncated: false,
      });
      mockComputeLinkRewriteUpdates.mockResolvedValue([
        { path: "index.md", content: `[Note](${fixture.newPath}/note.txt)` },
      ]);
      render(<App />);
      await screen.findByRole("button", { name: "Open note.txt" });
      await submitSyntheticEntryMutation(operation);
      if (mode === "ask") {
        await screen.findByRole("dialog", { name: "Update links?" });
        expect(mockApi.saveNote).not.toHaveBeenCalled();
        await answerLinkUpdate("Keep old links");
      }
      await waitFor(() => expectAppStatus(`${fixture.verb} drafts${suffix}`));
      expect(mockApi.saveNote).toHaveBeenCalledTimes(saved ? 1 : 0);
      expect(mockApi.finishLinkRewrite).toHaveBeenCalledExactlyOnceWith(fixture.rewriteToken);
    });

    it("saves pending edits before changing paths and preserves the new save hash", async () => {
      const fixture = setupSyntheticEntryMutation(operation);
      render(<App />);
      fireEvent.click(
        await screen.findByRole("button", { name: "Open note.txt" }),
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "Change Edit note.txt" }),
      );
      await submitSyntheticEntryMutation(operation);

      await waitFor(() => {
        expectAppStatus(`${fixture.verb} drafts`);
      });
      expect(mockApi.saveNote).toHaveBeenCalledWith(
        "drafts/note.txt",
        "drafts/note.txt content changed",
        "utf8",
        "lf",
        expect.stringMatching(/^(?:flush|autosave)$/),
        "drafts/note.txt-hash",
      );
      expect(mockApi.saveNote.mock.invocationCallOrder[0]).toBeLessThan(
        fixture.mutation.mock.invocationCallOrder[0],
      );
      expect(screen.getByLabelText("Content of Edit note.txt")).toHaveTextContent(
        "drafts/note.txt content changed",
      );
      fireEvent.click(screen.getByRole("button", { name: "Change Edit note.txt" }));
      await waitFor(() => {
        expect(mockApi.saveNote).toHaveBeenCalledWith(
          `${fixture.newPath}/note.txt`,
          "drafts/note.txt content changed changed",
          "utf8",
          "lf",
          "autosave",
          "saved-hash",
        );
      });
    });

    it("keeps a rewrite-save conflict visible after the filesystem operation succeeds", async () => {
      const fixture = setupSyntheticEntryMutation(operation);
      const document = linkRewriteDocument("index.md");
      mockApi.listLinkRewriteDocuments.mockResolvedValue({
        documents: [document],
        availablePaths: ["index.md", `${fixture.newPath}/note.txt`],
        skippedCount: 1,
        truncated: false,
      });
      mockComputeLinkRewriteUpdates.mockResolvedValue([
        { path: "index.md", content: `[Note](${fixture.newPath}/note.txt)` },
      ]);
      const failure = new Error("Synthetic link-save conflict");
      mockApi.saveNote.mockRejectedValueOnce(failure);
      mockApi.listSearchDocuments.mockResolvedValue({
        documents: [],
        skippedCount: 1,
        truncated: false,
      });

      const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        render(<App />);
        fireEvent.click(
          await screen.findByRole("button", { name: "Open note.txt" }),
        );
        await screen.findByLabelText("Content of Edit note.txt");
        await submitSyntheticEntryMutation(operation);
        await answerLinkUpdate("Update links");

        await waitFor(() => {
          expect(screen.getByRole("alert")).toHaveTextContent(
            `${fixture.verb} drafts, but links in 1 file could not be updated.`,
          );
          expectAppStatus("Action failed");
        });
        expect(mockApi.finishLinkRewrite).toHaveBeenCalledExactlyOnceWith(
          fixture.rewriteToken,
        );
        fireEvent.click(screen.getByRole("button", { name: "Change Edit note.txt" }));
        await waitFor(() => {
          expect(mockApi.saveNote).toHaveBeenCalledWith(
            `${fixture.newPath}/note.txt`,
            "drafts/note.txt content changed",
            "utf8",
            "lf",
            "autosave",
            "drafts/note.txt-hash",
          );
        });
        expect(consoleError).toHaveBeenCalledExactlyOnceWith(
          "Unable to update links in index.md:",
          failure,
        );
      } finally {
        consoleError.mockRestore();
      }
    });

    it.each(["batch", "worker", "cleanup"] as const)(
      "reports a %s failure without reverting the open file's path",
      async (failure) => {
        const fixture = setupSyntheticEntryMutation(operation);
        const message = `Synthetic ${failure} failure`;
        if (failure === "batch") {
          mockApi.listLinkRewriteDocuments.mockRejectedValueOnce(new Error(message));
        } else if (failure === "worker") {
          mockComputeLinkRewriteUpdates.mockRejectedValueOnce(new Error(message));
        } else {
          mockApi.finishLinkRewrite.mockRejectedValueOnce(new Error(message));
        }
        mockApi.listSearchDocuments.mockResolvedValue({
          documents: [],
          skippedCount: 1,
          truncated: false,
        });

        render(<App />);
        fireEvent.click(
          await screen.findByRole("button", { name: "Open note.txt" }),
        );
        await screen.findByLabelText("Content of Edit note.txt");
        await submitSyntheticEntryMutation(operation);

        await waitFor(() => {
          expect(screen.getByRole("alert")).toHaveTextContent(`${fixture.verb} drafts`);
          expect(screen.getByRole("alert")).toHaveTextContent(message);
          expectAppStatus("Action failed");
          expect(screen.getByRole("button", { name: "Change Edit note.txt" })).toBeEnabled();
        });
        expect(mockApi.finishLinkRewrite).toHaveBeenCalledExactlyOnceWith(
          fixture.rewriteToken,
        );
        fireEvent.click(screen.getByRole("button", { name: "Change Edit note.txt" }));
        await waitFor(() => {
          expect(mockApi.saveNote).toHaveBeenCalledWith(
            `${fixture.newPath}/note.txt`,
            "drafts/note.txt content changed",
            "utf8",
            "lf",
            "autosave",
            "drafts/note.txt-hash",
          );
        });
      },
    );

    it("does not replace a refresh failure with a success summary", async () => {
      const fixture = setupSyntheticEntryMutation(operation);
      fixture.mutation.mockResolvedValue({
        path: fixture.newPath,
        rewriteToken: fixture.rewriteToken,
      });
      mockApi.refreshVault.mockRejectedValueOnce(new Error("Synthetic refresh failure"));

      render(<App />);
      fireEvent.click(
        await screen.findByRole("button", { name: "Open note.txt" }),
      );
      await screen.findByLabelText("Content of Edit note.txt");
      await submitSyntheticEntryMutation(operation);

      await waitFor(() => {
        expect(screen.getByRole("alert")).toHaveTextContent("Synthetic refresh failure");
        expectAppStatus("Action failed");
      });
      expect(mockApi.finishLinkRewrite).toHaveBeenCalledExactlyOnceWith(
        fixture.rewriteToken,
      );
    });

    it("keeps the original path when the native mutation fails", async () => {
      const fixture = setupSyntheticEntryMutation(operation);
      fixture.mutation.mockRejectedValueOnce(new Error("Synthetic mutation failure"));

      render(<App />);
      fireEvent.click(
        await screen.findByRole("button", { name: "Open note.txt" }),
      );
      await screen.findByLabelText("Content of Edit note.txt");
      await submitSyntheticEntryMutation(operation);

      expect(await screen.findByRole("alert")).toHaveTextContent("Synthetic mutation failure");
      expect(mockApi.listLinkRewriteDocuments).not.toHaveBeenCalled();
      expect(mockApi.finishLinkRewrite).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Change Edit note.txt" }));
      await waitFor(() => {
        expect(mockApi.saveNote).toHaveBeenCalledWith(
          "drafts/note.txt",
          "drafts/note.txt content changed",
          "utf8",
          "lf",
          "autosave",
          "drafts/note.txt-hash",
        );
      });
    });

    it("cancels the mutation when pending edits cannot be saved", async () => {
      const fixture = setupSyntheticEntryMutation(operation);
      mockApi.saveNote.mockRejectedValue(new Error("Synthetic save conflict"));

      render(<App />);
      fireEvent.click(
        await screen.findByRole("button", { name: "Open note.txt" }),
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "Change Edit note.txt" }),
      );
      await submitSyntheticEntryMutation(operation);

      expect(await screen.findByRole("alert")).toHaveTextContent("Synthetic save conflict");
      expect(fixture.mutation).not.toHaveBeenCalled();
      expect(mockApi.listLinkRewriteDocuments).not.toHaveBeenCalled();
      expect(mockApi.finishLinkRewrite).not.toHaveBeenCalled();
      expect(screen.getByLabelText("Content of Edit note.txt")).toHaveTextContent(
        "drafts/note.txt content changed",
      );
    });

    it("preserves both active panes and their file contents", async () => {
      const fixture = setupSyntheticEntryMutation(operation);
      const files = [
        fileNode("outside.txt", "text"),
        syntheticTextNode("drafts/left.txt"),
        syntheticTextNode("drafts/right.txt"),
      ];
      mockApi.getLastVault.mockResolvedValue({
        ...splitPaneSnapshot(files),
        tree: [files[0], folderNode("drafts", files.slice(1)), folderNode("storage", [])],
      });
      fixture.mutation.mockResolvedValue({
        path: fixture.newPath,
        rewriteToken: fixture.rewriteToken,
      });
      mockApi.refreshVault.mockResolvedValue(workspaceSnapshot([
        files[0],
        folderNode(fixture.newPath, [
          syntheticTextNode(`${fixture.newPath}/left.txt`),
          syntheticTextNode(`${fixture.newPath}/right.txt`),
        ]),
      ]));

      render(<App />);
      await screen.findByLabelText("Content of Edit left.txt");
      await screen.findByLabelText("Content of Edit right.txt");
      await submitSyntheticEntryMutation(operation);

      await waitFor(() => {
        expectAppStatus(`${fixture.verb} drafts`);
      });
      expect(screen.getByLabelText("Content of Edit left.txt")).toHaveTextContent(
        "drafts/left.txt content",
      );
      expect(screen.getByLabelText("Content of Edit right.txt")).toHaveTextContent(
        "drafts/right.txt content",
      );
      expect(screen.getByText("Pane 1 of 2")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Change Edit left.txt" }));
      fireEvent.click(screen.getByRole("button", { name: "Change Edit right.txt" }));
      await waitFor(() => {
        for (const name of ["left", "right"]) {
          expect(mockApi.saveNote).toHaveBeenCalledWith(
            `${fixture.newPath}/${name}.txt`,
            `drafts/${name}.txt content changed`,
            "utf8",
            "lf",
            "autosave",
            `drafts/${name}.txt-hash`,
          );
        }
      });
    });
  });

  it("applies a tab-local source language override without editing or saving", async () => {
    const user = userEvent.setup();
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([
        fileNode("sample.ts", "text"),
        fileNode("other.py", "text"),
      ]),
    );

    render(<App />);

    await user.click(
      await screen.findByRole("button", { name: "Open sample.ts" }),
    );
    await user.click(
      await screen.findByRole("button", {
        name: "Source language: TypeScript (Automatic)",
      }),
    );
    await user.type(
      screen.getByRole("combobox", { name: "Search source language" }),
      "plain text",
    );
    await user.click(screen.getByRole("option", { name: "Plain text" }));

    expect(
      screen.getByRole("button", {
        name: "Source language: Plain text (Override)",
      }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("plain-editor-language")).toHaveTextContent(
      "text:true",
    );
    expect(mockApi.recordEdit).not.toHaveBeenCalledWith("sample.ts");
    expect(mockApi.saveNote).not.toHaveBeenCalledWith(
      "sample.ts",
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
    );

    await user.click(screen.getByRole("button", { name: "Open other.py" }));
    expect(
      await screen.findByRole("button", {
        name: "Source language: Python (Automatic)",
      }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("plain-editor-language")).toHaveTextContent(
      "auto:false",
    );
    expect(mockApi.recordEdit).not.toHaveBeenCalledWith("other.py");
    expect(mockApi.saveNote).not.toHaveBeenCalledWith(
      "other.py",
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
    );
  });

  it("keeps global clock alerts during plugin confirmation instead of withdrawing them before consent", async () => {
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));
    const base = syntheticEmojiPluginView();
    mockPluginController.plugins = [{
      ...base, enabled: true, status: "enabled",
      approvedPermissions: [{ capability: "clocks" }, { capability: "notifications" }],
      catalog: { ...base.catalog, manifest: { ...base.catalog.manifest, id: "denote.time-tracking" } },
    }];
    mockPluginController.clocks = [{
      pluginId: "denote.time-tracking", id: "denote.time-tracking.clocks", title: "Time tracking",
    }];
    mockPluginController.requestClocks.mockResolvedValue({
      stopwatch: { status: "idle", elapsedMs: 0, recoveryNotice: null }, alarms: [], notices: [],
      countdowns: [{
        id: "synthetic-break", title: "Synthetic break", durationMs: 1_000, remainingMs: 0,
        status: "ringing", sound: false, occurrence: 1, createdAt: 1_000, updatedAt: 2_000,
        recoveryNotice: null, delivery: { status: "sent", attempts: 1, error: null },
      }],
    });
    const rendered = render(<App />);
    expect(await screen.findByRole("region", { name: "Clock alerts" })).toHaveTextContent("Synthetic break");
    mockPluginController.busyPluginIds = new Set(["denote.time-tracking"]);
    rendered.rerender(<App />);
    expect(screen.getByRole("region", { name: "Clock alerts" })).toHaveTextContent("Synthetic break");
  });

  it("offers Timer, Countdowns, Alarm, and Notes without requiring an open note for clocks", async () => {
    const user = userEvent.setup();
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));
    const base = syntheticEmojiPluginView();
    mockPluginController.plugins = [{
      ...base, enabled: true, status: "enabled",
      approvedPermissions: [{ capability: "time-tracking" }, { capability: "clocks" }, { capability: "notifications" }],
      catalog: { ...base.catalog, manifest: { ...base.catalog.manifest, id: "denote.time-tracking" } },
    }];
    mockPluginController.timeTrackers = [{
      pluginId: "denote.time-tracking", id: "denote.time-tracking.main", title: "Time tracking",
    }];
    mockPluginController.clocks = [{
      pluginId: "denote.time-tracking", id: "denote.time-tracking.clocks", title: "Time tracking",
    }];
    mockPluginController.requestTimeTracking.mockResolvedValue({
      sessions: [], activeSessionId: null, activeElsewhere: false, notices: [],
    });
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Time tracking" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Start timer" })).toBeEnabled());
    await user.click(screen.getByRole("button", { name: "Start timer" }));
    await waitFor(() => expect(mockPluginController.requestClocks).toHaveBeenCalledWith(
      "denote.time-tracking", "denote.time-tracking.clocks",
      expect.objectContaining({ mutation: { type: "stopwatch-start" } }),
    ));
    await user.click(screen.getByRole("button", { name: "Countdowns" }));
    fireEvent.change(screen.getByLabelText("Minutes"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("Seconds"), { target: { value: "5" } });
    await user.click(screen.getByLabelText("Repeat alarm sound"));
    await user.click(screen.getByRole("button", { name: "Start countdown" }));
    await waitFor(() => expect(mockPluginController.requestClocks).toHaveBeenCalledWith(
      "denote.time-tracking", "denote.time-tracking.clocks",
      expect.objectContaining({ mutation: {
        type: "countdown-create", id: expect.any(String), title: "Countdown", durationMs: 5_000, sound: false,
      } }),
    ));
    await user.click(screen.getByRole("button", { name: "Alarm" }));
    expect(screen.getByLabelText("Alarm time")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Notes" }));
    expect(screen.getByRole("region", { name: "Note time tracking" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start timer" })).toBeDisabled();
    expect(mockApi.saveNote).not.toHaveBeenCalled();
  });

  it("opens opt-in time tracking and captures only the active note's metadata without changing it", async () => {
    const user = userEvent.setup();
    const note = fileNode("project/Plan.md");
    const snapshot = workspaceSnapshot([note]);
    snapshot.projectRoots = [{
      id: "project-alpha", rootPath: "project", available: true, explicit: true, workspaceId: null,
    }];
    mockApi.getLastVault.mockResolvedValue(snapshot);
    mockApi.readNote.mockResolvedValue({
      path: note.path, content: "# Invented plan\n\n#work", contentHash: "synthetic-plan",
      encoding: "utf8", lineEnding: "lf", stats: noteStats(),
    });
    const base = syntheticEmojiPluginView();
    mockPluginController.plugins = [{
      ...base, enabled: true, status: "enabled", approvedPermissions: [{ capability: "time-tracking" }],
      catalog: { ...base.catalog, manifest: {
        ...base.catalog.manifest, id: "denote.time-tracking", permissions: [{ capability: "time-tracking" }],
      } },
    }];
    mockPluginController.timeTrackers = [{
      pluginId: "denote.time-tracking", id: "denote.time-tracking.main", title: "Time tracking",
    }];
    const model: PluginTimeTrackingModel = {
      sessions: [], activeSessionId: null, activeElsewhere: false, notices: [],
    };
    mockPluginController.requestTimeTracking.mockResolvedValue(model);
    const clock = { bootId: "synthetic-boot", wallTimeMs: 1_000, monotonicMs: 0 };
    mockApi.pluginTimeTrackingClock.mockResolvedValue(clock);
    const rendered = render(<App />);
    await user.click(await screen.findByRole("button", { name: `Open ${note.name}` }));
    await user.click(screen.getByRole("button", { name: "Time tracking" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Start timer" })).toBeEnabled());
    expect(mockPluginController.requestTimeTracking).not.toHaveBeenCalledWith(
      expect.anything(), expect.anything(), expect.objectContaining({ mutation: expect.anything() }),
    );
    await user.click(screen.getByRole("button", { name: "Start timer" }));
    await waitFor(() => expect(mockPluginController.requestTimeTracking).toHaveBeenCalledWith(
      "denote.time-tracking", "denote.time-tracking.main", {
        workspaceId: snapshot.pluginScopeId, clock,
        mutation: {
          type: "start", id: expect.any(String), description: "",
          target: { path: note.path, tags: ["work"], project: { projectId: "project-alpha", rootPath: "project" } },
        },
      },
    ));
    expect(mockApi.saveNote).not.toHaveBeenCalled();
    mockPluginController.timeTrackers = [];
    rendered.rerender(<App />);
    expect(screen.queryByRole("button", { name: "Time tracking" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Start timer" })).not.toBeInTheDocument();
  });

  it("opens calendar daily notes through the native create-or-open boundary only after an explicit action", async () => {
    const user = userEvent.setup();
    const snapshot = workspaceSnapshot([]);
    mockApi.getLastVault.mockResolvedValue(snapshot);
    const base = syntheticEmojiPluginView();
    mockPluginController.plugins = [{
      ...base, enabled: true, status: "enabled",
      approvedPermissions: [{ capability: "calendar" }],
      catalog: { ...base.catalog, manifest: {
        ...base.catalog.manifest, id: "denote.calendar", permissions: [{ capability: "calendar" }],
      } },
    }];
    mockPluginController.calendars = [{
      pluginId: "denote.calendar", id: "denote.calendar.main", title: "Calendar",
    }];
    mockPluginController.queryCalendar.mockImplementation(async (_plugin: string, _provider: string, request: PluginCalendarRequest) => ({
      days: calendarDates(request.startDate, request.endDate).map((date) => ({
        date, dailyNotePath: `Daily/${date}.md`, notes: [],
      })), notices: [], truncated: false,
    }));
    mockApi.pluginCalendarOpenDailyNote.mockResolvedValue(fileNode("Daily/2026-09-01.md"));
    mockApi.refreshVault.mockResolvedValue(workspaceSnapshot([fileNode("Daily/2026-09-01.md")]));
    const rendered = render(<App />);
    await user.click(await screen.findByRole("button", { name: "Calendar" }));
    fireEvent.change(screen.getByLabelText("Selected date"), { target: { value: "2026-09-01" } });
    expect(screen.getByLabelText("Selected date")).toHaveValue("2026-09-01");
    await waitFor(() => expect(screen.getByRole("button", { name: "Create daily note" })).toBeEnabled());
    expect(mockApi.pluginCalendarOpenDailyNote).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Create daily note" }));
    await waitFor(() => expect(mockApi.pluginCalendarOpenDailyNote).toHaveBeenCalledExactlyOnceWith(
      "denote.calendar", snapshot.vaultPath, "Daily/2026-09-01.md", "2026-09-01",
    ));
    await waitFor(() => expect(mockApi.readNote).toHaveBeenCalledWith("Daily/2026-09-01.md"));
    expect(mockApi.saveNote).not.toHaveBeenCalled();
    mockPluginController.calendars = [];
    rendered.rerender(<App />);
    expect(screen.queryByRole("grid")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Calendar" })).not.toBeInTheDocument();
  });

  it("uses the same existing-note snapshot for today's command and the calendar view", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 8, 1, 12));
    try {
      const path = "daily/2026-09-01.MD";
      const snapshot = workspaceSnapshot([fileNode(path)]);
      mockApi.getLastVault.mockResolvedValue(snapshot);
      mockApi.refreshVault.mockResolvedValue(snapshot);
      mockApi.pluginCalendarOpenDailyNote.mockResolvedValue(fileNode(path));
      const base = syntheticEmojiPluginView();
      mockPluginController.plugins = [{
        ...base, enabled: true, status: "enabled",
        approvedPermissions: [{ capability: "calendar" }],
        catalog: { ...base.catalog, manifest: {
          ...base.catalog.manifest, id: "denote.calendar", permissions: [{ capability: "calendar" }],
        } },
      }];
      mockPluginController.calendars = [{
        pluginId: "denote.calendar", id: "denote.calendar.main", title: "Calendar",
      }];
      mockPluginController.queryCalendar.mockImplementation(async (_plugin: string, _provider: string, request: PluginCalendarRequest) => ({
        days: [{
          date: request.startDate,
          dailyNotePath: request.documents.some((document) => document.path === path) ? path : `Daily/${request.startDate}.md`,
          notes: [],
        }],
        notices: [], truncated: false,
      }));
      render(<App />);
      await screen.findByRole("button", { name: "Calendar" });
      fireEvent.keyDown(window, { key: "p", code: "KeyP", ctrlKey: true });
      const palette = await screen.findByRole("dialog", { name: "Command palette" });
      fireEvent.change(within(palette).getByRole("combobox"), {
        target: { value: "Open today's daily note" },
      });
      fireEvent.keyDown(within(palette).getByRole("combobox"), { key: "Enter" });
      await waitFor(() => expect(mockApi.pluginCalendarOpenDailyNote).toHaveBeenCalledExactlyOnceWith(
        "denote.calendar", snapshot.vaultPath, path, "2026-09-01",
      ));
    } finally {
      vi.useRealTimers();
    }
  });

  it("toggles a closed Markdown task through a verified hash-preserving save", async () => {
    const user = userEvent.setup();
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("Plan.md", "markdown")]),
    );
    mockApi.listSearchDocuments.mockResolvedValue({
      documents: [
        {
          path: "Plan.md",
          title: "Plan",
          content: "# Release\n- [ ] Ship",
          contentHash: "plan-hash",
          encoding: "utf8",
          lineEnding: "lf",
          tags: [],
          kind: "markdown",
          bookmarked: false,
          lastOpenedAt: null,
        },
      ],
      skippedCount: 0,
      truncated: false,
    });
    mockApi.readNote.mockResolvedValue({
      path: "Plan.md",
      content: "# Release\n- [ ] Ship",
      contentHash: "plan-hash",
      encoding: "utf8",
      lineEnding: "lf",
      stats: noteStats(),
    });
    mockPluginController.plugins = [taskListPluginView()];
    mockPluginController.taskLists = [taskListContribution()];
    mockPluginController.queryTaskList.mockResolvedValue({
      tasks: [
        {
          id: "Plan.md:2:1",
          path: "Plan.md",
          noteTitle: "Plan",
          line: 2,
          text: "Ship",
          checked: false,
          headingPath: ["Release"],
          tags: [],
          dueDate: null,
          locator: {
            path: "Plan.md",
            sourceLine: "- [ ] Ship",
            headingPath: ["Release"],
            occurrence: 1,
            matchCount: 1,
            checked: false,
          },
        },
      ],
      totalTasks: 1,
      matchingTasks: 1,
      availableTags: [],
      truncated: false,
      notices: [],
    });
    mockPluginController.toggleTaskListItem.mockResolvedValue({
      status: "applied",
      source: "# Release\n- [x] Ship",
    });

    render(<App />);

    await user.click(
      await screen.findByRole("button", { name: "Advanced task lists" }),
    );
    await user.click(
      await screen.findByRole("checkbox", { name: "Complete Ship" }),
    );

    await waitFor(() =>
      expect(mockApi.saveNote).toHaveBeenCalledWith(
        "Plan.md",
        "# Release\n- [x] Ship",
        "utf8",
        "lf",
        "task toggle",
        "plan-hash",
      ),
    );
  });

  it("opens an enabled note graph, indexes Markdown locally, and navigates from its list", async () => {
    const user = userEvent.setup();
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([
        fileNode("Alpha.md", "markdown"),
        fileNode("Beta.md", "markdown"),
      ]),
    );
    mockApi.listSearchDocuments.mockResolvedValue({
      documents: [
        {
          path: "Alpha.md",
          title: "Alpha",
          content: "# Alpha\n[Beta](Beta.md)",
          contentHash: "alpha-hash",
          encoding: "utf8",
          lineEnding: "lf",
          tags: ["planning"],
          kind: "markdown",
          bookmarked: false,
          lastOpenedAt: null,
        },
        {
          path: "Beta.md",
          title: "Beta",
          content: "# Beta",
          contentHash: "beta-hash",
          encoding: "utf8",
          lineEnding: "lf",
          tags: [],
          kind: "markdown",
          bookmarked: false,
          lastOpenedAt: null,
        },
      ],
      skippedCount: 0,
      truncated: false,
    });
    const noteEventObserver = syntheticEmojiPluginView();
    noteEventObserver.catalog = {
      ...noteEventObserver.catalog,
      manifest: {
        ...noteEventObserver.catalog.manifest,
        id: "denote.note-event-observer",
        permissions: [{ capability: "note-events" }],
      },
    };
    noteEventObserver.approvedPermissions = [
      { capability: "note-events" },
    ];
    mockPluginController.plugins = [
      noteGraphPluginView(),
      noteEventObserver,
    ];
    mockPluginController.noteGraphs = [noteGraphContribution()];
    mockPluginController.queryNoteGraph.mockResolvedValue({
      nodes: [
        {
          id: "Alpha.md",
          path: "Alpha.md",
          title: "Alpha",
          tags: ["planning"],
          incoming: 0,
          outgoing: 1,
          orphan: false,
          distance: null,
        },
        {
          id: "Beta.md",
          path: "Beta.md",
          title: "Beta",
          tags: [],
          incoming: 1,
          outgoing: 0,
          orphan: false,
          distance: null,
        },
      ],
      edges: [{ sourceId: "Alpha.md", targetId: "Beta.md" }],
      totalNotes: 2,
      matchingNotes: 2,
      totalEdges: 1,
      activeNodeId: null,
      truncated: false,
      notices: [],
    });

    render(<App />);

    await user.click(
      await screen.findByRole("button", { name: "Open Alpha.md" }),
    );
    await user.click(
      await screen.findByRole("button", { name: "Note graph" }),
    );
    await waitFor(() =>
      expect(mockPluginController.indexNoteGraph).toHaveBeenCalledWith(
        "denote.note-graph",
        "denote.note-graph.graph",
        expect.objectContaining({ mode: "replace" }),
      ),
    );
    mockPluginController.emitNoteEvent.mockClear();
    await user.click(
      screen.getByRole("button", { name: "Open Note graph in a tab" }),
    );
    const graphTab = await screen.findByRole("tab", {
      name: "Note graph",
    });
    await waitFor(() => expect(graphTab).toHaveFocus());
    expect(screen.getByRole("button", { name: "Files" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(mockPluginController.emitNoteEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({
        path: expect.stringContaining("denote-note-graph:"),
      }),
    );
    await user.click(screen.getByRole("button", { name: "Note graph" }));
    expect(graphTab).toHaveAttribute("aria-selected", "true");
    expect(
      screen.queryByRole("button", {
        name: "Open Note graph in a tab",
      }),
    ).not.toBeInTheDocument();
    await user.click(
      await screen.findByRole("button", {
        name: "Show keyboard note list",
      }),
    );
    const beta = await screen.findByRole("button", {
      name: /Beta, Beta\.md, 1 backlink, 0 outgoing links/,
    });
    beta.focus();
    await user.keyboard("{Enter}");
    expect(mockApi.readNote).toHaveBeenCalledWith("Beta.md");
    expect(
      screen.getByRole("tab", { name: "Note graph" }),
    ).toBeInTheDocument();
    const betaTab = await screen.findByRole("tab", { name: /Beta\.md/ });
    expect(betaTab).toHaveAttribute("aria-selected", "true");
    await waitFor(() => expect(betaTab).toHaveFocus());
  });

  it("routes enabled JSON and YAML viewers without changing exact Raw source", async () => {
    const user = userEvent.setup();
    const source = "---\r\n# synthetic\r\nvalue: &value 1\r\ncopy: *value\r\n";
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("data.yaml", "text")]),
    );
    mockApi.readNote.mockResolvedValue({
      path: "data.yaml",
      content: source,
      contentHash: "yaml-hash",
      encoding: "utf8",
      lineEnding: "crlf",
      stats: noteStats(),
    });
    mockPluginController.plugins = [structuredViewerPluginView()];
    mockPluginController.structuredViewers = [structuredViewerContribution()];

    render(<App />);

    await user.click(
      await screen.findByRole("button", { name: "Open data.yaml" }),
    );
    expect(
      await screen.findByRole("region", {
        name: "Structured data.yaml",
      }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Structured" }),
    ).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Raw" }));
    expect(
      screen.getByRole("button", { name: "Raw" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByLabelText("Content of Edit data.yaml").textContent,
    ).toBe(source);
    expect(mockApi.recordEdit).not.toHaveBeenCalledWith("data.yaml");
    expect(mockApi.saveNote).not.toHaveBeenCalledWith(
      "data.yaml",
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
      expect.anything(),
    );

    await user.click(screen.getByRole("button", { name: "Structured" }));
    await screen.findByRole("region", {
      name: "Structured data.yaml",
    });
    expect(screen.getByLabelText("Structured source data.yaml").textContent).toBe(
      source,
    );
  });

  it("does not activate an update-available JSON viewer while it is disabled", async () => {
    const user = userEvent.setup();
    const source = '{"synthetic": true}\n';
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("example.json", "text")]),
    );
    mockApi.readNote.mockResolvedValue({
      path: "example.json",
      content: source,
      contentHash: "synthetic-json-hash",
      encoding: "utf8",
      lineEnding: "lf",
      stats: noteStats(),
    });
    mockPluginController.plugins = [{
      ...structuredViewerPluginView(),
      enabled: false,
      status: "update-available",
      previouslyApproved: true,
    }];
    mockPluginController.structuredViewers = [structuredViewerContribution()];
    render(<App />);

    await user.click(await screen.findByRole("button", { name: "Open example.json" }));
    expect(await screen.findByLabelText("Content of Edit example.json")).toHaveTextContent(source.trim());
    expect(screen.queryByRole("button", { name: "Structured" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Structured example.json" })).not.toBeInTheDocument();
    expect(mockPluginController.parseStructuredView).not.toHaveBeenCalled();
  });

  it("keeps structured expansion state inside its open tab and clears it when the viewer unregisters", async () => {
    const user = userEvent.setup();
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([
        fileNode("first.json", "text"),
        fileNode("second.yaml", "text"),
      ]),
    );
    mockApi.readNote.mockImplementation(async (path: string) => ({
      path,
      content: path.endsWith(".json") ? '{"nested":{"value":1}}' : "nested:\n  value: 2\n",
      contentHash: `${path}-hash`,
      encoding: "utf8" as const,
      lineEnding: "lf" as const,
      stats: noteStats(),
    }));
    mockPluginController.plugins = [structuredViewerPluginView()];
    mockPluginController.structuredViewers = [structuredViewerContribution()];
    const rendered = render(<App />);

    await user.click(
      await screen.findByRole("button", { name: "Open first.json" }),
    );
    await user.click(screen.getByRole("button", { name: "Expand nested" }));
    expect(screen.getByLabelText("Expanded nodes first.json")).toHaveTextContent(
      "root,root/nested",
    );

    await user.click(screen.getByRole("button", { name: "New tab" }));
    await user.click(screen.getByRole("button", { name: "Open second.yaml" }));
    expect(screen.getByLabelText("Expanded nodes second.yaml")).toBeEmptyDOMElement();

    await user.click(screen.getByRole("tab", { name: /first\.json/i }));
    expect(screen.getByLabelText("Expanded nodes first.json")).toHaveTextContent(
      "root,root/nested",
    );

    mockPluginController.structuredViewers = [];
    rendered.rerender(<App />);
    expect(
      await screen.findByLabelText("Content of Edit first.json"),
    ).toBeInTheDocument();

    mockPluginController.structuredViewers = [structuredViewerContribution()];
    rendered.rerender(<App />);
    expect(
      await screen.findByLabelText("Expanded nodes first.json"),
    ).toBeEmptyDOMElement();
  });

  it("routes enabled Kanban files between Board and exact Markdown source", async () => {
    const user = userEvent.setup();
    const source = [
      "<!-- denote-kanban:board:v1:start -->",
      "# Release board",
      "<!-- denote-kanban:board:end -->",
    ].join("\n");
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("Release.kanban.md")]),
    );
    mockApi.readNote.mockResolvedValue({
      path: "Release.kanban.md",
      content: source,
      contentHash: "kanban-hash",
      encoding: "utf8",
      lineEnding: "lf",
      stats: noteStats(),
    });
    mockPluginController.plugins = [kanbanPluginView()];
    mockPluginController.kanbanBoards = [kanbanBoardContribution()];

    render(<App />);

    await user.click(
      await screen.findByRole("button", { name: "Open Release.kanban.md" }),
    );
    expect(
      await screen.findByRole("region", {
        name: "Kanban Release.kanban.md",
      }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Board" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(screen.getByRole("button", { name: "Markdown" }));
    expect(
      screen.getByLabelText("Content of Edit Release.kanban.md").textContent,
    ).toBe(source);
    expect(screen.getByRole("button", { name: "Markdown" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );

    await user.click(screen.getByRole("button", { name: "Board" }));
    expect(
      screen.getByLabelText("Kanban source Release.kanban.md").textContent,
    ).toBe(source);
    expect(mockApi.recordEdit).not.toHaveBeenCalledWith("Release.kanban.md");
  });

  it("opens legacy Kanban Markdown without renaming or saving and keeps exact source after disablement", async () => {
    const user = userEvent.setup();
    const source = String.raw`\---

kanban-plugin: board

\---

\## Planned
\- \[ ] Write a synthetic example`;
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("Example tasks.md")]),
    );
    mockApi.readNote.mockResolvedValue({
      path: "Example tasks.md",
      content: source,
      contentHash: "legacy-example-hash",
      encoding: "utf8",
      lineEnding: "lf",
      stats: noteStats(),
    });
    mockPluginController.plugins = [kanbanPluginView()];
    mockPluginController.kanbanBoards = [kanbanBoardContribution()];
    const rendered = render(<App />);

    await user.click(
      await screen.findByRole("button", { name: "Open Example tasks.md" }),
    );
    expect(await screen.findByRole("region", {
      name: "Kanban Example tasks.md",
    })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Markdown" }));
    expect(screen.getByLabelText("Content of Edit Example tasks.md").textContent)
      .toBe(source);
    await user.click(screen.getByRole("button", { name: "Board" }));
    expect(screen.getByLabelText("Kanban source Example tasks.md").textContent)
      .toBe(source);
    expect(mockApi.saveNote).not.toHaveBeenCalled();
    expect(mockApi.recordEdit).not.toHaveBeenCalled();

    mockPluginController.kanbanBoards = [];
    rendered.rerender(<App />);
    expect(await screen.findByLabelText("Content of Edit Example tasks.md"))
      .toHaveTextContent(String.raw`\## Planned`);
    expect(screen.getByLabelText("Content of Edit Example tasks.md").textContent)
      .toBe(source);
    expect(screen.queryByRole("button", { name: "Board" })).not.toBeInTheDocument();
  });

  it("creates a Kanban-suffixed Markdown file from the command palette", async () => {
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));
    mockApi.createEntry.mockResolvedValue(fileNode("Sprint.kanban.md"));
    mockPluginController.plugins = [kanbanPluginView()];
    mockPluginController.kanbanBoards = [kanbanBoardContribution()];
    render(<App />);

    expect(
      await screen.findByRole("button", { name: "New file" }),
    ).toBeEnabled();
    fireEvent.keyDown(window, { key: "p", code: "KeyP", ctrlKey: true });
    const palette = await screen.findByRole("dialog", {
      name: "Command palette",
    });
    fireEvent.change(within(palette).getByRole("combobox"), {
      target: { value: "Create Kanban board" },
    });
    fireEvent.keyDown(within(palette).getByRole("combobox"), { key: "Enter" });

    const dialog = await screen.findByRole("dialog", {
      name: "Create Kanban board",
    });
    fireEvent.change(
      within(dialog).getByRole("textbox", { name: "Create Kanban board" }),
      {
        target: { value: "Sprint.md" },
      },
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Create" }));

    await waitFor(() =>
      expect(mockApi.createEntry).toHaveBeenCalledWith(
        "",
        "Sprint.kanban.md",
        false,
      ),
    );
  });

  it.each(["project", "workspace"] as const)(
    "uses the expanded source view and outline in a vault %s context",
    async (context) => {
      const snapshot = workspaceSnapshot([fileNode("sample.py", "text")]);
      if (context === "project") {
        snapshot.projectRoots = [
          {
            id: "vault-project",
            rootPath: "",
            available: true,
            explicit: true,
            workspaceId: null,
          },
        ];
      } else {
        snapshot.projectWorkspaces = [
          {
            id: "vault-workspace",
            rootPath: "",
            available: true,
          },
        ];
      }
      mockApi.getLastVault.mockResolvedValue(snapshot);

      render(<App />);
      fireEvent.click(
        await screen.findByRole("button", { name: "Open sample.py" }),
      );

      expect(
        await screen.findByRole("button", { name: "Hide outline" }),
      ).toBeEnabled();
      expect(screen.getByLabelText("Source outline")).toBeInTheDocument();
      expect(screen.getByTestId("plain-editor-language")).toHaveTextContent(
        "auto:false:project:tracked",
      );
      fireEvent.keyDown(
        screen.getByRole("separator", {
          name: "Resize document outline",
        }),
        { key: "ArrowLeft" },
      );
      expect(localStorage.getItem("denote-outline-width")).toBe("292");
      fireEvent.click(screen.getByRole("button", { name: "Hide outline" }));
      expect(
        screen.queryByRole("separator", {
          name: "Resize document outline",
        }),
      ).not.toBeInTheDocument();
      expect(screen.getByTestId("plain-editor-language")).toHaveTextContent(
        "auto:false:project:untracked",
      );
    },
  );

  it("refreshes the full ignored set after a project change", async () => {
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Mark synthetic project" })).toBeInTheDocument();
    });
    screen.getByRole("button", { name: "Mark synthetic project" }).click();

    await waitFor(() => {
      expect(mockApi.markProjectRoot).toHaveBeenCalledWith(
        "/synthetic-vault",
        "code",
      );
      expect(mockApi.refreshGitignoreStatus).toHaveBeenCalledWith(
        "/synthetic-vault",
        [],
      );
    });
  });

  it("refreshes the parent scope after creating a root .gitignore", async () => {
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "New file" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Create file" }), {
      target: { value: ".gitignore" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create" }));

    await waitFor(() => {
      expect(mockApi.createEntry).toHaveBeenCalledWith("", ".gitignore", false);
      expect(mockApi.refreshGitignoreStatus).toHaveBeenCalledWith(
        "/synthetic-vault",
        [""],
      );
    });
  });

  it("refreshes the parent scope after trashing a root .gitignore", async () => {
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode(".gitignore")]),
    );

    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete synthetic entry" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Move to trash" }),
    );

    await waitFor(() => {
      expect(mockApi.trashEntry).toHaveBeenCalledWith(".gitignore");
      expect(mockApi.refreshGitignoreStatus).toHaveBeenCalledWith(
        "/synthetic-vault",
        [""],
      );
    });
  });

  describe("with several entries selected", () => {
    async function selectAll(tree: FileNode[]) {
      mockApi.getLastVault.mockResolvedValue(workspaceSnapshot(tree));
      render(<App />);
      fireEvent.click(
        await screen.findByRole("button", { name: "Select every synthetic entry" }),
      );
      return within(await screen.findByRole("group", { name: "Selection actions" }));
    }

    it("trashes them after one confirmation and keeps the ones that failed selected", async () => {
      mockApi.trashEntry.mockImplementation(async (path: string) => {
        if (path === "b.md") throw new Error("Synthetic trash failure");
        return { id: path.charCodeAt(0), originalPath: path, deletedAt: "2026-01-01T00:00:00Z" };
      });
      const toolbar = await selectAll(["a.md", "b.md", "c.md"].map((path) => fileNode(path)));
      expect(toolbar.getByRole("status")).toHaveTextContent("3 selected");
      fireEvent.click(toolbar.getByRole("button", { name: "Delete" }));
      const dialog = await screen.findByRole("dialog", { name: "Move to trash" });
      expect(dialog).toHaveTextContent("Move 3 items to Denote Trash?");
      fireEvent.click(within(dialog).getByRole("button", { name: "Move to trash" }));

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Moved 2 items to Denote Trash. Could not move to trash “b.md”: Synthetic trash failure",
      );
      expect(mockApi.trashEntry.mock.calls).toEqual([["a.md"], ["b.md"], ["c.md"]]);
      expect(screen.queryByRole("button", { name: "Open a.md" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Open b.md" })).toBeInTheDocument();
      expect(toolbar.getByRole("status")).toHaveTextContent("1 selected");
    });

    it("keeps a selection made as soon as the vault appears", async () => {
      mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([fileNode("a.md")]));
      const observer = new MutationObserver(() => {
        const button = screen.queryByRole("button", { name: "Select every synthetic entry" });
        if (!button) return;
        observer.disconnect();
        button.click();
      });
      observer.observe(document.body, { childList: true, subtree: true });
      try {
        render(<App />);
        const toolbar = await screen.findByRole("group", { name: "Selection actions" }, { timeout: 3_000 });
        expect(within(toolbar).getByRole("status")).toHaveTextContent("1 selected");
      } finally {
        observer.disconnect();
      }
    });

    it("moves them in one batch, releasing each lock before the next move", async () => {
      const held = new Set<string>();
      mockApi.moveEntry.mockImplementation(async (path: string, parent: string) => {
        if (held.size > 0) throw new Error("Synthetic deadlock");
        held.add(`token-${path}`);
        return { path: `${parent}/${path}`, rewriteToken: `token-${path}` };
      });
      mockApi.finishLinkRewrite.mockImplementation(async (token: string) => {
        held.delete(token);
      });
      mockApi.listLinkRewriteDocuments.mockResolvedValue({
        documents: [linkRewriteDocument("index.md")],
        availablePaths: ["index.md"],
        skippedCount: 0,
        truncated: false,
      });
      mockComputeLinkRewriteUpdates.mockResolvedValue([
        { path: "index.md", content: "[Note](storage/a.md)" },
      ]);
      const toolbar = await selectAll([fileNode("a.md"), fileNode("b.md")]);
      fireEvent.click(toolbar.getByRole("button", { name: "Move to folder…" }));
      const dialog = await screen.findByRole("dialog", { name: "Move to folder" });
      fireEvent.change(within(dialog).getByRole("textbox"), { target: { value: "storage" } });
      fireEvent.click(within(dialog).getByRole("button", { name: "Move" }));
      await answerLinkUpdate("Update links");

      await waitFor(() =>
        expectAppStatus("Moved 2 items and updated 1 linked file"),
      );
      expect(mockApi.moveEntry.mock.calls).toEqual([
        ["a.md", "storage"],
        ["b.md", "storage"],
      ]);
      expect(mockComputeLinkRewriteUpdates).toHaveBeenCalledExactlyOnceWith(
        expect.anything(),
        [
          { oldPath: "a.md", newPath: "storage/a.md" },
          { oldPath: "b.md", newPath: "storage/b.md" },
        ],
        ["index.md"],
      );
      expect(held.size).toBe(0);
      expect(screen.queryByRole("group", { name: "Selection actions" })).not.toBeInTheDocument();
    });

    it("bookmarks files, skips folders, and clears the selection on request", async () => {
      const toolbar = await selectAll([folderNode("drafts", []), fileNode("a.md"), {
        ...fileNode("b.md"),
        bookmarked: true,
      }]);
      fireEvent.click(toolbar.getByRole("button", { name: "Add bookmarks" }));
      await waitFor(() =>
        expect(mockApi.setBookmark).toHaveBeenCalledExactlyOnceWith("a.md", true),
      );
      fireEvent.click(toolbar.getByRole("button", { name: "Clear selection" }));
      expect(screen.queryByRole("group", { name: "Selection actions" })).not.toBeInTheDocument();
    });
  });

  it("refreshes the parent scope after restoring a root .gitignore", async () => {
    const snapshot = workspaceSnapshot([]);
    snapshot.trash = [
      {
        id: 7,
        originalPath: ".gitignore",
        deletedAt: "2026-01-01T00:00:00Z",
        isDirectory: false,
      },
    ];
    mockApi.getLastVault.mockResolvedValue(snapshot);

    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Trash" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "Restore .gitignore" }),
    );

    await waitFor(() => {
      expect(mockApi.restoreTrashItem).toHaveBeenCalledWith(7);
      expect(mockApi.refreshGitignoreStatus).toHaveBeenCalledWith(
        "/synthetic-vault",
        [""],
      );
    });
  });

  it("empties the trash without reading every note again", async () => {
    const note = fileNode("a.md");
    const snapshot = workspaceSnapshot([note]);
    snapshot.trash = [
      { id: 7, originalPath: "synthetic.md", deletedAt: "2026-01-01T00:00:00Z", isDirectory: false },
    ];
    mockApi.getLastVault.mockResolvedValue(snapshot);
    mockApi.refreshVault.mockResolvedValue(workspaceSnapshot([note]));
    mockApi.emptyTrash.mockResolvedValue(1);

    render(<App />);
    await waitFor(() => expect(mockApi.listSearchDocuments).toHaveBeenCalled());
    fireEvent.click(await screen.findByRole("button", { name: "Trash" }));
    await act(async () => {});
    const reads = mockApi.listSearchDocuments.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Empty trash permanently" }));
    const dialog = await screen.findByRole("dialog", { name: "Empty trash permanently" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Empty trash" }));

    expect((await screen.findAllByText("Permanently deleted 1 trash item")).length).toBeGreaterThan(0);
    expect(mockApi.emptyTrash).toHaveBeenCalledOnce();
    expect(screen.getByRole("button", { name: "Empty trash permanently" })).toBeDisabled();
    expect(mockApi.listSearchDocuments).toHaveBeenCalledTimes(reads);
  });

  it("refreshes source control whenever its view opens but not before", async () => {
    const user = userEvent.setup();
    const contribution: PluginSourceControlContribution = {
      pluginId: "denote.synthetic",
      id: "git",
      title: "Synthetic Git",
      model: appSourceControlModel("Synthetic repository"),
    };
    mockPluginController.sourceControlProviders = [contribution];
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);
    const sourceControl = await screen.findByRole("button", {
      name: "Source control: Synthetic Git",
    });
    expect(
      mockPluginController.runSourceControlAction,
    ).not.toHaveBeenCalled();

    await user.click(sourceControl);

    await waitFor(() =>
      expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
        "denote.synthetic",
        "git",
        { id: "refresh" },
        "/synthetic-vault",
      ),
    );

    mockPluginController.runSourceControlAction.mockClear();
    await user.click(screen.getByRole("button", { name: "Files" }));
    await user.click(sourceControl);

    await waitFor(() =>
      expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
        "denote.synthetic",
        "git",
        { id: "refresh" },
        "/synthetic-vault",
      ),
    );
  });

  it("refreshes Git once whenever a Git vault opens", async () => {
    const model = appSourceControlModel("Synthetic repository");
    model.remoteAccess = { ...model.remoteAccess, cloneAvailable: true };
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    mockApi.getLastVault.mockResolvedValue({
      ...workspaceSnapshot([]),
      gitRepositoryRoot: true,
    });
    mockDeepLinks.getCurrent.mockResolvedValue([
      "denote:///second-vault/linked.md",
    ]);
    mockApi.resolveAppLink.mockResolvedValue({
      status: "known",
      vaultId: 8,
      vaultPath: "/second-vault",
      path: "linked.md",
    });
    mockApi.openKnownVault.mockResolvedValue({
      ...workspaceSnapshot([fileNode("linked.md", "markdown")]),
      vaultPath: "/second-vault",
      vaultName: "Second vault",
      gitRepositoryRoot: true,
    });

    render(<App />);

    await waitFor(() =>
      expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
        "denote.synthetic",
        "git",
        { id: "refresh" },
        "/second-vault",
      ),
    );
    const refreshes = () =>
      mockPluginController.runSourceControlAction.mock.calls.filter(
        ([, , action]) => (action as { id: string }).id === "refresh",
      );
    expect(refreshes().filter(([, , , vault]) => vault === "/second-vault"))
      .toHaveLength(1);
  });

  it("does not refresh Git for a vault without a repository", async () => {
    const model = appSourceControlModel("Synthetic repository");
    model.remoteAccess = { ...model.remoteAccess, cloneAvailable: true };
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);
    await screen.findByRole("button", { name: "Source control: Synthetic Git" });

    expect(mockPluginController.runSourceControlAction).not.toHaveBeenCalled();
  });

  it("opens an unresolved bare web destination as HTTPS", async () => {
    const user = userEvent.setup();
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("note.md")]),
    );
    mockApi.readNote.mockResolvedValue({
      path: "note.md",
      content: "[Profile](github.com/mbianchidev)",
      contentHash: "note-hash",
      encoding: "utf8",
      lineEnding: "lf",
      stats: noteStats(),
    });

    render(<App />);
    await user.click(
      await screen.findByRole("button", { name: "Open note.md" }),
    );
    await user.click(await screen.findByRole("link", { name: "Profile" }));

    expect(
      await screen.findByRole("heading", { name: "Allow github.com?" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("https://github.com/mbianchidev"),
    ).toBeInTheDocument();
    expect(mockApi.openExternalUri).not.toHaveBeenCalled();

    await user.click(
      screen.getByRole("button", { name: "Allow github.com" }),
    );

    await waitFor(() =>
      expect(mockApi.openExternalUri).toHaveBeenCalledWith(
        "https://github.com/mbianchidev",
      ),
    );
  });

  it("keeps a matching vault-relative destination internal", async () => {
    const user = userEvent.setup();
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([
        fileNode("note.md"),
        folderNode("notes", [fileNode("notes/plan.md")]),
      ]),
    );
    mockApi.readNote.mockImplementation(async (path: string) => ({
      path,
      content:
        path === "note.md"
          ? "[Plan](notes/plan.md)"
          : "Synthetic internal destination",
      contentHash: `${path}-hash`,
      encoding: "utf8",
      lineEnding: "lf",
      stats: noteStats(),
    }));

    render(<App />);
    await user.click(
      await screen.findByRole("button", { name: "Open note.md" }),
    );
    await user.click(await screen.findByRole("link", { name: "Plan" }));

    await waitFor(() => {
      expect(mockApi.readNote).toHaveBeenCalledWith("notes/plan.md");
    });
    expect(mockApi.openExternalUri).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("heading", { name: /Allow .*?\?/ }),
    ).not.toBeInTheDocument();
  });

  it("runs source control actions, keeps provider models live, and cleans up removed providers", async () => {
    const user = userEvent.setup();
    const contribution: PluginSourceControlContribution = {
      pluginId: "denote.synthetic",
      id: "git",
      title: "Synthetic Git",
      model: appSourceControlModel("Synthetic repository"),
    };
    mockPluginController.sourceControlProviders = [contribution];
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));

    const { rerender } = render(<App />);
    await user.click(
      await screen.findByRole("button", {
        name: "Source control: Synthetic Git",
      }),
    );
    expect(
      screen.getByRole("heading", { name: "Synthetic repository" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Refresh" }));
    expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
      "denote.synthetic",
      "git",
      { id: "refresh" },
      "/synthetic-vault",
    );

    mockPluginController.sourceControlProviders = [
      {
        ...contribution,
        model: appSourceControlModel("Updated repository"),
      },
    ];
    rerender(<App />);
    expect(
      screen.getByRole("heading", { name: "Updated repository" }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Search" }));
    expect(
      screen.getByRole("button", { name: "Search" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.queryByRole("heading", { name: "Updated repository" }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", {
        name: "Source control: Synthetic Git",
      }),
    );
    mockPluginController.sourceControlProviders = [];
    rerender(<App />);

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Files" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    });
    expect(screen.getByTestId("file-tree-expanded")).toBeInTheDocument();
  });

  it("reports source control action failures through the app error surface", async () => {
    const user = userEvent.setup();
    mockPluginController.sourceControlProviders = [
      {
        pluginId: "denote.synthetic",
        id: "git",
        title: "Synthetic Git",
        model: appSourceControlModel("Synthetic repository"),
      },
    ];
    mockPluginController.runSourceControlAction.mockRejectedValueOnce(
      new Error("Synthetic source control failure"),
    );
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);
    await user.click(
      await screen.findByRole("button", {
        name: "Source control: Synthetic Git",
      }),
    );
    await user.click(screen.getByRole("button", { name: "Refresh" }));

    expect(
      await screen.findByText("Synthetic source control failure"),
    ).toBeInTheDocument();
  });

  it("keeps a signing passphrase host-only when committing", async () => {
    const user = userEvent.setup();
    const snapshot = workspaceSnapshot([]);
    const model = appSourceControlModel("Synthetic repository");
    model.resourceGroups = [
      {
        kind: "staged",
        label: "Staged changes",
        resources: [
          {
            path: "notes/signed.md",
            status: "modified",
            additions: 1,
            deletions: 0,
            binary: false,
          },
        ],
      },
    ];
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    mockApi.getLastVault.mockResolvedValue(snapshot);
    mockApi.refreshVault.mockResolvedValue(snapshot);

    render(<App />);
    await user.click(
      await screen.findByRole("button", {
        name: "Source control: Synthetic Git",
      }),
    );
    await user.type(screen.getByLabelText("Commit message"), "Signed change");
    await user.type(
      screen.getByLabelText(/Signing passphrase/),
      "synthetic-passphrase",
    );
    await user.click(
      screen.getByRole("button", { name: "Commit" }),
    );

    await waitFor(() => {
      expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
        "denote.synthetic",
        "git",
        { id: "commit", values: { message: "Signed change", sign: true } },
        "/synthetic-vault",
        { gitSigningPassphrase: "synthetic-passphrase" },
      );
    });
  });

  it("opens a file a source control row names, in the focused pane", async () => {
    const user = userEvent.setup();
    const model = appSourceControlModel("Synthetic repository");
    model.resourceGroups = [
      {
        kind: "unstaged",
        label: "Changes",
        resources: [
          {
            path: "notes/changed.md",
            status: "modified",
            additions: 1,
            deletions: 0,
            binary: false,
          },
        ],
      },
    ];
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    // Two panes, so opening has to reach the focused one rather than either.
    mockApi.getLastVault.mockResolvedValue(
      splitPaneSnapshot([
        fileNode("first.txt", "text"),
        fileNode("second.txt", "text"),
        fileNode("third.txt", "text"),
        folderNode("notes", [fileNode("notes/changed.md")]),
      ]),
    );

    render(<App />);
    await user.click(
      await screen.findByRole("button", {
        name: "Source control: Synthetic Git",
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Open file notes/changed.md" }),
    );

    await waitFor(() => {
      expect(mockApi.readNote).toHaveBeenCalledWith("notes/changed.md");
    });
    // The provider named a repository-relative path, and that is the only
    // thing the host ever used: no absolute path was built or opened.
    expect(mockOpener.openPath).not.toHaveBeenCalled();
    expect(mockOpener.revealItemInDir).not.toHaveBeenCalled();
    for (const [path] of mockApi.readNote.mock.calls) {
      expect(path).not.toContain("/synthetic-vault");
    }
    const focusedPane = document.querySelector("[data-pane-id='pane-1']");
    expect(focusedPane).not.toBeNull();
    expect(
      within(focusedPane as HTMLElement).getByRole("button", {
        name: "Close notes/changed.md",
      }),
    ).toBeInTheDocument();
  });

  it("opens a loaded source-control patch as a temporary .diff editor tab", async () => {
    const model = appSourceControlModel("Synthetic repository");
    model.selectedView = { kind: "diff", path: "notes/draft.md" };
    model.diffSource = { kind: "index" };
    model.diffFiles = [
      {
        path: "notes/draft.md",
        previousPath: null,
        status: "modified",
        additions: 1,
        deletions: 1,
        binary: false,
        hunks: [
          {
            header: "@@ -1,1 +1,1 @@",
            oldStart: 1,
            oldLines: 1,
            newStart: 1,
            newLines: 1,
            lines: [
              {
                kind: "deletion",
                oldLineNumber: 1,
                newLineNumber: null,
                content: "old",
              },
              {
                kind: "addition",
                oldLineNumber: null,
                newLineNumber: 1,
                content: "new",
              },
            ],
          },
        ],
      },
    ];
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([
        folderNode("notes", [fileNode("notes/draft.md", "markdown")]),
      ]),
    );

    render(<App />);

    const close = await screen.findByRole("button", {
      name: "Close draft.staged.diff",
    });
    expect(
      screen.getByRole("region", { name: "Diff draft.staged.diff" }),
    ).toBeInTheDocument();
    await userEvent.setup().click(close);
    expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
      "denote.synthetic",
      "git",
      { id: "close-diff" },
      "/synthetic-vault",
    );
  });

  it("says so when a file a commit names is no longer in the vault", async () => {
    const user = userEvent.setup();
    const model = appSourceControlModel("Synthetic repository");
    model.selectedTab = "history";
    model.selectedView = { kind: "commit", commitId: "commit-1" };
    const commit = {
      id: "commit-1",
      shortId: "abc1234",
      summary: "Rename and delete synthetic notes",
      authorName: "Example Author",
      authoredAt: "2026-01-01T00:00:00Z",
      parentIds: [],
      refs: [],
    };
    model.history = [commit];
    model.commitDetail = {
      commit,
      limitation: null,
      files: [
        {
          path: "notes/new name.md",
          previousPath: "notes/old name.md",
          status: "renamed",
          additions: 0,
          deletions: 0,
          binary: false,
          hunks: [],
        },
        {
          path: "notes/vanished.md",
          previousPath: null,
          status: "modified",
          additions: 1,
          deletions: 1,
          binary: false,
          hunks: [],
        },
      ],
    };
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    // Only the renamed file's current path still exists on disk.
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([
        folderNode("notes", [fileNode("notes/new name.md")]),
      ]),
    );

    render(<App />);
    await user.click(
      await screen.findByRole("button", {
        name: "Source control: Synthetic Git",
      }),
    );

    // A rename is navigated by the name the file has now, never the one it
    // had before the commit.
    expect(
      screen.queryByRole("button", { name: "Open file notes/old name.md" }),
    ).not.toBeInTheDocument();
    await user.click(
      screen.getAllByRole("button", {
        name: "Open file notes/new name.md",
      })[0],
    );
    await waitFor(() => {
      expect(mockApi.readNote).toHaveBeenCalledWith("notes/new name.md");
    });

    await user.click(
      screen.getByRole("button", { name: "Open file notes/vanished.md" }),
    );
    expect(
      await screen.findByText(
        /Denote could not open notes\/vanished.md because it is no longer in this vault/,
      ),
    ).toBeInTheDocument();
    expect(mockApi.readNote).not.toHaveBeenCalledWith("notes/vanished.md");
  });

  it("resolves a project-scoped path inside the project, and refuses one that leaves the vault", async () => {
    const user = userEvent.setup();
    const model = appSourceControlModel("Synthetic repository");
    model.resourceGroups = [
      {
        kind: "unstaged",
        label: "Changes",
        resources: [
          {
            path: "alpha.txt",
            status: "modified",
            additions: 1,
            deletions: 0,
            binary: false,
          },
          {
            path: "../outside.md",
            status: "modified",
            additions: 1,
            deletions: 0,
            binary: false,
          },
        ],
      },
    ];
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    const snapshot = workspaceSnapshot([
      folderNode("code", [fileNode("code/alpha.txt", "text")]),
    ]);
    mockApi.getLastVault.mockResolvedValue({
      ...snapshot,
      restoreTabs: true,
      tabSession: {
        tabs: [{ path: "code/alpha.txt", groupId: null }],
        groups: [],
        activePath: "code/alpha.txt",
        panes: [
          {
            id: "pane-1",
            tabs: [{ path: "code/alpha.txt", groupId: null }],
            groups: [],
            activePath: "code/alpha.txt",
          },
        ],
        layout: { kind: "horizontal", sizes: [1] },
        focusedPaneId: "pane-1",
      },
      projectRoots: [
        {
          id: "project-1",
          rootPath: "code",
          available: true,
          explicit: true,
          workspaceId: null,
        },
      ],
    });

    render(<App />);
    await screen.findByLabelText("Content of Edit code/alpha.txt");
    await user.click(
      screen.getByRole("button", { name: "Source control: Synthetic Git" }),
    );
    mockApi.readNote.mockClear();

    await user.click(
      screen.getByRole("button", { name: "Open file alpha.txt" }),
    );
    // The repository is the project, so its paths are resolved inside it.
    expect(
      screen.queryByText(/is not inside this vault/),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Open file ../outside.md" }),
    );
    expect(
      await screen.findByText(
        /Denote cannot open ..\/outside.md because it is not inside this vault/,
      ),
    ).toBeInTheDocument();
    for (const [path] of mockApi.readNote.mock.calls) {
      expect(path).not.toContain("..");
    }
  });

  it("flushes pending edits before a source control mutation", async () => {
    const user = userEvent.setup();
    const snapshot = workspaceSnapshot([fileNode("sample.py", "text")]);
    const model = appSourceControlModel("Synthetic repository");
    model.resourceGroups = [
      {
        kind: "unstaged",
        label: "Changes",
        resources: [
          {
            path: "sample.py",
            status: "modified",
            additions: 1,
            deletions: 0,
            binary: false,
          },
        ],
      },
    ];
    mockPluginController.sourceControlProviders = [
      {
        pluginId: "denote.synthetic",
        id: "git",
        title: "Synthetic Git",
        model,
      },
    ];
    mockApi.getLastVault.mockResolvedValue(snapshot);
    mockApi.refreshVault.mockResolvedValue(snapshot);
    mockApi.readNote.mockResolvedValue({
      path: "sample.py",
      content: "print('synthetic')",
      contentHash: "sample-hash",
      encoding: "utf8",
      lineEnding: "lf",
      stats: noteStats(),
    });
    mockApi.saveNote.mockResolvedValue({
      path: "sample.py",
      changed: true,
      savedAt: "2026-01-01T00:00:00Z",
      contentHash: "saved-sample-hash",
      historyCount: 1,
      stats: noteStats(),
    });

    render(<App />);
    await user.click(
      await screen.findByRole("button", { name: "Open sample.py" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Change Edit sample.py" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Source control: Synthetic Git" }),
    );
    mockPluginController.runSourceControlAction.mockClear();
    await user.click(screen.getByRole("button", { name: "Stage sample.py" }));

    await waitFor(() => {
      expect(mockApi.saveNote).toHaveBeenCalledWith(
        "sample.py",
        "print('synthetic') changed",
        "utf8",
        "lf",
        expect.stringMatching(/^(?:flush|autosave)$/),
        "sample-hash",
      );
      expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
        "denote.synthetic",
        "git",
        { id: "stage", values: { path: "sample.py" } },
        "/synthetic-vault",
      );
      expect(mockApi.refreshVault).toHaveBeenCalled();
    });
    expect(
      mockApi.saveNote.mock.invocationCallOrder[0],
    ).toBeLessThan(
      mockPluginController.runSourceControlAction.mock.invocationCallOrder[0],
    );
  });

  it("confirms a push before it runs and names the exact remote and branch", async () => {
    const user = userEvent.setup();
    const model = appSourceControlModel("Synthetic repository");
    model.remotes = [
      {
        name: "origin",
        fetchUrl: "https://example.invalid/repo.git",
        pushUrl: "https://example.invalid/repo.git",
      },
    ];
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);
    await user.click(
      await screen.findByRole("button", { name: "Source control: Synthetic Git" }),
    );
    mockPluginController.runSourceControlAction.mockClear();
    await user.click(screen.getByRole("button", { name: "Push" }));

    expect(
      await screen.findByText(/Push "main" to "origin"\?/),
    ).toBeInTheDocument();
    const dialog = screen.getByRole("dialog");
    // The dialog has a close icon labelled "Cancel" as well, so the footer
    // button is matched by its visible text.
    await user.click(within(dialog).getByText("Cancel"));
    expect(mockPluginController.runSourceControlAction).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Push" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Push",
      }),
    );
    await waitFor(() => {
      expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
        "denote.synthetic",
        "git",
        { id: "push", values: { remote: "origin", branch: "main" } },
        "/synthetic-vault",
      );
    });
  });

  it("confirms a recovery pull with its exact rebase strategy and preserves the save barrier", async () => {
    const user = userEvent.setup();
    const model = appSourceControlModel("Synthetic repository");
    model.recovery = {
      state: "failed", operationId: "push-failure", message: "Remote has newer commits.",
      remoteSync: { reason: "remote-ahead", remote: "origin", branch: "main", localBranch: "main", pullStrategy: "rebase" },
    };
    mockPluginController.sourceControlProviders = [{ pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model }];
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));
    render(<App />);
    await user.click(await screen.findByRole("button", { name: "Source control: Synthetic Git" }));
    mockPluginController.runSourceControlAction.mockClear();
    await user.click(screen.getByRole("button", { name: "Pull with rebase" }));
    const dialog = await screen.findByRole("dialog", { name: "Pull with rebase" });
    expect(dialog).toHaveTextContent("origin");
    expect(dialog).toHaveTextContent("main");
    expect(dialog).toHaveTextContent(/rewrites.*local commits/i);
    expect(mockPluginController.runSourceControlAction).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Pull with rebase" }));
    await waitFor(() => expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
      "denote.synthetic", "git",
      { id: "pull", values: { remote: "origin", branch: "main", from: "main", strategy: "rebase" } },
      "/synthetic-vault",
    ));
    expect(mockApi.refreshVault).toHaveBeenCalled();
  });

  it("confirms a rebase as history rewriting before it starts", async () => {
    const user = userEvent.setup();
    const model = appSourceControlModel("Synthetic repository");
    model.operationPlan = {
      operation: "rebase",
      source: "topic",
      sourceDetail: "Local branch.",
      currentBranch: "main",
      risk: "rewrites-history",
      summary: "Replay the commits of main on top of topic.",
      affectedPaths: [],
      affectedPathsLimitation: null,
      startActionId: "rebase",
      cancelActionId: "cancel-operation-plan",
    };
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);
    await user.click(
      await screen.findByRole("button", { name: "Source control: Synthetic Git" }),
    );
    await user.click(screen.getByRole("button", { name: "Start rebase" }));

    // The confirmation names both the branch that is rewritten and the branch
    // it is replayed onto, from the review the provider published.
    expect(
      await screen.findByText(/Rebase "main" onto "topic"\?/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/rewrites the commits on "main"/),
    ).toBeInTheDocument();
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Start rebase" }));

    await waitFor(() => {
      expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
        "denote.synthetic",
        "git",
        {
          id: "rebase",
          values: { ref: "topic", operation: "rebase", from: "main" },
        },
        "/synthetic-vault",
      );
      // A rebase replaces files on disk, so the vault is read again.
      expect(mockApi.refreshVault).toHaveBeenCalled();
    });
  });

  it("names the reviewed branch when confirming a cherry-pick", async () => {
    const user = userEvent.setup();
    const model = appSourceControlModel("Synthetic repository");
    model.operationPlan = {
      operation: "cherry-pick",
      source: "0000000000000000000000000000000000000001",
      sourceDetail: "0000001 · Record a synthetic note",
      currentBranch: "release",
      risk: "creates-commit",
      summary: "Record that commit again on release.",
      affectedPaths: [],
      affectedPathsLimitation: null,
      startActionId: "cherry-pick",
      cancelActionId: "cancel-operation-plan",
    };
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);
    await user.click(
      await screen.findByRole("button", { name: "Source control: Synthetic Git" }),
    );
    await user.click(screen.getByRole("button", { name: "Start cherry-pick" }));

    // The branch is named exactly, never as "the current branch".
    expect(
      await screen.findByText(/into "release"\?/),
    ).toBeInTheDocument();
    const dialog = await screen.findByRole("dialog");
    await user.click(
      within(dialog).getByRole("button", { name: "Start cherry-pick" }),
    );

    await waitFor(() => {
      expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
        "denote.synthetic",
        "git",
        {
          id: "cherry-pick",
          values: {
            commitId: "0000000000000000000000000000000000000001",
            operation: "cherry-pick",
            from: "release",
          },
        },
        "/synthetic-vault",
      );
    });
  });

  it("confirms committing before a rebase as the rebase it will run", async () => {
    const user = userEvent.setup();
    const model = appSourceControlModel("Synthetic repository");
    model.pendingBranchSwitch = {
      operation: "rebase",
      target: "topic",
      localBranch: null,
      fromBranch: "main",
      stagedPaths: ["ready.md"],
      unstagedPaths: [],
      untrackedPaths: [],
      commitAvailable: true,
      stashAvailable: true,
      stashUnavailableReason: null,
      commitActionId: "branch-switch-commit",
      stashActionId: "branch-switch-stash",
      cancelActionId: "branch-switch-cancel",
    };
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);
    await user.click(
      await screen.findByRole("button", { name: "Source control: Synthetic Git" }),
    );
    await user.type(
      screen.getByLabelText("Commit message for the rebase"),
      "Save before rebasing",
    );
    await user.click(
      screen.getByRole("button", { name: "Commit all and rebase" }),
    );

    // The confirmation names the rebase, not a branch switch, and is dangerous.
    expect(
      await screen.findByText(/then rebase "topic"\?/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/rewrites the commits on "main"/),
    ).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: "Commit and rebase" }),
    );
    await waitFor(() => {
      expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
        "denote.synthetic",
        "git",
        {
          id: "branch-switch-commit",
          values: {
            message: "Save before rebasing",
            sign: true,
            branch: "topic",
            from: "main",
            operation: "rebase",
          },
        },
        "/synthetic-vault",
      );
    });
  });

  it("confirms skipping and aborting by the operation Git reports", async () => {
    const user = userEvent.setup();
    const model = appSourceControlModel("Synthetic repository");
    model.operationProgress = {
      operation: "cherry-pick",
      summary: "A cherry-pick is in progress.",
      conflictedPaths: [],
      continueAvailable: true,
      continueUnavailableReason: null,
      skipAvailable: true,
      abortAvailable: true,
    };
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);
    await user.click(
      await screen.findByRole("button", { name: "Source control: Synthetic Git" }),
    );

    await user.click(
      screen.getByRole("button", { name: "Skip this step of the cherry-pick" }),
    );
    expect(
      await screen.findByText(/Skip this step of the cherry-pick\?/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Skip the step" }));
    await waitFor(() => {
      expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
        "denote.synthetic",
        "git",
        { id: "skip", values: { sequencer: "cherry-pick" } },
        "/synthetic-vault",
      );
    });

    await user.click(
      screen.getByRole("button", { name: "Abort the cherry-pick" }),
    );
    expect(
      await screen.findByText(/Abort the cherry-pick\?/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Abort" }));
    await waitFor(() => {
      expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
        "denote.synthetic",
        "git",
        { id: "abort", values: { sequencer: "cherry-pick" } },
        "/synthetic-vault",
      );
    });
  });

  it("reloads open tabs and closes a file a conflict resolution removed", async () => {
    const user = userEvent.setup();
    const model = appSourceControlModel("Synthetic repository");
    model.selectedView = { kind: "conflict", path: "notes/alpha.txt" };
    model.conflicts = [
      {
        path: "notes/alpha.txt",
        status: "unmerged",
        oursLabel: "main",
        theirsLabel: "Incoming change",
        baseLabel: "Common ancestor",
      },
    ];
    model.conflictDetail = {
      path: "notes/alpha.txt",
      operation: "merge",
      binary: true,
      encrypted: false,
      base: {
        side: "base",
        label: "Common ancestor",
        present: false,
        text: null,
        byteLength: 0,
      },
      ours: {
        side: "ours",
        label: "main",
        present: true,
        text: null,
        byteLength: 12,
      },
      theirs: {
        side: "theirs",
        label: "Incoming change",
        present: true,
        text: null,
        byteLength: 14,
      },
      chunks: [],
      result: null,
      unsavedResult: false,
      unresolvedChunks: 0,
      wholeSideOnly: true,
      limitation: "Git recorded this file as binary content.",
      status: null,
      error: null,
      loading: false,
    };
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    const before = workspaceSnapshot([
      folderNode("notes", [fileNode("notes/alpha.txt", "text")]),
    ]);
    mockApi.getLastVault.mockResolvedValue({
      ...before,
      restoreTabs: true,
      tabSession: {
        tabs: [{ path: "notes/alpha.txt", groupId: null }],
        groups: [],
        activePath: "notes/alpha.txt",
        panes: [
          {
            id: "pane-1",
            tabs: [{ path: "notes/alpha.txt", groupId: null }],
            groups: [],
            activePath: "notes/alpha.txt",
          },
        ],
        layout: { kind: "horizontal", sizes: [1] },
        focusedPaneId: "pane-1",
      },
    });
    // Resolving the conflict removed the file from the working tree.
    mockApi.refreshVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);
    await screen.findByLabelText("Content of Edit notes/alpha.txt");
    await user.click(
      screen.getByRole("button", { name: "Source control: Synthetic Git" }),
    );

    await user.click(
      screen.getByRole("button", {
        name: "Resolve notes/alpha.txt with Incoming change",
      }),
    );
    expect(
      await screen.findByText(/exactly as Git recorded it/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Use that side" }));

    await waitFor(() => {
      expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
        "denote.synthetic",
        "git",
        { id: "resolve-conflict-stage", values: { side: "theirs" } },
        "/synthetic-vault",
      );
    });
    // The tab whose file disappeared is closed and reported, exactly as a
    // checkout that removes a file does.
    expect(
      (await screen.findAllByText(/whose file is not on this branch/)).length,
    ).toBeGreaterThan(0);
  });

  it("confirms removing a remote and deleting an incomplete clone", async () => {
    const user = userEvent.setup();
    const model = appSourceControlModel("Synthetic repository");
    model.selectedTab = "branches";
    model.selectedView = { kind: "remotes" };
    model.remotes = [
      {
        name: "origin",
        fetchUrl: "https://example.invalid/repo.git",
        pushUrl: "https://example.invalid/repo.git",
      },
    ];
    model.remoteAccess = {
      ...model.remoteAccess,
      cleanup: { token: "synthetic-token", label: "the folder you chose" },
    };
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);
    await user.click(
      await screen.findByRole("button", { name: "Source control: Synthetic Git" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Remove the origin remote" }),
    );
    expect(
      await screen.findByText(/Remove the "origin" remote\?/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove remote" }));

    await user.click(screen.getByRole("button", { name: "Switch vault" }));
    await user.click(
      await screen.findByRole("button", { name: "Clone repo as vault" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Clean incomplete clone" }),
    );
    expect(
      await screen.findByText(/Permanently delete the folder/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete the folder" }));

    await waitFor(() => {
      expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
        "denote.synthetic",
        "git",
        { id: "clean-failed-clone", values: { token: "synthetic-token" } },
        "/synthetic-vault",
      );
    });
  });

  it("opens a cloned vault from the host signal and never shows the old one", async () => {
    mockApi.getLastVault.mockResolvedValue(
      workspaceSnapshot([fileNode("old-note.md", "markdown")]),
    );
    mockPluginController.sourceControlProviders = [
      {
        pluginId: "denote.synthetic",
        id: "git",
        title: "Synthetic Git",
        model: appSourceControlModel("Synthetic repository"),
      },
    ];

    render(<App />);
    expect(
      await screen.findByRole("button", { name: "Open old-note.md" }),
    ).toBeInTheDocument();

    const cloned: WorkspaceSnapshot = {
      ...workspaceSnapshot([fileNode("cloned-note.md", "markdown")]),
      vaultPath: "/synthetic-clone",
      vaultName: "Cloned vault",
    };
    await act(async () => {
      await mockPluginController.openClonedVault(cloned);
    });

    expect(
      await screen.findByRole("button", { name: "Open cloned-note.md" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Open old-note.md" }),
    ).not.toBeInTheDocument();
  });

  it("saves open notes before a clone runs and before the clone opens", async () => {
    const user = userEvent.setup();
    const snapshot = workspaceSnapshot([fileNode("sample.py", "text")]);
    const model = appSourceControlModel("Synthetic repository");
    model.remoteAccess = { ...model.remoteAccess, cloneAvailable: true };
    mockApi.choosePluginGitCloneDestination.mockResolvedValue({
      token: "synthetic-destination", path: "/synthetic-clone", withinVault: false,
    });
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    mockApi.getLastVault.mockResolvedValue(snapshot);
    mockApi.refreshVault.mockResolvedValue(snapshot);
    mockApi.readNote.mockResolvedValue({
      path: "sample.py",
      content: "print('synthetic')",
      contentHash: "sample-hash",
      encoding: "utf8",
      lineEnding: "lf",
      stats: noteStats(),
    });
    mockApi.saveNote.mockResolvedValue({
      path: "sample.py",
      changed: true,
      savedAt: "2026-01-01T00:00:00Z",
      contentHash: "saved-sample-hash",
      historyCount: 1,
      stats: noteStats(),
    });
    // A clone hands the renderer the new workspace from inside the action, the
    // same way the plugin runtime does.
    mockPluginController.runSourceControlAction.mockImplementation(async () => {
      await mockPluginController.openClonedVault({
        ...workspaceSnapshot([fileNode("cloned-note.md", "markdown")]),
        vaultPath: "/synthetic-clone",
        vaultName: "Cloned vault",
      });
    });

    render(<App />);
    await user.click(
      await screen.findByRole("button", { name: "Open sample.py" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Change Edit sample.py" }),
    );
    await user.click(screen.getByRole("button", { name: "Switch vault" }));
    await user.click(
      await screen.findByRole("button", { name: "Clone repo as vault" }),
    );
    await user.type(
      screen.getByLabelText("Repository URL"),
      "https://example.invalid/repo.git",
    );
    await user.click(screen.getByRole("button", { name: "Choose folder" }));
    expect(await screen.findByText("/synthetic-clone")).toBeInTheDocument();
    expect(mockPluginController.runSourceControlAction).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Clone" }));
    // The host owns the confirmation, and it names the repository.
    expect(
      await screen.findByText(/Clone https:\/\/example.invalid\/repo.git/),
    ).toBeInTheDocument();
    const confirmation = screen.getByRole("dialog", { name: "Clone a repository" });
    expect(confirmation).toHaveTextContent("/synthetic-clone");
    await user.click(within(confirmation).getByRole("button", { name: "Clone" }));

    await waitFor(() => {
      expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
        "denote.synthetic",
        "git",
        {
          id: "clone",
          values: { url: "https://example.invalid/repo.git" },
        },
        "/synthetic-vault",
        { gitCloneDestinationToken: "synthetic-destination", gitCloneDestinationPath: "/synthetic-clone" },
      );
    });
    // The edit was flushed by the workspace transaction the clone action
    // opened, before the clone ran and therefore before the vault was
    // replaced. Nothing typed into the previous vault is lost.
    expect(mockApi.saveNote).toHaveBeenCalledWith(
      "sample.py",
      "print('synthetic') changed",
      "utf8",
      "lf",
      expect.any(String),
      "sample-hash",
    );
    expect(mockApi.saveNote.mock.invocationCallOrder[0]).toBeLessThan(
      mockPluginController.runSourceControlAction.mock.invocationCallOrder[0],
    );
    await user.click(screen.getByRole("button", { name: "Files" }));
    expect(
      await screen.findByRole("button", { name: "Open cloned-note.md" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Open sample.py" }),
    ).not.toBeInTheDocument();
    // The vault the clone replaced is not refreshed afterwards, because it is
    // no longer the vault that is open.
    expect(mockApi.refreshVault).not.toHaveBeenCalled();
  });

  it("shows the unlock screen when a cloned vault is encrypted", async () => {
    mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));

    render(<App />);
    await screen.findByRole("button", { name: "Files" });

    const locked: WorkspaceSnapshot = {
      ...workspaceSnapshot([fileNode("cloned-note.md", "markdown")]),
      vaultPath: "/synthetic-encrypted-clone",
      vaultName: "Encrypted clone",
      encryption: {
        enabled: true,
        unlocked: false,
        phase: "encrypted",
        remainingRecoveryCodes: 5,
      },
    };
    await act(async () => {
      await mockPluginController.openClonedVault(locked);
    });

    expect(
      await screen.findByRole("heading", { name: /locked/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Open cloned-note.md" }),
    ).not.toBeInTheDocument();
  });

  it.each([false, true])("rescans a failed clone only when its destination is inside the current vault (%s)", async (withinVault) => {
      const user = userEvent.setup();
      const destinationPath = withinVault ? "/synthetic-vault/clone" : "/synthetic-clone";
      const snapshot = workspaceSnapshot([fileNode("keep.md", "markdown")]);
      const model = appSourceControlModel("Synthetic repository");
      mockPluginController.sourceControlProviders = [{
        pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model,
      }];
      mockApi.getLastVault.mockResolvedValue(snapshot);
      mockApi.refreshVault.mockResolvedValue(snapshot);
      mockApi.choosePluginGitCloneDestination.mockResolvedValue({
        token: "synthetic-destination", path: destinationPath, withinVault,
      });
      const view = render(<App />);
      mockPluginController.runSourceControlAction.mockImplementation(async () => {
        model.remoteAccess = {
          ...model.remoteAccess,
          review: {
            operation: "Clone", outcome: "failed", summary: "Synthetic remote unavailable.",
            detail: null,
          },
        };
        view.rerender(<App />);
      });

      await user.click(await screen.findByRole("button", { name: "Switch vault" }));
      await user.click(await screen.findByRole("button", { name: "Clone repo as vault" }));
      await user.type(screen.getByLabelText("Repository URL"), "https://example.invalid/repo.git");
      await user.click(screen.getByRole("button", { name: "Choose folder" }));
      await screen.findByText(destinationPath);
      await user.click(screen.getByRole("button", { name: "Clone" }));
      const confirmation = await screen.findByRole("dialog", { name: "Clone a repository" });
      await user.click(within(confirmation).getByRole("button", { name: "Clone" }));

      expect(await screen.findByText("Clone: Synthetic remote unavailable.")).toBeInTheDocument();
      await screen.findByText("Choose an empty folder before another clone.");
      expect(mockApi.refreshVault).toHaveBeenCalledTimes(withinVault ? 1 : 0);
      expect(screen.getByRole("button", { name: "Open keep.md" })).toBeInTheDocument();
    });

  it("saves open notes before an automatic commit and refreshes after it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      vi.setSystemTime(new Date(2026, 8, 4, 9, 7));
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const snapshot = workspaceSnapshot([fileNode("sample.py", "text")]);
      mockPluginController.automaticLocalCommits = [automaticCommitSchedule()];
      mockApi.getLastVault.mockResolvedValue(snapshot);
      mockApi.refreshVault.mockResolvedValue(snapshot);
      mockApi.readNote.mockResolvedValue({
        path: "sample.py",
        content: "print('synthetic')",
        contentHash: "sample-hash",
        encoding: "utf8",
        lineEnding: "lf",
        stats: noteStats(),
      });
      mockApi.saveNote.mockResolvedValue({
        path: "sample.py",
        changed: true,
        savedAt: "2026-01-01T00:00:00Z",
        contentHash: "saved-sample-hash",
        historyCount: 1,
        stats: noteStats(),
      });

      render(<App />);
      await user.click(
        await screen.findByRole("button", { name: "Open sample.py" }),
      );
      await user.click(
        screen.getByRole("button", { name: "Change Edit sample.py" }),
      );
      // Nothing runs before the configured interval elapses.
      await vi.advanceTimersByTimeAsync(30_000);
      expect(mockApi.pluginAutomaticCommit).not.toHaveBeenCalled();

      await vi.advanceTimersByTimeAsync(30_000);

      await waitFor(() => {
        expect(mockApi.pluginAutomaticCommit).toHaveBeenCalledWith(
          "denote.synthetic",
          {
            scheduleId: "denote.synthetic.nightly",
            message: "Synthetic automatic commit 2026-09-04 09:08",
            includePatterns: [],
            excludePatterns: [],
            authorName: null,
            authorEmail: null,
            pushAfterCommit: false,
            includeNewFiles: false,
          },
          "/synthetic-vault",
          null,
          expect.any(String),
        );
      });
      expect(mockApi.saveNote).toHaveBeenCalledWith(
        "sample.py",
        "print('synthetic') changed",
        "utf8",
        "lf",
        expect.any(String),
        "sample-hash",
      );
      expect(mockApi.saveNote.mock.invocationCallOrder[0]).toBeLessThan(
        mockApi.pluginAutomaticCommit.mock.invocationCallOrder[0],
      );
      await waitFor(() => {
        expect(mockApi.refreshVault).toHaveBeenCalled();
      });
      await waitFor(() => {
        expect(
          screen.getAllByText("Automatic commit 1111111").length,
        ).toBeGreaterThan(0);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("warns before automatic commits include new files", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      const git: unknown = catalogJson.find((entry) => entry.manifest.id === "denote.git");
      assertValidPluginCatalogEntry(git);
      mockPluginController.plugins = [{
        catalog: git, status: "enabled", enabled: true, error: null,
        approvedPermissions: git.manifest.permissions, settings: {}, hasCredentials: false,
      }];
      mockPluginController.automaticLocalCommits = [automaticCommitSchedule()];
      mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));
      render(<App />);
      await screen.findByTestId("file-tree-expanded");
      await user.click(screen.getByRole("button", { name: "Open settings" }));
      await user.click(screen.getByRole("button", { name: "Plugins" }));
      const option = screen.getByLabelText(/^Commit new files automatically/);
      const warning = () => screen.findByRole("dialog", { name: "Commit new files automatically?" });

      await user.click(option);
      await user.click(within(await warning()).getByText("Cancel"));
      expect(option).not.toBeChecked();

      await user.click(option);
      await user.click(within(await warning()).getByRole("button", { name: "Commit new files" }));
      await waitFor(() => expect(option).toBeChecked());

      await vi.advanceTimersByTimeAsync(60_000);
      await waitFor(() => expect(mockApi.pluginAutomaticCommit).toHaveBeenCalledWith(
        "denote.synthetic", expect.objectContaining({ includeNewFiles: true }),
        "/synthetic-vault", null, expect.any(String),
      ));

      await user.click(option);
      expect(option).not.toBeChecked();
      expect(gitCommitNewFiles.get()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports an automatic commit that was skipped and reindexes nothing", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockPluginController.automaticLocalCommits = [automaticCommitSchedule()];
      mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));
      mockApi.pluginAutomaticCommit.mockResolvedValue({
        status: "skipped",
        message: "Changes are already staged, so Denote left this commit to you.",
        commitId: null,
        push: null,
      });

      render(<App />);
      await screen.findByTestId("file-tree-expanded");
      await vi.advanceTimersByTimeAsync(60_000);

      await waitFor(() => {
        expect(
          screen.getAllByText(
            "Automatic commit skipped: Changes are already staged, so Denote left this commit to you.",
          ).length,
        ).toBeGreaterThan(0);
      });
      expect(mockApi.refreshVault).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("stays silent when an automatic commit finds nothing to commit", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockPluginController.automaticLocalCommits = [automaticCommitSchedule()];
      mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));
      mockApi.pluginAutomaticCommit.mockResolvedValue({
        status: "unchanged",
        message: "No tracked change matched the automatic commit settings.",
        commitId: null,
        push: null,
      });

      render(<App />);
      await screen.findByTestId("file-tree-expanded");
      await vi.advanceTimersByTimeAsync(60_000);

      await waitFor(() => expect(mockApi.pluginAutomaticCommit).toHaveBeenCalled());
      await vi.advanceTimersByTimeAsync(0);
      expect(screen.queryByText(/Automatic commit/)).not.toBeInTheDocument();
      expect(mockApi.refreshVault).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("holds no automatic commit timer while the vault is locked", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const locked = workspaceSnapshot([]);
      locked.encryption = {
        enabled: true,
        unlocked: false,
        phase: "encrypted",
        remainingRecoveryCodes: 5,
      };
      mockPluginController.automaticLocalCommits = [automaticCommitSchedule()];
      mockApi.getLastVault.mockResolvedValue(locked);

      render(<App />);
      await screen.findByText("Synthetic vault is locked");
      await vi.advanceTimersByTimeAsync(300_000);

      expect(mockApi.pluginAutomaticCommit).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("reports an automatic commit pushed to its upstream", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      mockPluginController.automaticLocalCommits = [
        automaticCommitSchedule({ pushAfterCommit: true }),
      ];
      mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([]));
      mockApi.pluginAutomaticCommit.mockResolvedValue({
        status: "committed",
        message: "Committed the tracked changes.",
        commitId: "1111111111111111111111111111111111111111",
        push: {
          status: "pushed",
          message: "Pushed the automatic commit to origin/main.",
        },
      });

      render(<App />);
      await screen.findByTestId("file-tree-expanded");
      await vi.advanceTimersByTimeAsync(60_000);

      await waitFor(() => {
        expect(
          screen.getAllByText("Automatic commit 1111111 pushed").length,
        ).toBeGreaterThan(0);
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("reloads every open tab from disk after a checkout and closes only what disappeared", async () => {
    const user = userEvent.setup();
    const model = appSourceControlModel("Synthetic repository");
    model.selectedTab = "branches";
    model.selectedView = { kind: "branches" };
    model.branches = [
      {
        name: "main",
        current: true,
        remote: false,
        upstream: null,
        ahead: 0,
        behind: 0,
      },
      {
        name: "topic",
        current: false,
        remote: false,
        upstream: null,
        ahead: 0,
        behind: 0,
      },
    ];
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];

    // Two panes, so the reconciliation has to keep the layout as well as the
    // content.
    const opened = splitPaneSnapshot([
      fileNode("kept.txt", "text"),
      fileNode("changed.txt", "text"),
      fileNode("branch-only.txt", "text"),
    ]);
    const afterCheckout = splitPaneSnapshot([
      fileNode("kept.txt", "text"),
      fileNode("changed.txt", "text"),
    ]);
    mockApi.getLastVault.mockResolvedValue(opened);
    mockApi.refreshVault.mockResolvedValue(afterCheckout);
    const contents = new Map([
      ["kept.txt", "kept before"],
      ["changed.txt", "changed before"],
      ["branch-only.txt", "only on this branch"],
    ]);
    mockApi.readNote.mockImplementation(async (path: string) => {
      const content = contents.get(path);
      if (content === undefined) {
        throw new Error(`Unable to find ${path}`);
      }
      return {
        path,
        content,
        contentHash: `${path}-hash`,
        encoding: "utf8",
        lineEnding: "lf",
        stats: noteStats(),
      };
    });
    mockPluginController.runSourceControlAction.mockImplementation(async () => {
      contents.set("changed.txt", "changed after the checkout");
      contents.delete("branch-only.txt");
    });

    render(<App />);
    expect(
      await screen.findByLabelText("Content of Edit changed.txt"),
    ).toHaveTextContent("changed before");
    // The other pane loads its own file, so it can appear later.
    expect(
      await screen.findByLabelText("Content of Edit branch-only.txt"),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Source control: Synthetic Git" }),
    );
    await user.click(screen.getByRole("button", { name: "Branch: main" }));
    await user.click(screen.getByRole("button", { name: "Switch to topic" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Switch branch",
      }),
    );

    await waitFor(
      () => {
        expect(mockPluginController.runSourceControlAction).toHaveBeenCalledWith(
          "denote.synthetic",
          "git",
          { id: "switch-branch", values: { branch: "topic", from: "main" } },
          "/synthetic-vault",
        );
      },
    );
    // The tab that still exists is reloaded with the checked-out content.
    await waitFor(
      () => {
        expect(
          screen.getByLabelText("Content of Edit changed.txt"),
        ).toHaveTextContent("changed after the checkout");
      },
    );
    // The one whose file the checkout removed is closed, and named.
    await waitFor(
      () => {
        expect(
          screen.queryByLabelText("Content of Edit branch-only.txt"),
        ).not.toBeInTheDocument();
      },
    );
    expect(
      screen.getAllByText(/Closed 1 tab whose file is not on this branch/)[0],
    ).toBeInTheDocument();
    // Everything else survives: pane layout, tab order, and the tabs whose
    // files the checkout left alone.
    expect(
      screen.getByRole("button", { name: "Close kept.txt" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Close changed.txt" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Close branch-only.txt" }),
    ).not.toBeInTheDocument();
    expect(document.querySelectorAll("[data-pane-id]")).toHaveLength(2);
  });

  it("keeps an unsaved placeholder tab through a worktree-changing action", async () => {
    const user = userEvent.setup();
    const model = appSourceControlModel("Synthetic repository");
    model.selectedTab = "branches";
    model.selectedView = { kind: "branches" };
    model.branches = [
      {
        name: "main",
        current: true,
        remote: false,
        upstream: null,
        ahead: 0,
        behind: 0,
      },
      {
        name: "topic",
        current: false,
        remote: false,
        upstream: null,
        ahead: 0,
        behind: 0,
      },
    ];
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    const snapshot = workspaceSnapshot([fileNode("sample.py", "text")]);
    mockApi.getLastVault.mockResolvedValue(snapshot);
    mockApi.refreshVault.mockResolvedValue(snapshot);

    render(<App />);
    await user.click(await screen.findByRole("button", { name: "New tab" }));
    expect(
      await screen.findByRole("button", { name: "Close New tab" }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Source control: Synthetic Git" }),
    );
    await user.click(screen.getByRole("button", { name: "Branch: main" }));
    await user.click(screen.getByRole("button", { name: "Switch to topic" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Switch branch",
      }),
    );

    await waitFor(
      () => {
        expect(mockPluginController.runSourceControlAction).toHaveBeenCalled();
      },
    );
    // A placeholder has a synthetic path rather than a vault path, so it is
    // neither reloaded nor reported as a file the branch does not have.
    expect(
      screen.getByRole("button", { name: "Close New tab" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/whose file is not on this branch/),
    ).not.toBeInTheDocument();
  });

  it("flushes unsaved editor content before a checkout replaces it", async () => {
    const model = appSourceControlModel("Synthetic repository");
    model.selectedTab = "branches";
    model.selectedView = { kind: "branches" };
    model.branches = [
      {
        name: "main",
        current: true,
        remote: false,
        upstream: null,
        ahead: 0,
        behind: 0,
      },
      {
        name: "topic",
        current: false,
        remote: false,
        upstream: null,
        ahead: 0,
        behind: 0,
      },
    ];
    mockPluginController.sourceControlProviders = [
      { pluginId: "denote.synthetic", id: "git", title: "Synthetic Git", model },
    ];
    const snapshot = workspaceSnapshot([fileNode("sample.py", "text")]);
    mockApi.getLastVault.mockResolvedValue(snapshot);
    mockApi.refreshVault.mockResolvedValue(snapshot);
    mockApi.readNote.mockResolvedValue({
      path: "sample.py",
      content: "print('synthetic')",
      contentHash: "sample-hash",
      encoding: "utf8",
      lineEnding: "lf",
      stats: noteStats(),
    });
    mockApi.saveNote.mockResolvedValue({
      path: "sample.py",
      changed: true,
      savedAt: "2026-01-01T00:00:00Z",
      contentHash: "saved-sample-hash",
      historyCount: 1,
      stats: noteStats(),
    });

    render(<App />);
    fireEvent.click(
      await screen.findByRole("button", { name: "Open sample.py" }),
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Change Edit sample.py" }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Source control: Synthetic Git" }),
    );
    mockPluginController.runSourceControlAction.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Branch: main" }));
    fireEvent.click(screen.getByRole("button", { name: "Switch to topic" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "Switch branch",
      }),
    );

    await waitFor(
      () => {
        expect(mockApi.saveNote).toHaveBeenCalledWith(
          "sample.py",
          "print('synthetic') changed",
          "utf8",
          "lf",
          expect.stringMatching(/^(?:flush|autosave)$/),
          "sample-hash",
        );
      },
    );
    // The save happens before Git runs, so a checkout can never overwrite an
    // edit that was still only in the editor.
    expect(mockApi.saveNote.mock.invocationCallOrder[0]).toBeLessThan(
      mockPluginController.runSourceControlAction.mock.invocationCallOrder[0],
    );
  });
  describe("assistant", () => {
    const tool: PluginSensitiveToolContribution = {
      pluginId: "test.assistant", id: "test.assistant.tool", title: "Assistant", feature: "assistant",
    };
    const destination = { remote: false, providerName: "Synthetic", endpoint: "http://127.0.0.1:1" };
    const source = { path: "Trip.md", title: "Trip", heading: "", startLine: 1, endLine: 1 };

    async function askAboutTrip(command: string, reviewed: AssistantChange[]) {
      const plugin = syntheticEmojiPluginView();
      mockPluginController.plugins = [{
        ...plugin, catalog: { ...plugin.catalog, manifest: { ...plugin.catalog.manifest, id: tool.pluginId } },
      }];
      mockPluginController.sensitiveTools = [tool];
      const snapshot = workspaceSnapshot([fileNode("Trip.md")]);
      mockApi.getLastVault.mockResolvedValue(snapshot);
      mockApi.refreshVault.mockResolvedValue(snapshot);
      mockApi.assistantState.mockResolvedValue({
        providers: [{ id: "local", kind: "ollama", name: "Synthetic", baseUrl: destination.endpoint, contextTokens: 8192,
          inputPrice: null, outputPrice: null, hasKey: false, consented: true, destination }],
        settings: { providerId: "local", model: "synthetic-model", folders: [], excluded: [], embedding: null },
        encrypted: false,
      });
      mockApi.assistantCancel.mockResolvedValue(undefined);
      mockApi.assistantSaveChat.mockResolvedValue({ id: "chat", title: "Chat", updatedAt: "2026-01-01T00:00:00Z" });
      mockApi.assistantReviewChanges.mockResolvedValue(reviewed);
      mockApi.assistantAsk.mockReset().mockResolvedValue({ status: "done", value: {
        text: "Done.\n=== EDIT Trip.md", sources: [source], usage: { inputTokens: null, outputTokens: null, cost: null },
        model: "synthetic-model", destination, truncated: false, partial: false, notice: null,
      } });
      render(<App />);
      fireEvent.click(await screen.findByRole("button", { name: "Open Trip.md" }));
      await screen.findByRole("textbox", { name: "editable markdown" });
      fireEvent.keyDown(window, { key: "p", code: "KeyP", ctrlKey: true });
      const palette = await screen.findByRole("dialog", { name: "Command palette" });
      fireEvent.change(within(palette).getByRole("combobox"), { target: { value: command } });
      fireEvent.keyDown(within(palette).getByRole("combobox"), { key: "Enter" });
      const panel = await screen.findByRole("region", { name: "Assistant" });
      await within(panel).findByText(/synthetic-model by/);
      fireEvent.change(within(panel).getByRole("combobox", { name: "Result" }), { target: { value: "changes" } });
      fireEvent.change(within(panel).getByRole("textbox", { name: "What should change?" }), { target: { value: "Shorten" } });
      fireEvent.click(within(panel).getByRole("button", { name: "Ask" }));
      return within(panel);
    }

    it("asks about the open note and shows an accepted edit in its tab", async () => {
      const panel = await askAboutTrip("Ask about this note", [
        { type: "edit", path: "Trip.md", before: "Trip.md content", after: "Shorter trip", baseHash: "Trip.md-hash" },
      ]);
      const accept = await panel.findByRole("button", { name: "Accept change to Trip.md" });
      expect(mockApi.assistantAsk.mock.calls[0][3].scope).toEqual({ type: "note", path: "Trip.md" });
      expect(mockApi.assistantApplyChange).not.toHaveBeenCalled();
      mockApi.assistantApplyChange.mockImplementation(async () => {
        mockApi.readNote.mockResolvedValue({ path: "Trip.md", content: "Shorter trip", contentHash: "new-hash",
          encoding: "utf8", lineEnding: "lf", stats: noteStats() });
        mockApi.inspectVaultPaths.mockResolvedValue([{ ...diskStatus("Trip.md"), contentHash: "new-hash" }]);
        return "Trip.md";
      });
      fireEvent.click(accept);
      await panel.findByText("Trip.md saved.");
      expect(mockApi.assistantApplyChange.mock.calls[0].slice(2)).toEqual([
        { type: "edit", path: "Trip.md", after: "Shorter trip", baseHash: "Trip.md-hash" },
      ]);
      await waitFor(() => expect(document.querySelector(".denote-editor-content")).toHaveTextContent("Shorter trip"));
    });

    it("moves a note through the normal move and rename so links follow", async () => {
      const panel = await askAboutTrip("Ask the vault", [{ type: "move", path: "Trip.md", to: "Plans/Summer.md" }]);
      mockApi.createEntry.mockResolvedValue(folderNode("Plans", []));
      mockApi.moveEntry.mockResolvedValue({ path: "Plans/Trip.md", rewriteToken: "move" });
      mockApi.renameEntry.mockResolvedValue({ path: "Plans/Summer.md", rewriteToken: "rename" });
      fireEvent.click(await panel.findByRole("button", { name: "Accept change to Trip.md" }));
      await panel.findByText("Moved to Plans/Summer.md.");
      expect(mockApi.assistantAsk.mock.calls[0][3].scope).toEqual({ type: "vault" });
      expect(mockApi.createEntry).toHaveBeenCalledWith("", "Plans", true);
      expect(mockApi.moveEntry).toHaveBeenCalledExactlyOnceWith("Trip.md", "Plans");
      expect(mockApi.renameEntry).toHaveBeenCalledExactlyOnceWith("Plans/Trip.md", "Summer.md");
      expect(mockApi.finishLinkRewrite).toHaveBeenCalledTimes(2);
      expect(mockApi.assistantApplyChange).not.toHaveBeenCalled();
    });
  });

});

function automaticCommitSchedule(
  overrides: Partial<PluginAutomaticLocalCommitContribution> = {},
): PluginAutomaticLocalCommitContribution {
  return {
    pluginId: "denote.synthetic",
    id: "denote.synthetic.nightly",
    intervalMinutes: 1,
    message: "Synthetic automatic commit {timestamp}",
    includePatterns: [],
    excludePatterns: [],
    authorName: null,
    authorEmail: null,
    pushAfterCommit: false,
    ...overrides,
  };
}

function fileNode(
  path: string,
  kind: FileNode["kind"] = "markdown",
): FileNode {
  return {
    path,
    name: path,
    kind,
    children: [],
    size: 0,
    modifiedAt: null,
    bookmarked: false,
    pinned: false,
  };
}

function setupSyntheticEntryMutation(operation: "rename" | "move") {
  const newPath = operation === "rename" ? "archive" : "storage/drafts";
  const verb = operation === "rename" ? "Renamed" : "Moved";
  const rewriteToken = `${operation}-synthetic-rewrite-token`;
  const mutation = operation === "rename" ? mockApi.renameEntry : mockApi.moveEntry;
  mockApi.getLastVault.mockResolvedValue(workspaceSnapshot([
    folderNode("drafts", [syntheticTextNode("drafts/note.txt")]),
    folderNode("storage", []),
  ]));
  mutation.mockImplementation(async () => {
    mockApi.refreshVault.mockResolvedValue(workspaceSnapshot([
      folderNode(newPath, [syntheticTextNode(`${newPath}/note.txt`)]),
      ...(operation === "rename" ? [folderNode("storage", [])] : []),
    ]));
    return { path: newPath, rewriteToken };
  });
  return { newPath, verb, rewriteToken, mutation };
}

function syntheticTextNode(path: string): FileNode {
  return { ...fileNode(path, "text"), name: path.split("/").slice(-1)[0] ?? path };
}

async function answerLinkUpdate(answer: "Update links" | "Keep old links") {
  const dialog = await screen.findByRole("dialog", { name: "Update links?" });
  const buttons = within(dialog).getAllByRole("button", { name: answer });
  fireEvent.click(buttons[buttons.length - 1]);
}

async function submitSyntheticEntryMutation(operation: "rename" | "move") {
  fireEvent.click(screen.getByRole("button", {
    name: operation === "rename" ? "Rename drafts" : "Move drafts",
  }));
  const title = operation === "rename" ? "Rename item" : "Move to folder";
  const dialog = await screen.findByRole("dialog", { name: title });
  fireEvent.change(within(dialog).getByRole("textbox", { name: title }), {
    target: { value: operation === "rename" ? "archive" : "storage" },
  });
  fireEvent.click(within(dialog).getByRole("button", {
    name: operation === "rename" ? "Rename" : "Move",
  }));
}

function expectAppStatus(message: string) {
  const status = screen.getAllByRole("status").find(
    (region) => region.getAttribute("aria-live") === "polite",
  );
  expect(status?.textContent).toBe(message);
}

function linkRewriteDocument(path: string): SearchDocument {
  return {
    path,
    title: path,
    content: "[Note](drafts/note.txt)",
    contentHash: `${path}-hash`,
    encoding: "utf8",
    lineEnding: "lf",
    tags: [],
    kind: "markdown",
    bookmarked: false,
    lastOpenedAt: null,
  };
}

function structuredViewerContribution(): PluginStructuredViewerContribution {
  return {
    pluginId: "denote.json-yaml-viewer",
    id: "denote.json-yaml-viewer.viewer",
    title: "JSON and YAML viewer",
    extensions: ["json", "yaml", "yml"],
  };
}

function kanbanBoardContribution(): PluginKanbanBoardContribution {
  return {
    pluginId: "denote.kanban",
    id: "denote.kanban.board",
    title: "Kanban boards",
    fileSuffixes: [".kanban.md", ".kanban.markdown"],
    defaultFileName: "Board.kanban.md",
    sourceFormats: ["denote-kanban-v1", "obsidian-kanban"],
  };
}

function noteGraphContribution(): PluginNoteGraphContribution {
  return {
    pluginId: "denote.note-graph",
    id: "denote.note-graph.graph",
    title: "Note graph",
  };
}

function taskListContribution(): PluginTaskListContribution {
  return {
    pluginId: "denote.task-lists",
    id: "denote.task-lists.tasks",
    title: "Advanced task lists",
  };
}

function taskListPluginView(): PluginView {
  const plugin = syntheticEmojiPluginView();
  return {
    ...plugin,
    enabled: true,
    status: "enabled",
    approvedPermissions: [{ capability: "task-list" }],
    catalog: {
      ...plugin.catalog,
      manifest: {
        ...plugin.catalog.manifest,
        id: "denote.task-lists",
        name: "Advanced task lists",
        permissions: [{ capability: "task-list" }],
      },
    },
  };
}

function noteGraphPluginView(): PluginView {
  const plugin = syntheticEmojiPluginView();
  return {
    ...plugin,
    enabled: true,
    status: "enabled",
    approvedPermissions: [{ capability: "note-graph" }],
    catalog: {
      ...plugin.catalog,
      manifest: {
        ...plugin.catalog.manifest,
        id: "denote.note-graph",
        name: "Note graph",
        permissions: [{ capability: "note-graph" }],
      },
    },
  };
}

function kanbanPluginView(): PluginView {
  const plugin = syntheticEmojiPluginView();
  return {
    ...plugin,
    enabled: true,
    status: "enabled",
    approvedPermissions: [{ capability: "kanban-board" }],
    catalog: {
      ...plugin.catalog,
      manifest: {
        ...plugin.catalog.manifest,
        id: "denote.kanban",
        name: "Kanban boards",
        permissions: [{ capability: "kanban-board" }],
      },
    },
  };
}

function structuredViewerPluginView(): PluginView {
  const plugin = syntheticEmojiPluginView();
  return {
    ...plugin,
    enabled: true,
    status: "enabled",
    approvedPermissions: [{ capability: "structured-viewer" }],
    catalog: {
      ...plugin.catalog,
      manifest: {
        ...plugin.catalog.manifest,
        id: "denote.json-yaml-viewer",
        name: "JSON and YAML viewer",
        permissions: [{ capability: "structured-viewer" }],
      },
    },
  };
}

/** One folder with its children, so a test can name a nested path. */
function folderNode(path: string, children: FileNode[]): FileNode {
  return {
    ...fileNode(path, "folder"),
    name: path.split("/").slice(-1)[0] ?? path,
    children,
  };
}

function workspaceSnapshot(tree: FileNode[]): WorkspaceSnapshot {
  return {
    vaultPath: "/synthetic-vault",
    vaultName: "Synthetic vault",
    pluginScopeId: "synthetic-plugin-scope",
    default: false,
    tree,
    bookmarks: [],
    recent: [],
    trash: [],
    tagColors: [],
    markdownViewMode: "rich-text",
    restoreTabs: false,
    tabSession: null,
    welcomePage: { customPath: null, effectivePath: null },
    projectRoots: [],
    projectWorkspaces: [],
    suggestGitProject: false,
    ignoredPaths: [],
    fromCache: false,
    encryption: {
      enabled: false,
      unlocked: true,
      phase: null,
      remainingRecoveryCodes: 0,
    },
  };
}

/** Two panes restored from a synthetic tab session, so a test can split. */
function splitPaneSnapshot(tree: FileNode[]): WorkspaceSnapshot {
  const snapshot = workspaceSnapshot(tree);
  const paths = tree.map((node) => node.path);
  return {
    ...snapshot,
    restoreTabs: true,
    tabSession: {
      tabs: paths.map((path) => ({ path, groupId: null })),
      groups: [],
      activePath: paths[1] ?? null,
      panes: [
        {
          id: "pane-1",
          tabs: paths.slice(0, 2).map((path) => ({ path, groupId: null })),
          groups: [],
          activePath: paths[1] ?? null,
        },
        {
          id: "pane-2",
          tabs: paths.slice(2).map((path) => ({ path, groupId: null })),
          groups: [],
          activePath: paths[2] ?? null,
        },
      ],
      layout: { kind: "horizontal", sizes: [0.5, 0.5] },
      focusedPaneId: "pane-1",
    },
  };
}

function noteStats() {
  return {
    openCount: 1,
    editCount: 0,
    saveCount: 0,
    lastOpenedAt: null,
    lastEditedAt: null,
    lastSavedAt: null,
    bookmarked: false,
  };
}

function appSourceControlModel(
  label: string,
): PluginSourceControlViewModel {
  return {
    selectedTab: "changes",
    selectedView: { kind: "repository" },
    repository: {
      repositoryId: "synthetic-repository",
      label,
      initialized: true,
      branch: "main",
      upstream: null,
      ahead: 0,
      behind: 0,
      latestCommit: null,
      busy: false,
    },
    resourceGroups: [],
    branches: [
      {
        name: "main",
        current: true,
        remote: false,
        upstream: null,
        ahead: 0,
        behind: 0,
      },
    ],
    remotes: [],
    history: [],
    historyPage: {
      pageIndex: 0,
      pageSize: 20,
      hasPrevious: false,
      hasNext: false,
      loading: false,
      error: null,
    },
    commitDetail: null,
    diffFiles: [],
    diffSource: null,
    conflicts: [],
    conflictDetail: null,
    operationProgress: null,
    operationPlan: null,
    recovery: { state: "idle" },
    pendingBranchSwitch: null,
    remoteAccess: {
      authMode: "public" as const,
      cloneAvailable: true,
      githubAvailable: false,
      repositories: [],
      cleanup: null,
      review: null,
    },
  };
}
