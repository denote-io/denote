import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, errorMessage } from "../lib/api";
import type { PluginBundleMetadata, PluginView } from "../types";
import type {
  PluginAuthoringRequest,
  PluginAuthoringResult,
  PluginCalendarModel,
  PluginCalendarRequest,
  PluginDiagramRenderRequest,
  PluginDiagramRenderResult,
  PluginKanbanBoardModel,
  PluginKanbanBoardRequest,
  PluginKanbanEditRequest,
  PluginKanbanEditResult,
  PluginNoteGraphIndexRequest,
  PluginNoteGraphModel,
  PluginNoteGraphQuery,
  PluginNoteEvent,
  PluginEmojiPreferences,
  PluginPermissionRequest,
  PluginProjectContext,
  PluginProjectRepositoryContext,
  PluginReminderModel,
  PluginReminderMutationRequest,
  PluginReminderQuery,
  PluginReminderTargetsModel,
  PluginReminderTargetsRequest,
  PluginSourceControlAction,
  PluginStructuredViewerParseRequest,
  PluginStructuredViewModel,
  PluginTaskListIndexRequest,
  PluginTaskListModel,
  PluginTaskListQuery,
  PluginTaskListToggleRequest,
  PluginTaskListToggleResult,
  PluginCodeRequest,
  PluginCodeResult,
  PluginTimeTrackingRequest,
  PluginTimeTrackingModel,
  PluginClockRequest,
  PluginClockModel,
} from "@denote/plugin-sdk";
import { CLOCKS_STOP_KEY, TIME_TRACKING_STOP_KEY } from "@denote/plugin-sdk";
import type { PluginCodeContribution } from "./codeIntelligence";
import type { PluginToolContribution, PluginToolParseRequest, PluginToolParseResult } from "@denote/plugin-sdk";
import {
  PluginWorkerRuntime,
  type PluginAuthoringContribution,
  type PluginSensitiveToolContribution,
  type PluginCalendarContribution,
  type PluginActionLeaseScope,
  type PluginActionHostSecrets,
  type PluginVaultClonedHandler,
  type PluginAutomaticLocalCommitContribution,
  type PluginCommandContribution,
  type PluginSidebarContribution,
  type PluginStatusContribution,
  type PluginDecorationContribution,
  type PluginDiagramRendererContribution,
  type PluginEmojiPickerContribution,
  type PluginKanbanBoardContribution,
  type PluginNoteGraphContribution,
  type PluginReminderContribution,
  type PluginTimeTrackingContribution,
  type PluginClockContribution,
  type PluginSourceControlContribution,
  type PluginStructuredViewerContribution,
  type PluginTaskListContribution,
} from "./workerRuntime";
import { emojiPreferenceSettings } from "./emojiPickers";
import {
  getPluginAutoUpdateEnabled,
  savePluginAutoUpdateEnabled,
} from "../lib/pluginAutoUpdate";

const MAX_CRASH_RESTARTS = 3;
const CRASH_WINDOW_MS = 60_000;
const EMPTY_PROJECT_REPOSITORIES: PluginProjectRepositoryContext[] = [];
const EMPTY_CALENDARS: PluginCalendarContribution[] = [];
const EMPTY_TASK_LISTS: PluginTaskListContribution[] = [];
const EMPTY_AUTHORING: PluginAuthoringContribution[] = [];
const EMPTY_SENSITIVE_TOOLS: PluginSensitiveToolContribution[] = [];
const EMPTY_TIME_TRACKERS: PluginTimeTrackingContribution[] = [];

/**
 * Compares two permission requests for exact equality, independent of key
 * order. Used to decide whether an update can be applied automatically: an
 * update that expands or otherwise changes what a plugin can access must
 * always go through explicit, reviewed approval instead.
 *
 * This switches exhaustively over every current `PluginPermissionRequest`
 * variant. A future scoped variant added to the SDK must be handled here
 * explicitly (the `never` check below fails the build otherwise) so this
 * comparison can never silently treat a differently scoped grant as
 * unchanged.
 */
function permissionRequestEqual(
  a: PluginPermissionRequest,
  b: PluginPermissionRequest,
): boolean {
  if (a.capability !== b.capability) {
    return false;
  }
  const sortedJson = (values: string[] | undefined) =>
    JSON.stringify([...(values ?? [])].sort());
  switch (a.capability) {
    case "network": {
      const other = b as Extract<PluginPermissionRequest, { capability: "network" }>;
      return sortedJson(a.hosts) === sortedJson(other.hosts);
    }
    case "process": {
      const other = b as Extract<PluginPermissionRequest, { capability: "process" }>;
      return (
        sortedJson(a.executables.macos) === sortedJson(other.executables.macos) &&
        sortedJson(a.executables.linux) === sortedJson(other.executables.linux) &&
        sortedJson(a.executables.windows) === sortedJson(other.executables.windows)
      );
    }
    case "commands":
    case "sidebar":
    case "status":
    case "editor-decoration":
    case "emoji-picker":
    case "structured-viewer":
    case "kanban-board":
    case "task-list":
    case "text-styling":
    case "note-comments":
    case "presentation":
    case "speech":
    case "credential-store":
    case "sync":
    case "note-graph":
    case "calendar":
    case "reminders":
    case "time-tracking":
    case "clocks":
    case "diagram-renderer":
    case "note-events":
    case "project-context":
    case "code-intelligence":
    case "tooling":
    case "terminal":
    case "source-control":
    case "automatic-local-commit":
    case "automatic-git-push":
    case "git":
    case "workspace-read":
    case "workspace-write":
    case "clipboard-read":
    case "clipboard-write":
    case "notifications":
    case "secure-storage":
      // These capabilities carry no additional scope, so a matching
      // capability name is a complete equality check.
      return true;
    default: {
      const exhaustive: never = a;
      throw new Error(
        `Unhandled plugin capability in permission comparison: ${JSON.stringify(exhaustive)}`,
      );
    }
  }
}

function permissionsUnchanged(
  approved: PluginPermissionRequest[],
  requested: PluginPermissionRequest[],
): boolean {
  if (approved.length !== requested.length) {
    return false;
  }
  // Consume each approved entry at most once so a single approved permission
  // cannot be reused to match two different requested permissions.
  const remaining = [...approved];
  for (const requestedPermission of requested) {
    const matchIndex = remaining.findIndex((approvedPermission) =>
      permissionRequestEqual(approvedPermission, requestedPermission),
    );
    if (matchIndex === -1) {
      return false;
    }
    remaining.splice(matchIndex, 1);
  }
  return true;
}

