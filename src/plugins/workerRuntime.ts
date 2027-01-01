import { api, errorMessage } from "../lib/api";
import type { PluginView } from "../types";
import type {
  PluginSensitiveToolRegistration,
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
  PluginManifest,
  PluginProjectContext,
  PluginProjectContextChangeEvent,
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
  PluginTextSorterRequest,
  PluginTextSorterResult,
  PluginCodeRequest,
  PluginCodeResult,
  PluginTimeTrackingModel,
  PluginTimeTrackingRequest,
  PluginClockModel,
  PluginClockRequest,
} from "@denote/plugin-sdk";
import {
  isPluginSensitiveToolRegistration,
  isPluginAuthoringRegistration,
  isPluginAuthoringRequest,
  isPluginAuthoringResultFor,
  isPluginCalendarModel,
  isPluginCalendarRequest,
  isPluginCalendarRegistration,
  emojiPickerMatchesManifest,
  isPluginDiagramRendererRegistration,
  isPluginKanbanRegistration,
  isPluginNoteGraphIndexRequest,
  isPluginNoteGraphQuery,
  isPluginNoteGraphRegistration,
  isPluginReminderModel,
  isPluginReminderMutationRequest,
  isPluginReminderQuery,
  isPluginReminderRegistration,
  isPluginReminderTargetsModel,
  isPluginReminderTargetsRequest,
  isPluginStructuredViewerRegistration,
  isPluginTaskListIndexRequest,
  isPluginTaskListQuery,
  isPluginTaskListRegistration,
  isPluginTaskListToggleRequest,
  isPluginTextSorterRegistration,
  isPluginTextSorterRequest,
  isPluginTextSorterResult,
  MAX_PLUGIN_KANBAN_SOURCE_BYTES,
  MAX_PLUGIN_STRUCTURED_VIEWER_SOURCE_BYTES,
  isPluginCodeRequest,
  isPluginCodeResult,
  isPluginTimeTrackingModel,
  isPluginTimeTrackingRequest,
  isPluginTimeTrackingRegistration,
  isPluginClockModel,
  isPluginClockRequest,
  isPluginClockRegistration,
} from "@denote/plugin-sdk";
import type { PluginCodeContribution } from "./codeIntelligence";
export type { PluginCodeContribution } from "./codeIntelligence";
import {
  privilegedHostOperation,
  runHostOperation,
  type PluginVaultClonedHandler,
  type PluginActionLeaseScope,
} from "./hostOperations";
import {
  type PluginAuthoringContribution,
  isPluginRuntimeMessage,
  type PluginCalendarContribution,
  type PluginAutomaticLocalCommitContribution,
  type PluginCommandContribution,
  type PluginDecorationContribution,
  type PluginDiagramRendererContribution,
  type PluginEmojiPickerContribution,
  type PluginKanbanBoardContribution,
  type PluginNoteGraphContribution,
  type PluginReminderContribution,
  type PluginTimeTrackingContribution,
  type PluginClockContribution,
  type PluginRuntimeMessage,
  type PluginSidebarContribution,
  type PluginSourceControlContribution,
  type PluginStatusContribution,
  type PluginStructuredViewerContribution,
  type PluginTaskListContribution,
  type PluginTextSorterContribution,
  type PluginWorkerConnectMessage,
} from "./runtimeMessages";
import { fitKanbanEdit } from "./kanbanBoards";
import { DiagramRendererHost } from "./diagramRenderers";
import {
  isToolParseRequest, isToolParseResultFor,
  type PluginToolContribution, type PluginToolParseRequest, type PluginToolParseResult,
} from "@denote/plugin-sdk";

export type {
  PluginAuthoringContribution,
  PluginCalendarContribution,
  PluginAutomaticLocalCommitContribution,
  PluginCommandContribution,
  PluginDecorationContribution,
  PluginDiagramRendererContribution,
  PluginEmojiPickerContribution,
  PluginKanbanBoardContribution,
  PluginNoteGraphContribution,
  PluginReminderContribution,
  PluginTimeTrackingContribution,
  PluginClockContribution,
  PluginSidebarContribution,
  PluginSourceControlContribution,
  PluginStatusContribution,
  PluginStructuredViewerContribution,
  PluginTaskListContribution,
  PluginTextSorterContribution,
} from "./runtimeMessages";
export type {
  PluginActionHostSecrets,
  PluginActionLeaseScope,
  PluginVaultClonedHandler,
} from "./hostOperations";

const ACTIVATION_TIMEOUT_MS = 10_000;
const DEACTIVATION_TIMEOUT_MS = 5_000;
const CODE_CANCELLATION_TIMEOUT_MS = 5_000;
const COMMAND_TIMEOUT_MS = 30_000;
// Host work such as Git has its own limits, so it does not count against a
// plugin's reply time. This bounds the total wait.
const MAX_OPERATION_WAIT_MS = 600_000;
// A timer this late means the page was paused, for example during sleep. The
// worker was paused too, so its answer may arrive right after the timer.
const PAUSED_TIMER_DELAY_MS = 100;
const RESUME_GRACE_MS = 5_000;
// Source-control actions drive the bounded native Git transport, whose own hard
// timeout is ten minutes. Only this lease is extended to match it.
const SOURCE_CONTROL_ACTION_TIMEOUT_MS = 600_000;
const STRUCTURED_VIEW_TIMEOUT_MS = 15_000;
const KANBAN_OPERATION_TIMEOUT_MS = 15_000;
const NOTE_GRAPH_OPERATION_TIMEOUT_MS = 30_000;
const TASK_LIST_OPERATION_TIMEOUT_MS = 30_000;
const REMINDER_OPERATION_TIMEOUT_MS = 15_000;

export interface PluginSensitiveToolContribution extends PluginSensitiveToolRegistration {
  pluginId: string;
}

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timeout: number;
  expectedType:
    | "tool-parse-result"
    | "authoring-result"
    | "code-result"
    | "command-result"
    | "source-control-action-result"
    | "structured-view-result"
    | "kanban-board-result"
    | "kanban-edit-result"
    | "note-graph-index-result"
    | "note-graph-query-result"
    | "task-list-index-result"
    | "task-list-query-result"
    | "task-list-toggle-result"
    | "calendar-result"
    | "text-sorter-result"
    | "reminder-targets-result"
    | "reminder-query-result"
    | "reminder-mutation-result"
    | "time-tracking-result"
    | "clock-result"
    | "deactivated";
}

interface PendingHandshake {
  reject: (error: Error) => void;
  timeout: number;
}

interface Runtime {
  toolProviders: Map<string, PluginToolContribution>;
  stagedToolProviders: Map<string, PluginToolContribution>;
  sensitiveTools: Map<string, PluginSensitiveToolContribution>;
  stagedSensitiveTools: Map<string, PluginSensitiveToolContribution>;
  authoringProviders: Map<string, PluginAuthoringContribution>;
  stagedAuthoringProviders: Map<string, PluginAuthoringContribution>;
  codeProviders: Map<string, PluginCodeContribution>;
  stagedCodeProviders: Map<string, PluginCodeContribution>;
  cancelledCodeRequests: Map<string, number>;
  workspaceIdentity: string | null;
  manifest: PluginManifest;
  worker: Worker;
  port: MessagePort;
  commands: Map<string, PluginCommandContribution>;
  stagedCommands: Map<string, PluginCommandContribution>;
  sidebarViews: Map<string, PluginSidebarContribution>;
  stagedSidebarViews: Map<string, PluginSidebarContribution>;
  statusItems: Map<string, PluginStatusContribution>;
  stagedStatusItems: Map<string, PluginStatusContribution>;
  decorations: Map<string, PluginDecorationContribution>;
  stagedDecorations: Map<string, PluginDecorationContribution>;
  emojiPickers: Map<string, PluginEmojiPickerContribution>;
  stagedEmojiPickers: Map<string, PluginEmojiPickerContribution>;
  structuredViewers: Map<string, PluginStructuredViewerContribution>;
  stagedStructuredViewers: Map<string, PluginStructuredViewerContribution>;
  kanbanBoards: Map<string, PluginKanbanBoardContribution>;
  stagedKanbanBoards: Map<string, PluginKanbanBoardContribution>;
  noteGraphs: Map<string, PluginNoteGraphContribution>;
  stagedNoteGraphs: Map<string, PluginNoteGraphContribution>;
  taskLists: Map<string, PluginTaskListContribution>;
  stagedTaskLists: Map<string, PluginTaskListContribution>;
  calendars: Map<string, PluginCalendarContribution>;
  stagedCalendars: Map<string, PluginCalendarContribution>;
  textSorters: Map<string, PluginTextSorterContribution>;
  stagedTextSorters: Map<string, PluginTextSorterContribution>;
  reminders: Map<string, PluginReminderContribution>;
  stagedReminders: Map<string, PluginReminderContribution>;
  timeTrackers: Map<string, PluginTimeTrackingContribution>;
  stagedTimeTrackers: Map<string, PluginTimeTrackingContribution>;
  clocks: Map<string, PluginClockContribution>;
  stagedClocks: Map<string, PluginClockContribution>;
  diagramRenderers: Map<string, PluginDiagramRendererContribution>;
  stagedDiagramRenderers: Map<string, PluginDiagramRendererContribution>;
  sourceControlProviders: Map<string, PluginSourceControlContribution>;
  stagedSourceControlProviders: Map<string, PluginSourceControlContribution>;
  automaticCommits: Map<string, PluginAutomaticLocalCommitContribution>;
  stagedAutomaticCommits: Map<string, PluginAutomaticLocalCommitContribution>;
  permissions: Set<string>;
  pending: Map<string, PendingRequest>;
  activeActions: Map<string, PluginActionLeaseScope>;
  hostRequests: Set<Promise<void>>;
  lastHostRequestAt: number;
  handshakes: Set<PendingHandshake>;
  activated: boolean;
  phase: "starting" | "activating" | "active" | "deactivating" | "stopping";
}

interface PendingStart {
  generation: number;
  operation: Promise<void>;
}

/**
 * Why a runtime failed. A `crash` hit an active plugin and may be retried. A
 * `startup` failure also rejects the pending `start`. Failures without a kind
 * broke the runtime protocol or its permissions and must not be retried.
 */
export type PluginFailureKind = "crash" | "startup";

class PluginTimeoutError extends Error {
  constructor(pluginName: string) {
    super(`${pluginName} took too long to respond. Try again.`);
    this.name = "PluginTimeoutError";
  }
}

/** Time left before a request expires, counted from the last host work. */
function remainingWait(
  runtime: Runtime,
  startedAt: number,
  timeoutMs: number,
): number {
  const now = performance.now();
  const quietSince = runtime.hostRequests.size > 0
    ? now
    : Math.max(startedAt, runtime.lastHostRequestAt);
  const limit = Math.max(timeoutMs, MAX_OPERATION_WAIT_MS);
  return Math.ceil(Math.min(quietSince + timeoutMs, startedAt + limit) - now);
}

export class PluginWorkerRuntime {
  private readonly runtimes = new Map<string, Runtime>();
  private readonly starts = new Map<string, PendingStart>();
  private readonly stops = new Map<string, Promise<void>>();
  private readonly generations = new Map<string, number>();
  private projectContext: PluginProjectContext | null = null;
  private projectRepositories: PluginProjectRepositoryContext[] = [];
  private readonly diagramHost = new DiagramRendererHost((pluginId, error) => {
    void this.failRuntime(pluginId, error, "crash");
  });
  /**
   * Identifies the workspace the host is showing. It never leaves the host: it
   * is compared here and only the resulting change flag is broadcast.
   */
  private workspaceIdentity: string | null = null;

