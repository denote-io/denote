import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import catalogJson from "../../plugins/catalog.json";
import type { PluginProjectContext, PluginEmojiPreferences } from "@denote/plugin-sdk";
import { assertValidPluginCatalogEntry } from "../lib/pluginCatalog";
import type { PluginEmojiPickerContribution } from "./emojiPickers";
import type {
  PluginCalendarContribution,
  PluginKanbanBoardContribution,
  PluginNoteGraphContribution,
  PluginReminderContribution,
  PluginTaskListContribution,
  PluginClockContribution,
  PluginSensitiveToolContribution,
} from "./workerRuntime";
import type { InstalledPlugin, PluginView } from "../types";
import { api } from "../lib/api";
import { usePlugins } from "./usePlugins";

interface MockRuntimeInstance {
  running: boolean;
  onCommandsChanged: unknown;
  onError: unknown;
  onSourceControlProvidersChanged?: unknown;
  onAutomaticLocalCommitsChanged?: unknown;
  onEmojiPickersChanged?: (pickers: PluginEmojiPickerContribution[]) => void;
  onKanbanBoardsChanged?: (boards: PluginKanbanBoardContribution[]) => void;
  onNoteGraphsChanged?: (graphs: PluginNoteGraphContribution[]) => void;
  onCalendarsChanged?: (calendars: PluginCalendarContribution[]) => void;
  onTaskListsChanged?: (taskLists: PluginTaskListContribution[]) => void;
  onClocksChanged?: (clocks: PluginClockContribution[]) => void;
  onSensitiveToolsChanged?: (tools: PluginSensitiveToolContribution[]) => void;
  requestClocks: ReturnType<typeof vi.fn>;
  queryCalendar: ReturnType<typeof vi.fn>;
  getEmojiPicker: ReturnType<typeof vi.fn>;
  start: ReturnType<typeof vi.fn>;
  stop: ReturnType<typeof vi.fn>;
  forceStop: ReturnType<typeof vi.fn>;
  stopAll: ReturnType<typeof vi.fn>;
  isRunning: ReturnType<typeof vi.fn>;
  runCommand: ReturnType<typeof vi.fn>;
  runSourceControlAction: ReturnType<typeof vi.fn>;
  parseStructuredView: ReturnType<typeof vi.fn>;
  parseKanbanBoard: ReturnType<typeof vi.fn>;
  editKanbanBoard: ReturnType<typeof vi.fn>;
  indexNoteGraph: ReturnType<typeof vi.fn>;
  queryNoteGraph: ReturnType<typeof vi.fn>;
  indexTaskList: ReturnType<typeof vi.fn>;
  queryTaskList: ReturnType<typeof vi.fn>;
  toggleTaskListItem: ReturnType<typeof vi.fn>;
  broadcastNoteEvent: ReturnType<typeof vi.fn>;
  setProjectContext: ReturnType<typeof vi.fn>;
  setWorkspaceIdentity: ReturnType<typeof vi.fn>;
  invalidateActionLeases: ReturnType<typeof vi.fn>;
}

// Hoisted so the values are available both inside the vi.mock factories
// (which vitest hoists above these imports) and inside the test bodies below.
const { runtimeInstances, callOrder } = vi.hoisted(() => ({
  runtimeInstances: [] as MockRuntimeInstance[],
  callOrder: [] as string[],
}));

vi.mock("../lib/api", () => ({
  api: {
    getPluginStartupMode: vi.fn(),
    listPlugins: vi.fn(),
    listPluginBundles: vi.fn(),
    preparePluginEnable: vi.fn(),
    commitPluginEnable: vi.fn(),
    rollbackPluginEnable: vi.fn(),
    recoverPluginTransactions: vi.fn(),
    disablePlugin: vi.fn(),
    setPluginSettings: vi.fn(),
    getPluginSettings: vi.fn(),
    importPluginSettings: vi.fn(),
    chooseDevelopmentPluginArchive: vi.fn(),
    pluginTimeTrackingClock: vi.fn(),
    pluginClockSample: vi.fn(),
    pluginStorageSet: vi.fn(),
  },
  errorMessage: (error: unknown) =>
    error instanceof Error ? error.message : String(error),
}));

vi.mock("./workerRuntime", () => {
  class MockPluginWorkerRuntime {
    running = false;
    start = vi.fn(async () => {
      this.running = true;
      callOrder.push("start");
    });
    stop = vi.fn(async () => {
      this.running = false;
      callOrder.push("stop");
    });
    forceStop = vi.fn(async () => {
      this.running = false;
      callOrder.push("forceStop");
    });
    stopAll = vi.fn(async () => {
      callOrder.push("stopAll");
    });
    isRunning = vi.fn(() => this.running);
    runCommand = vi.fn(async () => {});
    runSourceControlAction = vi.fn(async () => {});
    parseStructuredView = vi.fn(async () => ({
      rootId: null,
      nodes: [],
      error: null,
      notices: [],
      truncated: false,
    }));
    parseKanbanBoard = vi.fn(async () => ({
      title: "Synthetic board",
      columns: [],
      error: null,
      notices: [],
      canInitialize: false,
    }));
    editKanbanBoard = vi.fn(async () => ({
      source: "updated source",
      model: {
        title: "Synthetic board",
        columns: [],
        error: null,
        notices: [],
        canInitialize: false,
      },
    }));
    indexNoteGraph = vi.fn(async () => {});
    queryCalendar = vi.fn(async () => ({
      days: [{ date: "2026-09-01", dailyNotePath: "Daily/2026-09-01.md", notes: [] }],
      notices: [], truncated: false,
    }));
    queryNoteGraph = vi.fn(async () => ({
      nodes: [],
      edges: [],
      totalNotes: 0,
      matchingNotes: 0,
      totalEdges: 0,
      activeNodeId: null,
      truncated: false,
      notices: [],
    }));
    indexTaskList = vi.fn(async () => {});
    queryTaskList = vi.fn(async () => ({
      tasks: [],
      totalTasks: 0,
      matchingTasks: 0,
      availableTags: [],
      truncated: false,
      notices: [],
    }));
    toggleTaskListItem = vi.fn(async () => ({
      status: "applied" as const,
      source: "- [x] Synthetic",
    }));
    parseReminderTargets = vi.fn(async () => ({
      targets: [{
        id: "note",
        kind: "note" as const,
        path: "Synthetic.md",
        noteTitle: "Synthetic",
        line: null,
        label: "Whole note: Synthetic",
      }],
      truncated: false,
      notices: [],
    }));
    queryReminders = vi.fn(async () => ({
      reminders: [],
      truncated: false,
      notices: [],
    }));
    mutateReminders = vi.fn(async () => ({
      reminders: [],
      truncated: false,
      notices: [],
    }));
    broadcastNoteEvent = vi.fn();
    setProjectContext = vi.fn();
    setWorkspaceIdentity = vi.fn();
    invalidateActionLeases = vi.fn();
    requestClocks = vi.fn(async () => ({
      stopwatch: { status: "idle", elapsedMs: 0, recoveryNotice: null }, countdowns: [], alarms: [], notices: [],
    }));
    getEmojiPicker = vi.fn();

    constructor(
      public onCommandsChanged: unknown,
      public onError: unknown,
      public onSidebarViewsChanged?: unknown,
      public onStatusItemsChanged?: unknown,
      public onDecorationsChanged?: unknown,
      public onSourceControlProvidersChanged?: unknown,
      public onAutomaticLocalCommitsChanged?: unknown,
      public onVaultCloned?: unknown,
      public onEmojiPickersChanged?: (pickers: PluginEmojiPickerContribution[]) => void,
      public onStructuredViewersChanged?: unknown,
      public onDiagramRenderersChanged?: unknown,
      public onKanbanBoardsChanged?: (boards: PluginKanbanBoardContribution[]) => void,
      public onNoteGraphsChanged?: (graphs: PluginNoteGraphContribution[]) => void,
      public onCalendarsChanged?: (calendars: PluginCalendarContribution[]) => void,
      public onRemindersChanged?: (reminders: PluginReminderContribution[]) => void,
      public onTaskListsChanged?: (taskLists: PluginTaskListContribution[]) => void,
      public onCodeProvidersChanged?: unknown,
      public onTimeTrackersChanged?: unknown,
      public onClocksChanged?: (clocks: PluginClockContribution[]) => void,
      public onAuthoringChanged?: unknown,
      public onSensitiveToolsChanged?: (tools: PluginSensitiveToolContribution[]) => void,
    ) {
      runtimeInstances.push(this);
    }
  }
  return { PluginWorkerRuntime: MockPluginWorkerRuntime };
});

const catalogValue: unknown = catalogJson[0];
assertValidPluginCatalogEntry(catalogValue);
const catalog = catalogValue;
const pluginId = catalog.manifest.id;
const emojiPicker: PluginEmojiPickerContribution = {
  pluginId,
  id: `${pluginId}.emoji`,
  title: "Insert emoji",
  entries: [{
    id: "wave", name: "Waving hand", unicode: "\u{1f44b}", category: "People",
    keywords: ["hello"], shortcodes: ["wave"], variants: [],
  }],
  shortcodes: true,
  settingsKeys: { recents: "recents", favorites: "favorites", tone: "tone" },
};
const syncCatalog = {
  ...catalog,
  manifest: { ...catalog.manifest, id: "denote.sync", name: "Sync", permissions: [{ capability: "sync" as const }] },
};
const emojiPreferences: PluginEmojiPreferences = {
  recents: ["\u{1f44b}"], favorites: [], tone: 0,
};

function makePlugin(overrides: Partial<PluginView> = {}): PluginView {
  return {
    catalog,
    status: "not-installed",
    enabled: false,
    error: null,
    approvedPermissions: [],
    previouslyApproved: false,
    settings: {},
    hasCredentials: false,
    ...overrides,
  };
}

/** Queues one `api.listPlugins` resolution that also records call order. */
function queueListPlugins(plugins: PluginView[]) {
  vi.mocked(api.listPlugins).mockImplementationOnce(async () => {
    callOrder.push("listPlugins");
    return plugins;
  });
}

/** Queues one `api.recoverPluginTransactions` resolution recording call order. */
function queueRecoverTransactions() {
  vi.mocked(api.recoverPluginTransactions).mockImplementationOnce(async () => {
    callOrder.push("recoverPluginTransactions");
  });
}