export interface PluginController {
  safeMode: boolean;
  /**
   * Content-gated tools (speech, credential store) follow the open readable
   * vault. The sync tool is app-wide: it stays available whichever vault is
   * open, including a locked encrypted one.
   */
  sensitiveTools: PluginSensitiveToolContribution[];
  /**
   * Restarts running plugins whose settings or state a sync cycle imported,
   * through the same path as an explicit settings import. Sync plugins are
   * skipped so a cycle never cancels itself.
   */
  reloadSyncedPlugins: (pluginIds: string[]) => Promise<void>;
  reloadPlugin: (pluginId: string) => Promise<void>;
  authoringProviders: PluginAuthoringContribution[];
  requestAuthoring: (pluginId: string, providerId: string, request: PluginAuthoringRequest) => Promise<PluginAuthoringResult>;
  codeProviders: PluginCodeContribution[];
  toolProviders: PluginToolContribution[];
  parseToolOutput: (pluginId: string, providerId: string, request: PluginToolParseRequest, workspaceScope: string) => Promise<PluginToolParseResult>;
  runCodeRequest: (pluginId: string, providerId: string, request: PluginCodeRequest, workspaceScope: string, signal?: AbortSignal) => Promise<PluginCodeResult>;
  plugins: PluginView[];
  bundles: PluginBundleMetadata[];
  commands: PluginCommandContribution[];
  sidebarViews: PluginSidebarContribution[];
  statusItems: PluginStatusContribution[];
  decorations: PluginDecorationContribution[];
  emojiPickers: PluginEmojiPickerContribution[];
  structuredViewers: PluginStructuredViewerContribution[];
  kanbanBoards: PluginKanbanBoardContribution[];
  noteGraphs: PluginNoteGraphContribution[];
  reminders: PluginReminderContribution[];
  timeTrackers: PluginTimeTrackingContribution[];
  requestTimeTracking: (
    pluginId: string, providerId: string, request: PluginTimeTrackingRequest,
  ) => Promise<PluginTimeTrackingModel>;
  clocks: PluginClockContribution[];
  requestClocks: (pluginId: string, providerId: string, request: PluginClockRequest) => Promise<PluginClockModel>;
  parseReminderTargets: (
    pluginId: string,
    providerId: string,
    request: PluginReminderTargetsRequest,
  ) => Promise<PluginReminderTargetsModel>;
  queryReminders: (
    pluginId: string,
    providerId: string,
    request: PluginReminderQuery,
  ) => Promise<PluginReminderModel>;
  mutateReminders: (
    pluginId: string,
    providerId: string,
    request: PluginReminderMutationRequest,
  ) => Promise<PluginReminderModel>;
  taskLists: PluginTaskListContribution[];
  indexTaskList: (
    pluginId: string,
    providerId: string,
    request: PluginTaskListIndexRequest,
  ) => Promise<void>;
  queryTaskList: (
    pluginId: string,
    providerId: string,
    request: PluginTaskListQuery,
  ) => Promise<PluginTaskListModel>;
  toggleTaskListItem: (
    pluginId: string,
    providerId: string,
    request: PluginTaskListToggleRequest,
  ) => Promise<PluginTaskListToggleResult>;
  calendars: PluginCalendarContribution[];
  queryCalendar: (
    pluginId: string,
    providerId: string,
    request: PluginCalendarRequest,
  ) => Promise<PluginCalendarModel>;
  diagramRenderers: PluginDiagramRendererContribution[];
  saveEmojiPreferences: (
    pluginId: string,
    pickerId: string,
    preferences: PluginEmojiPreferences,
  ) => Promise<void>;
  sourceControlProviders: PluginSourceControlContribution[];
  automaticLocalCommits: PluginAutomaticLocalCommitContribution[];
  developmentSupported: boolean;
  developmentLoading: boolean;
  loading: boolean;
  busyPluginIds: ReadonlySet<string>;
  refresh: () => Promise<void>;
  enable: (
    pluginId: string,
    approvedPermissions: PluginPermissionRequest[],
  ) => Promise<void>;
  disable: (pluginId: string) => Promise<void>;
  disableAll: () => Promise<void>;
  updateAll: () => Promise<void>;
  autoUpdateEnabled: boolean;
  setAutoUpdateEnabled: (enabled: boolean) => void;
  loadDevelopmentPlugin: () => Promise<void>;
  clearData: (pluginId: string) => Promise<void>;
  clearCredentials: (pluginId: string) => Promise<void>;
  updateSettings: (
    pluginId: string,
    settings: Record<string, unknown>,
  ) => Promise<void>;
  importSettings: (
    pluginId: string,
    sourceVersion: number,
    settings: Record<string, unknown>,
  ) => Promise<void>;
  runCommand: (
    pluginId: string,
    commandId: string,
    workspaceScope: string,
  ) => Promise<void>;
  runSourceControlAction: (
    pluginId: string,
    providerId: string,
    action: PluginSourceControlAction,
    workspaceScope: string,
    hostSecrets?: PluginActionHostSecrets,
  ) => Promise<void>;
  parseStructuredView: (
    pluginId: string,
    viewerId: string,
    request: PluginStructuredViewerParseRequest,
  ) => Promise<PluginStructuredViewModel>;
  parseKanbanBoard: (
    pluginId: string,
    providerId: string,
    request: PluginKanbanBoardRequest,
  ) => Promise<PluginKanbanBoardModel>;
  editKanbanBoard: (
    pluginId: string,
    providerId: string,
    request: PluginKanbanEditRequest,
  ) => Promise<PluginKanbanEditResult>;
  indexNoteGraph: (
    pluginId: string,
    providerId: string,
    request: PluginNoteGraphIndexRequest,
  ) => Promise<void>;
  queryNoteGraph: (
    pluginId: string,
    providerId: string,
    request: PluginNoteGraphQuery,
  ) => Promise<PluginNoteGraphModel>;
  renderDiagram: (
    renderer: PluginDiagramRendererContribution,
    request: PluginDiagramRenderRequest,
    scopeId: string,
    signal: AbortSignal,
  ) => Promise<PluginDiagramRenderResult>;
  releaseDiagramScope: (scopeId: string) => void;
  emitNoteEvent: (event: PluginNoteEvent) => void;
  invalidateActionLeases: () => void;
  shutdown: () => Promise<void>;
}