  constructor(
    private readonly onCommandsChanged: (
      commands: PluginCommandContribution[],
    ) => void,
    private readonly onError: (
      pluginId: string,
      error: unknown,
      kind?: PluginFailureKind,
    ) => void,
    private readonly onSidebarViewsChanged: (
      views: PluginSidebarContribution[],
    ) => void = () => {},
    private readonly onStatusItemsChanged: (
      items: PluginStatusContribution[],
    ) => void = () => {},
    private readonly onDecorationsChanged: (
      decorations: PluginDecorationContribution[],
    ) => void = () => {},
    private readonly onSourceControlProvidersChanged: (
      providers: PluginSourceControlContribution[],
    ) => void = () => {},
    private readonly onAutomaticLocalCommitsChanged: (
      schedules: PluginAutomaticLocalCommitContribution[],
    ) => void = () => {},
    /**
     * Receives the workspace a host clone produced. It stays in the host: the
     * runtime hands the snapshot to the renderer and returns only the clone
     * outcome to the plugin.
     */
    private readonly onVaultCloned: PluginVaultClonedHandler = () => {},
    private readonly onEmojiPickersChanged: (
      pickers: PluginEmojiPickerContribution[],
    ) => void = () => {},
    private readonly onStructuredViewersChanged: (
      viewers: PluginStructuredViewerContribution[],
    ) => void = () => {},
    private readonly onDiagramRenderersChanged: (
      renderers: PluginDiagramRendererContribution[],
    ) => void = () => {},
    private readonly onKanbanBoardsChanged: (
      boards: PluginKanbanBoardContribution[],
    ) => void = () => {},
    private readonly onNoteGraphsChanged: (
      graphs: PluginNoteGraphContribution[],
    ) => void = () => {},
    private readonly onCalendarsChanged: (
      calendars: PluginCalendarContribution[],
    ) => void = () => {},
    private readonly onRemindersChanged: (
      reminders: PluginReminderContribution[],
    ) => void = () => {},
    private readonly onTaskListsChanged: (
      taskLists: PluginTaskListContribution[],
    ) => void = () => {},
    private readonly onCodeProvidersChanged: (providers: PluginCodeContribution[]) => void = () => {},
    private readonly onTimeTrackersChanged: (providers: PluginTimeTrackingContribution[]) => void = () => {},
    private readonly onClocksChanged: (providers: PluginClockContribution[]) => void = () => {},
    private readonly onAuthoringChanged: (providers: PluginAuthoringContribution[]) => void = () => {},
    private readonly onSensitiveToolsChanged: (tools: PluginSensitiveToolContribution[]) => void = () => {},
    private readonly onToolProvidersChanged: (tools: PluginToolContribution[]) => void = () => {},
    private readonly onTextSortersChanged: (sorters: PluginTextSorterContribution[]) => void = () => {},
  ) {}

  async parseToolOutput(
    pluginId: string, providerId: string, request: PluginToolParseRequest, workspaceScope: string,
  ): Promise<PluginToolParseResult> {
    const runtime = this.requireRuntime(pluginId);
    const provider = runtime.toolProviders.get(providerId);
    if (runtime.phase !== "active" || !runtime.permissions.has("tooling") || !provider ||
        provider.kind === "terminal" || !provider.formats.includes(request.format) ||
        !isToolParseRequest(request) || workspaceScope !== this.workspaceIdentity || runtime.pending.size >= 64) {
      throw new Error("Diagnostic parsing is unavailable or belongs to an inactive run.");
    }
    const requestId = crypto.randomUUID();
    const pending = this.waitForRequest(runtime, requestId, 15_000, "tool-parse-result");
    runtime.port.postMessage({ type: "parse-tool-output", providerId, requestId, request });
    let result: unknown;
    try { result = await pending; }
    catch (error) {
      await this.failRuntime(pluginId, new Error(`Tool diagnostic parsing failed: ${errorMessage(error)}`), "crash");
      throw error;
    }
    if (workspaceScope !== this.workspaceIdentity || runtime.phase !== "active") {
      throw new Error("Diagnostic parsing expired after a vault switch or plugin stop.");
    }
    if (!isToolParseResultFor(request, result) ||
        (provider.kind !== "linter" && result.diagnostics.some((diagnostic) => diagnostic.fix))) {
      const error = new Error("Tool diagnostics do not belong to their captured files, versions, or run.");
      await this.failRuntime(pluginId, error, "crash");
      throw error;
    }
    return result;
  }

  async requestAuthoring(pluginId: string, providerId: string, request: PluginAuthoringRequest): Promise<PluginAuthoringResult> {
    const runtime = this.requireRuntime(pluginId);
    const provider = runtime.authoringProviders.get(providerId);
    const workspace = this.workspaceIdentity;
    if (!isPluginAuthoringRequest(request)) throw new Error("Invalid authoring request. Use Markdown up to 4 MiB and a bounded source selection; private editor data is not accepted.");
    if (runtime.phase !== "active" || runtime.workspaceIdentity !== workspace || !provider ||
        provider.feature !== request.feature || !runtime.permissions.has(request.feature)) throw new Error("Authoring provider or request is unavailable.");
    const requestId = crypto.randomUUID();
    const pending = this.waitForRequest(runtime, requestId, 15_000, "authoring-result");
    try {
      runtime.port.postMessage({ type: "authoring-request", providerId, request, requestId });
    } catch (error) {
      this.settle(runtime, requestId, "authoring-result", `Unable to send authoring request: ${errorMessage(error)}`);
    }
    const result = await pending;
    if (this.workspaceIdentity !== workspace || runtime.phase !== "active" ||
        !runtime.authoringProviders.has(providerId)) throw new Error("The authoring request belongs to an inactive vault or plugin.");
    if (!isPluginAuthoringResultFor(request, result)) throw new Error("The plugin returned an unsafe authoring result.");
    return result;
  }

  async start(plugin: PluginView): Promise<void> {
    const pluginId = plugin.catalog.manifest.id;
    const stopping = this.stops.get(pluginId);
    if (stopping) {
      await stopping;
    }
    if (this.runtimes.get(pluginId)?.activated) {
      return;
    }
    const existing = this.starts.get(pluginId);
    if (existing) {
      return existing.operation;
    }
    const generation = this.nextGeneration(pluginId);
    const operation = this.startRuntime(plugin, generation);
    this.starts.set(pluginId, { generation, operation });
    try {
      await operation;
    } finally {
      if (this.starts.get(pluginId)?.operation === operation) {
        this.starts.delete(pluginId);
      }
    }
  }

  async stop(pluginId: string): Promise<void> {
    const existing = this.stops.get(pluginId);
    if (existing) {
      return existing;
    }
    const operation = this.stopRuntime(pluginId);
    this.stops.set(pluginId, operation);
    try {
      await operation;
    } finally {
      if (this.stops.get(pluginId) === operation) {
        this.stops.delete(pluginId);
      }
    }
  }

  async forceStop(pluginId: string): Promise<void> {
    this.nextGeneration(pluginId);
    const starting = this.starts.get(pluginId);
    if (starting) {
      await starting.operation.catch(() => {});
    }
    await this.teardownRuntime(pluginId);
  }

  private async stopRuntime(pluginId: string): Promise<void> {
    this.nextGeneration(pluginId);
    const starting = this.starts.get(pluginId);
    if (starting) {
      await starting.operation.catch(() => {});
    }
    const runtime = this.runtimes.get(pluginId);
    if (!runtime) {
      return;
    }
    runtime.phase = "deactivating";
    this.publishAuthoring();
    this.publishEmojiPickers();
    this.publishStructuredViewers();
    this.publishKanbanBoards();
    this.publishNoteGraphs();
    this.publishAuthoring();
    this.publishTaskLists();
    this.publishCalendars();
    this.publishTextSorters();
    this.publishReminders();
    this.publishTimeTrackers();
    this.publishClocks();
    this.publishDiagramRenderers();
    runtime.activeActions.clear();
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(
      runtime,
      requestId,
      DEACTIVATION_TIMEOUT_MS,
      "deactivated",
    );
    runtime.port.postMessage({ type: "deactivate", requestId });
    try {
      await result;
    } catch (error) {
      // A plugin busy with earlier work cannot answer in time. It is terminated
      // below either way, so the update or disable that asked can continue.
      if (!(error instanceof PluginTimeoutError)) throw error;
      console.warn(`[plugin:${pluginId}] Stopped while still busy.`);
    } finally {
      runtime.phase = "stopping";
      await Promise.allSettled([...runtime.hostRequests]);
      this.terminate(pluginId);
      // Host sync and the assistant run without the worker, so an orderly
      // stop (disable, update, settings reload) cancels their work as well.
      if (runtime.permissions.has("sync") || runtime.permissions.has("assistant")) {
        try { await api.stopSensitiveTools(pluginId); }
        catch (error) { this.onError(pluginId, error); }
      }
    }
  }

  async stopAll(): Promise<void> {
    const failures: unknown[] = [];
    while (
      this.starts.size > 0 ||
      this.runtimes.size > 0 ||
      this.stops.size > 0
    ) {
      const pluginIds = new Set([
        ...this.starts.keys(),
        ...this.runtimes.keys(),
        ...this.stops.keys(),
      ]);
      for (const pluginId of pluginIds) {
        try {
          await this.stop(pluginId);
        } catch (error) {
          failures.push(error);
        }
      }
    }
    if (failures.length > 0) {
      throw new Error("One or more plugin workers failed to stop cleanly.");
    }
  }

  async runCommand(
    pluginId: string,
    commandId: string,
    actionScope: PluginActionLeaseScope,
  ): Promise<void> {
    const runtime = this.requireRuntime(pluginId);
    if (!runtime.activated || !runtime.commands.has(commandId)) {
      throw new Error(`Plugin command ${commandId} is not registered.`);
    }

    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(
      runtime,
      requestId,
      COMMAND_TIMEOUT_MS,
      "command-result",
    );
    runtime.activeActions.set(requestId, {
      ...actionScope,
      projectId: runtime.permissions.has("project-context")
        ? actionScope.projectId
        : null,
      projectIds: runtime.permissions.has("project-context")
        ? [...(actionScope.projectIds ?? [])]
        : [],
      // A command is not a source-control action, so its lease authorises none
      // of the host operations that are bound to one.
      sourceControlActionId: null,
    });
    runtime.port.postMessage({
      type: "run-command",
      commandId,
      requestId,
    });
    try {
      await result;
    } finally {
      runtime.activeActions.delete(requestId);
    }
  }

  async runSourceControlAction(
    pluginId: string,
    providerId: string,
    action: PluginSourceControlAction,
    actionScope: PluginActionLeaseScope,
  ): Promise<void> {
    const runtime = this.requireRuntime(pluginId);
    if (
      !runtime.activated ||
      !runtime.sourceControlProviders.has(providerId)
    ) {
      throw new Error(
        `Plugin source control provider ${providerId} is not registered.`,
      );
    }

    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(
      runtime,
      requestId,
      SOURCE_CONTROL_ACTION_TIMEOUT_MS,
      "source-control-action-result",
    );
    runtime.activeActions.set(requestId, {
      ...actionScope,
      projectId: runtime.permissions.has("project-context")
        ? actionScope.projectId
        : null,
      projectIds: runtime.permissions.has("project-context")
        ? [...(actionScope.projectIds ?? [])]
        : [],
      // The lease carries the action the host is running, so a host operation
      // reserved for one action cannot be reached from another.
      sourceControlActionId: action.id,
    });
    runtime.port.postMessage({
      type: "run-source-control-action",
      providerId,
      action,
      requestId,
    });
    try {
      await result;
    } finally {
      runtime.activeActions.delete(requestId);
    }
  }

  async parseStructuredView(
    pluginId: string,
    viewerId: string,
    request: PluginStructuredViewerParseRequest,
  ): Promise<PluginStructuredViewModel> {
    const runtime = this.requireRuntime(pluginId);
    if (!runtime.activated || !runtime.structuredViewers.has(viewerId)) {
      throw new Error(`Plugin structured viewer ${viewerId} is not registered.`);
    }
    if (
      new TextEncoder().encode(request.source).byteLength >
      MAX_PLUGIN_STRUCTURED_VIEWER_SOURCE_BYTES
    ) {
      return {
        rootId: null,
        nodes: [],
        error: {
          code: "SOURCE_LIMIT",
          message:
            "Structured view size limit is 4 MiB. Use Raw view for this file.",
        },
        notices: [],
        truncated: false,
      };
    }
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(
      runtime,
      requestId,
      STRUCTURED_VIEW_TIMEOUT_MS,
      "structured-view-result",
    );
    runtime.port.postMessage({
      type: "parse-structured-view",
      viewerId,
      request,
      requestId,
    });
    return (await result) as PluginStructuredViewModel;
  }

  async parseKanbanBoard(
    pluginId: string,
    providerId: string,
    request: PluginKanbanBoardRequest,
  ): Promise<PluginKanbanBoardModel> {
    const runtime = this.requireRuntime(pluginId);
    if (!runtime.activated || !runtime.kanbanBoards.has(providerId)) {
      throw new Error(
        `Plugin Kanban board provider ${providerId} is not registered.`,
      );
    }
    if (
      new TextEncoder().encode(request.source).byteLength >
      MAX_PLUGIN_KANBAN_SOURCE_BYTES
    ) {
      return {
        title: "",
        columns: [],
        error: {
          code: "SOURCE_LIMIT",
          message:
            "Kanban board size limit is 4 MiB. Use Markdown view for this file.",
        },
        notices: [],
        canInitialize: false,
      };
    }
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(
      runtime,
      requestId,
      KANBAN_OPERATION_TIMEOUT_MS,
      "kanban-board-result",
    );
    runtime.port.postMessage({
      type: "parse-kanban-board",
      providerId,
      request,
      requestId,
    });
    return (await result) as PluginKanbanBoardModel;
  }