/**
 * Mounts the hook and waits for the startup effect (recovery, restore of
 * already-enabled plugins, then a final refresh) to finish, then clears
 * recorded call order so each test can assert only the behavior it triggers
 * afterward. The startup effect unconditionally calls `api.listPlugins`
 * twice: once for the initial catalog fetch and once after the restore loop.
 */
async function mountReady(
  initialPlugins: PluginView[],
  projectContext: PluginProjectContext | null = null,
  workspaceIdentity: string | null = "/synthetic/vault-alpha",
  contentAvailable = true,
  confirmTimeTrackingStop: (names: string[]) => Promise<boolean> = async () => false,
) {
  queueRecoverTransactions();
  queueListPlugins(initialPlugins);
  queueListPlugins(initialPlugins);
  const rendered = renderHook(
    ({
      currentProjectContext,
      currentWorkspaceIdentity,
      currentContentAvailable,
    }: {
      currentProjectContext: PluginProjectContext | null;
      currentWorkspaceIdentity: string | null;
      currentContentAvailable?: boolean;
    }) =>
      usePlugins(
        reportError,
        currentProjectContext,
        currentWorkspaceIdentity,
        () => {},
        [],
        currentContentAvailable ?? true,
        confirmTimeTrackingStop,
      ),
    {
      initialProps: {
        currentProjectContext: projectContext,
        currentWorkspaceIdentity: workspaceIdentity,
        currentContentAvailable: contentAvailable,
      },
    },
  );
  await waitFor(() => expect(rendered.result.current.loading).toBe(false));
  callOrder.length = 0;
  vi.mocked(api.recoverPluginTransactions).mockClear();
  vi.mocked(api.listPlugins).mockClear();
  return rendered;
}

const reportError = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getPluginStartupMode).mockReset().mockResolvedValue(false);
  vi.mocked(api.setPluginSettings).mockReset().mockResolvedValue({});
  vi.mocked(api.getPluginSettings).mockReset().mockResolvedValue({});
  vi.mocked(api.listPluginBundles).mockResolvedValue([]);
  runtimeInstances.length = 0;
  callOrder.length = 0;
  localStorage.clear();
});