export function usePlugins(
  reportError: (error: unknown) => void,
  projectContext: PluginProjectContext | null = null,
  /**
   * Identifies the workspace the host is showing. It stays inside the host:
   * the runtime only compares it, and a plugin is told that the workspace
   * changed without ever being told which one it is.
   */
  workspaceIdentity: string | null = null,
  /**
   * Opens the workspace a host clone produced. It is a host-only callback: the
   * snapshot never crosses the plugin boundary, so a plugin cannot learn where
   * the new vault is.
   */
  onVaultCloned: PluginVaultClonedHandler = () => {},
  projectRepositories: PluginProjectRepositoryContext[] = EMPTY_PROJECT_REPOSITORIES,
  contentAvailable = true,
  confirmTimeTrackingStop: (names: string[]) => Promise<boolean> = async () => false,
): PluginController {
  const [safeMode, setSafeMode] = useState(false);
  const safeModeRef = useRef<boolean | null>(null);
  const [codeProviders, setCodeProviders] = useState<PluginCodeContribution[]>([]);
  const [toolProviders, setToolProviders] = useState<PluginToolContribution[]>([]);
  const [sensitiveToolState, setSensitiveToolState] = useState<{
    workspaceIdentity: string | null;
    contributions: PluginSensitiveToolContribution[];
  }>({ workspaceIdentity, contributions: [] });
  const [authoringState, setAuthoringState] = useState<{
    workspaceIdentity: string | null;
    contributions: PluginAuthoringContribution[];
  }>({ workspaceIdentity, contributions: [] });
  const authoringProviders = contentAvailable && authoringState.workspaceIdentity === workspaceIdentity
    ? authoringState.contributions : EMPTY_AUTHORING;
  const sensitiveTools = useMemo(() => {
    const contentTools = contentAvailable && sensitiveToolState.workspaceIdentity === workspaceIdentity;
    const visible = sensitiveToolState.contributions.filter((tool) => tool.feature === "sync" || contentTools);
    return visible.length ? visible : EMPTY_SENSITIVE_TOOLS;
  }, [contentAvailable, sensitiveToolState, workspaceIdentity]);
  const [plugins, setPlugins] = useState<PluginView[]>([]);
  const pluginsRef = useRef(plugins);
  pluginsRef.current = plugins;
  const [bundles, setBundles] = useState<PluginBundleMetadata[]>([]);
  const [commands, setCommands] = useState<PluginCommandContribution[]>([]);
  const [sidebarViews, setSidebarViews] = useState<
    PluginSidebarContribution[]
  >([]);
  const [statusItems, setStatusItems] = useState<PluginStatusContribution[]>([]);
  const [decorations, setDecorations] = useState<
    PluginDecorationContribution[]
  >([]);
  const [emojiPickers, setEmojiPickers] = useState<PluginEmojiPickerContribution[]>([]);
  const [structuredViewers, setStructuredViewers] = useState<
    PluginStructuredViewerContribution[]
  >([]);
  const [kanbanBoards, setKanbanBoards] = useState<
    PluginKanbanBoardContribution[]
  >([]);
  const [noteGraphs, setNoteGraphs] = useState<PluginNoteGraphContribution[]>([]);
  const [reminders, setReminders] = useState<PluginReminderContribution[]>([]);
  const [clocks, setClocks] = useState<PluginClockContribution[]>([]);
  const [timeTrackingState, setTimeTrackingState] = useState<{
    workspaceIdentity: string | null;
    contributions: PluginTimeTrackingContribution[];
  }>({ workspaceIdentity, contributions: [] });
  const timeTrackers = contentAvailable && timeTrackingState.workspaceIdentity === workspaceIdentity
    ? timeTrackingState.contributions : EMPTY_TIME_TRACKERS;
  const confirmTimeTrackingStopRef = useRef(confirmTimeTrackingStop);
  confirmTimeTrackingStopRef.current = confirmTimeTrackingStop;
  const [taskListState, setTaskListState] = useState<{
    workspaceIdentity: string | null;
    contributions: PluginTaskListContribution[];
  }>({ workspaceIdentity, contributions: [] });
  const taskLists =
    contentAvailable &&
    taskListState.workspaceIdentity === workspaceIdentity
      ? taskListState.contributions
      : EMPTY_TASK_LISTS;
  const [calendarState, setCalendarState] = useState<{
    workspaceIdentity: string | null;
    contributions: PluginCalendarContribution[];
  }>({ workspaceIdentity, contributions: [] });
  const calendars = contentAvailable && calendarState.workspaceIdentity === workspaceIdentity
    ? calendarState.contributions : EMPTY_CALENDARS;
  const [diagramRenderers, setDiagramRenderers] = useState<
    PluginDiagramRendererContribution[]
  >([]);
  const [sourceControlProviders, setSourceControlProviders] = useState<
    PluginSourceControlContribution[]
  >([]);
  const [automaticLocalCommits, setAutomaticLocalCommits] = useState<
    PluginAutomaticLocalCommitContribution[]
  >([]);
  const [loading, setLoading] = useState(true);
  const [developmentLoading, setDevelopmentLoading] = useState(false);
  const developmentLoadRef = useRef<Promise<void> | null>(null);
  const [busyPluginIds, setBusyPluginIds] = useState<Set<string>>(new Set());
  const [autoUpdateEnabled, setAutoUpdateEnabledState] = useState(
    getPluginAutoUpdateEnabled,
  );
  const autoUpdateAttemptedRef = useRef(new Set<string>());
  const setAutoUpdateEnabled = useCallback((enabled: boolean) => {
    savePluginAutoUpdateEnabled(enabled);
    setAutoUpdateEnabledState(enabled);
  }, []);
  const runtimeRef = useRef<PluginWorkerRuntime | null>(null);
  // Held in a ref so a changing handler never restarts every plugin runtime.
  const vaultClonedRef = useRef(onVaultCloned);
  vaultClonedRef.current = onVaultCloned;
  const pendingTransactionsRef = useRef(new Map<string, string>());
  const startsAllowedRef = useRef(false);
  // Set while an explicit `disableAll` recovery action is in flight so the
  // automatic-update effect never races it: `disableAll` is not funneled
  // through the per-plugin `withBusy` queue, and an automatic update could
  // otherwise re-enable a plugin the user just asked to stop.
  const bulkDisableInFlightRef = useRef(false);
  const emojiWritesRef = useRef(new Map<string, Promise<void>>());
  const pluginOperationsRef = useRef(new Map<string, Promise<void>>());
  const crashTimesRef = useRef(new Map<string, number[]>());
  const restartingRef = useRef(new Set<string>());
  // Enabled plugins that stay stopped because restarting them did not help.
  const pausedRef = useRef(new Set<string>());
  const emojiWriteGenerations = useRef(new Map<string, number>());
  const workspaceIdentityRef = useRef(workspaceIdentity);
  workspaceIdentityRef.current = workspaceIdentity;
  const contentAvailableRef = useRef(contentAvailable);
  contentAvailableRef.current = contentAvailable;
  const contentRuntimeWorkspaceRef = useRef(workspaceIdentity);

  const refresh = useCallback(async () => {
    setPlugins(await api.listPlugins());
  }, []);

  const assertStartupAllowed = useCallback(() => {
    if (safeModeRef.current !== false) {
      throw new Error(safeModeRef.current
        ? "Plugins are paused in safe mode. Quit Denote and restart without --safe-mode."
        : "Plugin startup policy is unavailable. Restart Denote before enabling plugins.");
    }
  }, []);
  const assertContentAvailable = useCallback((permissions: readonly PluginPermissionRequest[]) => {
    if (!contentAvailableRef.current && permissionsRequireContent(permissions)) {
      throw new Error("Open or unlock a vault before enabling this plugin.");
    }
  }, []);

  const withBusy = useCallback(
    async (pluginId: string, operation: () => Promise<void>) => {
      emojiWriteGenerations.current.set(
        pluginId,
        (emojiWriteGenerations.current.get(pluginId) ?? 0) + 1,
      );
      setBusyPluginIds((current) => new Set(current).add(pluginId));
      const perform = async () => {
        await Promise.allSettled([emojiWritesRef.current.get(pluginId)]);
        await operation();
      };
      const previous = pluginOperationsRef.current.get(pluginId) ?? Promise.resolve();
      const currentOperation = previous.then(perform, perform);
      pluginOperationsRef.current.set(pluginId, currentOperation);
      try {
        await currentOperation;
      } finally {
        if (pluginOperationsRef.current.get(pluginId) === currentOperation) {
          pluginOperationsRef.current.delete(pluginId);
          setBusyPluginIds((current) => {
            const next = new Set(current);
            next.delete(pluginId);
            return next;
          });
        }
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    startsAllowedRef.current = false;
    safeModeRef.current = null;
    /** A crash only loses the work in flight: the plugin restarts and stays enabled. */
    const restartCrashed = (pluginId: string) => withBusy(pluginId, async () => {
      const plugin = (await api.listPlugins()).find(
        (candidate) => candidate.catalog.manifest.id === pluginId,
      );
      if (cancelled || !startsAllowedRef.current || !plugin?.enabled || runtime.isRunning(pluginId)) {
        return;
      }
      const name = plugin.catalog.manifest.name;
      const now = Date.now();
      const crashes = (crashTimesRef.current.get(pluginId) ?? [])
        .filter((time) => now - time < CRASH_WINDOW_MS);
      crashes.push(now);
      crashTimesRef.current.set(pluginId, crashes);
      if (crashes.length > MAX_CRASH_RESTARTS) {
        pausedRef.current.add(pluginId);
        throw new Error(`${name} keeps crashing, so Denote stopped it. It is still enabled and starts again when you reopen Denote.`);
      }
      if (!contentAvailableRef.current && permissionsRequireContent(plugin.approvedPermissions)) {
        return;
      }
      restartingRef.current.add(pluginId);
      try {
        await runtime.start(plugin);
      } catch (error) {
        if (cancelled || !startsAllowedRef.current) {
          return;
        }
        pausedRef.current.add(pluginId);
        throw new Error(`${name} could not restart: ${errorMessage(error)} It is still enabled and starts again when you reopen Denote.`);
      } finally {
        restartingRef.current.delete(pluginId);
      }
    });
    const runtime = new PluginWorkerRuntime(
      setCommands,
      (pluginId, error, kind) => {
        if (kind === "startup" && restartingRef.current.has(pluginId)) {
          // The rejected restart reports this failure itself.
          return;
        }
        reportError(error);
        const transactionId = pendingTransactionsRef.current.get(pluginId);
        if (kind === "crash" && !transactionId) {
          void restartCrashed(pluginId).catch(reportError);
          return;
        }
        void (async () => {
          if (transactionId) {
            try {
              await api.rollbackPluginEnable(
                transactionId,
                errorMessage(error),
              );
              pendingTransactionsRef.current.delete(pluginId);
              await refresh();
              return;
            } catch (rollbackError) {
              reportError(rollbackError);
            }
          }
          await api.disablePlugin(pluginId);
          await refresh();
        })().catch(reportError);
      },
      setSidebarViews,
      setStatusItems,
      setDecorations,
      setSourceControlProviders,
      setAutomaticLocalCommits,
      (snapshot) => vaultClonedRef.current(snapshot),
      setEmojiPickers,
      setStructuredViewers,
      setDiagramRenderers,
      setKanbanBoards,
      setNoteGraphs,
      (contributions) => setCalendarState({
        workspaceIdentity: workspaceIdentityRef.current,
        contributions,
      }),
      setReminders,
      (contributions) => setTaskListState({
        workspaceIdentity: workspaceIdentityRef.current,
        contributions,
      }),
      setCodeProviders,
      (contributions) => setTimeTrackingState({
        workspaceIdentity: workspaceIdentityRef.current,
        contributions,
      }),
      setClocks,
      (contributions) => setAuthoringState({
        workspaceIdentity: workspaceIdentityRef.current,
        contributions,
      }),
      (contributions) => setSensitiveToolState({
        workspaceIdentity: workspaceIdentityRef.current,
        contributions,
      }),
      setToolProviders,
    );
    runtime.setWorkspaceIdentity(workspaceIdentity);
    runtime.setProjectContext(projectContext, projectRepositories);
    runtimeRef.current = runtime;
    void api
      .listPluginBundles()
      .then((available) => {
        if (!cancelled) {
          setBundles(available);
        }
      })
      .catch((error) => {
        if (!cancelled) {
          reportError(error);
        }
      });
    void api
      .getPluginStartupMode()
      .then(async (mode) => {
        if (cancelled) {
          return;
        }
        if (typeof mode !== "boolean") {
          throw new Error("Plugin startup policy is unavailable. No plugins were started.");
        }
        safeModeRef.current = mode;
        startsAllowedRef.current = !mode;
        setSafeMode(mode);
        await api.recoverPluginTransactions();
        if (cancelled) {
          return;
        }
        const available = await api.listPlugins();
        if (cancelled) {
          return;
        }
        setPlugins(available);
        for (const plugin of available.filter((entry) => entry.enabled)) {
          if (cancelled || !startsAllowedRef.current) {
            break;
          }
          if (!contentAvailableRef.current && permissionsRequireContent(plugin.approvedPermissions)) {
            continue;
          }
          try {
            await runtime.start(plugin);
          } catch (error) {
            if (
              cancelled ||
              !startsAllowedRef.current ||
              errorMessage(error).includes("start was cancelled")
            ) {
              break;
            }
            await api.disablePlugin(plugin.catalog.manifest.id);
            reportError(error);
          }
        }
        if (!cancelled) {
          const refreshed = await api.listPlugins();
          if (!cancelled) {
            setPlugins(refreshed);
          }
        }
      })
      .catch((error) => {
        if (!cancelled) {
          reportError(error);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
      startsAllowedRef.current = false;
      runtimeRef.current = null;
      void runtime
        .stopAll()
        .then(api.recoverPluginTransactions)
        .catch(reportError);
    };
  }, [refresh, reportError, withBusy]);

  useEffect(() => {
    // The workspace is applied first: a plugin has to learn that it changed
    // before it is told which project inside it is now current.
    runtimeRef.current?.setWorkspaceIdentity(workspaceIdentity);
    runtimeRef.current?.setProjectContext(projectContext, projectRepositories);
  }, [projectContext, projectRepositories, workspaceIdentity]);

  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime) {
      return;
    }
    const workspaceChanged =
      contentRuntimeWorkspaceRef.current !== workspaceIdentity;
    contentRuntimeWorkspaceRef.current = workspaceIdentity;
    let cancelled = false;
    void (async () => {
      for (const plugin of plugins) {
        if (
          cancelled ||
          !plugin.enabled ||
          pausedRef.current.has(plugin.catalog.manifest.id) ||
          !permissionsRequireContent(plugin.approvedPermissions) ||
          busyPluginIds.has(plugin.catalog.manifest.id) ||
          pluginOperationsRef.current.has(plugin.catalog.manifest.id)
        ) {
          continue;
        }
        const pluginId = plugin.catalog.manifest.id;
        try {
          const retainsWorkspaceContent = plugin.approvedPermissions.some(
            (permission) =>
              ["note-graph", "calendar", "task-list", "time-tracking", "text-styling", "note-comments", "presentation", "speech", "credential-store"].includes(
                permission.capability,
              ),
          );
          const resetForWorkspace =
            workspaceChanged && retainsWorkspaceContent;
          if (
            retainsWorkspaceContent &&
            runtime.isRunning(pluginId) &&
            (resetForWorkspace || !contentAvailable)
          ) {
            await runtime.forceStop(pluginId);
          }
          if (
            cancelled ||
            workspaceIdentityRef.current !== workspaceIdentity ||
            contentAvailableRef.current !== contentAvailable ||
            pluginOperationsRef.current.has(pluginId)
          ) {
            return;
          }
          if (contentAvailable) {
            if (!runtime.isRunning(pluginId) && startsAllowedRef.current) {
              const currentPlugin = pluginsRef.current.find(
                (candidate) =>
                  candidate.catalog.manifest.id === pluginId,
              );
              if (
                !currentPlugin?.enabled ||
                pluginOperationsRef.current.has(pluginId) ||
                workspaceIdentityRef.current !== workspaceIdentity ||
                contentAvailableRef.current !== contentAvailable ||
                cancelled
              ) {
                continue;
              }
              await runtime.start(currentPlugin);
            }
          } else if (runtime.isRunning(pluginId)) {
            await runtime.stop(pluginId);
          }
        } catch (error) {
          if (!cancelled) {
            reportError(error);
          }
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    busyPluginIds,
    contentAvailable,
    plugins,
    reportError,
    workspaceIdentity,
  ]);

  const enable = useCallback(
    async (
      pluginId: string,
      approvedPermissions: PluginPermissionRequest[],
    ) => {
      await withBusy(pluginId, async () => {
        assertStartupAllowed();
        startsAllowedRef.current = true;
        const staleTransaction = pendingTransactionsRef.current.get(pluginId);
        if (staleTransaction) {
          await api.rollbackPluginEnable(
            staleTransaction,
            "Retrying a previously interrupted plugin enablement.",
          );
          pendingTransactionsRef.current.delete(pluginId);
        }
        const current = plugins.find(
          (plugin) => plugin.catalog.manifest.id === pluginId,
        );
        if (!current) {
          throw new Error(`Plugin ${pluginId} is not in the catalog.`);
        }
        const updating =
          current.enabled && current.status === "update-available";
        if (current.enabled && !updating) {
          throw new Error(`Plugin ${pluginId} is already enabled.`);
        }
        assertContentAvailable(current.catalog.manifest.permissions);
        let previousRuntimeStopped = false;
        let runtimeStarted = false;
        let transactionId: string | null = null;
        let committed = false;
        try {
          if (updating) {
            const runtime = runtimeRef.current;
            if (!runtime) {
              throw new Error("Plugin runtime is unavailable.");
            }
            await runtime.stop(pluginId);
            previousRuntimeStopped = true;
          }
          const installation = await api.preparePluginEnable(
            pluginId,
            approvedPermissions,
          );
          transactionId = installation.transactionId;
          pendingTransactionsRef.current.set(pluginId, transactionId);
          const prepared =
            (await api.listPlugins()).find(
              (plugin) => plugin.catalog.manifest.id === pluginId,
            ) ?? current;
          const runtime = runtimeRef.current;
          if (!runtime) {
            throw new Error("Plugin runtime is unavailable.");
          }
          assertContentAvailable(approvedPermissions);
          await runtime.start({
            ...prepared,
            approvedPermissions,
          });
          runtimeStarted = true;
          assertContentAvailable(approvedPermissions);
          if (!runtime.isRunning(pluginId)) {
            throw new Error(`Plugin ${pluginId} stopped before enablement completed.`);
          }
          await api.commitPluginEnable(transactionId);
          committed = true;
          pausedRef.current.delete(pluginId);
          crashTimesRef.current.delete(pluginId);
          pendingTransactionsRef.current.delete(pluginId);
        } catch (error) {
          let rollbackError: unknown = null;
          if (runtimeStarted) {
            await runtimeRef.current?.stop(pluginId).catch(reportError);
          }
          if (
            transactionId &&
            pendingTransactionsRef.current.get(pluginId) === transactionId
          ) {
            try {
              await api.rollbackPluginEnable(
                transactionId,
                errorMessage(error),
              );
              pendingTransactionsRef.current.delete(pluginId);
            } catch (caughtRollbackError) {
              reportError(caughtRollbackError);
              rollbackError = caughtRollbackError;
            }
          }
          if (previousRuntimeStopped && rollbackError === null) {
            try {
              const available = await api.listPlugins();
              setPlugins(available);
              const previous = available.find(
                (plugin) =>
                  plugin.catalog.manifest.id === pluginId && plugin.enabled,
              );
              if (previous && (contentAvailableRef.current ||
                  !permissionsRequireContent(previous.approvedPermissions))) {
                await runtimeRef.current?.start(previous);
              }
            } catch (restartError) {
              reportError(restartError);
              throw new Error(
                `${errorMessage(error)} The previous plugin version could not be restarted: ${errorMessage(restartError)}`,
              );
            }
          } else {
            await refresh().catch(reportError);
          }
          if (rollbackError) {
            throw new Error(
              `${errorMessage(error)} The plugin update could not be rolled back: ${errorMessage(rollbackError)}`,
            );
          }
          throw error;
        }
        if (committed) {
          await refresh().catch(reportError);
        }
      });
    },
    [assertContentAvailable, assertStartupAllowed, plugins, refresh, reportError, withBusy],
  );

  const prepareTimeTrackingDisable = useCallback(async (pluginIds: string[]) => {
    const timers = pluginsRef.current.filter((plugin) =>
      plugin.enabled && pluginIds.includes(plugin.catalog.manifest.id) &&
      plugin.approvedPermissions.some((permission) => permission.capability === "time-tracking" || permission.capability === "clocks"));
    if (timers.length === 0) return true;
    if (!await confirmTimeTrackingStopRef.current(timers.map((plugin) => plugin.catalog.manifest.name))) return false;
    for (const plugin of timers) {
      const pluginId = plugin.catalog.manifest.id;
      const hasClocks = plugin.approvedPermissions.some((permission) => permission.capability === "clocks");
      const clock = hasClocks ? await api.pluginClockSample(pluginId) : await api.pluginTimeTrackingClock(pluginId);
      if (plugin.approvedPermissions.some((permission) => permission.capability === "time-tracking")) {
        await api.pluginStorageSet(pluginId, TIME_TRACKING_STOP_KEY, clock);
      }
      if (hasClocks) await api.pluginStorageSet(pluginId, CLOCKS_STOP_KEY, clock);
    }
    return true;
  }, []);

  const disable = useCallback(
    async (pluginId: string) => {
      await withBusy(pluginId, async () => {
        if (!await prepareTimeTrackingDisable([pluginId])) return;
        const staleTransaction = pendingTransactionsRef.current.get(pluginId);
        if (staleTransaction) {
          await api.rollbackPluginEnable(
            staleTransaction,
            "Plugin enablement was cancelled.",
          );

          pendingTransactionsRef.current.delete(pluginId);
        }
        let runtimeError: unknown = null;
        try {
          await runtimeRef.current?.stop(pluginId);
        } catch (error) {
          runtimeError = error;
        }
        await api.disablePlugin(pluginId);
        await refresh();
        if (runtimeError) {
          throw runtimeError;
        }
      });
    },
    [prepareTimeTrackingDisable, refresh, withBusy],
  );

  const updateAll = useCallback(async () => {
    const targets = plugins.filter(
      (plugin) =>
        plugin.enabled &&
        plugin.status === "update-available" &&
        plugin.previouslyApproved === true,
    );
    const failures: string[] = [];
    for (const plugin of targets) {
      try {
        await enable(
          plugin.catalog.manifest.id,
          plugin.catalog.manifest.permissions,
        );
      } catch (error) {
        failures.push(
          `${plugin.catalog.manifest.name}: ${errorMessage(error)}`,
        );
      }
    }
    if (failures.length > 0) {
      throw new Error(`Some plugin updates failed. ${failures.join(" ")}`);
    }
  }, [enable, plugins]);

  useEffect(() => {
    // Wait until startup restoration (recovery, restart of already-enabled
    // plugins, then a final refresh) has settled: acting on an intermediate
    // snapshot could race the native transaction it starts from.
    if (!autoUpdateEnabled || loading || safeMode) {
      return;
    }
    const eligible = plugins.filter((plugin) => {
      if (
        !plugin.enabled ||
        plugin.status !== "update-available" ||
        plugin.previouslyApproved !== true ||
        busyPluginIds.has(plugin.catalog.manifest.id)
      ) {
        return false;
      }
      const attemptKey = `${plugin.catalog.manifest.id}@${plugin.catalog.manifest.version}`;
      return (
        !autoUpdateAttemptedRef.current.has(attemptKey) &&
        permissionsUnchanged(
          plugin.approvedPermissions,
          plugin.catalog.manifest.permissions,
        )
      );
    });
    if (eligible.length === 0) {
      return;
    }
    let cancelled = false;
    void (async () => {
      for (const plugin of eligible) {
        if (cancelled || bulkDisableInFlightRef.current) {
          return;
        }
        const attemptKey = `${plugin.catalog.manifest.id}@${plugin.catalog.manifest.version}`;
        autoUpdateAttemptedRef.current.add(attemptKey);
        try {
          await enable(
            plugin.catalog.manifest.id,
            plugin.catalog.manifest.permissions,
          );
        } catch (error) {
          reportError(error);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [autoUpdateEnabled, loading, safeMode, plugins, busyPluginIds, enable, reportError]);

  const loadDevelopmentPlugin = useCallback(async () => {
    assertStartupAllowed();
    if (developmentLoadRef.current) {
      return developmentLoadRef.current;
    }
    const operation = (async () => {
      const pluginId = await api.chooseDevelopmentPluginArchive();
      if (pluginId) {
        await refresh();
      }
    })();
    developmentLoadRef.current = operation;
    setDevelopmentLoading(true);
    try {
      await operation;
    } finally {
      if (developmentLoadRef.current === operation) {
        developmentLoadRef.current = null;
        setDevelopmentLoading(false);
      }
    }
  }, [assertStartupAllowed, refresh]);

  const clearData = useCallback(
    async (pluginId: string) => {
      await withBusy(pluginId, async () => {
        if (!await prepareTimeTrackingDisable([pluginId])) return;
        await runtimeRef.current?.stop(pluginId);
        await api.disablePlugin(pluginId, true, false);
        await refresh();
      });
    },
    [prepareTimeTrackingDisable, refresh, withBusy],
  );

  const disableAll = useCallback(async () => {
    if (!await prepareTimeTrackingDisable(plugins.filter((plugin) => plugin.enabled)
      .map((plugin) => plugin.catalog.manifest.id))) return;
    bulkDisableInFlightRef.current = true;
    try {
      startsAllowedRef.current = false;
      await Promise.allSettled([...emojiWritesRef.current.values()]);
      const runtime = runtimeRef.current;
      if (runtime) {
        await runtime.stopAll().catch(reportError);
      }
      await api.recoverPluginTransactions();
      pendingTransactionsRef.current.clear();
      for (const plugin of plugins) {
        if (plugin.enabled) {
          await api.disablePlugin(plugin.catalog.manifest.id);
        }
      }
      await refresh();
    } finally {
      bulkDisableInFlightRef.current = false;
    }
  }, [plugins, prepareTimeTrackingDisable, refresh, reportError]);

  const clearCredentials = useCallback(
    async (pluginId: string) => {
      await withBusy(pluginId, async () => {
        if (!await prepareTimeTrackingDisable([pluginId])) return;
        await runtimeRef.current?.stop(pluginId);
        await api.disablePlugin(pluginId, false, true);
        await refresh();
      });
    },
    [prepareTimeTrackingDisable, refresh, withBusy],
  );

  const reloadSettings = useCallback(async (pluginId: string) => {
    const available = await api.listPlugins();
    setPlugins(available);
    const plugin = available.find((entry) => entry.catalog.manifest.id === pluginId);
    const runtime = runtimeRef.current;
    // Explicit settings saves and imports reactivate without reinstalling code.
    if (!plugin?.enabled || !runtime?.isRunning(pluginId) || !startsAllowedRef.current) {
      return;
    }
    await runtime.stop(pluginId);
    if (!startsAllowedRef.current) {
      return;
    }
    try {
      await runtime.start(plugin);
    } catch (error) {
      await api.disablePlugin(pluginId);
      await refresh().catch(reportError);
      throw error;
    }
    await refresh();
  }, [refresh, reportError]);

  const reloadSyncedPlugins = useCallback(async (pluginIds: string[]) => {
    const ids = [...new Set(pluginIds)];
    if (!ids.length) return;
    // Plugins that are not running still show their imported settings.
    await refresh().catch(reportError);
    for (const pluginId of ids) {
      const plugin = pluginsRef.current.find((entry) => entry.catalog.manifest.id === pluginId);
      if (!plugin?.enabled || plugin.approvedPermissions.some((permission) => permission.capability === "sync") ||
          !runtimeRef.current?.isRunning(pluginId)) {
        continue;
      }
      try { await withBusy(pluginId, () => reloadSettings(pluginId)); }
      catch (error) { reportError(error); }
    }
  }, [refresh, reloadSettings, reportError, withBusy]);

  const reloadPlugin = useCallback(
    (pluginId: string) => withBusy(pluginId, () => reloadSettings(pluginId)),
    [reloadSettings, withBusy],
  );

  const updateSettings = useCallback(
    async (pluginId: string, settings: Record<string, unknown>) => {
      await withBusy(pluginId, async () => {
        await api.setPluginSettings(pluginId, settings);
        await reloadSettings(pluginId);
      });
    },
    [reloadSettings, withBusy],
  );

  const saveEmojiPreferences = useCallback(
    async (pluginId: string, pickerId: string, preferences: PluginEmojiPreferences) => {
      const runtime = runtimeRef.current;
      if (!runtime || !startsAllowedRef.current || pluginOperationsRef.current.has(pluginId)) {
        throw new Error("The emoji picker is no longer available.");
      }
      const picker = runtime.getEmojiPicker(pluginId, pickerId);
      const patch = emojiPreferenceSettings(picker, preferences);
      const generation = emojiWriteGenerations.current.get(pluginId) ?? 0;
      const workspace = workspaceIdentityRef.current;
      const assertCurrent = () => {
        if (
          pluginOperationsRef.current.has(pluginId) ||
          runtimeRef.current !== runtime ||
          workspaceIdentityRef.current !== workspace ||
          (emojiWriteGenerations.current.get(pluginId) ?? 0) !== generation ||
          runtime.getEmojiPicker(pluginId, pickerId) !== picker
        ) {
          throw new Error("The emoji picker changed before its preferences could be saved.");
        }
      };
      const persist = async () => {
        assertCurrent();
        const current = await api.getPluginSettings(pluginId);
        assertCurrent();
        const settings = await api.setPluginSettings(pluginId, { ...current, ...patch });
        assertCurrent();
        setPlugins((available) =>
          available.map((plugin) =>
            plugin.catalog.manifest.id === pluginId ? { ...plugin, settings } : plugin,
          ),
        );
      };
      const previous = emojiWritesRef.current.get(pluginId) ?? Promise.resolve();
      const write = previous.then(persist, persist);
      emojiWritesRef.current.set(pluginId, write);
      const finished = () => {
        if (emojiWritesRef.current.get(pluginId) === write) {
          emojiWritesRef.current.delete(pluginId);
        }
      };
      void write.then(finished, finished);
      return write;
    },
    [],
  );

  const runCommand = useCallback(
    async (
      pluginId: string,
      commandId: string,
      workspaceScope: string,
    ) => {
      const runtime = runtimeRef.current;
      if (!runtime) {
        throw new Error("Plugin runtime is unavailable.");
      }
      runtime.setWorkspaceIdentity(workspaceIdentity);
      runtime.setProjectContext(projectContext, projectRepositories);
      const projectIds = projectRepositories.flatMap((repository) =>
        repository.projectId ? [repository.projectId] : [],
      );
      const actionScope: PluginActionLeaseScope = {
        workspaceScope,
        projectId: projectContext?.projectId ?? null,
        ...(projectIds.length > 0 ? { projectIds } : {}),
        sourceControlActionId: null,
      };
      await runtime.runCommand(pluginId, commandId, actionScope);
    },
    [projectContext, projectRepositories, workspaceIdentity],
  );

  const runSourceControlAction = useCallback(
    async (
      pluginId: string,
      providerId: string,
      action: PluginSourceControlAction,
      workspaceScope: string,
      hostSecrets?: PluginActionHostSecrets,
    ) => {
      const runtime = runtimeRef.current;
      if (!runtime) {
        throw new Error("Plugin runtime is unavailable.");
      }
      runtime.setWorkspaceIdentity(workspaceIdentity);
      runtime.setProjectContext(projectContext, projectRepositories);
      const projectIds = projectRepositories.flatMap((repository) =>
        repository.projectId ? [repository.projectId] : [],
      );
      const actionScope: PluginActionLeaseScope = {
        workspaceScope,
        projectId: projectContext?.projectId ?? null,
        ...(projectIds.length > 0 ? { projectIds } : {}),
        sourceControlActionId: action.id,
        ...(action.id === "clone" && hostSecrets?.gitCloneDestinationToken
          ? { gitCloneDestinationToken: hostSecrets.gitCloneDestinationToken }
          : {}),
        ...((action.id === "commit" ||
          action.id === "commit-and-push" ||
          action.id === "branch-switch-commit") &&
        typeof action.values?.sign === "boolean"
          ? { gitCommitSign: action.values.sign }
          : {}),
        ...((action.id === "commit" ||
          action.id === "commit-and-push" ||
          action.id === "branch-switch-commit") &&
        hostSecrets?.gitSigningPassphrase
          ? {
              gitSigningPassphrase: hostSecrets.gitSigningPassphrase,
            }
          : {}),
      };
      await runtime.runSourceControlAction(
        pluginId,
        providerId,
        action,
        actionScope,
      );
    },
    [projectContext, projectRepositories, workspaceIdentity],
  );

  const importSettings = useCallback(
    async (
      pluginId: string,
      sourceVersion: number,
      settings: Record<string, unknown>,
    ) => {
      await withBusy(pluginId, async () => {
        await api.importPluginSettings(pluginId, sourceVersion, settings);
        await reloadSettings(pluginId);
      });
    },
    [reloadSettings, withBusy],
  );

  const parseStructuredView = useCallback(
    (
      pluginId: string,
      viewerId: string,
      request: PluginStructuredViewerParseRequest,
    ) => {
      const runtime = runtimeRef.current;
      if (!runtime) {
        throw new Error("Plugin runtime is unavailable.");
      }
      return runtime.parseStructuredView(pluginId, viewerId, request);
    },
    [],
  );

  const parseKanbanBoard = useCallback(
    (
      pluginId: string,
      providerId: string,
      request: PluginKanbanBoardRequest,
    ) => {
      const runtime = runtimeRef.current;
      if (!runtime) {
        throw new Error("Plugin runtime is unavailable.");
      }
      return runtime.parseKanbanBoard(pluginId, providerId, request);
    },
    [],
  );

  const editKanbanBoard = useCallback(
    (
      pluginId: string,
      providerId: string,
      request: PluginKanbanEditRequest,
    ) => {
      const runtime = runtimeRef.current;
      if (!runtime) {
        throw new Error("Plugin runtime is unavailable.");
      }
      return runtime.editKanbanBoard(pluginId, providerId, request);
    },
    [],
  );

  const indexNoteGraph = useCallback(
    (
      pluginId: string,
      providerId: string,
      request: PluginNoteGraphIndexRequest,
    ) => {
      const runtime = runtimeRef.current;
      if (!runtime) {
        throw new Error("Plugin runtime is unavailable.");
      }
      return runtime.indexNoteGraph(pluginId, providerId, request);
    },
    [],
  );

  const queryNoteGraph = useCallback(
    (
      pluginId: string,
      providerId: string,
      request: PluginNoteGraphQuery,
    ) => {
      const runtime = runtimeRef.current;
      if (!runtime) {
        throw new Error("Plugin runtime is unavailable.");
      }
      return runtime.queryNoteGraph(pluginId, providerId, request);
    },
    [],
  );

  const indexTaskList = useCallback(
    (
      pluginId: string,
      providerId: string,
      request: PluginTaskListIndexRequest,
    ) => {
      const runtime = runtimeRef.current;
      if (!runtime) {
        throw new Error("Plugin runtime is unavailable.");
      }
      if (
        !contentAvailableRef.current ||
        contentRuntimeWorkspaceRef.current !== workspaceIdentityRef.current
      ) {
        throw new Error(
          "Task list content is unavailable after a vault switch or lock.",
        );
      }
      return runtime.indexTaskList(pluginId, providerId, request);
    },
    [],
  );

  const queryTaskList = useCallback(
    (
      pluginId: string,
      providerId: string,
      request: PluginTaskListQuery,
    ) => {
      const runtime = runtimeRef.current;
      if (!runtime) {
        throw new Error("Plugin runtime is unavailable.");
      }
      if (
        !contentAvailableRef.current ||
        contentRuntimeWorkspaceRef.current !== workspaceIdentityRef.current
      ) {
        throw new Error(
          "Task list content is unavailable after a vault switch or lock.",
        );
      }
      return runtime.queryTaskList(pluginId, providerId, request);
    },
    [],
  );

  const toggleTaskListItem = useCallback(
    (
      pluginId: string,
      providerId: string,
      request: PluginTaskListToggleRequest,
    ) => {
      const runtime = runtimeRef.current;
      if (!runtime) {
        throw new Error("Plugin runtime is unavailable.");
      }
      if (
        !contentAvailableRef.current ||
        contentRuntimeWorkspaceRef.current !== workspaceIdentityRef.current
      ) {
        throw new Error(
          "Task list content is unavailable after a vault switch or lock.",
        );
      }
      return runtime.toggleTaskListItem(pluginId, providerId, request);
    },
    [],
  );

  const queryCalendar = useCallback(
    async (pluginId: string, providerId: string, request: PluginCalendarRequest) => {
      const runtime = runtimeRef.current;
      if (!runtime) throw new Error("Plugin runtime is unavailable.");
      if (!contentAvailableRef.current || contentRuntimeWorkspaceRef.current !== workspaceIdentityRef.current) {
        throw new Error("Calendar content is unavailable after a vault switch or lock.");
      }
      return runtime.queryCalendar(pluginId, providerId, request);
    },
    [],
  );

  const requestAuthoring = useCallback(
    async (pluginId: string, providerId: string, request: PluginAuthoringRequest) => {
      const runtime = runtimeRef.current;
      if (!runtime || !contentAvailableRef.current ||
          contentRuntimeWorkspaceRef.current !== workspaceIdentityRef.current) {
        throw new Error("Authoring is unavailable after a vault switch or lock.");
      }
      return runtime.requestAuthoring(pluginId, providerId, request);
    },
    [],
  );

  const requestClocks = useCallback(
    async (pluginId: string, providerId: string, request: PluginClockRequest) => {
      const runtime = runtimeRef.current;
      if (!runtime) throw new Error("Plugin runtime is unavailable.");
      return runtime.requestClocks(pluginId, providerId, request);
    },
    [],
  );

  const requestTimeTracking = useCallback(
    async (pluginId: string, providerId: string, request: PluginTimeTrackingRequest) => {
      const runtime = runtimeRef.current;
      if (!runtime || !contentAvailableRef.current ||
        contentRuntimeWorkspaceRef.current !== workspaceIdentityRef.current) {
        throw new Error("Time tracking is unavailable after a vault switch or lock.");
      }
      return runtime.requestTimeTracking(pluginId, providerId, request);
    },
    [],
  );

  const parseReminderTargets = useCallback(
    (
      pluginId: string,
      providerId: string,
      request: PluginReminderTargetsRequest,
    ) => {
      const runtime = runtimeRef.current;
      if (!runtime) {
        throw new Error("Plugin runtime is unavailable.");
      }
      return runtime.parseReminderTargets(pluginId, providerId, request);
    },
    [],
  );

  const queryReminders = useCallback(
    (
      pluginId: string,
      providerId: string,
      request: PluginReminderQuery,
    ) => {
      const runtime = runtimeRef.current;
      if (!runtime) {
        throw new Error("Plugin runtime is unavailable.");
      }
      return runtime.queryReminders(pluginId, providerId, request);
    },
    [],
  );

  const mutateReminders = useCallback(
    (
      pluginId: string,
      providerId: string,
      request: PluginReminderMutationRequest,
    ) => {
      const runtime = runtimeRef.current;
      if (!runtime) {
        throw new Error("Plugin runtime is unavailable.");
      }
      return runtime.mutateReminders(pluginId, providerId, request);
    },
    [],
  );

  const renderDiagram = useCallback(
    (
      renderer: PluginDiagramRendererContribution,
      request: PluginDiagramRenderRequest,
      scopeId: string,
      signal: AbortSignal,
    ) => {
      const runtime = runtimeRef.current;
      if (!runtime) {
        throw new Error("Plugin runtime is unavailable.");
      }
      return runtime.renderDiagram(renderer, request, scopeId, signal);
    },
    [],
  );

  const releaseDiagramScope = useCallback((scopeId: string) => {
    runtimeRef.current?.releaseDiagramScope(scopeId);
  }, []);

  const runCodeRequest = useCallback((pluginId: string, providerId: string, request: PluginCodeRequest, workspaceScope: string, signal?: AbortSignal) => {
    const runtime = runtimeRef.current;
    if (!runtime || !contentAvailableRef.current) throw new Error("Code intelligence is unavailable.");
    return runtime.runCodeRequest(pluginId, providerId, request, workspaceScope, signal);
  }, []);

  const parseToolOutput = useCallback((pluginId: string, providerId: string, request: PluginToolParseRequest, workspaceScope: string) => {
    const runtime = runtimeRef.current;
    if (!runtime || !contentAvailableRef.current) throw new Error("Tooling is unavailable after a vault switch or lock.");
    return runtime.parseToolOutput(pluginId, providerId, request, workspaceScope);
  }, []);

  const shutdown = useCallback(async () => {
    startsAllowedRef.current = false;
    await Promise.allSettled([...emojiWritesRef.current.values()]);
    await runtimeRef.current?.stopAll().catch(reportError);
    await api.recoverPluginTransactions().catch(reportError);
    pendingTransactionsRef.current.clear();
  }, [reportError]);

  const emitNoteEvent = useCallback((event: PluginNoteEvent) => {
    runtimeRef.current?.broadcastNoteEvent(event);
  }, []);

  const invalidateActionLeases = useCallback(() => {
    runtimeRef.current?.invalidateActionLeases();
  }, []);

  return {
    safeMode,
    sensitiveTools,
    reloadSyncedPlugins,
    reloadPlugin,
    authoringProviders,
    requestAuthoring,
    codeProviders: contentAvailable ? codeProviders : [],
    toolProviders: contentAvailable ? toolProviders : [],
    parseToolOutput,
    runCodeRequest,
    plugins,
    bundles,
    commands,
    sidebarViews,
    statusItems,
    decorations,
    emojiPickers,
    structuredViewers,
    kanbanBoards,
    noteGraphs,
    reminders,
    timeTrackers,
    requestTimeTracking,
    clocks,
    requestClocks,
    parseReminderTargets,
    queryReminders,
    mutateReminders,
    taskLists,
    indexTaskList,
    queryTaskList,
    toggleTaskListItem,
    calendars,
    queryCalendar,
    diagramRenderers,
    saveEmojiPreferences,
    sourceControlProviders,
    automaticLocalCommits,
    developmentSupported: import.meta.env.DEV,
    developmentLoading,
    loading,
    busyPluginIds,
    refresh,
    enable,
    disable,
    disableAll,
    updateAll,
    autoUpdateEnabled,
    setAutoUpdateEnabled,
    loadDevelopmentPlugin,
    clearData,
    clearCredentials,
    updateSettings,
    importSettings,
    runCommand,
    runSourceControlAction,
    parseStructuredView,
    parseKanbanBoard,
    editKanbanBoard,
    indexNoteGraph,
    queryNoteGraph,
    renderDiagram,
    releaseDiagramScope,
    emitNoteEvent,
    invalidateActionLeases,
    shutdown,
  };
}

function permissionsRequireContent(permissions: readonly PluginPermissionRequest[]): boolean {
  const hasClocks = permissions.some((permission) => permission.capability === "clocks");
  return permissions.some((permission) =>
    (permission.capability === "time-tracking" && !hasClocks) ||
    ["structured-viewer", "kanban-board", "task-list", "note-graph", "calendar", "diagram-renderer", "code-intelligence", "tooling", "terminal", "text-styling", "note-comments", "presentation", "speech", "credential-store"].includes(
      permission.capability,
    ),
  );
}