  async editKanbanBoard(
    pluginId: string,
    providerId: string,
    request: PluginKanbanEditRequest,
  ): Promise<PluginKanbanEditResult> {
    const runtime = this.requireRuntime(pluginId);
    if (!runtime.activated || !runtime.kanbanBoards.has(providerId)) {
      throw new Error(
        `Plugin Kanban board provider ${providerId} is not registered.`,
      );
    }
    if (
      new TextEncoder().encode(request.source).byteLength >
      MAX_PLUGIN_KANBAN_SOURCE_BYTES
    ) {
      throw new Error(
        "Kanban board size limit is 4 MiB. Use Markdown view for this file.",
      );
    }
    const edit = fitKanbanEdit(request.edit);
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(
      runtime,
      requestId,
      KANBAN_OPERATION_TIMEOUT_MS,
      "kanban-edit-result",
    );
    runtime.port.postMessage({
      type: "edit-kanban-board",
      providerId,
      request: { ...request, edit },
      requestId,
    });
    return (await result) as PluginKanbanEditResult;
  }

  async indexNoteGraph(
    pluginId: string,
    providerId: string,
    request: PluginNoteGraphIndexRequest,
  ): Promise<void> {
    const runtime = this.requireRuntime(pluginId);
    if (!runtime.activated || !runtime.noteGraphs.has(providerId)) {
      throw new Error(`Plugin note graph ${providerId} is not registered.`);
    }
    if (!isPluginNoteGraphIndexRequest(request)) {
      throw new Error("Invalid note graph index request.");
    }
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(
      runtime,
      requestId,
      NOTE_GRAPH_OPERATION_TIMEOUT_MS,
      "note-graph-index-result",
    );
    runtime.port.postMessage({
      type: "index-note-graph",
      providerId,
      request,
      requestId,
    });
    await result;
  }

  async queryNoteGraph(
    pluginId: string,
    providerId: string,
    request: PluginNoteGraphQuery,
  ): Promise<PluginNoteGraphModel> {
    const runtime = this.requireRuntime(pluginId);
    if (!runtime.activated || !runtime.noteGraphs.has(providerId)) {
      throw new Error(`Plugin note graph ${providerId} is not registered.`);
    }
    if (!isPluginNoteGraphQuery(request)) {
      throw new Error("Invalid note graph query.");
    }
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(
      runtime,
      requestId,
      NOTE_GRAPH_OPERATION_TIMEOUT_MS,
      "note-graph-query-result",
    );
    runtime.port.postMessage({
      type: "query-note-graph",
      providerId,
      request,
      requestId,
    });
    return (await result) as PluginNoteGraphModel;
  }

  async indexTaskList(
    pluginId: string,
    providerId: string,
    request: PluginTaskListIndexRequest,
  ): Promise<void> {
    const runtime = this.requireRuntime(pluginId);
    if (!runtime.activated || !runtime.taskLists.has(providerId)) {
      throw new Error(`Plugin task list ${providerId} is not registered.`);
    }
    if (!isPluginTaskListIndexRequest(request)) {
      throw new Error("Invalid task list index request.");
    }
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(
      runtime,
      requestId,
      TASK_LIST_OPERATION_TIMEOUT_MS,
      "task-list-index-result",
    );
    runtime.port.postMessage({
      type: "index-task-list",
      providerId,
      request,
      requestId,
    });
    await result;
  }

  async queryTaskList(
    pluginId: string,
    providerId: string,
    request: PluginTaskListQuery,
  ): Promise<PluginTaskListModel> {
    const runtime = this.requireRuntime(pluginId);
    if (!runtime.activated || !runtime.taskLists.has(providerId)) {
      throw new Error(`Plugin task list ${providerId} is not registered.`);
    }
    if (!isPluginTaskListQuery(request)) {
      throw new Error("Invalid task list query.");
    }
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(
      runtime,
      requestId,
      TASK_LIST_OPERATION_TIMEOUT_MS,
      "task-list-query-result",
    );
    runtime.port.postMessage({
      type: "query-task-list",
      providerId,
      request,
      requestId,
    });
    return (await result) as PluginTaskListModel;
  }

  async toggleTaskListItem(
    pluginId: string,
    providerId: string,
    request: PluginTaskListToggleRequest,
  ): Promise<PluginTaskListToggleResult> {
    const runtime = this.requireRuntime(pluginId);
    if (!runtime.activated || !runtime.taskLists.has(providerId)) {
      throw new Error(`Plugin task list ${providerId} is not registered.`);
    }
    if (!isPluginTaskListToggleRequest(request)) {
      throw new Error("Invalid task list toggle request.");
    }
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(
      runtime,
      requestId,
      TASK_LIST_OPERATION_TIMEOUT_MS,
      "task-list-toggle-result",
    );
    runtime.port.postMessage({
      type: "toggle-task-list-item",
      providerId,
      request,
      requestId,
    });
    return (await result) as PluginTaskListToggleResult;
  }

  async sortText(
    pluginId: string,
    providerId: string,
    request: PluginTextSorterRequest,
  ): Promise<PluginTextSorterResult> {
    const runtime = this.requireRuntime(pluginId);
    if (
      runtime.phase !== "active" ||
      runtime.workspaceIdentity !== this.workspaceIdentity ||
      !runtime.permissions.has("text-sorter") ||
      !runtime.textSorters.has(providerId)
    ) {
      throw new Error(`Plugin text sorter ${providerId} is not registered.`);
    }
    if (!isPluginTextSorterRequest(request)) {
      throw new Error("Invalid text sorter request.");
    }
    const requestId = crypto.randomUUID();
    const pending = this.waitForRequest(runtime, requestId, 15_000, "text-sorter-result");
    runtime.port.postMessage({ type: "sort-text", providerId, request, requestId });
    const result = await pending;
    if (!isPluginTextSorterResult(result, request)) {
      const error = new Error("Plugin returned a text sorter result that does not match the inbox, notes, or folders.");
      await this.failRuntime(pluginId, error, "crash");
      throw error;
    }
    return result;
  }

  async queryCalendar(
    pluginId: string,
    providerId: string,
    request: PluginCalendarRequest,
  ): Promise<PluginCalendarModel> {
    const runtime = this.requireRuntime(pluginId);
    const provider = runtime.calendars.get(providerId);
    if (
      runtime.phase !== "active" ||
      runtime.workspaceIdentity !== this.workspaceIdentity ||
      !runtime.permissions.has("calendar") ||
      !provider
    ) {
      throw new Error(`Plugin calendar ${providerId} is not registered.`);
    }
    if (!isPluginCalendarRequest(request)) {
      throw new Error("Invalid calendar request.");
    }
    if (!(provider.views ?? ["dated"]).includes(request.view ?? "dated")) {
      throw new Error(`Calendar ${providerId} does not support the requested date view.`);
    }
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(runtime, requestId, 15_000, "calendar-result");
    runtime.port.postMessage({ type: "query-calendar", providerId, request, requestId });
    const model = await result;
    if (!isPluginCalendarModel(model, request)) {
      const error = new Error("Plugin returned a calendar model that does not match the requested view, dates, or notes.");
      await this.failRuntime(pluginId, error, "crash");
      throw error;
    }
    return model;
  }

  async parseReminderTargets(
    pluginId: string,
    providerId: string,
    request: PluginReminderTargetsRequest,
  ): Promise<PluginReminderTargetsModel> {
    const runtime = this.requireRuntime(pluginId);
    if (
      runtime.phase !== "active" ||
      !runtime.permissions.has("reminders") ||
      !runtime.permissions.has("notifications") ||
      !runtime.reminders.has(providerId)
    ) {
      throw new Error(`Plugin reminders ${providerId} is not registered.`);
    }
    if (!isPluginReminderTargetsRequest(request)) {
      throw new Error("Invalid reminder target request.");
    }
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(
      runtime,
      requestId,
      REMINDER_OPERATION_TIMEOUT_MS,
      "reminder-targets-result",
    );
    runtime.port.postMessage({
      type: "parse-reminder-targets",
      providerId,
      request,
      requestId,
    });
    const model = await result;
    if (!isPluginReminderTargetsModel(model)) {
      const error = new Error("Plugin returned invalid reminder targets.");
      await this.failRuntime(pluginId, error, "crash");
      throw error;
    }
    return model;
  }

  async queryReminders(
    pluginId: string,
    providerId: string,
    request: PluginReminderQuery,
  ): Promise<PluginReminderModel> {
    const runtime = this.requireRuntime(pluginId);
    if (
      runtime.phase !== "active" ||
      !runtime.permissions.has("reminders") ||
      !runtime.permissions.has("notifications") ||
      !runtime.reminders.has(providerId)
    ) {
      throw new Error(`Plugin reminders ${providerId} is not registered.`);
    }
    if (!isPluginReminderQuery(request)) {
      throw new Error("Invalid reminder query.");
    }
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(
      runtime,
      requestId,
      REMINDER_OPERATION_TIMEOUT_MS,
      "reminder-query-result",
    );
    runtime.port.postMessage({
      type: "query-reminders",
      providerId,
      request,
      requestId,
    });
    const model = await result;
    if (!isPluginReminderModel(model)) {
      const error = new Error("Plugin returned an invalid reminder model.");
      await this.failRuntime(pluginId, error, "crash");
      throw error;
    }
    return model;
  }

  async requestClocks(pluginId: string, providerId: string, request: PluginClockRequest): Promise<PluginClockModel> {
    const runtime = this.requireRuntime(pluginId);
    if (runtime.phase !== "active" || !runtime.permissions.has("clocks") ||
      !runtime.permissions.has("notifications") || !runtime.clocks.has(providerId)) {
      throw new Error(`Clocks ${providerId} is not registered.`);
    }
    if (!isPluginClockRequest(request)) throw new Error("Invalid clock request.");
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(runtime, requestId, 15_000, "clock-result");
    runtime.port.postMessage({ type: "clock-request", providerId, request, requestId });
    const model = await result;
    if (runtime.phase !== "active" || !runtime.clocks.has(providerId)) throw new Error("Clocks is no longer registered.");
    if (!isPluginClockModel(model)) {
      const error = new Error("Clocks returned an invalid model.");
      await this.failRuntime(pluginId, error, "crash");
      throw error;
    }
    return model;
  }

  async requestTimeTracking(
    pluginId: string,
    providerId: string,
    request: PluginTimeTrackingRequest,
  ): Promise<PluginTimeTrackingModel> {
    const runtime = this.requireRuntime(pluginId);
    if (runtime.phase !== "active" || !runtime.permissions.has("time-tracking") ||
      !runtime.timeTrackers.has(providerId) || runtime.workspaceIdentity !== this.workspaceIdentity) {
      throw new Error(`Time tracking ${providerId} is not registered for this vault.`);
    }
    if (!isPluginTimeTrackingRequest(request)) throw new Error("Invalid time-tracking request.");
    const workspaceIdentity = this.workspaceIdentity;
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(runtime, requestId, 15_000, "time-tracking-result");
    runtime.port.postMessage({ type: "time-tracking-request", providerId, request, requestId });
    const model = await result;
    if (workspaceIdentity !== this.workspaceIdentity || runtime.phase !== "active") {
      throw new Error("The time-tracking vault changed.");
    }
    if (!isPluginTimeTrackingModel(model)) {
      const error = new Error("Time tracking returned an invalid model.");
      await this.failRuntime(pluginId, error, "crash");
      throw error;
    }
    return model;
  }

  async mutateReminders(
    pluginId: string,
    providerId: string,
    request: PluginReminderMutationRequest,
  ): Promise<PluginReminderModel> {
    const runtime = this.requireRuntime(pluginId);
    if (
      runtime.phase !== "active" ||
      !runtime.permissions.has("reminders") ||
      !runtime.permissions.has("notifications") ||
      !runtime.reminders.has(providerId)
    ) {
      throw new Error(`Plugin reminders ${providerId} is not registered.`);
    }
    if (!isPluginReminderMutationRequest(request)) {
      throw new Error("Invalid reminder mutation.");
    }
    const requestId = crypto.randomUUID();
    const result = this.waitForRequest(
      runtime,
      requestId,
      REMINDER_OPERATION_TIMEOUT_MS,
      "reminder-mutation-result",
    );
    runtime.port.postMessage({
      type: "mutate-reminders",
      providerId,
      request,
      requestId,
    });
    const model = await result;
    if (!isPluginReminderModel(model)) {
      const error = new Error("Plugin returned an invalid reminder model.");
      await this.failRuntime(pluginId, error, "crash");
      throw error;
    }
    return model;
  }