describe("usePlugins", () => {
  it.each([
    "denote.json-yaml-viewer", "denote.math", "denote.mermaid", "denote.kanban", "denote.note-graph",
    "denote.calendar", "denote.task-lists", "denote.code-intelligence",
    "denote.text-styling", "denote.note-comments", "denote.presentations",
    "denote.speech", "denote.credential-store", "denote.linter", "denote.compiler", "denote.terminal",
  ])("requires an unlocked vault before manually enabling %s", async (id) => {
    const entry: unknown = catalogJson.find((entry) => entry.manifest.id === id);
    assertValidPluginCatalogEntry(entry);
    const plugin = makePlugin({ catalog: entry, enabled: false, approvedPermissions: [] });
    const { result } = await mountReady([plugin], null, "/synthetic/encrypted-vault", false);

    await expect(result.current.enable(id, entry.manifest.permissions))
      .rejects.toThrow("Open or unlock a vault before enabling this plugin.");

    expect(api.preparePluginEnable).not.toHaveBeenCalled();
    expect(runtimeInstances[0].start).not.toHaveBeenCalled();
  });

  it("rolls back a prepared content plugin when the vault locks before its worker starts", async () => {
    const entry: unknown = catalogJson.find((entry) => entry.manifest.id === "denote.speech");
    assertValidPluginCatalogEntry(entry);
    const plugin = makePlugin({ catalog: entry, enabled: false, approvedPermissions: [] });
    const rendered = await mountReady([plugin]);
    let finishPreparation: (installation: InstalledPlugin) => void = () => {};
    vi.mocked(api.preparePluginEnable).mockReturnValueOnce(new Promise((resolve) => {
      finishPreparation = resolve;
    }));
    let result: Promise<unknown> = Promise.resolve();
    act(() => {
      result = rendered.result.current.enable(entry.manifest.id, entry.manifest.permissions)
        .then(() => null, (error: unknown) => error);
    });
    await waitFor(() => expect(api.preparePluginEnable).toHaveBeenCalledOnce());
    rendered.rerender({
      currentProjectContext: null, currentWorkspaceIdentity: "/synthetic/vault-alpha", currentContentAvailable: false,
    });
    queueListPlugins([{ ...plugin, approvedPermissions: entry.manifest.permissions }]);
    queueListPlugins([plugin]);
    await act(async () => finishPreparation({
      pluginId: entry.manifest.id, version: entry.manifest.version,
      entrypoint: entry.manifest.entrypoint, transactionId: "synthetic-locked-preparation",
    }));

    expect(await result).toMatchObject({ message: "Open or unlock a vault before enabling this plugin." });
    expect(runtimeInstances[0].start).not.toHaveBeenCalled();
    expect(api.commitPluginEnable).not.toHaveBeenCalled();
    expect(api.rollbackPluginEnable).toHaveBeenCalledWith(
      "synthetic-locked-preparation", "Open or unlock a vault before enabling this plugin.",
    );
  });

  it("stops a replacement worker and retains the previous package without restarting it into a locked vault", async () => {
    const entry: unknown = catalogJson.find((entry) => entry.manifest.id === "denote.speech");
    assertValidPluginCatalogEntry(entry);
    const plugin = makePlugin({
      catalog: entry, enabled: true, status: "update-available", approvedPermissions: entry.manifest.permissions,
    });
    const rendered = await mountReady([plugin]);
    const runtime = runtimeInstances[0];
    let finishStartup: () => void = () => {};
    runtime.start.mockImplementationOnce(async () => {
      runtime.running = true;
      await new Promise<void>((resolve) => { finishStartup = resolve; });
    });
    vi.mocked(api.preparePluginEnable).mockResolvedValueOnce({
      pluginId: entry.manifest.id, version: entry.manifest.version,
      entrypoint: entry.manifest.entrypoint, transactionId: "synthetic-locked-update",
    });
    queueListPlugins([plugin]);
    queueListPlugins([plugin]);
    let result: Promise<unknown> = Promise.resolve();
    act(() => {
      result = rendered.result.current.enable(entry.manifest.id, entry.manifest.permissions)
        .then(() => null, (error: unknown) => error);
    });
    await waitFor(() => expect(runtime.start).toHaveBeenCalledTimes(2));
    rendered.rerender({
      currentProjectContext: null, currentWorkspaceIdentity: "/synthetic/vault-alpha", currentContentAvailable: false,
    });
    await act(async () => finishStartup());

    expect(await result).toMatchObject({ message: "Open or unlock a vault before enabling this plugin." });
    expect(runtime.running).toBe(false);
    expect(runtime.stop).toHaveBeenCalledTimes(2);
    expect(runtime.start).toHaveBeenCalledTimes(2);
    expect(api.commitPluginEnable).not.toHaveBeenCalled();
    expect(api.rollbackPluginEnable).toHaveBeenCalledWith(
      "synthetic-locked-update", "Open or unlock a vault before enabling this plugin.",
    );
    expect(rendered.result.current.plugins[0].enabled).toBe(true);
  });

  it.each(["resolved", "rejected"] as const)(
    "ignores a %s startup-policy response from an obsolete controller",
    async (outcome) => {
      let finishPolicy: (mode: boolean) => void = () => {};
      let rejectPolicy: (error: Error) => void = () => {};
      const policy = new Promise<boolean>((resolve, reject) => {
        finishPolicy = resolve;
        rejectPolicy = reject;
      });
      vi.mocked(api.getPluginStartupMode).mockReturnValueOnce(policy);
      const obsolete = renderHook(() => usePlugins(reportError, null, "/synthetic/vault-alpha"));
      await act(async () => obsolete.unmount());
      const enabled = makePlugin({ enabled: true });
      const current = await mountReady([enabled]);

      await act(async () => {
        if (outcome === "resolved") finishPolicy(false);
        else rejectPolicy(new Error("Synthetic obsolete policy failure"));
      });

      expect(api.recoverPluginTransactions).not.toHaveBeenCalled();
      expect(api.listPlugins).not.toHaveBeenCalled();
      expect(reportError).not.toHaveBeenCalled();
      expect(current.result.current.plugins).toEqual([enabled]);
      expect(current.result.current.safeMode).toBe(false);
    },
  );

  it("reports an active startup-policy failure and keeps every enable path closed", async () => {
    const failure = new Error("Synthetic startup policy failure");
    vi.mocked(api.getPluginStartupMode).mockRejectedValueOnce(failure);
    const { result } = renderHook(() => usePlugins(reportError, null, "/synthetic/vault-alpha"));

    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(reportError).toHaveBeenCalledWith(failure);
    expect(runtimeInstances[0].start).not.toHaveBeenCalled();
    expect(api.recoverPluginTransactions).not.toHaveBeenCalled();
    await expect(result.current.enable(pluginId, catalog.manifest.permissions))
      .rejects.toThrow(/startup policy is unavailable/i);
    await expect(result.current.loadDevelopmentPlugin())
      .rejects.toThrow(/startup policy is unavailable/i);
    expect(api.preparePluginEnable).not.toHaveBeenCalled();
    expect(api.chooseDevelopmentPluginArchive).not.toHaveBeenCalled();
  });

  it("does not replace the current catalog with an obsolete startup refresh", async () => {
    const previousPlugin = makePlugin({ enabled: false });
    const currentPlugin = makePlugin({ enabled: true });
    let finishRefresh: (plugins: PluginView[]) => void = () => {};
    const refresh = new Promise<PluginView[]>((resolve) => {
      finishRefresh = resolve;
    });
    vi.mocked(api.listPlugins).mockReset()
      .mockResolvedValueOnce([previousPlugin])
      .mockReturnValueOnce(refresh)
      .mockResolvedValueOnce([currentPlugin])
      .mockResolvedValueOnce([currentPlugin]);
    const rendered = renderHook(
      ({ onError }) => usePlugins(onError),
      { initialProps: { onError: reportError } },
    );
    await waitFor(() => expect(api.listPlugins).toHaveBeenCalledTimes(2));

    rendered.rerender({ onError: vi.fn() });
    await waitFor(() => expect(rendered.result.current.loading).toBe(false));
    expect(rendered.result.current.plugins).toEqual([currentPlugin]);
    await act(async () => finishRefresh([previousPlugin]));

    expect(rendered.result.current.plugins).toEqual([currentPlugin]);
  });

  it("keeps approved plugins stopped in startup safe mode without deleting their settings or packages", async () => {
    vi.mocked(api.getPluginStartupMode).mockResolvedValue(true);
    const enabled = makePlugin({
      enabled: true,
      status: "enabled",
      approvedPermissions: catalog.manifest.permissions,
      previouslyApproved: true,
    });
    const { result } = await mountReady([enabled]);

    expect(runtimeInstances[0].start).not.toHaveBeenCalled();
    expect(api.disablePlugin).not.toHaveBeenCalled();
    expect(result.current.plugins).toEqual([enabled]);
    expect(result.current.safeMode).toBe(true);
    await expect(result.current.enable(pluginId, catalog.manifest.permissions))
      .rejects.toThrow(/safe mode/i);
    expect(api.preparePluginEnable).not.toHaveBeenCalled();
  });

  it("does not re-enable a disabled plugin through Update all even with stale update metadata", async () => {
    const disabled = makePlugin({
      enabled: false,
      status: "update-available",
      previouslyApproved: true,
      approvedPermissions: [...catalog.manifest.permissions],
    });
    const { result } = await mountReady([disabled]);
    await act(async () => result.current.updateAll());
    expect(api.preparePluginEnable).not.toHaveBeenCalled();
    expect(runtimeInstances[0].start).not.toHaveBeenCalled();
  });

  it("binds only the host's clone token to a clone lease and keeps its display path out", async () => {
    const { result } = await mountReady([makePlugin({ enabled: true })]);
    const hostOptions = {
      gitCloneDestinationToken: "synthetic-destination",
      gitCloneDestinationPath: "/synthetic/clone",
    };
    const clone = { id: "clone", values: { url: "https://example.invalid/repo.git" } };
    await act(async () => {
      await result.current.runSourceControlAction(pluginId, "git", clone, "/synthetic/vault-alpha", hostOptions);
    });
    expect(runtimeInstances[0].runSourceControlAction).toHaveBeenLastCalledWith(
      pluginId, "git", clone,
      {
        workspaceScope: "/synthetic/vault-alpha", projectId: null,
        sourceControlActionId: "clone", gitCloneDestinationToken: "synthetic-destination",
      },
    );
    await act(async () => {
      await result.current.runSourceControlAction(pluginId, "git", { id: "refresh" }, "/synthetic/vault-alpha", hostOptions);
    });
    const calls = runtimeInstances[0].runSourceControlAction.mock.calls;
    expect(calls[calls.length - 1][3]).not.toHaveProperty("gitCloneDestinationToken");
    expect(JSON.stringify(runtimeInstances[0].runSourceControlAction.mock.calls)).not.toContain("/synthetic/clone");
  });

  it("coalesces concurrent development pickers and remains retryable after cancellation", async () => {
    const { result } = await mountReady([]);
    let finishSelection: (pluginId: string | null) => void = () => {};
    vi.mocked(api.chooseDevelopmentPluginArchive).mockImplementationOnce(() =>
      new Promise<string | null>((resolve) => { finishSelection = resolve; }),
    );
    let first: Promise<void>;
    let second: Promise<void>;
    act(() => {
      first = result.current.loadDevelopmentPlugin();
      second = result.current.loadDevelopmentPlugin();
    });
    expect(api.chooseDevelopmentPluginArchive).toHaveBeenCalledTimes(1);
    expect(result.current.developmentLoading).toBe(true);
    await act(async () => {
      finishSelection(null);
      await Promise.all([first, second]);
    });
    expect(result.current.developmentLoading).toBe(false);
    expect(api.listPlugins).not.toHaveBeenCalled();

    vi.mocked(api.chooseDevelopmentPluginArchive).mockResolvedValueOnce(pluginId);
    queueListPlugins([makePlugin()]);
    await act(async () => result.current.loadDevelopmentPlugin());
    expect(api.chooseDevelopmentPluginArchive).toHaveBeenCalledTimes(2);
    expect(api.listPlugins).toHaveBeenCalledTimes(1);
    expect(result.current.developmentLoading).toBe(false);
  });

  it("releases the development picker after an archive verification error", async () => {
    const { result } = await mountReady([]);
    vi.mocked(api.chooseDevelopmentPluginArchive).mockRejectedValueOnce(new Error("Synthetic invalid archive."));
    await act(async () => {
      await expect(result.current.loadDevelopmentPlugin()).rejects.toThrow("Synthetic invalid archive.");
    });
    expect(result.current.developmentLoading).toBe(false);
    vi.mocked(api.chooseDevelopmentPluginArchive).mockResolvedValueOnce(null);
    await act(async () => result.current.loadDevelopmentPlugin());
    expect(api.chooseDevelopmentPluginArchive).toHaveBeenCalledTimes(2);
  });

  it("keeps a disabled JSON/YAML viewer stopped at startup even with an update available", async () => {
    const viewer = makePlugin({
      catalog: {
        ...catalog,
        manifest: { ...catalog.manifest, id: "denote.json-yaml-viewer" },
      },
      enabled: false,
      status: "update-available",
      previouslyApproved: true,
      approvedPermissions: [{ capability: "structured-viewer" }],
    });
    const rendered = await mountReady([viewer]);
    expect(runtimeInstances[0].start).not.toHaveBeenCalled();
    expect(rendered.result.current.structuredViewers).toEqual([]);

    await act(async () => rendered.result.current.setAutoUpdateEnabled(true));
    rendered.rerender({
      currentProjectContext: null,
      currentWorkspaceIdentity: "/synthetic/vault-beta",
      currentContentAvailable: true,
    });

    expect(runtimeInstances[0].start).not.toHaveBeenCalled();
    expect(api.preparePluginEnable).not.toHaveBeenCalled();
    expect(rendered.result.current.plugins[0].enabled).toBe(false);
  });

  it.each([
    "structured-viewer",
    "kanban-board",
    "task-list",
    "note-graph",
    "calendar",
    "diagram-renderer",
    "text-styling",
    "note-comments",
    "presentation",
  ] as const)(
    "stops %s workers while content is unavailable and restarts them after unlock",
    async (capability) => {
    const enabled = makePlugin({
      enabled: true,
      approvedPermissions: [{ capability }],
    });
    const rendered = await mountReady(
      [enabled],
      null,
      "/synthetic/encrypted-vault",
      false,
    );
    const runtime = runtimeInstances[0];
    expect(runtime.start).not.toHaveBeenCalled();

    rendered.rerender({
      currentProjectContext: null,
      currentWorkspaceIdentity: "/synthetic/encrypted-vault",
      currentContentAvailable: true,
    });
    await waitFor(() => expect(runtime.start).toHaveBeenCalledWith(enabled));

    rendered.rerender({
      currentProjectContext: null,
      currentWorkspaceIdentity: "/synthetic/encrypted-vault",
      currentContentAvailable: false,
    });
    await waitFor(() => {
      if (
        capability === "note-graph" ||
        capability === "calendar" ||
        capability === "task-list" ||
        capability === "text-styling" ||
        capability === "note-comments" ||
        capability === "presentation"
      ) {
        expect(runtime.forceStop).toHaveBeenCalledWith(pluginId);
      } else {
        expect(runtime.stop).toHaveBeenCalledWith(pluginId);
      }
    });
    },
  );

  // Release gate: every catalog plugin has an explicit locked-vault contract.
  // Content plugins must not run while the vault is locked; the others keep
  // only metadata or rely on native refusal of locked-vault operations.
  const lockedVaultContract: Record<string, "stops while locked" | "keeps running"> = {
    "denote.reference": "keeps running",
    "denote.git": "keeps running",
    "denote.emoji-picker": "keeps running",
    "denote.json-yaml-viewer": "stops while locked",
    "denote.math": "stops while locked",
    "denote.mermaid": "stops while locked",
    "denote.kanban": "stops while locked",
    "denote.note-graph": "stops while locked",
    "denote.calendar": "stops while locked",
    "denote.task-lists": "stops while locked",
    "denote.reminders": "keeps running",
    "denote.code-intelligence": "stops while locked",
    "denote.time-tracking": "keeps running",
    "denote.text-styling": "stops while locked",
    "denote.note-comments": "stops while locked",
    "denote.presentations": "stops while locked",
    "denote.speech": "stops while locked",
    "denote.credential-store": "stops while locked",
    "denote.linter": "stops while locked",
    "denote.compiler": "stops while locked",
    "denote.terminal": "stops while locked",
    "denote.templates": "keeps running",
    "denote.import-export": "keeps running",
    "denote.proofreading": "keeps running",
    "denote.ai-assistant": "stops while locked",
    "denote.text-sorter": "stops while locked",
    "denote.sync": "keeps running",
  };

  it("declares a locked-vault contract for every catalog plugin", () => {
    expect(Object.keys(lockedVaultContract).sort())
      .toEqual(catalogJson.map((entry) => entry.manifest.id).sort());
  });

  it.each(catalogJson.map((entry) => [entry.manifest.id, entry] as const))(
    "applies the locked-vault contract to %s's real catalog permissions",
    async (id, entryValue) => {
      const entry: unknown = entryValue;
      assertValidPluginCatalogEntry(entry);
      const enabled = makePlugin({
        catalog: entry,
        status: "enabled",
        enabled: true,
        previouslyApproved: true,
        approvedPermissions: entry.manifest.permissions,
      });
      const contract = lockedVaultContract[id];
      const rendered = await mountReady([enabled], null, "/synthetic/encrypted-vault", false);
      const runtime = runtimeInstances[0];
      if (contract === "stops while locked") {
        expect(runtime.start).not.toHaveBeenCalled();
        rendered.rerender({
          currentProjectContext: null,
          currentWorkspaceIdentity: "/synthetic/encrypted-vault",
          currentContentAvailable: true,
        });
      }
      await waitFor(() => expect(runtime.start).toHaveBeenCalledWith(enabled));
      runtime.stop.mockClear();
      runtime.forceStop.mockClear();

      rendered.rerender({
        currentProjectContext: null,
        currentWorkspaceIdentity: "/synthetic/encrypted-vault",
        currentContentAvailable: false,
      });

      if (contract === "stops while locked") {
        await waitFor(() => expect(
          runtime.stop.mock.calls.length + runtime.forceStop.mock.calls.length,
        ).toBeGreaterThan(0));
      } else {
        await act(async () => { await Promise.resolve(); });
        expect(runtime.stop).not.toHaveBeenCalled();
        expect(runtime.forceStop).not.toHaveBeenCalled();
      }
      expect(api.disablePlugin).not.toHaveBeenCalled();
    },
  );

  it("keeps the app-wide sync tool across vault locks and switches while vault-bound tools follow the vault", async () => {
    const rendered = await mountReady([], null, "/synthetic/vault-alpha", true);
    const runtime = runtimeInstances[0];
    const sync: PluginSensitiveToolContribution = { pluginId: "denote.sync", id: "denote.sync.tool", title: "Sync", feature: "sync" };
    const credentials: PluginSensitiveToolContribution = {
      pluginId: "denote.credential-store", id: "denote.credential-store.tool", title: "Credential store", feature: "credential-store",
    };
    const assistant: PluginSensitiveToolContribution = {
      pluginId: "denote.ai-assistant", id: "denote.ai-assistant.tool", title: "Assistant", feature: "assistant",
    };
    act(() => runtime.onSensitiveToolsChanged?.([sync, credentials, assistant]));
    expect(rendered.result.current.sensitiveTools).toEqual([sync, credentials, assistant]);

    rendered.rerender({ currentProjectContext: null, currentWorkspaceIdentity: "/synthetic/vault-alpha", currentContentAvailable: false });
    expect(rendered.result.current.sensitiveTools).toEqual([sync]);

    rendered.rerender({ currentProjectContext: null, currentWorkspaceIdentity: "/synthetic/vault-beta", currentContentAvailable: true });
    expect(rendered.result.current.sensitiveTools).toEqual([sync]);
  });

  it("starts a sync plugin with a locked vault and keeps it running across vault changes", async () => {
    const syncPlugin = makePlugin({
      catalog: syncCatalog, status: "enabled", enabled: true, previouslyApproved: true,
      approvedPermissions: syncCatalog.manifest.permissions,
    });
    const rendered = await mountReady([syncPlugin], null, "/synthetic/encrypted-vault", false);
    const runtime = runtimeInstances[0];
    await waitFor(() => expect(runtime.start).toHaveBeenCalledWith(syncPlugin));
    runtime.stop.mockClear();
    runtime.forceStop.mockClear();

    rendered.rerender({ currentProjectContext: null, currentWorkspaceIdentity: "/synthetic/vault-beta", currentContentAvailable: true });
    rendered.rerender({ currentProjectContext: null, currentWorkspaceIdentity: "/synthetic/vault-beta", currentContentAvailable: false });
    await act(async () => { await Promise.resolve(); });

    expect(runtime.stop).not.toHaveBeenCalled();
    expect(runtime.forceStop).not.toHaveBeenCalled();
  });

  it("reloads plugins whose settings a sync cycle imported, but never the sync plugin itself", async () => {
    const other = makePlugin({ status: "enabled", enabled: true, approvedPermissions: catalog.manifest.permissions });
    const syncPlugin = makePlugin({
      catalog: syncCatalog, status: "enabled", enabled: true, approvedPermissions: syncCatalog.manifest.permissions,
    });
    const rendered = await mountReady([other, syncPlugin]);
    const runtime = runtimeInstances[0];
    await waitFor(() => expect(runtime.start).toHaveBeenCalledTimes(2));
    vi.mocked(api.listPlugins).mockResolvedValue([other, syncPlugin]);
    runtime.start.mockClear();
    runtime.stop.mockClear();

    await act(async () => {
      await rendered.result.current.reloadSyncedPlugins([pluginId, "denote.sync", pluginId, "denote.unknown"]);
    });

    expect(runtime.stop.mock.calls).toEqual([[pluginId]]);
    expect(runtime.start.mock.calls).toEqual([[other]]);
    expect(api.listPlugins).toHaveBeenCalled();
    expect(api.disablePlugin).not.toHaveBeenCalled();
    expect(reportError).not.toHaveBeenCalled();
  });

  it("reloads one running plugin on request", async () => {
    const enabled = makePlugin({ status: "enabled", enabled: true, approvedPermissions: catalog.manifest.permissions });
    const rendered = await mountReady([enabled]);
    const runtime = runtimeInstances[0];
    await waitFor(() => expect(runtime.start).toHaveBeenCalledWith(enabled));
    vi.mocked(api.listPlugins).mockResolvedValue([enabled]);
    runtime.start.mockClear();
    runtime.stop.mockClear();

    await act(async () => { await rendered.result.current.reloadPlugin(pluginId); });

    expect(runtime.stop.mock.calls).toEqual([[pluginId]]);
    expect(runtime.start.mock.calls).toEqual([[enabled]]);
    expect(api.setPluginSettings).not.toHaveBeenCalled();
  });

  describe("when a running plugin fails", () => {
    type Fail = (pluginId: string, error: unknown, kind?: "crash" | "startup") => void;
    const enabled = makePlugin({
      status: "enabled",
      enabled: true,
      approvedPermissions: catalog.manifest.permissions,
    });
    const mountRunning = async () => {
      const rendered = await mountReady([enabled]);
      const runtime = runtimeInstances[0];
      await waitFor(() => expect(runtime.start).toHaveBeenCalledWith(enabled));
      runtime.start.mockClear();
      vi.mocked(api.listPlugins).mockResolvedValue([enabled]);
      const fail = async (error: Error, kind?: "crash" | "startup") => {
        runtime.running = false;
        await act(async () => (runtime.onError as Fail)(pluginId, error, kind));
      };
      return { ...rendered, runtime, fail };
    };

    it("restarts it after a crash and keeps it enabled", async () => {
      const { result, runtime, fail } = await mountRunning();
      const crash = new Error("Synthetic worker crash");
      await fail(crash, "crash");
      await waitFor(() => expect(runtime.start).toHaveBeenCalledExactlyOnceWith(enabled));
      expect(reportError).toHaveBeenCalledWith(crash);
      expect(api.disablePlugin).not.toHaveBeenCalled();
      expect(result.current.plugins[0].enabled).toBe(true);
    });

    it("stops restarting after repeated crashes without disabling it", async () => {
      const { result, runtime, fail } = await mountRunning();
      for (let crash = 0; crash < 4; crash += 1) {
        await fail(new Error("Synthetic worker crash"), "crash");
        await waitFor(() => expect(result.current.busyPluginIds.size).toBe(0));
      }
      expect(runtime.start).toHaveBeenCalledTimes(3);
      expect(reportError).toHaveBeenLastCalledWith(
        expect.objectContaining({ message: expect.stringMatching(/keeps crashing.*still enabled/) }),
      );
      expect(api.disablePlugin).not.toHaveBeenCalled();
    });

    it("stays enabled when the restart itself fails", async () => {
      const { runtime, fail } = await mountRunning();
      runtime.start.mockImplementationOnce(async () => {
        (runtime.onError as Fail)(pluginId, new Error("Synthetic startup failure"), "startup");
        throw new Error("Synthetic startup failure");
      });
      await fail(new Error("Synthetic worker crash"), "crash");
      await waitFor(() => expect(reportError).toHaveBeenLastCalledWith(
        expect.objectContaining({ message: expect.stringMatching(/Synthetic startup failure.*still enabled/) }),
      ));
      expect(api.disablePlugin).not.toHaveBeenCalled();
    });

    it("does not restart a plugin that was disabled meanwhile", async () => {
      const { runtime, fail } = await mountRunning();
      vi.mocked(api.listPlugins).mockResolvedValue([{ ...enabled, enabled: false }]);
      await fail(new Error("Synthetic worker crash"), "crash");
      await waitFor(() => expect(api.listPlugins).toHaveBeenCalled());
      expect(runtime.start).not.toHaveBeenCalled();
    });

    it("disables and removes it after a protocol violation", async () => {
      const { result, runtime, fail } = await mountRunning();
      vi.mocked(api.disablePlugin).mockResolvedValue(undefined);
      vi.mocked(api.listPlugins).mockResolvedValue([{ ...enabled, status: "not-installed", enabled: false }]);
      const violation = new Error("Synthetic violation");
      await fail(violation);
      await waitFor(() => expect(api.disablePlugin).toHaveBeenCalledWith(pluginId));
      expect(api.rollbackPluginEnable).not.toHaveBeenCalled();
      expect(reportError).toHaveBeenCalledWith(violation);
      expect(runtime.start).not.toHaveBeenCalled();
      await waitFor(() => expect(result.current.plugins[0].enabled).toBe(false));
    });
  });

  it.each(["note-graph", "calendar", "task-list", "time-tracking", "text-styling", "note-comments", "presentation"] as const)("restarts %s workers when the host switches vaults", async (capability) => {
    const enabled = makePlugin({
      enabled: true,
      approvedPermissions: [{ capability }],
    });
    const rendered = await mountReady(
      [enabled],
      null,
      "/synthetic/vault-alpha",
      true,
    );
    const runtime = runtimeInstances[0];
    runtime.start.mockClear();
    runtime.stop.mockClear();
    runtime.forceStop.mockClear();

    rendered.rerender({
      currentProjectContext: null,
      currentWorkspaceIdentity: "/synthetic/vault-beta",
      currentContentAvailable: true,
    });

    await waitFor(() =>
      expect(runtime.forceStop).toHaveBeenCalledWith(pluginId),
    );
    await waitFor(() => expect(runtime.start).toHaveBeenCalledWith(enabled));
  });

  it.each([
    ["disable", false], ["disableAll", false], ["clearData", false],
    ["disable", true], ["disableAll", true], ["clearData", true],
  ] as const)(
      "confirms %s and checkpoints timers before removing code while locked (combined clocks: %s)",
      async (operation, combined) => {
        const enabled = makePlugin({ enabled: true, approvedPermissions: [
          { capability: "time-tracking" },
          ...(combined ? [{ capability: "clocks" as const }, { capability: "notifications" as const }] : []),
        ] });
        const confirmation = vi.fn().mockResolvedValue(false);
        const { result } = await mountReady([enabled], null, "/synthetic/vault-alpha", false, confirmation);
        const clock = { bootId: "synthetic-boot", wallTimeMs: 10_000, monotonicMs: 5_000 };
        vi.mocked(api.pluginTimeTrackingClock).mockResolvedValue(clock);
        vi.mocked(api.pluginClockSample).mockResolvedValue(clock);
        vi.mocked(api.pluginStorageSet).mockImplementation(async () => { callOrder.push("checkpoint"); });
        vi.mocked(api.disablePlugin).mockImplementation(async () => { callOrder.push("disable"); });
        const run = () => operation === "disableAll" ? result.current.disableAll() : result.current[operation](pluginId);
        await act(async () => { await run(); });
        expect(confirmation).toHaveBeenCalledWith([enabled.catalog.manifest.name]);
        expect(api.disablePlugin).not.toHaveBeenCalled();
        expect(api.pluginStorageSet).not.toHaveBeenCalled();

        confirmation.mockResolvedValue(true);
        queueListPlugins([{ ...enabled, enabled: false }]);
        await act(async () => { await run(); });
        expect(api.pluginStorageSet).toHaveBeenCalledWith(pluginId, "host.time-tracking-stop.v1", clock);
        if (combined) {
          expect(api.pluginStorageSet).toHaveBeenCalledWith(pluginId, "host.clocks-stop.v1", clock);
          expect(api.pluginClockSample).toHaveBeenCalledOnce();
          expect(api.pluginTimeTrackingClock).not.toHaveBeenCalled();
        }
        expect(api.pluginStorageSet).toHaveBeenCalledTimes(combined ? 2 : 1);
        expect(callOrder.lastIndexOf("checkpoint")).toBeLessThan(callOrder.indexOf("disable"));
      },
    );

  it("keeps combined clock workers running across vault switches and locks", async () => {
    const enabled = makePlugin({ enabled: true, approvedPermissions: [
      { capability: "time-tracking" }, { capability: "clocks" }, { capability: "notifications" },
    ] });
    const rendered = await mountReady([enabled]);
    const runtime = runtimeInstances[0];
    const clocks = [{ pluginId, id: `${pluginId}.clocks`, title: "Clocks" }];
    act(() => runtime.onClocksChanged?.(clocks));
    runtime.stop.mockClear();
    runtime.forceStop.mockClear();
    rendered.rerender({
      currentProjectContext: null, currentWorkspaceIdentity: "/synthetic/vault-beta", currentContentAvailable: false,
    });
    expect(rendered.result.current.clocks).toEqual(clocks);
    await act(async () => { await Promise.resolve(); });
    expect(runtime.stop).not.toHaveBeenCalled();
    expect(runtime.forceStop).not.toHaveBeenCalled();
  });

  it("withdraws calendar models immediately on a vault switch or lock", async () => {
    const enabled = makePlugin({ enabled: true, approvedPermissions: [{ capability: "calendar" }] });
    const rendered = await mountReady([enabled], null, "/synthetic/vault-alpha", true);
    const runtime = runtimeInstances[0];
    const calendar = { pluginId, id: `${pluginId}.calendar`, title: "Calendar" };
    act(() => runtime.onCalendarsChanged?.([calendar]));
    expect(rendered.result.current.calendars).toEqual([calendar]);
    rendered.rerender({
      currentProjectContext: null, currentWorkspaceIdentity: "/synthetic/vault-beta", currentContentAvailable: true,
    });
    expect(rendered.result.current.calendars).toEqual([]);
    await waitFor(() => expect(runtime.forceStop).toHaveBeenCalledWith(pluginId));
    act(() => runtime.onCalendarsChanged?.([calendar]));
    expect(rendered.result.current.calendars).toEqual([calendar]);
    rendered.rerender({
      currentProjectContext: null, currentWorkspaceIdentity: "/synthetic/vault-beta", currentContentAvailable: false,
    });
    expect(rendered.result.current.calendars).toEqual([]);
    await expect(rendered.result.current.queryCalendar(pluginId, calendar.id, {
      startDate: "2026-09-01", endDate: "2026-09-01", documents: [], skippedCount: 0, truncated: false,
    })).rejects.toThrow(/unavailable/);
    expect(runtime.queryCalendar).not.toHaveBeenCalled();
  });

  it("reactivates after settings import so shortcode enablement and lists take effect", async () => {
    const enabled = makePlugin({ enabled: true });
    const { result } = await mountReady([enabled]);
    const imported = { autocomplete: false, recents: "[]", favorites: "[]", tone: 0 };
    queueListPlugins([{ ...enabled, settings: imported }]);
    queueListPlugins([{ ...enabled, settings: imported }]);
    runtimeInstances[0].start.mockClear();
    await act(async () => {
      await result.current.importSettings(pluginId, 1, imported);
    });
    expect(api.importPluginSettings).toHaveBeenCalledWith(pluginId, 1, imported);
    expect(runtimeInstances[0].stop).toHaveBeenCalledWith(pluginId);
    expect(runtimeInstances[0].start).toHaveBeenCalledWith(expect.objectContaining({ settings: imported }));
  });

  it("rejects preference writes while a Settings operation owns the plugin queue", async () => {
    const { result } = await mountReady([makePlugin({ enabled: false })]);
    runtimeInstances[0].getEmojiPicker.mockReturnValue(emojiPicker);
    let finish: (value: Record<string, unknown>) => void = () => {};
    vi.mocked(api.setPluginSettings).mockImplementationOnce(
      () => new Promise((resolve) => { finish = resolve; }),
    );
    queueListPlugins([makePlugin()]);
    await act(async () => {
      const updating = result.current.updateSettings(pluginId, {});
      await vi.waitFor(() => expect(api.setPluginSettings).toHaveBeenCalled());
      await expect(result.current.saveEmojiPreferences(pluginId, emojiPicker.id, emojiPreferences))
        .rejects.toThrow(/no longer available/);
      finish({});
      await updating;
    });
    expect(api.getPluginSettings).not.toHaveBeenCalled();
  });

  it("publishes emoji contributions and saves scoped preferences without a worker restart", async () => {
    const { result } = await mountReady([makePlugin({ enabled: true })]);
    const runtime = runtimeInstances[0];
    runtime.getEmojiPicker.mockReturnValue(emojiPicker);
    await act(async () => runtime.onEmojiPickersChanged?.([emojiPicker]));
    expect(result.current.emojiPickers).toEqual([emojiPicker]);
    vi.mocked(api.getPluginSettings).mockResolvedValue({ autocomplete: true });
    vi.mocked(api.setPluginSettings).mockImplementation(async (_id, settings) => settings);
    runtime.start.mockClear();
    await act(async () => {
      await result.current.saveEmojiPreferences(pluginId, emojiPicker.id, emojiPreferences);
    });
    expect(api.setPluginSettings).toHaveBeenCalledWith(pluginId, {
      autocomplete: true, recents: '["\u{1f44b}"]', favorites: "[]", tone: 0,
    });
    expect(result.current.plugins[0].settings.recents).toBe('["\u{1f44b}"]');
    expect(runtime.start).not.toHaveBeenCalled();
    expect(runtime.stop).not.toHaveBeenCalled();
  });

  it("publishes Kanban contributions and forwards bounded parse and edit requests", async () => {
    const { result } = await mountReady([makePlugin({ enabled: true })]);
    const runtime = runtimeInstances[0];
    const board: PluginKanbanBoardContribution = {
      pluginId,
      id: `${pluginId}.kanban`,
      title: "Kanban boards",
      fileSuffixes: [".kanban.md"],
      defaultFileName: "Board.kanban.md",
    };
    await act(async () => runtime.onKanbanBoardsChanged?.([board]));
    expect(result.current.kanbanBoards).toEqual([board]);

    const request = {
      path: "Synthetic.kanban.md",
      source: "# Synthetic",
    };
    await result.current.parseKanbanBoard(pluginId, board.id, request);
    expect(runtime.parseKanbanBoard).toHaveBeenCalledWith(
      pluginId,
      board.id,
      request,
    );

    const editRequest = {
      ...request,
      edit: {
        type: "add-column" as const,
        title: "Doing",
        beforeColumnId: null,
      },
    };
    await result.current.editKanbanBoard(pluginId, board.id, editRequest);
    expect(runtime.editKanbanBoard).toHaveBeenCalledWith(
      pluginId,
      board.id,
      editRequest,
    );
  });

  it("publishes note graph contributions and forwards index and query requests", async () => {
    const { result } = await mountReady([makePlugin({ enabled: true })]);
    const runtime = runtimeInstances[0];
    const graph: PluginNoteGraphContribution = {
      pluginId,
      id: `${pluginId}.graph`,
      title: "Note graph",
    };
    await act(async () => runtime.onNoteGraphsChanged?.([graph]));
    expect(result.current.noteGraphs).toEqual([graph]);

    const indexRequest = {
      mode: "replace" as const,
      documents: [
        {
          path: "Alpha.md",
          title: "Alpha",
          source: "# Alpha",
          tags: [],
        },
      ],
      removedPaths: [],
      skippedCount: 0,
      truncated: false,
    };
    await result.current.indexNoteGraph(pluginId, graph.id, indexRequest);
    expect(runtime.indexNoteGraph).toHaveBeenCalledWith(
      pluginId,
      graph.id,
      indexRequest,
    );

    const query = {
      scope: "global" as const,
      activePath: "Alpha.md",
      folder: null,
      tag: null,
      orphanFilter: "all" as const,
      depth: 2 as const,
    };
    await result.current.queryNoteGraph(pluginId, graph.id, query);
    expect(runtime.queryNoteGraph).toHaveBeenCalledWith(
      pluginId,
      graph.id,
      query,
    );
  });

  it("publishes task list contributions and forwards index, query, and toggle requests", async () => {
    const { result } = await mountReady([makePlugin({ enabled: true })]);
    const runtime = runtimeInstances[0];
    const taskList: PluginTaskListContribution = {
      pluginId,
      id: `${pluginId}.tasks`,
      title: "Advanced task lists",
    };
    await act(async () => runtime.onTaskListsChanged?.([taskList]));
    expect(result.current.taskLists).toEqual([taskList]);
    const indexRequest = {
      mode: "replace" as const,
      documents: [
        {
          path: "Plan.md",
          title: "Plan",
          source: "- [ ] Synthetic",
        },
      ],
      removedPaths: [],
      skippedCount: 0,
      truncated: false,
    };
    await result.current.indexTaskList(pluginId, taskList.id, indexRequest);
    expect(runtime.indexTaskList).toHaveBeenCalledWith(
      pluginId,
      taskList.id,
      indexRequest,
    );
    const query = {
      status: "open" as const,
      tag: null,
      path: "",
      due: "all" as const,
      today: "2026-09-27",
      timeZone: "UTC",
    };
    await result.current.queryTaskList(pluginId, taskList.id, query);
    expect(runtime.queryTaskList).toHaveBeenCalledWith(
      pluginId,
      taskList.id,
      query,
    );
    const toggleRequest = {
      path: "Plan.md",
      source: "- [ ] Synthetic",
      locator: {
        path: "Plan.md",
        sourceLine: "- [ ] Synthetic",
        headingPath: [],
        occurrence: 1,
        matchCount: 1,
        checked: false,
      },
      checked: true,
    };
    await result.current.toggleTaskListItem(
      pluginId,
      taskList.id,
      toggleRequest,
    );
    expect(runtime.toggleTaskListItem).toHaveBeenCalledWith(
      pluginId,
      taskList.id,
      toggleRequest,
    );
  });

  it("serializes preferences and reports persistence errors without suppressing the next save", async () => {
    const { result } = await mountReady([makePlugin({ enabled: true })]);
    runtimeInstances[0].getEmojiPicker.mockReturnValue(emojiPicker);
    vi.mocked(api.getPluginSettings).mockResolvedValue({});
    vi.mocked(api.setPluginSettings)
      .mockRejectedValueOnce(new Error("Synthetic settings failure"))
      .mockImplementationOnce(async (_id, settings) => settings);
    await act(async () => {
      const first = result.current.saveEmojiPreferences(pluginId, emojiPicker.id, emojiPreferences);
      const second = result.current.saveEmojiPreferences(pluginId, emojiPicker.id, { ...emojiPreferences, tone: 3 });
      await expect(first).rejects.toThrow("Synthetic settings failure");
      await second;
    });
    expect(result.current.plugins[0].settings.tone).toBe(3);
  });

  it("flushes accepted preferences before shutdown while refusing new writes", async () => {
    const { result } = await mountReady([makePlugin({ enabled: true })]);
    runtimeInstances[0].getEmojiPicker.mockReturnValue(emojiPicker);
    vi.mocked(api.recoverPluginTransactions).mockResolvedValue();
    vi.mocked(api.getPluginSettings).mockResolvedValue({});
    vi.mocked(api.setPluginSettings).mockImplementation(async (_id, settings) => settings);
    await act(async () => {
      const write = result.current.saveEmojiPreferences(pluginId, emojiPicker.id, emojiPreferences);
      const shutdown = result.current.shutdown();
      await expect(result.current.saveEmojiPreferences(pluginId, emojiPicker.id, emojiPreferences))
        .rejects.toThrow(/no longer available/);
      await write;
      await shutdown;
    });
    expect(api.setPluginSettings).toHaveBeenCalledTimes(1);
    expect(runtimeInstances[0].stopAll).toHaveBeenCalled();
  });

  it("rejects in-flight preferences after a vault change or worker replacement", async () => {
    const { result, rerender } = await mountReady([makePlugin({ enabled: true })]);
    runtimeInstances[0].getEmojiPicker.mockReturnValue(emojiPicker);
    let finishRead: (value: Record<string, unknown>) => void = () => {};
    vi.mocked(api.getPluginSettings).mockImplementation(
      () => new Promise((resolve) => { finishRead = resolve; }),
    );
    await act(async () => {
      const write = result.current.saveEmojiPreferences(pluginId, emojiPicker.id, emojiPreferences);
      const rejected = expect(write).rejects.toThrow(/changed/);
      await Promise.resolve();
      rerender({
        currentProjectContext: null,
        currentWorkspaceIdentity: "/synthetic/vault-beta",
        currentContentAvailable: true,
      });
      runtimeInstances[0].getEmojiPicker.mockReturnValue({ ...emojiPicker });
      finishRead({});
      await rejected;
    });
    expect(api.setPluginSettings).not.toHaveBeenCalled();
  });

  it("waits for an issued settings write before disabling and deleting plugin data", async () => {
    const enabled = makePlugin({ enabled: true });
    const { result } = await mountReady([enabled]);
    runtimeInstances[0].getEmojiPicker.mockReturnValue(emojiPicker);
    vi.mocked(api.getPluginSettings).mockResolvedValue({});
    let finishWrite: (value: Record<string, unknown>) => void = () => {};
    vi.mocked(api.setPluginSettings).mockImplementation(
      () => new Promise((resolve) => { finishWrite = resolve; }),
    );
    queueListPlugins([makePlugin()]);
    await act(async () => {
      const write = result.current.saveEmojiPreferences(pluginId, emojiPicker.id, emojiPreferences);
      const rejected = expect(write).rejects.toThrow(/changed/);
      await vi.waitFor(() => expect(api.setPluginSettings).toHaveBeenCalled());
      const disable = result.current.disable(pluginId);
      expect(api.disablePlugin).not.toHaveBeenCalled();
      finishWrite({});
      await rejected;
      await disable;
    });
    expect(api.disablePlugin).toHaveBeenCalledWith(pluginId);
  });

  it("keeps the catalog usable when bundle metadata fails to load", async () => {
    vi.mocked(api.listPluginBundles).mockRejectedValueOnce(
      new Error("Invalid embedded plugin bundles"),
    );
    const { result } = await mountReady([makePlugin()]);

    expect(result.current.plugins).toEqual([makePlugin()]);
    expect(result.current.bundles).toEqual([]);
    expect(reportError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Invalid embedded plugin bundles" }),
    );
  });

  it("exposes bundle metadata independently from the plugin catalog", async () => {
    vi.mocked(api.listPluginBundles).mockResolvedValueOnce([
      {
        id: "code-tooling",
        name: "Code tooling",
        categories: ["code"],
        roles: [
          {
            id: "terminal",
            name: "Terminal",
            candidatePluginIds: [],
          },
        ],
      },
    ]);
    const { result } = await mountReady([makePlugin()]);

    await waitFor(() => expect(result.current.bundles).toHaveLength(1));
    expect(result.current.bundles[0].roles[0].name).toBe("Terminal");
  });

  it("enables a plugin in prepare -> runtime.start -> commit -> refresh order", async () => {
    const notEnabled = makePlugin({ enabled: false });
    const { result } = await mountReady([notEnabled]);

    vi.mocked(api.preparePluginEnable).mockImplementationOnce(async () => {
      callOrder.push("prepare");
      return {
        pluginId,
        version: "1.0.0",
        entrypoint: "dist/index.js",
        transactionId: "tx-1",
      };
    });

    queueListPlugins([notEnabled]); // re-fetch of the "prepared" plugin state
    vi.mocked(api.commitPluginEnable).mockImplementationOnce(async () => {
      callOrder.push("commit");
    });
    queueListPlugins([makePlugin({ enabled: true })]); // post-commit refresh

    await act(async () => {
      await result.current.enable(pluginId, []);
    });

    expect(callOrder).toEqual([
      "prepare",
      "listPlugins",
      "start",
      "commit",
      "listPlugins",
    ]);
    expect(runtimeInstances[0].start).toHaveBeenCalledTimes(1);
    expect(api.commitPluginEnable).toHaveBeenCalledWith("tx-1");
    expect(result.current.plugins).toEqual([makePlugin({ enabled: true })]);
  });

  it("starts a prepared runtime with the exact permissions native preparation accepted", async () => {
    const notEnabled = makePlugin({ enabled: false, approvedPermissions: [] });
    const approvedPermissions = [{ capability: "structured-viewer" }] as const;
    const { result } = await mountReady([notEnabled]);
    vi.mocked(api.preparePluginEnable).mockResolvedValueOnce({
      pluginId,
      version: "1.0.0",
      entrypoint: "dist/index.js",
      transactionId: "tx-structured",
    });
    // A renderer refresh may lag the native pending transaction. Runtime
    // startup must still use the exact payload preparePluginEnable accepted.
    queueListPlugins([notEnabled]);
    vi.mocked(api.commitPluginEnable).mockResolvedValueOnce(undefined);
    queueListPlugins([
      makePlugin({
        enabled: true,
        approvedPermissions: [...approvedPermissions],
      }),
    ]);

    await act(async () => {
      await result.current.enable(pluginId, [...approvedPermissions]);
    });

    expect(runtimeInstances[0].start).toHaveBeenCalledWith(
      expect.objectContaining({
        approvedPermissions: [...approvedPermissions],
      }),
    );
  });

  it("updates only previously approved plugins that actually have updates", async () => {
    const gitCatalog = {
      ...catalog,
      manifest: {
        ...catalog.manifest,
        id: "denote.git",
        name: "Git vault versioning",
      },
    };
    const git = makePlugin({
      catalog: gitCatalog,
      status: "update-available",
      enabled: true,
      previouslyApproved: true,
    });
    const reference = makePlugin({
      status: "not-installed",
      previouslyApproved: true,
    });
    const { result } = await mountReady([git, reference]);
    vi.mocked(api.preparePluginEnable).mockImplementationOnce(async () => {
      callOrder.push("prepare");
      return {
        pluginId: "denote.git",
        version: "0.4.0",
        entrypoint: "dist/index.js",
        transactionId: "tx-git",
      };
    });
    queueListPlugins([git, reference]);
    vi.mocked(api.commitPluginEnable).mockImplementationOnce(async () => {
      callOrder.push("commit");
    });
    queueListPlugins([
      { ...git, status: "enabled", enabled: true },
      reference,
    ]);

    await act(async () => {
      await result.current.updateAll();
    });

    expect(callOrder).toEqual([
      "stop",
      "prepare",
      "listPlugins",
      "start",
      "commit",
      "listPlugins",
    ]);
    expect(api.preparePluginEnable).toHaveBeenCalledTimes(1);
    expect(api.preparePluginEnable).toHaveBeenCalledWith(
      "denote.git",
      gitCatalog.manifest.permissions,
    );
    expect(api.commitPluginEnable).toHaveBeenCalledWith("tx-git");
    expect(runtimeInstances[0].start).toHaveBeenCalledWith(git);
  });

  it("does not auto-update plugins by default", async () => {
    const outdated = makePlugin({
      status: "update-available",
      enabled: true,
      previouslyApproved: true,
      approvedPermissions: [...catalog.manifest.permissions],
    });
    await mountReady([outdated]);

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(api.preparePluginEnable).not.toHaveBeenCalled();
  });

  it("automatically updates a previously approved plugin whose permissions are unchanged", async () => {
    const outdated = makePlugin({
      status: "update-available",
      enabled: true,
      previouslyApproved: true,
      approvedPermissions: [...catalog.manifest.permissions],
    });
    const { result } = await mountReady([outdated]);

    vi.mocked(api.preparePluginEnable).mockImplementationOnce(async () => {
      callOrder.push("prepare");
      return {
        pluginId,
        version: catalog.manifest.version,
        entrypoint: "dist/index.js",
        transactionId: "tx-auto",
      };
    });
    queueListPlugins([outdated]);
    vi.mocked(api.commitPluginEnable).mockImplementationOnce(async () => {
      callOrder.push("commit");
    });
    queueListPlugins([{ ...outdated, status: "enabled" }]);

    act(() => {
      result.current.setAutoUpdateEnabled(true);
    });

    await waitFor(() =>
      expect(api.commitPluginEnable).toHaveBeenCalledWith("tx-auto"),
    );
    expect(api.preparePluginEnable).toHaveBeenCalledWith(
      pluginId,
      catalog.manifest.permissions,
    );
  });

  it("automatically updates a plugin whose update asks for fewer permissions", async () => {
    const outdated = makePlugin({
      status: "update-available",
      enabled: true,
      previouslyApproved: true,
      approvedPermissions: [
        ...catalog.manifest.permissions,
        { capability: "network", hosts: ["example.com"] },
      ],
    });
    const { result } = await mountReady([outdated]);

    act(() => {
      result.current.setAutoUpdateEnabled(true);
    });

    await waitFor(() =>
      expect(api.preparePluginEnable).toHaveBeenCalledWith(pluginId, catalog.manifest.permissions),
    );
  });

  it("never auto-updates a plugin whose update requests different permissions", async () => {
    const outdated = makePlugin({
      status: "update-available",
      enabled: true,
      previouslyApproved: true,
      // Missing a permission the current catalog manifest requests, so the
      // update expands what the plugin can access.
      approvedPermissions: catalog.manifest.permissions.slice(1),
    });
    const { result } = await mountReady([outdated]);

    act(() => {
      result.current.setAutoUpdateEnabled(true);
    });

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(api.preparePluginEnable).not.toHaveBeenCalled();
  });

  it("never auto-updates a plugin the user has disabled", async () => {
    const disabledButUpdatable = makePlugin({
      status: "update-available",
      enabled: false,
      previouslyApproved: true,
      approvedPermissions: [...catalog.manifest.permissions],
    });
    const { result } = await mountReady([disabledButUpdatable]);

    act(() => {
      result.current.setAutoUpdateEnabled(true);
    });

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(api.preparePluginEnable).not.toHaveBeenCalled();
  });

  it("restarts the installed version when an explicit update fails", async () => {
    const current = makePlugin({
      status: "update-available",
      enabled: true,
      previouslyApproved: true,
    });
    const { result } = await mountReady([current]);
    vi.mocked(api.preparePluginEnable).mockImplementationOnce(async () => {
      callOrder.push("prepare");
      return {
        pluginId,
        version: "2.0.0",
        entrypoint: "dist/index.js",
        transactionId: "tx-update",
      };
    });
    queueListPlugins([current]);
    runtimeInstances[0].start.mockRejectedValueOnce(
      new Error("Synthetic update activation failed"),
    );
    vi.mocked(api.rollbackPluginEnable).mockImplementationOnce(async () => {
      callOrder.push("rollback");
    });
    queueListPlugins([current]);

    await act(async () => {
      await expect(
        result.current.enable(pluginId, current.catalog.manifest.permissions),
      ).rejects.toThrow("Synthetic update activation failed");
    });

    expect(callOrder).toEqual([
      "stop",
      "prepare",
      "listPlugins",
      "rollback",
      "listPlugins",
      "start",
    ]);
    expect(api.rollbackPluginEnable).toHaveBeenCalledWith(
      "tx-update",
      "Synthetic update activation failed",
    );
    expect(runtimeInstances[0].start).toHaveBeenLastCalledWith(current);
  });

  it("restarts the installed version when the update download returns 404 before preparation", async () => {
    const current = makePlugin({
      status: "update-available",
      enabled: true,
      previouslyApproved: true,
    });
    const { result } = await mountReady([current]);
    vi.mocked(api.preparePluginEnable).mockImplementationOnce(async () => {
      callOrder.push("prepare");
      throw new Error("Synthetic plugin download returned HTTP 404 Not Found");
    });
    queueListPlugins([current]);

    await act(async () => {
      await expect(
        result.current.enable(pluginId, current.catalog.manifest.permissions),
      ).rejects.toThrow("HTTP 404 Not Found");
    });

    expect(callOrder).toEqual(["stop", "prepare", "listPlugins", "start"]);
    expect(api.commitPluginEnable).not.toHaveBeenCalled();
    expect(api.rollbackPluginEnable).not.toHaveBeenCalled();
    expect(api.disablePlugin).not.toHaveBeenCalled();
    expect(runtimeInstances[0].start).toHaveBeenLastCalledWith(current);
    expect(result.current.busyPluginIds.size).toBe(0);
  });

  it("stops the runtime and rolls back without committing when the runtime fails to start", async () => {
    const notEnabled = makePlugin({ enabled: false });
    const { result } = await mountReady([notEnabled]);

    vi.mocked(api.preparePluginEnable).mockImplementationOnce(async () => {
      callOrder.push("prepare");
      return {
        pluginId,
        version: "1.0.0",
        entrypoint: "dist/index.js",
        transactionId: "tx-2",
      };
    });
    queueListPlugins([notEnabled]);
    // The runtime reports it started, but is no longer running by the time
    // enablement checks it, which is the "failed start" path that must roll
    // back and must never commit.
    runtimeInstances[0].isRunning.mockReturnValueOnce(false);
    vi.mocked(api.rollbackPluginEnable).mockImplementationOnce(async () => {
      callOrder.push("rollback");
    });
    queueListPlugins([notEnabled]); // post-failure refresh

    await act(async () => {
      await expect(result.current.enable(pluginId, [])).rejects.toThrow(
        /stopped before enablement completed/,
      );
    });

    expect(callOrder).toEqual([
      "prepare",
      "listPlugins",
      "start",
      "stop",
      "rollback",
      "listPlugins",
    ]);
    expect(api.commitPluginEnable).not.toHaveBeenCalled();
    expect(api.rollbackPluginEnable).toHaveBeenCalledWith(
      "tx-2",
      expect.stringMatching(/stopped before enablement completed/),
    );
  });

  it("stops the runtime before deleting the native package on disable", async () => {
    const enabled = makePlugin({ enabled: true });
    const { result } = await mountReady([enabled]);

    vi.mocked(api.disablePlugin).mockImplementationOnce(async () => {
      callOrder.push("disablePlugin");
    });
    queueListPlugins([makePlugin({ enabled: false })]);

    await act(async () => {
      await result.current.disable(pluginId);
    });

    expect(callOrder).toEqual(["stop", "disablePlugin", "listPlugins"]);
    expect(api.disablePlugin).toHaveBeenCalledWith(pluginId);
  });

  it("does not resurrect a graph runtime during a workspace switch and disable", async () => {
    const enabled = makePlugin({
      enabled: true,
      approvedPermissions: [{ capability: "note-graph" }],
    });
    const rendered = await mountReady(
      [enabled],
      null,
      "/synthetic/vault-alpha",
      true,
    );
    const runtime = runtimeInstances[0];
    runtime.start.mockClear();
    let finishStop: (() => void) | undefined;
    runtime.stop.mockImplementationOnce(async () => {
      runtime.running = false;
      callOrder.push("stop");
      await new Promise<void>((resolve) => {
        finishStop = resolve;
      });
    });
    queueListPlugins([makePlugin({ enabled: false })]);

    let disabling: Promise<void> | undefined;
    act(() => {
      disabling = rendered.result.current.disable(pluginId);
    });
    await waitFor(() => expect(runtime.stop).toHaveBeenCalledWith(pluginId));

    rendered.rerender({
      currentProjectContext: null,
      currentWorkspaceIdentity: "/synthetic/vault-beta",
      currentContentAvailable: true,
    });
    await new Promise((resolve) => window.setTimeout(resolve, 0));
    expect(runtime.start).not.toHaveBeenCalled();

    finishStop?.();
    await act(async () => {
      await disabling;
    });
    expect(runtime.start).not.toHaveBeenCalled();
    expect(api.disablePlugin).toHaveBeenCalledWith(pluginId);
  });

  it("restores only previously enabled plugins, and only after transaction recovery", async () => {
    const enabled = makePlugin({ enabled: true });
    const disabled = makePlugin({
      enabled: false,
      catalog: {
        ...catalog,
        manifest: { ...catalog.manifest, id: "denote.other" },
      },
    });
    queueRecoverTransactions();
    queueListPlugins([enabled, disabled]);
    queueListPlugins([enabled, disabled]); // final listPlugins after restore loop

    const { result } = renderHook(() => usePlugins(reportError));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(callOrder).toEqual([
      "recoverPluginTransactions",
      "listPlugins",
      "start",
      "listPlugins",
    ]);
    expect(runtimeInstances[0].start).toHaveBeenCalledTimes(1);
    expect(runtimeInstances[0].start).toHaveBeenCalledWith(
      expect.objectContaining({
        catalog: expect.objectContaining({
          manifest: expect.objectContaining({ id: pluginId }),
        }),
      }),
    );
  });

  it("stops all runtimes and recovers transactions on shutdown", async () => {
    const { result } = await mountReady([makePlugin({ enabled: false })]);
    queueRecoverTransactions();

    await act(async () => {
      await result.current.shutdown();
    });

    expect(callOrder).toEqual(["stopAll", "recoverPluginTransactions"]);
    expect(runtimeInstances[0].stopAll).toHaveBeenCalledTimes(1);
    expect(api.recoverPluginTransactions).toHaveBeenCalledTimes(1);
  });

  it("publishes command contributions from the active runtime", async () => {
    const { result } = await mountReady([makePlugin({ enabled: true })]);
    const publishCommands = runtimeInstances[0].onCommandsChanged as (
      commands: Array<{ pluginId: string; id: string; title: string }>,
    ) => void;

    act(() => {
      publishCommands([
        {
          pluginId,
          id: "denote.reference.verify-keychain",
          title: "Plugin host: verify keychain isolation",
        },
      ]);
    });

    expect(result.current.commands).toEqual([
      {
        pluginId,
        id: "denote.reference.verify-keychain",
        title: "Plugin host: verify keychain isolation",
      },
    ]);
  });

  it("provides the current project before startup and forwards later changes", async () => {
    const initial = {
      projectId: "project-alpha",
      rootPath: "code/alpha",
    };
    const rendered = await mountReady([makePlugin({ enabled: true })], initial);

    expect(runtimeInstances[0].setProjectContext).toHaveBeenCalledWith(
      initial,
      [],
    );
    expect(runtimeInstances[0].setWorkspaceIdentity).toHaveBeenCalledWith(
      "/synthetic/vault-alpha",
    );

    const next = {
      projectId: "project-beta",
      rootPath: "code/beta",
    };
    rendered.rerender({
      currentProjectContext: next,
      currentWorkspaceIdentity: "/synthetic/vault-alpha",
      currentContentAvailable: true,
    });
    await waitFor(() => {
      expect(runtimeInstances[0].setProjectContext).toHaveBeenLastCalledWith(
        next,
        [],
      );
    });

    rendered.rerender({
      currentProjectContext: null,
      currentWorkspaceIdentity: "/synthetic/vault-alpha",
      currentContentAvailable: true,
    });
    await waitFor(() => {
      expect(runtimeInstances[0].setProjectContext).toHaveBeenLastCalledWith(
        null,
        [],
      );
    });
  });

  it("reports a vault switch that leaves the project context null", async () => {
    const rendered = await mountReady([makePlugin({ enabled: true })]);
    const runtime = runtimeInstances[0];
    runtime.setWorkspaceIdentity.mockClear();
    runtime.setProjectContext.mockClear();

    rendered.rerender({
      currentProjectContext: null,
      currentWorkspaceIdentity: "/synthetic/vault-beta",
      currentContentAvailable: true,
    });

    await waitFor(() => {
      expect(runtime.setWorkspaceIdentity).toHaveBeenLastCalledWith(
        "/synthetic/vault-beta",
      );
    });
    // The workspace is applied before the project, so a plugin cannot act on
    // the new project while it still believes it is in the previous vault.
    expect(
      runtime.setWorkspaceIdentity.mock.invocationCallOrder[0],
    ).toBeLessThan(runtime.setProjectContext.mock.invocationCallOrder[0]);
  });

  it("captures the current nullable project ID when a command starts", async () => {
    const initial = {
      projectId: "project-alpha",
      rootPath: "code/alpha",
    };
    const rendered = await mountReady([makePlugin({ enabled: true })], initial);

    await act(async () => {
      await rendered.result.current.runCommand(
        pluginId,
        "denote.reference.synthetic",
        "/vault",
      );
    });
    expect(runtimeInstances[0].runCommand).toHaveBeenLastCalledWith(
      pluginId,
      "denote.reference.synthetic",
      {
        workspaceScope: "/vault",
        projectId: "project-alpha",
        sourceControlActionId: null,
      },
    );

    rendered.rerender({
      currentProjectContext: null,
      currentWorkspaceIdentity: "/synthetic/vault-alpha",
      currentContentAvailable: true,
    });
    await act(async () => {
      await rendered.result.current.runCommand(
        pluginId,
        "denote.reference.synthetic",
        "/vault",
      );
    });
    expect(runtimeInstances[0].runCommand).toHaveBeenLastCalledWith(
      pluginId,
      "denote.reference.synthetic",
      { workspaceScope: "/vault", projectId: null, sourceControlActionId: null },
    );
  });

  it("publishes source control providers and scopes their actions", async () => {
    const projectContext = {
      projectId: "project-alpha",
      rootPath: "code/alpha",
    };
    const rendered = await mountReady(
      [makePlugin({ enabled: true })],
      projectContext,
    );
    const model = {
      selectedTab: "changes",
      selectedView: { kind: "repository" },
      repository: {
        repositoryId: "repo-1",
        label: "Synthetic repository",
        initialized: true,
        branch: "main",
        upstream: null,
        ahead: 0,
        behind: 0,
        latestCommit: null,
        busy: false,
      },
      resourceGroups: [],
      branches: [],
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
      remoteAccess: {
        authMode: "public" as const,
        cloneAvailable: true,
        githubAvailable: false,
        repositories: [],
        cleanup: null,
        review: null,
      },
    } as const;
    const publishProviders = runtimeInstances[0]
      .onSourceControlProvidersChanged as (
      providers: Array<{
        pluginId: string;
        id: string;
        title: string;
        model: typeof model;
      }>,
    ) => void;

    act(() => {
      publishProviders([
        {
          pluginId,
          id: "denote.reference.git",
          title: "Git",
          model,
        },
      ]);
    });
    expect(rendered.result.current.sourceControlProviders).toEqual([
      {
        pluginId,
        id: "denote.reference.git",
        title: "Git",
        model,
      },
    ]);

    await act(async () => {
      await rendered.result.current.runSourceControlAction(
        pluginId,
        "denote.reference.git",
        { id: "refresh", values: { force: true } },
        "/vault",
      );
    });
    expect(
      runtimeInstances[0].runSourceControlAction,
    ).toHaveBeenLastCalledWith(
      pluginId,
      "denote.reference.git",
      { id: "refresh", values: { force: true } },
      {
        workspaceScope: "/vault",
        projectId: "project-alpha",
        // The lease names the action the host is running, so a host operation
        // reserved for one action cannot be reached from another.
        sourceControlActionId: "refresh",
      },
    );

    await act(async () => {
      await rendered.result.current.runSourceControlAction(
        pluginId,
        "denote.reference.git",
        { id: "commit", values: { message: "Signed synthetic change" } },
        "/vault",
        { gitSigningPassphrase: "synthetic-passphrase" },
      );
    });
    expect(
      runtimeInstances[0].runSourceControlAction,
    ).toHaveBeenLastCalledWith(
      pluginId,
      "denote.reference.git",
      { id: "commit", values: { message: "Signed synthetic change" } },
      {
        workspaceScope: "/vault",
        projectId: "project-alpha",
        sourceControlActionId: "commit",
        gitSigningPassphrase: "synthetic-passphrase",
      },
    );
  });

  it("publishes automatic local commit schedules from the active runtime", async () => {
    const rendered = await mountReady([makePlugin({ enabled: true })]);
    const publishSchedules = runtimeInstances[0]
      .onAutomaticLocalCommitsChanged as (
      schedules: Array<Record<string, unknown>>,
    ) => void;

    act(() => {
      publishSchedules([
        {
          pluginId,
          id: "denote.reference.nightly",
          intervalMinutes: 15,
          message: "Synthetic automatic commit",
          includePatterns: [],
          excludePatterns: [],
          authorName: null,
          authorEmail: null,
          pushAfterCommit: false,
        },
      ]);
    });

    expect(rendered.result.current.automaticLocalCommits).toEqual([
      expect.objectContaining({
        pluginId,
        id: "denote.reference.nightly",
        intervalMinutes: 15,
      }),
    ]);

    act(() => {
      publishSchedules([]);
    });
    expect(rendered.result.current.automaticLocalCommits).toEqual([]);
  });

  it("reloads a running runtime so a settings change takes effect", async () => {
    const enabled = makePlugin({ enabled: true });
    const { result } = await mountReady([enabled]);
    queueListPlugins([enabled]);
    queueListPlugins([enabled]);

    await act(async () => {
      await result.current.updateSettings(pluginId, {
        autoCommitIntervalMinutes: 15,
      });
    });

    expect(api.setPluginSettings).toHaveBeenCalledWith(pluginId, {
      autoCommitIntervalMinutes: 15,
    });
    // The runtime is restarted, not reinstalled: no transaction is prepared
    // and the plugin stays enabled throughout.
    expect(callOrder).toEqual([
      "listPlugins",
      "stop",
      "start",
      "listPlugins",
    ]);
    expect(api.preparePluginEnable).not.toHaveBeenCalled();
    expect(api.disablePlugin).not.toHaveBeenCalled();
  });

  it("disables a plugin whose runtime cannot restart after a settings change", async () => {
    const enabled = makePlugin({ enabled: true });
    const { result } = await mountReady([enabled]);
    queueListPlugins([enabled]);
    runtimeInstances[0].start.mockRejectedValueOnce(
      new Error("Synthetic reload failure"),
    );
    queueListPlugins([makePlugin({ enabled: false })]);

    let failure: unknown = null;
    await act(async () => {
      failure = await result.current
        .updateSettings(pluginId, { autoCommitIntervalMinutes: 15 })
        .catch((error: unknown) => error);
    });

    expect(failure).toEqual(
      expect.objectContaining({ message: "Synthetic reload failure" }),
    );
    expect(api.disablePlugin).toHaveBeenCalledWith(pluginId);
    expect(result.current.plugins).toEqual([makePlugin({ enabled: false })]);
  });

  it("leaves a disabled plugin unstarted when its settings change", async () => {
    const disabled = makePlugin({ enabled: false });
    const { result } = await mountReady([disabled]);
    queueListPlugins([disabled]);

    await act(async () => {
      await result.current.updateSettings(pluginId, {
        autoCommitIntervalMinutes: 0,
      });
    });

    expect(callOrder).toEqual(["listPlugins"]);
    expect(runtimeInstances[0].stop).not.toHaveBeenCalled();
    expect(runtimeInstances[0].start).not.toHaveBeenCalled();
  });
});