  renderDiagram(
    renderer: PluginDiagramRendererContribution,
    request: PluginDiagramRenderRequest,
    scopeId: string,
    signal: AbortSignal,
  ): Promise<PluginDiagramRenderResult> {
    const runtime = this.requireRuntime(renderer.pluginId);
    if (
      runtime.phase !== "active" ||
      !runtime.diagramRenderers.has(renderer.id)
    ) {
      throw new Error("The diagram renderer is no longer available.");
    }
    return this.diagramHost.render(renderer, request, scopeId, signal);
  }

  releaseDiagramScope(scopeId: string): void {
    this.diagramHost.releaseScope(scopeId);
  }

  isRunning(pluginId: string): boolean {
    return this.runtimes.get(pluginId)?.phase === "active";
  }

  async runCodeRequest(
    pluginId: string, providerId: string, request: PluginCodeRequest,
    workspaceScope: string, signal?: AbortSignal,
  ): Promise<PluginCodeResult> {
    const runtime = this.requireRuntime(pluginId);
    if (runtime.phase !== "active" || !runtime.permissions.has("code-intelligence") ||
        !runtime.codeProviders.has(providerId) || !isPluginCodeRequest(request) ||
        workspaceScope !== this.workspaceIdentity ||
        runtime.pending.size + runtime.cancelledCodeRequests.size >= 64) {
      throw new Error("Code intelligence is unavailable, its scope changed, or its request limit was reached.");
    }
    if (signal?.aborted) throw new DOMException("Code request cancelled.", "AbortError");
    const requestId = crypto.randomUUID();
    runtime.activeActions.set(requestId, {
      workspaceScope, projectId: request.scope.projectId, sourceControlActionId: null,
      codeRequest: structuredClone(request), codeRequestToken: requestId,
    });
    const pending = this.waitForRequest(runtime, requestId, 60_000, "code-result");
    const cancel = () => {
      if (!runtime.pending.has(requestId)) return;
      const item = runtime.pending.get(requestId)!;
      window.clearTimeout(item.timeout);
      runtime.pending.delete(requestId);
      this.retainCancelledCodeRequest(pluginId, runtime, requestId);
      runtime.activeActions.delete(requestId);
      item.reject(new DOMException("Code request cancelled.", "AbortError"));
      runtime.port.postMessage({ type: "cancel-code-request", requestId });
      void api.codeProtocol(pluginId, { operation: "cancel", sessionId: "", workspaceScope: "", requestToken: requestId })
        .catch((error) => this.onError(pluginId, error));
    };
    signal?.addEventListener("abort", cancel, { once: true });
    runtime.port.postMessage({ type: "code-request", providerId, request, requestId });
    try {
      const result = await pending;
      if (!isPluginCodeResult(result)) throw new Error("Code intelligence returned an invalid result.");
      return result;
    } catch (error) {
      if (runtime.activeActions.has(requestId) && !(error instanceof DOMException && error.name === "AbortError")) {
        this.retainCancelledCodeRequest(pluginId, runtime, requestId);
        runtime.port.postMessage({ type: "cancel-code-request", requestId });
        void api.codeProtocol(pluginId, { operation: "cancel", sessionId: "", workspaceScope: "", requestToken: requestId })
          .catch((failure) => this.onError(pluginId, failure));
      }
      throw error;
    } finally {
      signal?.removeEventListener("abort", cancel);
      runtime.activeActions.delete(requestId);
    }
  }

  private retainCancelledCodeRequest(pluginId: string, runtime: Runtime, requestId: string): void {
    if (runtime.cancelledCodeRequests.has(requestId) || this.runtimes.get(pluginId) !== runtime) return;
    const timeout = window.setTimeout(() => {
      if (runtime.cancelledCodeRequests.has(requestId) &&
          this.runtimes.get(pluginId) === runtime && runtime.phase === "active") {
        void this.failRuntime(pluginId, new Error(
          "Code intelligence provider did not settle within five seconds after cancellation. Restart the plugin.",
        ), "crash");
      }
    }, CODE_CANCELLATION_TIMEOUT_MS);
    runtime.cancelledCodeRequests.set(requestId, timeout);
  }

  getEmojiPicker(pluginId: string, pickerId: string): PluginEmojiPickerContribution {
    const runtime = this.requireRuntime(pluginId);
    const picker = runtime.emojiPickers.get(pickerId);
    if (runtime.phase !== "active" || !picker) {
      throw new Error("The emoji picker is no longer available.");
    }
    return picker;
  }

  broadcastNoteEvent(event: PluginNoteEvent): void {
    for (const runtime of this.runtimes.values()) {
      if (
        runtime.phase === "active" &&
        runtime.permissions.has("note-events")
      ) {
        runtime.port.postMessage({ type: "note-event", event });
      }
    }
  }

  setProjectContext(
    context: PluginProjectContext | null,
    repositories: PluginProjectRepositoryContext[] = [],
  ): void {
    validateProjectContext(context);
    validateProjectRepositories(repositories);
    if (
      sameProjectContext(this.projectContext, context) &&
      sameProjectRepositories(this.projectRepositories, repositories)
    ) {
      return;
    }
    if (projectIdentity(this.projectContext) !== projectIdentity(context)) {
      this.invalidateActionLeases();
    }
    if (!sameProjectContext(this.projectContext, context)) this.stopNativeCodeTools(false);
    const nextRepositories = cloneProjectRepositories(repositories);
    const event: PluginProjectContextChangeEvent = {
      previous: cloneProjectContext(this.projectContext),
      current: cloneProjectContext(context),
      ...(nextRepositories.length > 0
        ? { repositories: nextRepositories }
        : {}),
      workspaceChanged: false,
    };
    this.projectContext = cloneProjectContext(context);
    this.projectRepositories = nextRepositories;
    this.broadcastProjectContextChange(event);
  }

  /**
   * Records which workspace the host is showing. The identity is host-only: it
   * is never sent to a worker, so plugin code cannot read the vault path or
   * correlate one workspace with another. Only the fact that the workspace
   * changed crosses the boundary.
   */
  setWorkspaceIdentity(identity: string | null): void {
    if (this.workspaceIdentity === identity) {
      return;
    }
    this.workspaceIdentity = identity;
    for (const runtime of this.runtimes.values()) {
      if (runtime.permissions.has("clocks")) runtime.workspaceIdentity = identity;
    }
    this.stopNativeCodeTools();
    this.publishCalendars();
    this.publishTextSorters();
    this.publishTimeTrackers();
    this.diagramHost.clearDerivedContent();
    // Every lease was granted against the previous workspace, so an action
    // still in flight must not be allowed to land on the new one. Unlike a
    // project change, this reaches plugins that never asked for project
    // context: their leases named the previous vault just the same.
    for (const runtime of this.runtimes.values()) {
      runtime.activeActions.clear();
    }
    const repositories = cloneProjectRepositories(this.projectRepositories);
    this.broadcastProjectContextChange({
      previous: cloneProjectContext(this.projectContext),
      current: cloneProjectContext(this.projectContext),
      ...(repositories.length > 0 ? { repositories } : {}),
      workspaceChanged: true,
    });
  }

  private broadcastProjectContextChange(
    event: PluginProjectContextChangeEvent,
  ): void {
    for (const runtime of this.runtimes.values()) {
      if (
        (runtime.phase === "activating" || runtime.phase === "active") &&
        runtime.permissions.has("project-context")
      ) {
        runtime.port.postMessage({ type: "project-context-change", event });
      }
    }
  }

  invalidateActionLeases(): void {
    for (const runtime of this.runtimes.values()) {
      if (runtime.permissions.has("project-context")) {
        runtime.activeActions.clear();
      }
    }
  }

  private async startRuntime(
    plugin: PluginView,
    generation: number,
  ): Promise<void> {
    const manifest = plugin.runtimeManifest ?? plugin.catalog.manifest;
    const pluginId = manifest.id;
    const code = await api.readPluginEntrypoint(pluginId);
    this.assertCurrent(pluginId, generation);

    const moduleUrl = dataModuleUrl(code);
    const worker = new Worker(new URL("./pluginWorker.ts", import.meta.url), {
      type: "module",
      name: `denote-plugin-${pluginId}`,
    });
    const channel = new MessageChannel();
    const runtime: Runtime = {
      toolProviders: new Map(),
      stagedToolProviders: new Map(),
      sensitiveTools: new Map(),
      stagedSensitiveTools: new Map(),
      authoringProviders: new Map(),
      stagedAuthoringProviders: new Map(),
      codeProviders: new Map(),
      stagedCodeProviders: new Map(),
      cancelledCodeRequests: new Map(),
      workspaceIdentity: this.workspaceIdentity,
      manifest,
      worker,
      port: channel.port1,
      commands: new Map(),
      stagedCommands: new Map(),
      sidebarViews: new Map(),
      stagedSidebarViews: new Map(),
      statusItems: new Map(),
      stagedStatusItems: new Map(),
      decorations: new Map(),
      stagedDecorations: new Map(),
      emojiPickers: new Map(),
      stagedEmojiPickers: new Map(),
      structuredViewers: new Map(),
      stagedStructuredViewers: new Map(),
      kanbanBoards: new Map(),
      stagedKanbanBoards: new Map(),
      noteGraphs: new Map(),
      stagedNoteGraphs: new Map(),
      taskLists: new Map(),
      stagedTaskLists: new Map(),
      calendars: new Map(),
      stagedCalendars: new Map(),
      textSorters: new Map(),
      stagedTextSorters: new Map(),
      reminders: new Map(),
      stagedReminders: new Map(),
      timeTrackers: new Map(),
      stagedTimeTrackers: new Map(),
      clocks: new Map(),
      stagedClocks: new Map(),
      diagramRenderers: new Map(),
      stagedDiagramRenderers: new Map(),
      sourceControlProviders: new Map(),
      stagedSourceControlProviders: new Map(),
      automaticCommits: new Map(),
      stagedAutomaticCommits: new Map(),
      permissions: new Set(
        plugin.approvedPermissions.map(
          (permission) => permission.capability,
        ),
      ),
      pending: new Map(),
      activeActions: new Map(),
      hostRequests: new Set(),
      lastHostRequestAt: Number.NEGATIVE_INFINITY,
      handshakes: new Set(),
      activated: false,
      phase: "starting",
    };
    this.runtimes.set(pluginId, runtime);
    runtime.port.addEventListener("message", (event: MessageEvent<unknown>) => {
      if (this.runtimes.get(pluginId) !== runtime) {
        return;
      }
      if (!isPluginRuntimeMessage(event.data)) {
        const error = new Error(
          `Plugin ${pluginId} sent an invalid runtime message.`,
        );
        void this.failRuntime(pluginId, error);
        return;
      }
      void this.handleMessage(pluginId, event.data);
    });
    runtime.port.start();
    runtime.worker.addEventListener("error", (event) => {
      if (this.runtimes.get(pluginId) !== runtime) {
        return;
      }
      const error = new Error(
        event.message || `Plugin ${pluginId} worker crashed.`,
      );
      void this.failRuntime(pluginId, error, "crash");
    });

    try {
      const ready = this.waitForMessage(runtime, "ready", ACTIVATION_TIMEOUT_MS);
      const connect: PluginWorkerConnectMessage = {
        type: "connect",
        moduleUrl,
        pluginId,
        expectedVersion: manifest.version,
        permissions: plugin.approvedPermissions.map(
          (permission) => permission.capability,
        ),
      };
      worker.postMessage(connect, [channel.port2]);
      await ready;
      this.assertCurrent(pluginId, generation);
      const activated = this.waitForMessage(
        runtime,
        "activated",
        ACTIVATION_TIMEOUT_MS,
      );
      runtime.phase = "activating";
      runtime.port.postMessage(
        runtime.permissions.has("project-context")
          ? {
              type: "activate",
              projectContext: cloneProjectContext(this.projectContext),
              ...(this.projectRepositories.length > 0
                ? {
                    repositories: cloneProjectRepositories(
                      this.projectRepositories,
                    ),
                  }
                : {}),
            }
          : { type: "activate" },
      );
      await activated;
      this.assertCurrent(pluginId, generation);
      runtime.activated = true;
      runtime.phase = "active";
      for (const [id, provider] of runtime.stagedToolProviders) runtime.toolProviders.set(id, provider);
      runtime.stagedToolProviders.clear();
      this.publishToolProviders();
      for (const [id, tool] of runtime.stagedSensitiveTools) runtime.sensitiveTools.set(id, tool);
      runtime.stagedSensitiveTools.clear();
      for (const [id, provider] of runtime.stagedAuthoringProviders) runtime.authoringProviders.set(id, provider);
      runtime.stagedAuthoringProviders.clear();
      this.publishAuthoring();
      for (const [id, provider] of runtime.stagedCodeProviders) runtime.codeProviders.set(id, provider);
      runtime.stagedCodeProviders.clear();
      this.publishCodeProviders();
      for (const [commandId, command] of runtime.stagedCommands) {
        runtime.commands.set(commandId, command);
      }
      runtime.stagedCommands.clear();
      for (const [viewId, view] of runtime.stagedSidebarViews) {
        runtime.sidebarViews.set(viewId, view);
      }
      runtime.stagedSidebarViews.clear();
      for (const [itemId, item] of runtime.stagedStatusItems) {
        runtime.statusItems.set(itemId, item);
      }
      runtime.stagedStatusItems.clear();
      for (const [decorationId, decoration] of runtime.stagedDecorations) {
        runtime.decorations.set(decorationId, decoration);
      }
      runtime.stagedDecorations.clear();
      for (const [id, picker] of runtime.stagedEmojiPickers) {
        runtime.emojiPickers.set(id, picker);
      }
      runtime.stagedEmojiPickers.clear();
      for (const [id, viewer] of runtime.stagedStructuredViewers) {
        runtime.structuredViewers.set(id, viewer);
      }
      runtime.stagedStructuredViewers.clear();
      for (const [id, board] of runtime.stagedKanbanBoards) {
        runtime.kanbanBoards.set(id, board);
      }
      runtime.stagedKanbanBoards.clear();
      for (const [id, graph] of runtime.stagedNoteGraphs) {
        runtime.noteGraphs.set(id, graph);
      }
      runtime.stagedNoteGraphs.clear();
      for (const [id, taskList] of runtime.stagedTaskLists) {
        runtime.taskLists.set(id, taskList);
      }
      runtime.stagedTaskLists.clear();
      for (const [id, calendar] of runtime.stagedCalendars) {
        runtime.calendars.set(id, calendar);
      }
      runtime.stagedCalendars.clear();
      for (const [id, sorter] of runtime.stagedTextSorters) {
        runtime.textSorters.set(id, sorter);
      }
      runtime.stagedTextSorters.clear();
      for (const [id, reminders] of runtime.stagedReminders) {
        runtime.reminders.set(id, reminders);
      }
      runtime.stagedReminders.clear();
      for (const [id, provider] of runtime.stagedTimeTrackers) {
        runtime.timeTrackers.set(id, provider);
      }
      runtime.stagedTimeTrackers.clear();
      for (const [id, provider] of runtime.stagedClocks) runtime.clocks.set(id, provider);
      runtime.stagedClocks.clear();
      for (const [id, renderer] of runtime.stagedDiagramRenderers) {
        runtime.diagramRenderers.set(id, renderer);
      }
      runtime.stagedDiagramRenderers.clear();
      for (const [providerId, provider] of runtime.stagedSourceControlProviders) {
        runtime.sourceControlProviders.set(providerId, provider);
      }
      runtime.stagedSourceControlProviders.clear();
      for (const [scheduleId, schedule] of runtime.stagedAutomaticCommits) {
        runtime.automaticCommits.set(scheduleId, schedule);
      }
      runtime.stagedAutomaticCommits.clear();
      this.publishCommands();
      this.publishSidebarViews();
      this.publishStatusItems();
      this.publishDecorations();
      this.publishSourceControlProviders();
      this.publishAutomaticLocalCommits();
      this.publishEmojiPickers();
      this.publishStructuredViewers();
      this.publishKanbanBoards();
      this.publishNoteGraphs();
      this.publishAuthoring();
      this.publishTaskLists();
      this.publishCalendars();
      this.publishTextSorters();
      this.publishReminders();
      this.publishTimeTrackers();
      this.publishClocks();
      this.publishDiagramRenderers();
    } catch (error) {
      await this.teardownRuntime(pluginId);
      throw error;
    }
  }

  private async handleMessage(
    pluginId: string,
    message: PluginRuntimeMessage,
  ): Promise<void> {
    const runtime = this.runtimes.get(pluginId);
    if (!runtime) {
      return;
    }
    // Work in flight, such as a Git refresh, can finish after the host began to
    // stop the plugin for an update. What it still sends is stale, not a
    // violation, and must not fail or disable the plugin.
    if (runtimeIsStopping(runtime)) {
      if (message.type === "runtime-error") {
        console.error(`[plugin:${pluginId}] Failed while stopping: ${message.error}`);
        return;
      }
      if (/^(?:register|update)-/.test(message.type)) {
        return;
      }
    }
    switch (message.type) {
      case "register-tool": {
        const permission = message.kind === "terminal" ? "terminal" : "tooling";
        if (!runtime.permissions.has(permission) || !["activating", "active"].includes(runtime.phase) ||
            !message.id.startsWith(`${pluginId}.`) || runtime.toolProviders.size + runtime.stagedToolProviders.size > 0) {
          void this.failRuntime(pluginId, new Error("Unauthorized tooling registration."));
          return;
        }
        const { type: _type, ...registration } = message;
        (runtime.activated ? runtime.toolProviders : runtime.stagedToolProviders).set(message.id, { ...registration, pluginId });
        this.publishToolProviders();
        return;
      }
      case "unregister-tool":
        runtime.toolProviders.delete(message.id);
        runtime.stagedToolProviders.delete(message.id);
        this.publishToolProviders();
        void api.stopToolSessions(pluginId).catch((error) => this.onError(pluginId, error));
        return;
      case "tool-parse-result":
        if (!this.settle(runtime, message.requestId, "tool-parse-result", message.error, message.result)) {
          this.protocolViolation(pluginId, "unexpected tool diagnostic result");
        }
        return;
      case "register-code-intelligence": {
        if (!runtime.permissions.has("code-intelligence") ||
            !["activating", "active"].includes(runtime.phase) ||
            !message.id.startsWith(`${pluginId}.`) ||
            runtime.codeProviders.has(message.id) || runtime.stagedCodeProviders.has(message.id) ||
            runtime.codeProviders.size + runtime.stagedCodeProviders.size >= 4) {
          void this.failRuntime(pluginId, new Error("Unauthorized code intelligence registration."));
          return;
        }
        const provider = { pluginId, id: message.id, title: message.title, languages: message.languages };
        (runtime.activated ? runtime.codeProviders : runtime.stagedCodeProviders).set(message.id, provider);
        this.publishCodeProviders();
        return;
      }
      case "unregister-code-intelligence":
        runtime.codeProviders.delete(message.id);
        runtime.stagedCodeProviders.delete(message.id);
        this.publishCodeProviders();
        void api.stopCodeSessions(pluginId).catch((error) => this.onError(pluginId, error));
        return;
      case "code-result":
        {
          const timeout = runtime.cancelledCodeRequests.get(message.requestId);
          if (timeout !== undefined) {
            window.clearTimeout(timeout);
            runtime.cancelledCodeRequests.delete(message.requestId);
            return;
          }
        }
        if (!this.settle(runtime, message.requestId, "code-result", message.error, message.result)) {
          this.protocolViolation(pluginId, "unexpected code result");
        }
        runtime.activeActions.delete(message.requestId);
        return;
      case "register-command": {
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("commands") ||
          !message.id.startsWith(`${pluginId}.`)
        ) {
          const error = new Error(
            `Plugin ${pluginId} attempted an unauthorized command registration.`,
          );
          void this.failRuntime(pluginId, error);
          return;
        }
        const command = {
          pluginId,
          id: message.id,
          title: message.title,
        };
        if (runtime.activated) {
          runtime.commands.set(message.id, command);
          this.publishCommands();
        } else {
          runtime.stagedCommands.set(message.id, command);
        }
        return;
      }
      case "unregister-command":
        runtime.commands.delete(message.id);
        runtime.stagedCommands.delete(message.id);
        this.publishCommands();
        return;
      case "register-sidebar": {
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("sidebar") ||
          !message.id.startsWith(`${pluginId}.`)
        ) {
          void this.failRuntime(
            pluginId,
            new Error(
              `Plugin ${pluginId} attempted an unauthorized sidebar registration.`,
            ),
          );
          return;
        }
        const view = {
          pluginId,
          id: message.id,
          title: message.title,
          content: message.content,
        };
        if (runtime.activated) {
          runtime.sidebarViews.set(message.id, view);
          this.publishSidebarViews();
        } else {
          runtime.stagedSidebarViews.set(message.id, view);
        }
        return;
      }
      case "unregister-sidebar":
        runtime.sidebarViews.delete(message.id);
        runtime.stagedSidebarViews.delete(message.id);
        this.publishSidebarViews();
        return;
      case "register-status": {
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("status") ||
          !message.id.startsWith(`${pluginId}.`)
        ) {
          void this.failRuntime(
            pluginId,
            new Error(
              `Plugin ${pluginId} attempted an unauthorized status registration.`,
            ),
          );
          return;
        }
        const item = {
          pluginId,
          id: message.id,
          text: message.text,
        };
        if (runtime.activated) {
          runtime.statusItems.set(message.id, item);
          this.publishStatusItems();
        } else {
          runtime.stagedStatusItems.set(message.id, item);
        }
        return;
      }
      case "unregister-status":
        runtime.statusItems.delete(message.id);
        runtime.stagedStatusItems.delete(message.id);
        this.publishStatusItems();
        return;
      case "register-decoration": {
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("editor-decoration") ||
          !message.id.startsWith(`${pluginId}.`) ||
          message.pattern.length > 256
        ) {
          void this.failRuntime(
            pluginId,
            new Error(
              `Plugin ${pluginId} attempted an unauthorized editor decoration.`,
            ),
          );
          return;
        }
        const decoration = {
          pluginId,
          id: message.id,
          pattern: message.pattern,
          style: message.style,
          caseSensitive: message.caseSensitive,
        };
        if (runtime.activated) {
          runtime.decorations.set(message.id, decoration);
          this.publishDecorations();
        } else {
          runtime.stagedDecorations.set(message.id, decoration);
        }
        return;
      }
      case "unregister-decoration":
        runtime.decorations.delete(message.id);
        runtime.stagedDecorations.delete(message.id);
        this.publishDecorations();
        return;
      case "register-emoji-picker": {
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("emoji-picker") ||
          !emojiPickerMatchesManifest(message.picker, runtime.manifest) ||
          runtime.emojiPickers.size + runtime.stagedEmojiPickers.size > 0
        ) {
          void this.failRuntime(
            pluginId,
            new Error(`Plugin ${pluginId} attempted an unauthorized emoji picker registration.`),
          );
          return;
        }
        const pickers = runtime.activated ? runtime.emojiPickers : runtime.stagedEmojiPickers;
        pickers.set(message.picker.id, { ...message.picker, pluginId });
        if (runtime.activated) {
          this.publishEmojiPickers();
        }
        return;
      }
      case "unregister-emoji-picker":
        runtime.emojiPickers.delete(message.id);
        runtime.stagedEmojiPickers.delete(message.id);
        this.publishEmojiPickers();
        return;
      case "register-structured-viewer": {
        const registration = {
          id: message.id,
          title: message.title,
          extensions: message.extensions,
        };
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("structured-viewer") ||
          !message.id.startsWith(`${pluginId}.`) ||
          !isPluginStructuredViewerRegistration(registration) ||
          runtime.structuredViewers.size +
            runtime.stagedStructuredViewers.size >
            0 ||
          message.extensions.some((extension) =>
            this.structuredViewerExtensionRegistered(extension),
          )
        ) {
          void this.failRuntime(
            pluginId,
            new Error(
              `Plugin ${pluginId} attempted an unauthorized structured viewer registration.`,
            ),
          );
          return;
        }
        const contribution: PluginStructuredViewerContribution = {
          pluginId,
          ...registration,
        };
        const viewers = runtime.activated
          ? runtime.structuredViewers
          : runtime.stagedStructuredViewers;
        viewers.set(message.id, contribution);
        if (runtime.activated) {
          this.publishStructuredViewers();
        }
        return;
      }
      case "unregister-structured-viewer":
        runtime.structuredViewers.delete(message.id);
        runtime.stagedStructuredViewers.delete(message.id);
        this.publishStructuredViewers();
        return;
      case "register-kanban-board": {
        const registration = {
          id: message.id,
          title: message.title,
          fileSuffixes: message.fileSuffixes,
          defaultFileName: message.defaultFileName,
          ...(message.sourceFormats !== undefined
            ? { sourceFormats: message.sourceFormats }
            : {}),
        };
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("kanban-board") ||
          !message.id.startsWith(`${pluginId}.`) ||
          !isPluginKanbanRegistration(registration) ||
          runtime.kanbanBoards.size + runtime.stagedKanbanBoards.size > 0 ||
          this.kanbanRegistrationConflicts(registration)
        ) {
          void this.failRuntime(
            pluginId,
            new Error(
              `Plugin ${pluginId} attempted an unauthorized Kanban board registration.`,
            ),
          );
          return;
        }
        const contribution: PluginKanbanBoardContribution = {
          pluginId,
          ...registration,
        };
        const boards = runtime.activated
          ? runtime.kanbanBoards
          : runtime.stagedKanbanBoards;
        boards.set(message.id, contribution);
        if (runtime.activated) {
          this.publishKanbanBoards();
        }
        return;
      }
      case "unregister-kanban-board":
        runtime.kanbanBoards.delete(message.id);
        runtime.stagedKanbanBoards.delete(message.id);
        this.publishKanbanBoards();
        return;
      case "register-text-sorter": {
        const registration = { id: message.id, title: message.title, notePath: message.notePath };
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("text-sorter") ||
          !message.id.startsWith(`${pluginId}.`) ||
          !isPluginTextSorterRegistration(registration) ||
          runtime.textSorters.size + runtime.stagedTextSorters.size > 0
        ) {
          this.protocolViolation(pluginId, "unauthorized or duplicate text sorter registration");
          return;
        }
        const sorters = runtime.activated ? runtime.textSorters : runtime.stagedTextSorters;
        sorters.set(message.id, { pluginId, ...registration });
        if (runtime.activated) this.publishTextSorters();
        return;
      }
      case "unregister-text-sorter":
        runtime.textSorters.delete(message.id);
        runtime.stagedTextSorters.delete(message.id);
        this.publishTextSorters();
        return;
      case "register-calendar": {
        const registration = {
          id: message.id, title: message.title,
          ...(message.views !== undefined ? { views: message.views } : {}),
        };
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("calendar") ||
          !message.id.startsWith(`${pluginId}.`) ||
          !isPluginCalendarRegistration(registration) ||
          runtime.calendars.size + runtime.stagedCalendars.size > 0
        ) {
          this.protocolViolation(pluginId, "unauthorized or duplicate calendar registration");
          return;
        }
        const calendars = runtime.activated ? runtime.calendars : runtime.stagedCalendars;
        calendars.set(message.id, { pluginId, ...registration });
        if (runtime.activated) this.publishCalendars();
        return;
      }
      case "unregister-calendar":
        runtime.calendars.delete(message.id);
        runtime.stagedCalendars.delete(message.id);
        this.publishCalendars();
        return;
      case "register-clocks": {
        const registration = { id: message.id, title: message.title };
        if ((runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("clocks") || !runtime.permissions.has("notifications") ||
          !message.id.startsWith(`${pluginId}.`) || !isPluginClockRegistration(registration) ||
          runtime.clocks.size + runtime.stagedClocks.size > 0) {
          this.protocolViolation(pluginId, "unauthorized or duplicate clock registration");
          return;
        }
        const providers = runtime.activated ? runtime.clocks : runtime.stagedClocks;
        providers.set(message.id, { pluginId, ...registration });
        if (runtime.activated) this.publishClocks();
        return;
      }
      case "unregister-clocks":
        runtime.clocks.delete(message.id);
        runtime.stagedClocks.delete(message.id);
        this.publishClocks();
        return;
      case "register-time-tracking": {
        const registration = { id: message.id, title: message.title };
        if ((runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("time-tracking") || !message.id.startsWith(`${pluginId}.`) ||
          !isPluginTimeTrackingRegistration(registration) ||
          [...this.runtimes.values()].some((candidate) =>
            candidate.timeTrackers.size + candidate.stagedTimeTrackers.size > 0)) {
          this.protocolViolation(pluginId, "unauthorized or duplicate time-tracking registration");
          return;
        }
        const providers = runtime.activated ? runtime.timeTrackers : runtime.stagedTimeTrackers;
        providers.set(message.id, { pluginId, ...registration });
        if (runtime.activated) this.publishTimeTrackers();
        return;
      }
      case "unregister-time-tracking":
        runtime.timeTrackers.delete(message.id);
        runtime.stagedTimeTrackers.delete(message.id);
        this.publishTimeTrackers();
        return;
      case "register-reminders": {
        const registration = {
          id: message.id,
          title: message.title,
          defaultSnoozeMinutes: message.defaultSnoozeMinutes,
        };
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("reminders") ||
          !runtime.permissions.has("notifications") ||
          !message.id.startsWith(`${pluginId}.`) ||
          !isPluginReminderRegistration(registration) ||
          runtime.reminders.size + runtime.stagedReminders.size > 0 ||
          this.reminderProviderIdRegistered(message.id)
        ) {
          this.protocolViolation(
            pluginId,
            "unauthorized or duplicate reminders registration",
          );
          return;
        }
        const contribution: PluginReminderContribution = {
          pluginId,
          ...registration,
        };
        const reminders = runtime.activated
          ? runtime.reminders
          : runtime.stagedReminders;
        reminders.set(message.id, contribution);
        if (runtime.activated) {
          this.publishReminders();
        }
        return;
      }
      case "unregister-reminders":
        runtime.reminders.delete(message.id);
        runtime.stagedReminders.delete(message.id);
        this.publishReminders();
        return;
      case "register-note-graph": {
        const registration = {
          id: message.id,
          title: message.title,
        };
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("note-graph") ||
          !message.id.startsWith(`${pluginId}.`) ||
          !isPluginNoteGraphRegistration(registration) ||
          runtime.noteGraphs.size + runtime.stagedNoteGraphs.size > 0 ||
          this.noteGraphProviderIdRegistered(message.id)
        ) {
          void this.failRuntime(
            pluginId,
            new Error(
              `Plugin ${pluginId} attempted an unauthorized note graph registration.`,
            ),
          );
          return;
        }
        const contribution: PluginNoteGraphContribution = {
          pluginId,
          ...registration,
        };
        const graphs = runtime.activated
          ? runtime.noteGraphs
          : runtime.stagedNoteGraphs;
        graphs.set(message.id, contribution);
        if (runtime.activated) {
          this.publishNoteGraphs();
        }
        return;
      }
      case "unregister-note-graph":
        runtime.noteGraphs.delete(message.id);
        runtime.stagedNoteGraphs.delete(message.id);
        this.publishNoteGraphs();
        return;
      case "register-sensitive-tool": {
        if ((runtime.phase !== "activating" && runtime.phase !== "active") ||
            !isPluginSensitiveToolRegistration(message) || !message.id.startsWith(`${pluginId}.`) ||
            !runtime.permissions.has(message.feature) ||
            runtime.sensitiveTools.size + runtime.stagedSensitiveTools.size !== 0) {
          void this.failRuntime(pluginId, new Error("Unauthorized or duplicate sensitive tool registration."));
          return;
        }
        const tools = runtime.activated ? runtime.sensitiveTools : runtime.stagedSensitiveTools;
        tools.set(message.id, { pluginId, id: message.id, title: message.title, feature: message.feature });
        if (runtime.activated) this.publishAuthoring();
        return;
      }
      case "unregister-sensitive-tool":
        runtime.sensitiveTools.delete(message.id);
        runtime.stagedSensitiveTools.delete(message.id);
        this.publishAuthoring();
        return;
      case "register-authoring": {
        if ((runtime.phase !== "activating" && runtime.phase !== "active") ||
            !isPluginAuthoringRegistration(message) || !message.id.startsWith(`${pluginId}.`) ||
            !runtime.permissions.has(message.feature) ||
            [...runtime.authoringProviders.values(), ...runtime.stagedAuthoringProviders.values()]
              .some((provider) => provider.feature === message.feature)) {
          void this.failRuntime(pluginId, new Error("Unauthorized or duplicate authoring registration."));
          return;
        }
        const contributions = runtime.activated ? runtime.authoringProviders : runtime.stagedAuthoringProviders;
        contributions.set(message.id, { pluginId, id: message.id, title: message.title, feature: message.feature });
        if (runtime.activated) this.publishAuthoring();
        return;
      }
      case "unregister-authoring":
        runtime.authoringProviders.delete(message.id);
        runtime.stagedAuthoringProviders.delete(message.id);
        this.publishAuthoring();
        return;
      case "register-task-list": {
        const registration = {
          id: message.id,
          title: message.title,
        };
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("task-list") ||
          !message.id.startsWith(`${pluginId}.`) ||
          !isPluginTaskListRegistration(registration) ||
          runtime.taskLists.size + runtime.stagedTaskLists.size > 0 ||
          this.taskListProviderIdRegistered(message.id)
        ) {
          void this.failRuntime(
            pluginId,
            new Error(
              `Plugin ${pluginId} attempted an unauthorized task list registration.`,
            ),
          );
          return;
        }
        const contribution: PluginTaskListContribution = {
          pluginId,
          ...registration,
        };
        const taskLists = runtime.activated
          ? runtime.taskLists
          : runtime.stagedTaskLists;
        taskLists.set(message.id, contribution);
        if (runtime.activated) {
          this.publishTaskLists();
        }
        return;
      }
      case "unregister-task-list":
        runtime.taskLists.delete(message.id);
        runtime.stagedTaskLists.delete(message.id);
        this.publishTaskLists();
        return;
      case "register-diagram-renderer": {
        const registration = {
          id: message.id,
          title: message.title,
          languages: message.languages,
        };
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("diagram-renderer") ||
          !runtime.manifest.diagramRenderer ||
          !message.id.startsWith(`${pluginId}.`) ||
          !isPluginDiagramRendererRegistration(registration) ||
          runtime.diagramRenderers.size +
            runtime.stagedDiagramRenderers.size >
            0 ||
          message.languages.some((language) =>
            this.diagramLanguageRegistered(language),
          )
        ) {
          void this.failRuntime(
            pluginId,
            new Error(
              `Plugin ${pluginId} attempted an unauthorized diagram renderer registration.`,
            ),
          );
          return;
        }
        const contribution: PluginDiagramRendererContribution = {
          pluginId,
          ...registration,
        };
        const renderers = runtime.activated
          ? runtime.diagramRenderers
          : runtime.stagedDiagramRenderers;
        renderers.set(message.id, contribution);
        if (runtime.activated) {
          this.publishDiagramRenderers();
        }
        return;
      }
      case "unregister-diagram-renderer":
        runtime.diagramRenderers.delete(message.id);
        runtime.stagedDiagramRenderers.delete(message.id);
        this.diagramHost.disposePlugin(pluginId);
        this.publishDiagramRenderers();
        return;
      case "register-source-control": {
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("source-control") ||
          !message.id.startsWith(`${pluginId}.`)
        ) {
          void this.failRuntime(
            pluginId,
            new Error(
              `Plugin ${pluginId} attempted an unauthorized source control registration.`,
            ),
          );
          return;
        }
        if (
          this.sourceControlProviderIdRegistered(message.id)
        ) {
          void this.failRuntime(
            pluginId,
            new Error(
              `Plugin ${pluginId} attempted a duplicate source control registration.`,
            ),
          );
          return;
        }
        const provider: PluginSourceControlContribution = {
          pluginId,
          id: message.id,
          title: message.title,
          model: message.model,
        };
        if (runtime.activated) {
          runtime.sourceControlProviders.set(message.id, provider);
          this.publishSourceControlProviders();
        } else {
          runtime.stagedSourceControlProviders.set(message.id, provider);
        }
        return;
      }
      case "update-source-control": {
        const current =
          runtime.sourceControlProviders.get(message.id) ??
          runtime.stagedSourceControlProviders.get(message.id);
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("source-control") ||
          !current
        ) {
          void this.failRuntime(
            pluginId,
            new Error(
              `Plugin ${pluginId} attempted to update an unregistered source control provider.`,
            ),
          );
          return;
        }
        const updated = { ...current, model: message.model };
        if (runtime.activated) {
          runtime.sourceControlProviders.set(message.id, updated);
          this.publishSourceControlProviders();
        } else {
          runtime.stagedSourceControlProviders.set(message.id, updated);
        }
        return;
      }
      case "unregister-source-control":
        runtime.sourceControlProviders.delete(message.id);
        runtime.stagedSourceControlProviders.delete(message.id);
        this.publishSourceControlProviders();
        return;
      case "register-automatic-local-commit":
      case "update-automatic-local-commit": {
        const registering = message.type === "register-automatic-local-commit";
        const staged = runtime.activated
          ? runtime.automaticCommits
          : runtime.stagedAutomaticCommits;
        const known =
          runtime.automaticCommits.has(message.schedule.id) ||
          runtime.stagedAutomaticCommits.has(message.schedule.id);
        if (
          (runtime.phase !== "activating" && runtime.phase !== "active") ||
          !runtime.permissions.has("automatic-local-commit") ||
          (message.schedule.pushAfterCommit &&
            !runtime.permissions.has("automatic-git-push")) ||
          !message.schedule.id.startsWith(`${pluginId}.`) ||
          (registering && known) ||
          (!registering && !known)
        ) {
          void this.failRuntime(
            pluginId,
            new Error(
              `Plugin ${pluginId} attempted an unauthorized automatic local commit registration.`,
            ),
          );
          return;
        }
        // The whole schedule is replaced in one step, so a timer is never
        // rebuilt from a half-updated contribution.
        staged.set(message.schedule.id, {
          pluginId,
          ...message.schedule,
        });
        if (runtime.activated) {
          this.publishAutomaticLocalCommits();
        }
        return;
      }
      case "unregister-automatic-local-commit":
        runtime.automaticCommits.delete(message.id);
        runtime.stagedAutomaticCommits.delete(message.id);
        this.publishAutomaticLocalCommits();
        return;
      case "host-request":
        if (
          privilegedHostOperation(message.operation) &&
          (runtime.phase !== "active" ||
            !message.actionId ||
            !runtime.activeActions.has(message.actionId))
        ) {
          runtime.port.postMessage({
            type: "host-response",
            requestId: message.requestId,
            error: "Plugin action capability lease is invalid or expired.",
          });
          return;
        }
        if (runtime.phase === "stopping") {
          runtime.port.postMessage({
            type: "host-response",
            requestId: message.requestId,
            error: "Plugin runtime is stopping.",
          });
          return;
        }
        {
          const request = this.handleHostRequest(
            pluginId,
            runtime,
            message,
            message.actionId
              ? runtime.activeActions.get(message.actionId)
              : undefined,
          );
          runtime.hostRequests.add(request);
          void request.finally(() => {
            runtime.hostRequests.delete(request);
            runtime.lastHostRequestAt = performance.now();
          });
        }
        return;
      case "authoring-result":
      case "command-result":
      case "source-control-action-result":
      case "structured-view-result":
      case "kanban-board-result":
      case "kanban-edit-result":
      case "note-graph-index-result":
      case "task-list-index-result":
      case "calendar-result":
      case "text-sorter-result":
      case "note-graph-query-result":
      case "task-list-query-result":
      case "task-list-toggle-result":
      case "reminder-targets-result":
      case "reminder-query-result":
      case "reminder-mutation-result":
      case "time-tracking-result":
      case "clock-result": {
        if (
          !this.settle(
            runtime,
            message.requestId,
            message.type,
            message.error,
            message.type === "authoring-result"
              ? message.result
              : message.type === "structured-view-result"
              ? message.model
              : message.type === "kanban-board-result"
                ? message.model
                : message.type === "kanban-edit-result"
                  ? message.result
                  : message.type === "task-list-toggle-result" ||
                      message.type === "text-sorter-result"
                    ? message.result
                    : message.type === "reminder-targets-result" ||
                        message.type === "reminder-query-result" ||
                        message.type === "reminder-mutation-result" ||
                        message.type === "time-tracking-result" ||
                        message.type === "clock-result"
                      ? message.model
                  : message.type === "note-graph-query-result" ||
                        message.type === "task-list-query-result" ||
                        message.type === "calendar-result"
                    ? message.model
              : undefined,
          )
        ) {
          this.protocolViolation(
            pluginId,
            `unexpected ${message.type} for pending request`,
          );
          return;
        }
        runtime.activeActions.delete(message.requestId);
        return;
      }
      case "deactivated":
        if (!this.settle(runtime, message.requestId, message.type, message.error)) {
          this.protocolViolation(
            pluginId,
            `unexpected ${message.type} for pending request`,
          );
        }
        return;
      case "request-rejected": {
        const pending = runtime.pending.get(message.requestId);
        if (pending) {
          this.settle(runtime, message.requestId, pending.expectedType, message.error);
        }
        window.clearTimeout(runtime.cancelledCodeRequests.get(message.requestId));
        runtime.cancelledCodeRequests.delete(message.requestId);
        runtime.activeActions.delete(message.requestId);
        return;
      }
      case "runtime-error":
        void this.failRuntime(pluginId, new Error(message.error), "crash");
        return;
      case "log":
        console[message.level](
          `[plugin:${pluginId}] ${message.message}`,
          message.details,
        );
        return;
      case "ready":
        if (runtime.phase !== "starting") {
          this.protocolViolation(pluginId, `unexpected ${message.type}`);
        }
        return;
      case "activated":
        if (runtime.phase !== "activating") {
          this.protocolViolation(pluginId, `unexpected ${message.type}`);
        }
        return;
      case "activation-error":
        if (runtime.phase !== "starting" && runtime.phase !== "activating") {
          this.protocolViolation(pluginId, `unexpected ${message.type}`);
        }
        return;
    }
  }

  private async handleHostRequest(
    pluginId: string,
    runtime: Runtime,
    message: Extract<PluginRuntimeMessage, { type: "host-request" }>,
    actionScope?: PluginActionLeaseScope,
  ): Promise<void> {
    try {
      const hostScope = takeHostOperationScope(
        actionScope,
        message.operation,
        message.value,
      );
      const value = await runHostOperation(
        pluginId,
        message.operation,
        message.key,
        message.value,
        hostScope,
        message.operationId,
        this.onVaultCloned,
      );
      runtime.port.postMessage({
        type: "host-response",
        requestId: message.requestId,
        value,
      });
    } catch (error) {
      runtime.port.postMessage({
        type: "host-response",
        requestId: message.requestId,
        error: errorMessage(error),
      });
    }

  }

  private waitForMessage(
    runtime: Runtime,
    expectedType: "ready" | "activated",
    timeoutMs: number,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const handshake: PendingHandshake = {
        reject,
        timeout: 0,
      };
      const timeout = window.setTimeout(() => {
        runtime.port.removeEventListener("message", listener);
        runtime.handshakes.delete(handshake);
        reject(new Error(`Plugin ${expectedType} timed out.`));
      }, timeoutMs);
      handshake.timeout = timeout;
      const listener = (event: MessageEvent<unknown>) => {
        if (!isPluginRuntimeMessage(event.data)) {
          return;
        }
        if (event.data.type === expectedType) {
          window.clearTimeout(timeout);
          runtime.port.removeEventListener("message", listener);
          runtime.handshakes.delete(handshake);
          resolve();
        } else if (event.data.type === "activation-error") {
          window.clearTimeout(timeout);
          runtime.port.removeEventListener("message", listener);
          runtime.handshakes.delete(handshake);
          reject(new Error(event.data.error));
        }
      };
      runtime.handshakes.add(handshake);
      runtime.port.addEventListener("message", listener);
    });
  }

  private waitForRequest(
    runtime: Runtime,
    requestId: string,
    timeoutMs: number,
    expectedType: PendingRequest["expectedType"],
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const startedAt = performance.now();
      let timerDueAt = startedAt + timeoutMs;
      const expire = () => {
        const now = performance.now();
        const wasPaused = now - timerDueAt > PAUSED_TIMER_DELAY_MS;
        const remaining = expectedType === "deactivated"
          ? 0
          : Math.max(
              remainingWait(runtime, startedAt, timeoutMs),
              wasPaused ? RESUME_GRACE_MS : 0,
            );
        if (remaining > 0) {
          timerDueAt = now + remaining;
          pending.timeout = window.setTimeout(expire, remaining);
          return;
        }
        runtime.pending.delete(requestId);
        reject(new PluginTimeoutError(runtime.manifest.name));
      };
      const pending: PendingRequest = {
        resolve,
        reject,
        timeout: window.setTimeout(expire, timeoutMs),
        expectedType,
      };
      runtime.pending.set(requestId, pending);
    });
  }

  private settle(
    runtime: Runtime,
    requestId: string,
    responseType: PendingRequest["expectedType"],
    error?: string,
    value?: unknown,
  ): boolean {
    const pending = runtime.pending.get(requestId);
    if (!pending) {
      return true;
    }
    if (pending.expectedType !== responseType) {
      return false;
    }
    window.clearTimeout(pending.timeout);
    runtime.pending.delete(requestId);
    if (error) {
      pending.reject(new Error(error));
    } else {
      pending.resolve(value);
    }
    return true;
  }

  private sourceControlProviderIdRegistered(id: string): boolean {
    for (const runtime of this.runtimes.values()) {
      if (
        runtime.sourceControlProviders.has(id) ||
        runtime.stagedSourceControlProviders.has(id)
      ) {
        return true;
      }
    }
    return false;
  }

  private structuredViewerExtensionRegistered(extension: string): boolean {
    for (const runtime of this.runtimes.values()) {
      for (const viewer of [
        ...runtime.structuredViewers.values(),
        ...runtime.stagedStructuredViewers.values(),
      ]) {
        if (viewer.extensions.includes(extension)) {
          return true;
        }
      }
    }
    return false;
  }

  private noteGraphProviderIdRegistered(id: string): boolean {
    for (const runtime of this.runtimes.values()) {
      if (runtime.noteGraphs.has(id) || runtime.stagedNoteGraphs.has(id)) {
        return true;
      }
    }
    return false;
  }

  private taskListProviderIdRegistered(id: string): boolean {
    for (const runtime of this.runtimes.values()) {
      if (runtime.taskLists.has(id) || runtime.stagedTaskLists.has(id)) {
        return true;
      }
    }
    return false;
  }

  private reminderProviderIdRegistered(id: string): boolean {
    for (const runtime of this.runtimes.values()) {
      if (runtime.reminders.has(id) || runtime.stagedReminders.has(id)) {
        return true;
      }
    }
    return false;
  }

  private kanbanRegistrationConflicts(
    registration: Pick<
      PluginKanbanBoardContribution,
      "fileSuffixes" | "sourceFormats"
    >,
  ): boolean {
    for (const runtime of this.runtimes.values()) {
      for (const board of [
        ...runtime.kanbanBoards.values(),
        ...runtime.stagedKanbanBoards.values(),
      ]) {
        if (
          board.fileSuffixes.some((suffix) =>
            registration.fileSuffixes.includes(suffix),
          ) ||
          board.sourceFormats?.some((format) =>
            registration.sourceFormats?.includes(format),
          )
        ) {
          return true;
        }
      }
    }
    return false;
  }

  private diagramLanguageRegistered(language: string): boolean {
    for (const runtime of this.runtimes.values()) {
      for (const renderer of [
        ...runtime.diagramRenderers.values(),
        ...runtime.stagedDiagramRenderers.values(),
      ]) {
        if (renderer.languages.includes(language)) {
          return true;
        }
      }
    }
    return false;
  }

  private terminate(pluginId: string): void {
    const runtime = this.runtimes.get(pluginId);
    if (!runtime) {
      return;
    }
    runtime.port.close();
    runtime.worker.terminate();
    this.diagramHost.disposePlugin(pluginId);
    this.rejectPending(runtime, new Error(`Plugin ${pluginId} stopped.`));
    for (const handshake of runtime.handshakes) {
      window.clearTimeout(handshake.timeout);
      handshake.reject(new Error(`Plugin ${pluginId} stopped.`));
    }
    runtime.handshakes.clear();
    this.runtimes.delete(pluginId);
    this.publishToolProviders();
    this.publishCodeProviders();
    this.publishCommands();
    this.publishSidebarViews();
    this.publishStatusItems();
    this.publishDecorations();
    this.publishSourceControlProviders();
    this.publishAutomaticLocalCommits();
    this.publishEmojiPickers();
    this.publishStructuredViewers();
    this.publishKanbanBoards();
    this.publishNoteGraphs();
    this.publishAuthoring();
    this.publishTaskLists();
    this.publishCalendars();
    this.publishTextSorters();
    this.publishReminders();
    this.publishTimeTrackers();
    this.publishClocks();
    this.publishDiagramRenderers();
  }

  private protocolViolation(pluginId: string, detail: string): void {
    const error = new Error(
      `Plugin ${pluginId} violated the runtime protocol: ${detail}.`,
    );
    void this.failRuntime(pluginId, error);
  }

  private async failRuntime(
    pluginId: string,
    error: Error,
    kind?: "crash",
  ): Promise<void> {
    const activated = this.runtimes.get(pluginId)?.activated ?? false;
    this.nextGeneration(pluginId);
    await this.teardownRuntime(pluginId);
    if (kind) {
      this.onError(pluginId, error, activated ? "crash" : "startup");
    } else {
      this.onError(pluginId, error);
    }
  }

  private async teardownRuntime(pluginId: string): Promise<void> {
    const runtime = this.runtimes.get(pluginId);
    if (!runtime) {
      return;
    }
    runtime.phase = "stopping";
    this.publishToolProviders();
    if (runtime.permissions.has("tooling") || runtime.permissions.has("terminal") || runtime.permissions.has("process")) {
      try { await api.stopToolSessions(pluginId); }
      catch (error) { this.onError(pluginId, error); }
    }
    this.publishAuthoring();
    if (runtime.permissions.has("speech") || runtime.permissions.has("credential-store") || runtime.permissions.has("sync") ||
        runtime.permissions.has("assistant")) {
      try { await api.stopSensitiveTools(pluginId); }
      catch (error) { this.onError(pluginId, error); }
    }
    this.publishCodeProviders();
    if (runtime.permissions.has("code-intelligence")) {
      try { await api.stopCodeSessions(pluginId); }
      catch (error) { this.onError(pluginId, error); }
    }
    this.publishEmojiPickers();
    this.publishStructuredViewers();
    this.publishKanbanBoards();
    this.publishNoteGraphs();
    this.publishTaskLists();
    this.publishCalendars();
    this.publishTextSorters();
    this.publishReminders();
    this.publishTimeTrackers();
    this.publishClocks();
    this.publishDiagramRenderers();
    await Promise.allSettled([...runtime.hostRequests]);
    this.terminate(pluginId);
  }

  private rejectPending(runtime: Runtime, error: Error): void {
    for (const pending of runtime.pending.values()) {
      window.clearTimeout(pending.timeout);
      pending.reject(error);
    }
    runtime.pending.clear();
    for (const timeout of runtime.cancelledCodeRequests.values()) window.clearTimeout(timeout);
    runtime.cancelledCodeRequests.clear();
  }

  private publishCommands(): void {
    this.onCommandsChanged(
      [...this.runtimes.values()].flatMap((runtime) => [
        ...runtime.commands.values(),
      ]),
    );
  }

  private publishCodeProviders(): void {
    this.onCodeProvidersChanged([...this.runtimes.values()].flatMap((runtime) =>
      runtime.phase === "active" ? [...runtime.codeProviders.values()] : []));
  }

  private publishToolProviders(): void {
    this.onToolProvidersChanged([...this.runtimes.values()].flatMap((runtime) =>
      runtime.phase === "active" ? [...runtime.toolProviders.values()] : []));
  }

  private publishAuthoring(): void {
    // The sync tool is app-wide; the other sensitive tools belong to the
    // workspace their runtime started in.
    this.onSensitiveToolsChanged([...this.runtimes.values()].flatMap((runtime) =>
      runtime.phase !== "active" ? [] : [...runtime.sensitiveTools.values()].filter((tool) =>
        tool.feature === "sync" || runtime.workspaceIdentity === this.workspaceIdentity)));
    this.onAuthoringChanged([...this.runtimes.values()].flatMap((runtime) =>
      runtime.phase === "active" && runtime.workspaceIdentity === this.workspaceIdentity
        ? [...runtime.authoringProviders.values()] : []));
  }

  private stopNativeCodeTools(includeTerminals = true): void {
    for (const [pluginId, runtime] of this.runtimes) {
      if (runtime.permissions.has("tooling") || (includeTerminals && runtime.permissions.has("terminal")) || runtime.permissions.has("process")) {
        void api.stopToolSessions(pluginId).catch((error) => this.onError(pluginId, error));
      }
      if (runtime.permissions.has("code-intelligence")) {
        void api.stopCodeSessions(pluginId).catch((error) => this.onError(pluginId, error));
      }
    }
  }

  private publishSidebarViews(): void {
    this.onSidebarViewsChanged(
      [...this.runtimes.values()].flatMap((runtime) => [
        ...runtime.sidebarViews.values(),
      ]),
    );
  }

  private publishStatusItems(): void {
    this.onStatusItemsChanged(
      [...this.runtimes.values()].flatMap((runtime) => [
        ...runtime.statusItems.values(),
      ]),
    );
  }

  private publishDecorations(): void {
    this.onDecorationsChanged(
      [...this.runtimes.values()].flatMap((runtime) => [
        ...runtime.decorations.values(),
      ]),
    );
  }

  private publishEmojiPickers(): void {
    this.onEmojiPickersChanged(
      [...this.runtimes.values()].flatMap((runtime) =>
        runtime.phase === "active" ? [...runtime.emojiPickers.values()] : [],
      ),
    );
  }

  private publishStructuredViewers(): void {
    this.onStructuredViewersChanged(
      [...this.runtimes.values()].flatMap((runtime) =>
        runtime.phase === "active"
          ? [...runtime.structuredViewers.values()]
          : [],
      ),
    );
  }

  private publishKanbanBoards(): void {
    this.onKanbanBoardsChanged(
      [...this.runtimes.values()].flatMap((runtime) =>
        runtime.phase === "active" ? [...runtime.kanbanBoards.values()] : [],
      ),
    );
  }

  private publishNoteGraphs(): void {
    this.onNoteGraphsChanged(
      [...this.runtimes.values()].flatMap((runtime) =>
        runtime.phase === "active" ? [...runtime.noteGraphs.values()] : [],
      ),
    );
  }

  private publishTaskLists(): void {
    this.onTaskListsChanged(
      [...this.runtimes.values()].flatMap((runtime) =>
        runtime.phase === "active" &&
        runtime.workspaceIdentity === this.workspaceIdentity
          ? [...runtime.taskLists.values()]
          : [],
      ),
    );
  }

  private publishTextSorters(): void {
    this.onTextSortersChanged(
      [...this.runtimes.values()].flatMap((runtime) =>
        runtime.phase === "active" && runtime.workspaceIdentity === this.workspaceIdentity
          ? [...runtime.textSorters.values()] : [],
      ),
    );
  }

  private publishCalendars(): void {
    this.onCalendarsChanged(
      [...this.runtimes.values()].flatMap((runtime) =>
        runtime.phase === "active" && runtime.workspaceIdentity === this.workspaceIdentity
          ? [...runtime.calendars.values()] : [],
      ),
    );
  }

  private publishClocks(): void {
    this.onClocksChanged([...this.runtimes.values()].flatMap((runtime) =>
      runtime.phase === "active" ? [...runtime.clocks.values()] : []));
  }

  private publishTimeTrackers(): void {
    this.onTimeTrackersChanged(
      [...this.runtimes.values()].flatMap((runtime) =>
        runtime.phase === "active" && runtime.workspaceIdentity === this.workspaceIdentity
          ? [...runtime.timeTrackers.values()] : [],
      ),
    );
  }

  private publishReminders(): void {
    this.onRemindersChanged(
      [...this.runtimes.values()].flatMap((runtime) =>
        runtime.phase === "active" ? [...runtime.reminders.values()] : [],
      ),
    );
  }

  private publishDiagramRenderers(): void {
    const renderers = [...this.runtimes.values()].flatMap((runtime) =>
      runtime.phase === "active"
        ? [...runtime.diagramRenderers.values()]
        : [],
    );
    this.diagramHost.retainPlugins(
      new Set(renderers.map((renderer) => renderer.pluginId)),
    );
    this.onDiagramRenderersChanged(renderers);
  }

  private publishSourceControlProviders(): void {
    this.onSourceControlProvidersChanged(
      [...this.runtimes.values()].flatMap((runtime) => [
        ...runtime.sourceControlProviders.values(),
      ]),
    );
  }

  /**
   * Publishes every schedule the host may hold a timer for. A stopped, failed,
   * or disabled runtime is already gone from the map, so its schedules
   * disappear in the same publication and the host clears their timers.
   */
  private publishAutomaticLocalCommits(): void {
    this.onAutomaticLocalCommitsChanged(
      [...this.runtimes.values()].flatMap((runtime) => [
        ...runtime.automaticCommits.values(),
      ]),
    );
  }

  private requireRuntime(pluginId: string): Runtime {
    const runtime = this.runtimes.get(pluginId);
    if (!runtime) {
      throw new Error(`Plugin ${pluginId} is not running.`);
    }
    return runtime;
  }

  private nextGeneration(pluginId: string): number {
    const generation = (this.generations.get(pluginId) ?? 0) + 1;
    this.generations.set(pluginId, generation);
    return generation;
  }

  private assertCurrent(pluginId: string, generation: number): void {
    if (this.generations.get(pluginId) !== generation) {
      throw new Error(`Plugin ${pluginId} start was cancelled.`);
    }
  }
}

function runtimeIsStopping(runtime: Runtime): boolean {
  return runtime.phase === "deactivating" || runtime.phase === "stopping";
}

function isCommitGitRequest(value: unknown): boolean {
  return (
    typeof value === "object" &&
    value !== null &&
    "request" in value &&
    typeof value.request === "object" &&
    value.request !== null &&
    "operation" in value.request &&
    value.request.operation === "commit"
  );
}

export function takeHostOperationScope(
  actionScope: PluginActionLeaseScope | undefined,
  operation: string,
  value: unknown,
): PluginActionLeaseScope | undefined {
  const hostScope = actionScope ? { ...actionScope } : undefined;
  if (operation === "git.clone-vault" && actionScope) {
    delete actionScope.gitCloneDestinationToken;
  }
  if (operation === "git.run" && isCommitGitRequest(value) && actionScope) {
    // The sign choice and passphrase belong to one commit request. The copy
    // returned here receives them; the reusable live lease does not.
    delete actionScope.gitSigningPassphrase;
    delete actionScope.gitCommitSign;
  }
  return hostScope;
}

function dataModuleUrl(source: string): string {
  const bytes = new TextEncoder().encode(source);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return `data:text/javascript;base64,${btoa(binary)}`;
}

function cloneProjectContext(
  context: PluginProjectContext | null,
): PluginProjectContext | null {
  return context
    ? { projectId: context.projectId, rootPath: context.rootPath }
    : null;
}

function cloneProjectRepositories(
  repositories: PluginProjectRepositoryContext[],
): PluginProjectRepositoryContext[] {
  return repositories.map((repository) => ({ ...repository }));
}

function sameProjectRepositories(
  left: PluginProjectRepositoryContext[],
  right: PluginProjectRepositoryContext[],
): boolean {
  return (
    left.length === right.length &&
    left.every((repository, index) => {
      const candidate = right[index];
      return (
        candidate?.repositoryId === repository.repositoryId &&
        candidate.projectId === repository.projectId &&
        candidate.label === repository.label
      );
    })
  );
}

function sameProjectContext(
  left: PluginProjectContext | null,
  right: PluginProjectContext | null,
): boolean {
  return (
    left === right ||
    (left !== null &&
      right !== null &&
      left.projectId === right.projectId &&
      left.rootPath === right.rootPath)
  );
}

function projectIdentity(context: PluginProjectContext | null): string | null {
  return context?.projectId ?? null;
}

function validateProjectContext(context: PluginProjectContext | null): void {
  if (context === null) {
    return;
  }
  if (
    typeof context.projectId !== "string" ||
    context.projectId.length === 0 ||
    typeof context.rootPath !== "string" ||
    context.rootPath.includes("\0") ||
    context.rootPath.startsWith("/") ||
    context.rootPath.startsWith("\\") ||
    /^[A-Za-z]:[\\/]/.test(context.rootPath) ||
    context.rootPath.split(/[\\/]/).some((segment) => segment === "..")
  ) {
    throw new Error("Plugin project context must use a vault-relative root path.");
  }
}

function validateProjectRepositories(
  repositories: PluginProjectRepositoryContext[],
): void {
  const ids = new Set<string>();
  for (const repository of repositories) {
    if (
      !repository.repositoryId ||
      !repository.label ||
      (repository.projectId !== null && !repository.projectId) ||
      ids.has(repository.repositoryId)
    ) {
      throw new Error(
        "Plugin repository contexts must use unique host-issued identities.",
      );
    }
    ids.add(repository.repositoryId);
  }
}
