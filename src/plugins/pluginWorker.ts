/// <reference lib="webworker" />

import type {
  PluginToolingProvider,
  PluginSensitiveToolRegistration,
  PluginAuthoringProvider,
  PluginCalendarProvider,
  DenotePlugin,
  PluginActivationContext,
  PluginCapabilities,
  PluginCapability,
  PluginCommand,
  PluginDisposable,
  PluginDiagramRenderer,
  PluginGitResult,
  PluginKanbanBoardModel,
  PluginKanbanBoardProvider,
  PluginKanbanEditResult,
  PluginLogger,
  PluginNetworkResponse,
  PluginNoteGraphModel,
  PluginNoteGraphProvider,
  PluginNoteEvent,
  PluginProcessResult,
  PluginProjectContext,
  PluginProjectContextChangeEvent,
  PluginProjectRepositoryContext,
  PluginReminderModel,
  PluginReminderProvider,
  PluginReminderTargetsModel,
  PluginSourceControlProvider,
  PluginSourceControlViewModel,
  PluginStructuredViewer,
  PluginStructuredViewModel,
  PluginTaskListModel,
  PluginTaskListProvider,
  PluginTaskListToggleResult,
  PluginTextSorterProvider,
  PluginTextDocument,
  PluginUserActionContext,
  PluginCodeProvider,
  PluginCodeProtocolEvent,
  PluginCodeTransport,
  PluginTimeTrackingProvider,
  PluginClockProvider,
} from "@denote/plugin-sdk";
import type {
  PluginHostMessage,
  PluginRuntimeMessage,
  PluginWorkerConnectMessage,
} from "./runtimeMessages";
import {
  isPluginHostMessage,
  isPluginSourceControlViewModel,
} from "./runtimeMessages";
import { normalizeAutomaticLocalCommitSchedule } from "./automaticCommits";
import { createGitCapability } from "./gitCapability";
import {
  isToolRegistration,
  isToolParseResultFor,
  AUTHORING_FEATURES,
  SENSITIVE_TOOL_FEATURES,
  isPluginSensitiveToolRegistration,
  isPluginAuthoringRegistration,
  isPluginAuthoringRequest,
  isPluginAuthoringResultFor,
  isPluginCalendarModel,
  isPluginCalendarRequest,
  isPluginCalendarRegistration,
  emojiPickerMatchesManifest,
  isPluginEmojiPicker,
  isPluginDiagramRendererRegistration,
  isPluginKanbanBoardModel,
  isPluginKanbanEditResult,
  isPluginKanbanRegistration,
  isPluginNoteGraphIndexRequest,
  isPluginNoteGraphModel,
  isPluginNoteGraphQuery,
  isPluginNoteGraphRegistration,
  isPluginReminderModel,
  isPluginReminderMutationRequest,
  isPluginReminderQuery,
  isPluginReminderRegistration,
  isPluginReminderTargetsModel,
  isPluginReminderTargetsRequest,
  isPluginStructuredViewerRegistration,
  isPluginStructuredViewModel,
  isPluginTaskListIndexRequest,
  isPluginTaskListModel,
  isPluginTaskListQuery,
  isPluginTaskListRegistration,
  isPluginTaskListToggleRequest,
  isPluginTaskListToggleResult,
  isPluginTextSorterRegistration,
  isPluginTextSorterRequest,
  isPluginTextSorterResult,
  isPluginCodeRegistration,
  isPluginCodeResult,
  isPluginTimeTrackingModel,
  isPluginTimeTrackingRequest,
  isPluginTimeTrackingRegistration,
  isPluginClockModel,
  isPluginClockRequest,
  isPluginClockRegistration,
} from "@denote/plugin-sdk";

interface PendingRequest {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
}

/**
 * The one standardized source-control action that must reach a provider while
 * the operation it names is still running. Queueing it behind that operation
 * would make it arrive only once there is nothing left to cancel.
 */
const CANCEL_SOURCE_CONTROL_ACTION = "cancel-operation";

const commandHandlers = new Map<string, PluginCommand["run"]>();
const authoringProviders = new Map<string, PluginAuthoringProvider>();
const sensitiveTools = new Map<string, PluginSensitiveToolRegistration>();
const codeHandlers = new Map<string, PluginCodeProvider["run"]>();
const toolHandlers = new Map<string, PluginToolingProvider["parse"]>();
const registeredTools = new Set<string>();
const codeAbortControllers = new Map<string, AbortController>();
const sourceControlHandlers = new Map<
  string,
  PluginSourceControlProvider["runAction"]
>();
const structuredViewerHandlers = new Map<
  string,
  PluginStructuredViewer["parse"]
>();
const kanbanParseHandlers = new Map<
  string,
  PluginKanbanBoardProvider["parse"]
>();
const kanbanEditHandlers = new Map<
  string,
  PluginKanbanBoardProvider["edit"]
>();
const noteGraphIndexHandlers = new Map<
  string,
  PluginNoteGraphProvider["index"]
>();
const noteGraphQueryHandlers = new Map<
  string,
  PluginNoteGraphProvider["query"]
>();
const taskListIndexHandlers = new Map<
  string,
  PluginTaskListProvider["index"]
>();
const taskListQueryHandlers = new Map<
  string,
  PluginTaskListProvider["query"]
>();
const taskListToggleHandlers = new Map<
  string,
  PluginTaskListProvider["toggle"]
>();
const textSorterHandlers = new Map<string, PluginTextSorterProvider["sort"]>();
const calendarHandlers = new Map<string, PluginCalendarProvider["query"]>();
const timeTrackingHandlers = new Map<string, PluginTimeTrackingProvider["request"]>();
const clockHandlers = new Map<string, PluginClockProvider["request"]>();
const reminderTargetHandlers = new Map<
  string,
  PluginReminderProvider["targets"]
>();
const reminderQueryHandlers = new Map<
  string,
  PluginReminderProvider["query"]
>();
const reminderMutationHandlers = new Map<
  string,
  PluginReminderProvider["mutate"]
>();
const noteListeners = new Set<
  (event: PluginNoteEvent) => void | Promise<void>
>();
const automaticCommitSchedules = new Set<string>();
const emojiPickers = new Set<string>();
const structuredViewers = new Set<string>();
const kanbanBoards = new Set<string>();
const noteGraphs = new Set<string>();
const taskLists = new Set<string>();
const reminders = new Set<string>();
const diagramRenderers = new Set<string>();
const projectContextListeners = new Set<
  (event: PluginProjectContextChangeEvent) => void | Promise<void>
>();
const subscriptions: PluginDisposable[] = [];
const pending = new Map<string, PendingRequest>();
let pluginId = "";
let expectedVersion = "";
let permissions = new Set<PluginCapability>();
let plugin: DenotePlugin | null = null;
let port: MessagePort | null = null;
let cleaned = false;
let projectContext: PluginProjectContext | null = null;
let projectRepositories: PluginProjectRepositoryContext[] = [];
let projectContextObserved = false;
let hostMessageQueue = Promise.resolve();
let projectContextQueue = Promise.resolve();

function send(message: PluginRuntimeMessage): void {
  if (!port) {
    throw new Error("Plugin worker is not connected.");
  }
  port.postMessage(message);
}

function hostRequest<T>(
  operation: string,
  key?: string,
  value?: unknown,
  actionId?: string,
  operationId?: string,
): Promise<T> {
  const requestId = crypto.randomUUID();
  send({
    type: "host-request",
    requestId,
    operation,
    key,
    value,
    actionId,
    operationId,
  });
  return new Promise<T>((resolve, reject) => {
    pending.set(requestId, {
      resolve: (result) => resolve(result as T),
      reject,
    });
  });
}

function userActionContext(actionId: string): PluginUserActionContext {
  const capabilities: PluginUserActionContext["capabilities"] = {};
  if (permissions.has("workspace-read")) {
    capabilities.workspaceRead = {
      readText: (path) =>
        hostRequest<PluginTextDocument>(
          "workspace.read",
          undefined,
          { path },
          actionId,
        ),
    };
  }
  if (permissions.has("workspace-write")) {
    capabilities.workspaceWrite = {
      readText: (path) =>
        hostRequest<PluginTextDocument>(
          "workspace.read-write",
          undefined,
          { path },
          actionId,
        ),
      writeText: (path, content, version) =>
        hostRequest<void>(
          "workspace.write",
          undefined,
          { path, content, version },
          actionId,
        ),
    };
  }
  if (permissions.has("network")) {
    capabilities.network = {
      request: (request) =>
        hostRequest<PluginNetworkResponse>(
          "network.request",
          undefined,
          request,
          actionId,
        ),
    };
  }
  if (permissions.has("clipboard-read")) {
    capabilities.clipboardRead = {
      readText: () =>
        hostRequest<string>(
          "clipboard.read",
          undefined,
          undefined,
          actionId,
        ),
    };
  }
  if (permissions.has("clipboard-write")) {
    capabilities.clipboardWrite = {
      writeText: (text) =>
        hostRequest<void>("clipboard.write", undefined, text, actionId),
    };
  }
  if (permissions.has("notifications")) {
    capabilities.notifications = {
      show: (title, body) =>
        hostRequest<void>(
          "notifications.show",
          undefined,
          { title, body },
          actionId,
        ),
    };
  }
  if (permissions.has("process")) {
    capabilities.process = {
      run: (request) =>
        hostRequest<PluginProcessResult>(
          "process.run",
          undefined,
          request,
          actionId,
        ),
    };
  }
  if (permissions.has("git")) {
    capabilities.git = createGitCapability(
      (request, operationId) =>
        hostRequest<PluginGitResult>(
          "git.run",
          undefined,
          request,
          actionId,
          operationId,
        ),
      (operation, value, operationId) =>
        hostRequest(operation, undefined, value, actionId, operationId),
    );
  }
  return { capabilities };
}

function runtimeContext(): PluginActivationContext {
  const logger: PluginLogger = {
    debug: (message, details) =>
      send({ type: "log", level: "debug", message, details }),
    info: (message, details) =>
      send({ type: "log", level: "info", message, details }),
    warn: (message, details) =>
      send({ type: "log", level: "warn", message, details }),
    error: (message, details) =>
      send({ type: "log", level: "error", message, details }),
  };
  const capabilities: PluginCapabilities = {};
  if (permissions.has("commands")) {
    capabilities.commands = {
      register(command) {
        validateContribution(command, "command");
        if (commandHandlers.has(command.id)) {
          throw new Error(`Command ${command.id} is already registered.`);
        }
        commandHandlers.set(command.id, command.run);
        send({
          type: "register-command",
          id: command.id,
          title: command.title,
        });
        return disposable(() => {
          commandHandlers.delete(command.id);
          send({ type: "unregister-command", id: command.id });
        });
      },
    };
  }
  if (permissions.has("sidebar")) {
    capabilities.sidebar = {
      register(view) {
        validateContribution(view, "sidebar");
        if (typeof view.content !== "string") {
          throw new Error("Invalid sidebar registration.");
        }
        send({
          type: "register-sidebar",
          id: view.id,
          title: view.title,
          content: view.content,
        });
        return disposable(() =>
          send({ type: "unregister-sidebar", id: view.id }),
        );
      },
    };
  }
  if (permissions.has("status")) {
    capabilities.status = {
      register(item) {
        if (
          !item ||
          typeof item.id !== "string" ||
          typeof item.text !== "string"
        ) {
          throw new Error("Invalid status registration.");
        }
        validateContributionId(item.id, "status");
        send({ type: "register-status", id: item.id, text: item.text });
        return disposable(() =>
          send({ type: "unregister-status", id: item.id }),
        );
      },
    };
  }
  if (permissions.has("editor-decoration")) {
    capabilities.editorDecoration = {
      register(decoration) {
        if (
          !decoration ||
          typeof decoration.id !== "string" ||
          typeof decoration.pattern !== "string" ||
          !["highlight", "warning", "muted"].includes(decoration.style)
        ) {
          throw new Error("Invalid editor decoration registration.");
        }
        validateContributionId(decoration.id, "decoration");
        send({
          type: "register-decoration",
          id: decoration.id,
          pattern: decoration.pattern,
          style: decoration.style,
          caseSensitive: decoration.caseSensitive === true,
        });
        return disposable(() =>
          send({ type: "unregister-decoration", id: decoration.id }),
        );
      },
    };
  }
  if (permissions.has("emoji-picker")) {
    capabilities.emojiPicker = {
      register(picker) {
        if (
          cleaned ||
          !isPluginEmojiPicker(picker) ||
          !plugin ||
          !emojiPickerMatchesManifest(picker, plugin.manifest) ||
          emojiPickers.size > 0
        ) {
          throw new Error("Invalid or duplicate emoji picker registration.");
        }
        emojiPickers.add(picker.id);
        send({ type: "register-emoji-picker", picker });
        let disposed = false;
        return disposable(() => {
          if (!disposed) {
            disposed = true;
            emojiPickers.delete(picker.id);
            send({ type: "unregister-emoji-picker", id: picker.id });
          }
        });
      },
    };
  }
  if (permissions.has("structured-viewer")) {
    capabilities.structuredViewer = {
      register(viewer) {
        const registration = {
          id: viewer?.id,
          title: viewer?.title,
          extensions: viewer?.extensions,
        };
        if (
          cleaned ||
          !isPluginStructuredViewerRegistration(registration) ||
          typeof viewer.parse !== "function" ||
          structuredViewers.size > 0
        ) {
          throw new Error(
            "Invalid or duplicate structured viewer registration.",
          );
        }
        validateContributionId(viewer.id, "structured viewer");
        structuredViewers.add(viewer.id);
        structuredViewerHandlers.set(viewer.id, viewer.parse);
        send({
          type: "register-structured-viewer",
          ...registration,
        });
        let disposed = false;
        return disposable(() => {
          if (disposed) {
            return;
          }
          disposed = true;
          structuredViewers.delete(viewer.id);
          structuredViewerHandlers.delete(viewer.id);
          send({ type: "unregister-structured-viewer", id: viewer.id });
        });
      },
    };
  }
  if (permissions.has("kanban-board")) {
    capabilities.kanbanBoard = {
      register(provider) {
        const registration = {
          id: provider?.id,
          title: provider?.title,
          fileSuffixes: provider?.fileSuffixes,
          defaultFileName: provider?.defaultFileName,
          ...(provider?.sourceFormats !== undefined
            ? { sourceFormats: provider.sourceFormats }
            : {}),
        };
        if (
          cleaned ||
          !isPluginKanbanRegistration(registration) ||
          typeof provider.parse !== "function" ||
          typeof provider.edit !== "function" ||
          kanbanBoards.size > 0
        ) {
          throw new Error(
            "Invalid or duplicate Kanban board registration.",
          );
        }
        validateContributionId(provider.id, "Kanban board");
        kanbanBoards.add(provider.id);
        kanbanParseHandlers.set(provider.id, provider.parse);
        kanbanEditHandlers.set(provider.id, provider.edit);
        send({
          type: "register-kanban-board",
          ...registration,
        });
        let disposed = false;
        return disposable(() => {
          if (disposed) {
            return;
          }
          disposed = true;
          kanbanBoards.delete(provider.id);
          kanbanParseHandlers.delete(provider.id);
          kanbanEditHandlers.delete(provider.id);
          send({ type: "unregister-kanban-board", id: provider.id });
        });
      },
    };
  }
  if (permissions.has("text-sorter")) {
    capabilities.textSorter = {
      register(provider) {
        const registration = {
          id: provider?.id, title: provider?.title, notePath: provider?.notePath,
        };
        if (
          cleaned ||
          !isPluginTextSorterRegistration(registration) ||
          typeof provider.sort !== "function" ||
          textSorterHandlers.size > 0
        ) {
          throw new Error("Invalid or duplicate text sorter registration.");
        }
        validateContributionId(provider.id, "text sorter");
        textSorterHandlers.set(provider.id, provider.sort);
        send({ type: "register-text-sorter", ...registration });
        let disposed = false;
        return disposable(() => {
          if (disposed) return;
          disposed = true;
          textSorterHandlers.delete(provider.id);
          send({ type: "unregister-text-sorter", id: provider.id });
        });
      },
    };
  }
  if (permissions.has("calendar")) {
    capabilities.calendar = {
      register(provider) {
        const registration = {
          id: provider?.id, title: provider?.title,
          ...(provider?.views !== undefined ? { views: provider.views } : {}),
        };
        if (
          cleaned ||
          !isPluginCalendarRegistration(registration) ||
          typeof provider.query !== "function" ||
          calendarHandlers.size > 0
        ) {
          throw new Error("Invalid or duplicate calendar registration.");
        }
        validateContributionId(provider.id, "calendar");
        calendarHandlers.set(provider.id, provider.query);
        send({ type: "register-calendar", ...registration });
        let disposed = false;
        return disposable(() => {
          if (disposed) return;
          disposed = true;
          calendarHandlers.delete(provider.id);
          send({ type: "unregister-calendar", id: provider.id });
        });
      },
    };
  }
  if (permissions.has("clocks") && permissions.has("notifications")) {
    capabilities.clocks = {
      register(provider) {
        const registration = { id: provider?.id, title: provider?.title };
        if (cleaned || !isPluginClockRegistration(registration) ||
          typeof provider.request !== "function" || clockHandlers.size > 0) {
          throw new Error("Invalid or duplicate clock registration.");
        }
        validateContributionId(provider.id, "clocks");
        clockHandlers.set(provider.id, provider.request);
        send({ type: "register-clocks", ...registration });
        return disposable(() => {
          if (!clockHandlers.delete(provider.id)) return;
          send({ type: "unregister-clocks", id: provider.id });
        });
      },
    };
  }
  if (permissions.has("time-tracking")) {
    capabilities.timeTracking = {
      register(provider) {
        const registration = { id: provider?.id, title: provider?.title };
        if (cleaned || !isPluginTimeTrackingRegistration(registration) ||
          typeof provider.request !== "function" || timeTrackingHandlers.size > 0) {
          throw new Error("Invalid or duplicate time-tracking registration.");
        }
        validateContributionId(provider.id, "time-tracking");
        timeTrackingHandlers.set(provider.id, provider.request);
        send({ type: "register-time-tracking", ...registration });
        return disposable(() => {
          if (!timeTrackingHandlers.delete(provider.id)) return;
          send({ type: "unregister-time-tracking", id: provider.id });
        });
      },
    };
  }
  if (permissions.has("reminders") && permissions.has("notifications")) {
    capabilities.reminders = {
      register(provider) {
        const registration = {
          id: provider?.id,
          title: provider?.title,
          defaultSnoozeMinutes: provider?.defaultSnoozeMinutes,
        };
        if (
          cleaned ||
          !isPluginReminderRegistration(registration) ||
          typeof provider.targets !== "function" ||
          typeof provider.query !== "function" ||
          typeof provider.mutate !== "function" ||
          reminders.size > 0
        ) {
          throw new Error("Invalid or duplicate reminders registration.");
        }
        validateContributionId(provider.id, "reminders");
        reminders.add(provider.id);
        reminderTargetHandlers.set(provider.id, provider.targets);
        reminderQueryHandlers.set(provider.id, provider.query);
        reminderMutationHandlers.set(provider.id, provider.mutate);
        send({ type: "register-reminders", ...registration });
        let disposed = false;
        return disposable(() => {
          if (disposed) {
            return;
          }
          disposed = true;
          reminders.delete(provider.id);
          reminderTargetHandlers.delete(provider.id);
          reminderQueryHandlers.delete(provider.id);
          reminderMutationHandlers.delete(provider.id);
          send({ type: "unregister-reminders", id: provider.id });
        });
      },
    };
  }
  if (permissions.has("note-graph")) {
    capabilities.noteGraph = {
      register(provider) {
        const registration = {
          id: provider?.id,
          title: provider?.title,
        };
        if (
          cleaned ||
          !isPluginNoteGraphRegistration(registration) ||
          typeof provider.index !== "function" ||
          typeof provider.query !== "function" ||
          noteGraphs.size > 0
        ) {
          throw new Error("Invalid or duplicate note graph registration.");
        }
        validateContributionId(provider.id, "note graph");
        noteGraphs.add(provider.id);
        noteGraphIndexHandlers.set(provider.id, provider.index);
        noteGraphQueryHandlers.set(provider.id, provider.query);
        send({ type: "register-note-graph", ...registration });
        let disposed = false;
        return disposable(() => {
          if (disposed) {
            return;
          }
          disposed = true;
          noteGraphs.delete(provider.id);
          noteGraphIndexHandlers.delete(provider.id);
          noteGraphQueryHandlers.delete(provider.id);
          send({ type: "unregister-note-graph", id: provider.id });
        });
      },
    };
  }
  if (SENSITIVE_TOOL_FEATURES.some((feature) => permissions.has(feature))) {
    capabilities.sensitiveTools = {
      register(tool) {
        if (cleaned || !isPluginSensitiveToolRegistration(tool) ||
            !permissions.has(tool.feature) || sensitiveTools.size !== 0) {
          throw new Error("Invalid, unauthorized, or duplicate sensitive tool registration.");
        }
        validateContributionId(tool.id, "sensitive tool");
        sensitiveTools.set(tool.id, tool);
        send({ type: "register-sensitive-tool", ...tool });
        return disposable(() => {
          if (sensitiveTools.delete(tool.id)) send({ type: "unregister-sensitive-tool", id: tool.id });
        });
      },
    };
  }
  if (AUTHORING_FEATURES.some((feature) => permissions.has(feature))) {
    capabilities.authoring = {
      register(provider) {
        const registration = { id: provider?.id, title: provider?.title, feature: provider?.feature };
        if (cleaned || !isPluginAuthoringRegistration(registration) ||
            !permissions.has(registration.feature) || typeof provider.request !== "function" ||
            [...authoringProviders.values()].some((item) => item.feature === registration.feature)) {
          throw new Error("Invalid, unauthorized, or duplicate authoring registration.");
        }
        validateContributionId(provider.id, "authoring provider");
        authoringProviders.set(provider.id, provider);
        send({ type: "register-authoring", ...registration });
        return disposable(() => {
          if (authoringProviders.delete(provider.id)) send({ type: "unregister-authoring", id: provider.id });
        });
      },
    };
  }
  if (permissions.has("task-list")) {
    capabilities.taskList = {
      register(provider) {
        const registration = {
          id: provider?.id,
          title: provider?.title,
        };
        if (
          cleaned ||
          !isPluginTaskListRegistration(registration) ||
          typeof provider.index !== "function" ||
          typeof provider.query !== "function" ||
          typeof provider.toggle !== "function" ||
          taskLists.size > 0
        ) {
          throw new Error("Invalid or duplicate task list registration.");
        }
        validateContributionId(provider.id, "task list");
        taskLists.add(provider.id);
        taskListIndexHandlers.set(provider.id, provider.index);
        taskListQueryHandlers.set(provider.id, provider.query);
        taskListToggleHandlers.set(provider.id, provider.toggle);
        send({ type: "register-task-list", ...registration });
        let disposed = false;
        return disposable(() => {
          if (disposed) {
            return;
          }
          disposed = true;
          taskLists.delete(provider.id);
          taskListIndexHandlers.delete(provider.id);
          taskListQueryHandlers.delete(provider.id);
          taskListToggleHandlers.delete(provider.id);
          send({ type: "unregister-task-list", id: provider.id });
        });
      },
    };
  }
  if (permissions.has("diagram-renderer")) {
    capabilities.diagramRenderer = {
      register(renderer: PluginDiagramRenderer) {
        if (
          cleaned ||
          !isPluginDiagramRendererRegistration(renderer) ||
          diagramRenderers.size > 0
        ) {
          throw new Error(
            "Invalid or duplicate diagram renderer registration.",
          );
        }
        validateContributionId(renderer.id, "diagram renderer");
        diagramRenderers.add(renderer.id);
        send({ type: "register-diagram-renderer", ...renderer });
        let disposed = false;
        return disposable(() => {
          if (disposed) {
            return;
          }
          disposed = true;
          diagramRenderers.delete(renderer.id);
          send({ type: "unregister-diagram-renderer", id: renderer.id });
        });
      },
    };
  }
  if (permissions.has("note-events")) {
    capabilities.noteEvents = {
      subscribe(listener) {
        if (typeof listener !== "function") {
          throw new Error("Note event listener must be a function.");
        }
        noteListeners.add(listener);
        return disposable(() => noteListeners.delete(listener));
      },
    };
  }
  if (permissions.has("project-context")) {
    capabilities.projectContext = {
      getCurrent: () => cloneProjectContext(projectContext),
      getRepositories: () => cloneProjectRepositories(projectRepositories),
      subscribe(listener) {
        if (typeof listener !== "function") {
          throw new Error("Project context listener must be a function.");
        }
        projectContextListeners.add(listener);
        return disposable(() => projectContextListeners.delete(listener));
      },
    };
  }
  if (permissions.has("source-control")) {
    capabilities.sourceControl = {
      register(provider) {
        validateContribution(provider, "source control provider");
        if (typeof provider.runAction !== "function") {
          throw new Error("Invalid source control provider registration.");
        }
        validateSourceControlModel(provider.initialModel);
        if (sourceControlHandlers.has(provider.id)) {
          throw new Error(
            `Source control provider ${provider.id} is already registered.`,
          );
        }
        sourceControlHandlers.set(provider.id, provider.runAction);
        let disposed = false;
        send({
          type: "register-source-control",
          id: provider.id,
          title: provider.title,
          model: provider.initialModel,
        });
        return {
          update(model) {
            if (disposed || !sourceControlHandlers.has(provider.id)) {
              throw new Error(
                `Source control provider ${provider.id} is no longer registered.`,
              );
            }
            validateSourceControlModel(model);
            send({
              type: "update-source-control",
              id: provider.id,
              model,
            });
          },
          dispose() {
            if (disposed) {
              return;
            }
            disposed = true;
            sourceControlHandlers.delete(provider.id);
            send({ type: "unregister-source-control", id: provider.id });
          },
        };
      },
    };
  }
  if (permissions.has("automatic-local-commit")) {
    capabilities.automaticLocalCommit = {
      register(schedule) {
        // A standing schedule is validated before it leaves the worker, so a
        // plugin learns immediately that a value was refused instead of
        // silently running on host-repaired terms.
        const normalized = normalizeAutomaticLocalCommitSchedule(
          pluginId,
          schedule,
        );
        if (
          normalized.pushAfterCommit &&
          !permissions.has("automatic-git-push")
        ) {
          throw new Error(
            "Automatic Git push requires the automatic-git-push permission.",
          );
        }
        if (automaticCommitSchedules.has(normalized.id)) {
          throw new Error(
            `Automatic local commit ${normalized.id} is already registered.`,
          );
        }
        automaticCommitSchedules.add(normalized.id);
        let disposed = false;
        send({
          type: "register-automatic-local-commit",
          schedule: normalized,
        });
        return {
          update(next) {
            if (disposed || !automaticCommitSchedules.has(normalized.id)) {
              throw new Error(
                `Automatic local commit ${normalized.id} is no longer registered.`,
              );
            }
            const updated = normalizeAutomaticLocalCommitSchedule(pluginId, {
              ...next,
              id: normalized.id,
            });
            if (
              updated.pushAfterCommit &&
              !permissions.has("automatic-git-push")
            ) {
              throw new Error(
                "Automatic Git push requires the automatic-git-push permission.",
              );
            }
            send({
              type: "update-automatic-local-commit",
              schedule: updated,
            });
          },
          dispose() {
            if (disposed) {
              return;
            }
            disposed = true;
            automaticCommitSchedules.delete(normalized.id);
            send({
              type: "unregister-automatic-local-commit",
              id: normalized.id,
            });
          },
        };
      },
    };
  }
  if (permissions.has("code-intelligence")) {
    capabilities.codeIntelligence = {
      register(provider) {
        if (!isPluginCodeRegistration(provider) || typeof provider.run !== "function") {
          throw new Error("Invalid code intelligence registration.");
        }
        validateContributionId(provider.id, "code intelligence");
        if (codeHandlers.has(provider.id)) throw new Error("Code intelligence provider is already registered.");
        codeHandlers.set(provider.id, provider.run);
        send({ type: "register-code-intelligence", id: provider.id, title: provider.title, languages: provider.languages });
        return disposable(() => {
          codeHandlers.delete(provider.id);
          send({ type: "unregister-code-intelligence", id: provider.id });
        });
      },
    };
  }
  if (permissions.has("tooling")) {
    capabilities.tooling = {
      register(provider) {
        if (!isToolRegistration(provider) || typeof provider.parse !== "function") throw new Error("Invalid tooling provider.");
        validateContributionId(provider.id, "tooling");
        if (registeredTools.size) throw new Error("Only one tool may be registered per plugin.");
        registeredTools.add(provider.id);
        toolHandlers.set(provider.id, provider.parse);
        send({ type: "register-tool", id: provider.id, title: provider.title, kind: provider.kind, formats: provider.formats });
        return disposable(() => {
          registeredTools.delete(provider.id);
          toolHandlers.delete(provider.id);
          send({ type: "unregister-tool", id: provider.id });
        });
      },
    };
  }
  if (permissions.has("terminal")) {
    capabilities.terminal = {
      register(terminal) {
        const registration = { ...terminal, kind: "terminal" as const, formats: [] };
        if (!isToolRegistration(registration)) throw new Error("Invalid terminal registration.");
        validateContributionId(terminal.id, "terminal");
        if (registeredTools.size) throw new Error("Only one tool may be registered per plugin.");
        registeredTools.add(terminal.id);
        send({ type: "register-tool", ...registration });
        return disposable(() => {
          registeredTools.delete(terminal.id);
          send({ type: "unregister-tool", id: terminal.id });
        });
      },
    };
  }
  if (permissions.has("secure-storage")) {
    capabilities.secureStorage = {
      get: (key) => hostRequest<string | null>("secret.get", key),
      set: (key, value) => hostRequest<void>("secret.set", key, value),
      delete: (key) => hostRequest<void>("secret.delete", key),
    };
  }
  return {
    pluginId,
    logger,
    storage: {
      get: <T>(key: string) => hostRequest<T | null>("storage.get", key),
      set: <T>(key: string, value: T) =>
        hostRequest<void>("storage.set", key, value),
      delete: (key) => hostRequest<void>("storage.delete", key),
      clear: () => hostRequest<void>("storage.clear"),
    },
    settings: {
      getAll: () =>
        hostRequest<Record<string, unknown>>("settings.get"),
    },
    capabilities,
    subscriptions: {
      add(value) {
        if (!value || typeof value.dispose !== "function") {
          throw new Error("Plugin subscription must be disposable.");
        }
        subscriptions.push(value);
      },
    },
  };
}

function validateContribution(
  value: { id: string; title: string } | null | undefined,
  kind: string,
): asserts value is { id: string; title: string } {
  if (
    !value ||
    typeof value.id !== "string" ||
    typeof value.title !== "string"
  ) {
    throw new Error(`Invalid ${kind} registration.`);
  }
  validateContributionId(value.id, kind);
}

function validateContributionId(id: string, kind: string): void {
  if (!id.startsWith(`${pluginId}.`)) {
    throw new Error(
      `Plugin ${kind} IDs must use the ${pluginId}. prefix.`,
    );
  }
}

function validateSourceControlModel(
  model: PluginSourceControlViewModel,
): void {
  if (!isPluginSourceControlViewModel(model)) {
    throw new Error("Invalid source control view model.");
  }
}

function disposable(dispose: () => void): PluginDisposable {
  return { dispose };
}

function cloneProjectContext(
  context: PluginProjectContext | null,
): PluginProjectContext | null {
  return context
    ? { projectId: context.projectId, rootPath: context.rootPath }
    : null;
}

function cloneProjectContextChangeEvent(
  event: PluginProjectContextChangeEvent,
): PluginProjectContextChangeEvent {
  const repositories = cloneProjectRepositories(event.repositories ?? []);
  return {
    previous: cloneProjectContext(event.previous),
    current: cloneProjectContext(event.current),
    ...(repositories.length > 0 ? { repositories } : {}),
    workspaceChanged: event.workspaceChanged === true,
  };
}

function cloneProjectRepositories(
  repositories: PluginProjectRepositoryContext[],
): PluginProjectRepositoryContext[] {
  return repositories.map((repository) => ({ ...repository }));
}

async function cleanup(): Promise<unknown[]> {
  if (cleaned) {
    return [];
  }
  cleaned = true;
  for (const controller of codeAbortControllers.values()) controller.abort();
  codeAbortControllers.clear();
  codeHandlers.clear();
  const failures: unknown[] = [];
  try {
    await plugin?.deactivate?.();
  } catch (error) {
    failures.push(error);
  }
  for (const subscription of subscriptions.reverse()) {
    try {
      await subscription.dispose();
    } catch (error) {
      failures.push(error);
    }
  }
  noteListeners.clear();
  projectContextListeners.clear();
  commandHandlers.clear();
  sourceControlHandlers.clear();
  structuredViewerHandlers.clear();
  kanbanParseHandlers.clear();
  kanbanEditHandlers.clear();
  noteGraphIndexHandlers.clear();
  noteGraphQueryHandlers.clear();
  taskListIndexHandlers.clear();
  taskListQueryHandlers.clear();
  taskListToggleHandlers.clear();
  authoringProviders.clear();
  sensitiveTools.clear();
  calendarHandlers.clear();
  textSorterHandlers.clear();
  timeTrackingHandlers.clear();
  clockHandlers.clear();
  reminderTargetHandlers.clear();
  reminderQueryHandlers.clear();
  reminderMutationHandlers.clear();
  automaticCommitSchedules.clear();
  emojiPickers.clear();
  structuredViewers.clear();
  toolHandlers.clear();
  registeredTools.clear();
  kanbanBoards.clear();
  noteGraphs.clear();
  taskLists.clear();
  reminders.clear();
  diagramRenderers.clear();
  return failures;
}

async function handleMessage(message: PluginHostMessage): Promise<void> {
  if (message.type === "parse-tool-output") {
    try {
      const parse = toolHandlers.get(message.providerId);
      if (!parse || cleaned) throw new Error("Tooling provider is no longer available.");
      const result = await parse(message.request);
      if (!isToolParseResultFor(message.request, result)) throw new Error("Tooling provider returned unbound or invalid diagnostics.");
      send({ type: "tool-parse-result", requestId: message.requestId, result });
    } catch (error) {
      send({ type: "tool-parse-result", requestId: message.requestId, error: errorMessage(error) });
    }
    return;
  }
  if (message.type === "cancel-code-request") {
    codeAbortControllers.get(message.requestId)?.abort();
    return;
  }
  if (message.type === "code-request") {
    const controller = new AbortController();
    codeAbortControllers.set(message.requestId, controller);
    try {
      const run = codeHandlers.get(message.providerId);
      if (!run || cleaned) throw new Error("Code intelligence provider is no longer registered.");
      const actionId = message.requestId;
      const protocol = <T>(operation: string, sessionId: string, method?: string, params?: unknown) =>
        hostRequest<T>("code.protocol", undefined, { operation, sessionId, method, params }, actionId);
      const transport: PluginCodeTransport = {
        start: (kind) => hostRequest("code.start", undefined, { kind }, actionId),
        request: (id, method, params) => protocol("request", id, method, params),
        notify: async (id, method, params) => { await protocol("notify", id, method, params); },
        poll: (id) => protocol<PluginCodeProtocolEvent[]>("poll", id),
        respond: async (id, requestId, result) => { await protocol("respond", id, undefined, { id: requestId, result }); },
        stop: (id) => hostRequest<void>("code.stop", undefined, { sessionId: id }),
        cancel: () => hostRequest<void>("code.cancel", undefined, { requestToken: actionId }),
      };
      const result = await run(message.request, { transport, signal: controller.signal });
      if (controller.signal.aborted) throw new Error("Code request cancelled.");
      if (!isPluginCodeResult(result)) throw new Error("Code intelligence returned an invalid result.");
      send({ type: "code-result", requestId: message.requestId, result });
    } catch (error) {
      send({ type: "code-result", requestId: message.requestId, error: errorMessage(error) });
    } finally {
      codeAbortControllers.delete(message.requestId);
    }
    return;
  }
  if (message.type === "host-response") {
    const request = pending.get(message.requestId);
    if (!request) {
      return;
    }
    pending.delete(message.requestId);
    if (message.error) {
      request.reject(new Error(message.error));
    } else {
      request.resolve(message.value);
    }
    return;
  }
  if (message.type === "activate") {
    try {
      if (
        !plugin ||
        plugin.manifest.id !== pluginId ||
        plugin.manifest.version !== expectedVersion
      ) {
        throw new Error("Loaded plugin does not match catalog metadata.");
      }
      if (
        permissions.has("project-context") &&
        !projectContextObserved &&
        Object.prototype.hasOwnProperty.call(message, "projectContext")
      ) {
        // A change that arrived while activation was still running is newer
        // than the snapshot the activation message carried.
        projectContext = cloneProjectContext(message.projectContext ?? null);
        projectRepositories = cloneProjectRepositories(message.repositories ?? []);
      }
      await plugin.activate(runtimeContext());
      send({ type: "activated" });
    } catch (error) {
      await cleanup();
      send({ type: "activation-error", error: errorMessage(error) });
    }
    return;
  }
  if (message.type === "project-context-change") {
    if (!permissions.has("project-context")) {
      return;
    }
    projectContextObserved = true;
    projectContext = cloneProjectContext(message.event.current);
    projectRepositories = cloneProjectRepositories(message.event.repositories ?? []);
    const event = cloneProjectContextChangeEvent(message.event);
    for (const listener of projectContextListeners) {
      try {
        await listener(cloneProjectContextChangeEvent(event));
      } catch (error) {
        send({ type: "runtime-error", error: errorMessage(error) });
        return;
      }
    }
    return;
  }
  if (message.type === "run-command") {
    try {
      const run = commandHandlers.get(message.commandId);
      if (!run) {
        throw new Error("Plugin command is no longer registered.");
      }
      await run(userActionContext(message.requestId));
      send({ type: "command-result", requestId: message.requestId });
    } catch (error) {
      send({
        type: "command-result",
        requestId: message.requestId,
        error: errorMessage(error),
      });
    }
    return;
  }
  if (message.type === "run-source-control-action") {
    try {
      const run = sourceControlHandlers.get(message.providerId);
      if (!run) {
        throw new Error("Source control provider is no longer registered.");
      }
      await run(message.action, userActionContext(message.requestId));
      send({
        type: "source-control-action-result",
        requestId: message.requestId,
      });
    } catch (error) {
      send({
        type: "source-control-action-result",
        requestId: message.requestId,
        error: errorMessage(error),
      });
    }
    return;
  }
  if (message.type === "parse-structured-view") {
    try {
      const parse = structuredViewerHandlers.get(message.viewerId);
      if (!parse) {
        throw new Error("Structured viewer is no longer registered.");
      }
      const model: PluginStructuredViewModel = await parse(message.request);
      if (!isPluginStructuredViewModel(model)) {
        throw new Error("Structured viewer returned an invalid model.");
      }
      send({
        type: "structured-view-result",
        requestId: message.requestId,
        model,
      });
    } catch (error) {
      send({
        type: "structured-view-result",
        requestId: message.requestId,
        error: errorMessage(error),
      });
    }
    return;
  }
  if (message.type === "parse-kanban-board") {
    try {
      const parse = kanbanParseHandlers.get(message.providerId);
      if (!parse) {
        throw new Error("Kanban board provider is no longer registered.");
      }
      const model: PluginKanbanBoardModel = await parse(message.request);
      if (!isPluginKanbanBoardModel(model)) {
        throw new Error("Kanban board provider returned an invalid model.");
      }
      send({
        type: "kanban-board-result",
        requestId: message.requestId,
        model,
      });
    } catch (error) {
      send({
        type: "kanban-board-result",
        requestId: message.requestId,
        error: errorMessage(error),
      });
    }
    return;
  }
  if (message.type === "edit-kanban-board") {
    try {
      const edit = kanbanEditHandlers.get(message.providerId);
      if (!edit) {
        throw new Error("Kanban board provider is no longer registered.");
      }
      const result: PluginKanbanEditResult = await edit(message.request);
      if (!isPluginKanbanEditResult(result)) {
        throw new Error("Kanban board provider returned an invalid edit.");
      }
      send({
        type: "kanban-edit-result",
        requestId: message.requestId,
        result,
      });
    } catch (error) {
      send({
        type: "kanban-edit-result",
        requestId: message.requestId,
        error: errorMessage(error),
      });
    }
    return;
  }
  if (message.type === "sort-text") {
    try {
      const sort = textSorterHandlers.get(message.providerId);
      if (!sort || !isPluginTextSorterRequest(message.request)) {
        throw new Error("Text sorter is no longer registered or its request is invalid.");
      }
      const result = await sort(message.request);
      if (!isPluginTextSorterResult(result, message.request)) {
        send({ type: "runtime-error", error: "Text sorter returned an invalid result." });
        return;
      }
      send({ type: "text-sorter-result", requestId: message.requestId, result });
    } catch (error) {
      send({ type: "text-sorter-result", requestId: message.requestId, error: errorMessage(error) });
    }
    return;
  }
  if (message.type === "query-calendar") {
    try {
      const query = calendarHandlers.get(message.providerId);
      if (!query || !isPluginCalendarRequest(message.request)) {
        throw new Error("Calendar is no longer registered or its request is invalid.");
      }
      const model = await query(message.request);
      if (!isPluginCalendarModel(model, message.request)) {
        send({ type: "runtime-error", error: "Calendar provider returned an invalid model." });
        return;
      }
      send({ type: "calendar-result", requestId: message.requestId, model });
    } catch (error) {
      send({ type: "calendar-result", requestId: message.requestId, error: errorMessage(error) });
    }
    return;
  }
  if (message.type === "parse-reminder-targets") {
    try {
      const targets = reminderTargetHandlers.get(message.providerId);
      if (!targets || !isPluginReminderTargetsRequest(message.request)) {
        throw new Error(
          "Reminders provider is no longer registered or its target request is invalid.",
        );
      }
      const model: PluginReminderTargetsModel = await targets(message.request);
      if (!isPluginReminderTargetsModel(model)) {
        throw new Error("Reminders provider returned invalid targets.");
      }
      send({
        type: "reminder-targets-result",
        requestId: message.requestId,
        model,
      });
    } catch (error) {
      send({
        type: "reminder-targets-result",
        requestId: message.requestId,
        error: errorMessage(error),
      });
    }
    return;
  }
  if (message.type === "clock-request") {
    try {
      const request = clockHandlers.get(message.providerId);
      if (!request || !isPluginClockRequest(message.request)) throw new Error("Clocks is no longer registered or its request is invalid.");
      const model = await request(message.request);
      if (!isPluginClockModel(model)) throw new Error("Clocks returned an invalid model.");
      send({ type: "clock-result", requestId: message.requestId, model });
    } catch (error) {
      send({ type: "clock-result", requestId: message.requestId, error: errorMessage(error) });
    }
    return;
  }
  if (message.type === "time-tracking-request") {
    try {
      const request = timeTrackingHandlers.get(message.providerId);
      if (!request || !isPluginTimeTrackingRequest(message.request)) {
        throw new Error("Time tracking is no longer registered or its request is invalid.");
      }
      const model = await request(message.request);
      if (!isPluginTimeTrackingModel(model)) throw new Error("Time tracking returned an invalid model.");
      send({ type: "time-tracking-result", requestId: message.requestId, model });
    } catch (error) {
      send({ type: "time-tracking-result", requestId: message.requestId, error: errorMessage(error) });
    }
    return;
  }
  if (message.type === "query-reminders") {
    try {
      const query = reminderQueryHandlers.get(message.providerId);
      if (!query || !isPluginReminderQuery(message.request)) {
        throw new Error(
          "Reminders provider is no longer registered or its query is invalid.",
        );
      }
      const model: PluginReminderModel = await query(message.request);
      if (!isPluginReminderModel(model)) {
        throw new Error("Reminders provider returned an invalid model.");
      }
      send({
        type: "reminder-query-result",
        requestId: message.requestId,
        model,
      });
    } catch (error) {
      send({
        type: "reminder-query-result",
        requestId: message.requestId,
        error: errorMessage(error),
      });
    }
    return;
  }
  if (message.type === "mutate-reminders") {
    try {
      const mutate = reminderMutationHandlers.get(message.providerId);
      if (!mutate || !isPluginReminderMutationRequest(message.request)) {
        throw new Error(
          "Reminders provider is no longer registered or its mutation is invalid.",
        );
      }
      const model: PluginReminderModel = await mutate(message.request);
      if (!isPluginReminderModel(model)) {
        throw new Error("Reminders provider returned an invalid model.");
      }
      send({
        type: "reminder-mutation-result",
        requestId: message.requestId,
        model,
      });
    } catch (error) {
      send({
        type: "reminder-mutation-result",
        requestId: message.requestId,
        error: errorMessage(error),
      });
    }
    return;
  }
  if (message.type === "index-note-graph") {
    try {
      const index = noteGraphIndexHandlers.get(message.providerId);
      if (!index) {
        throw new Error("Note graph provider is no longer registered.");
      }
      if (!isPluginNoteGraphIndexRequest(message.request)) {
        throw new Error("Note graph provider received an invalid index request.");
      }
      await index(message.request);
      send({
        type: "note-graph-index-result",
        requestId: message.requestId,
      });
    } catch (error) {
      send({
        type: "note-graph-index-result",
        requestId: message.requestId,
        error: errorMessage(error),
      });
    }
    return;
  }
  if (message.type === "query-note-graph") {
    try {
      const query = noteGraphQueryHandlers.get(message.providerId);
      if (!query) {
        throw new Error("Note graph provider is no longer registered.");
      }
      if (!isPluginNoteGraphQuery(message.request)) {
        throw new Error("Note graph provider received an invalid query.");
      }
      const model: PluginNoteGraphModel = await query(message.request);
      if (!isPluginNoteGraphModel(model)) {
        throw new Error("Note graph provider returned an invalid model.");
      }
      send({
        type: "note-graph-query-result",
        requestId: message.requestId,
        model,
      });
    } catch (error) {
      send({
        type: "note-graph-query-result",
        requestId: message.requestId,
        error: errorMessage(error),
      });
    }
    return;
  }
  if (message.type === "authoring-request") {
    try {
      const provider = authoringProviders.get(message.providerId);
      if (!provider || !isPluginAuthoringRequest(message.request) || provider.feature !== message.request.feature ||
          !permissions.has(provider.feature)) throw new Error("Authoring provider or request is unavailable.");
      const result = await provider.request(message.request);
      if (!isPluginAuthoringResultFor(message.request, result)) throw new Error("Authoring provider returned an unsafe result.");
      send({ type: "authoring-result", requestId: message.requestId, result });
    } catch (error) {
      send({ type: "authoring-result", requestId: message.requestId, error: errorMessage(error) });
    }
    return;
  }
  if (message.type === "index-task-list") {
    try {
      const index = taskListIndexHandlers.get(message.providerId);
      if (!index || !isPluginTaskListIndexRequest(message.request)) {
        throw new Error(
          "Task list provider is no longer registered or its index request is invalid.",
        );
      }
      await index(message.request);
      send({
        type: "task-list-index-result",
        requestId: message.requestId,
      });
    } catch (error) {
      send({
        type: "task-list-index-result",
        requestId: message.requestId,
        error: errorMessage(error),
      });
    }
    return;
  }
  if (message.type === "query-task-list") {
    try {
      const query = taskListQueryHandlers.get(message.providerId);
      if (!query || !isPluginTaskListQuery(message.request)) {
        throw new Error(
          "Task list provider is no longer registered or its query is invalid.",
        );
      }
      const model: PluginTaskListModel = await query(message.request);
      if (!isPluginTaskListModel(model)) {
        throw new Error("Task list provider returned an invalid model.");
      }
      send({
        type: "task-list-query-result",
        requestId: message.requestId,
        model,
      });
    } catch (error) {
      send({
        type: "task-list-query-result",
        requestId: message.requestId,
        error: errorMessage(error),
      });
    }
    return;
  }
  if (message.type === "toggle-task-list-item") {
    try {
      const toggle = taskListToggleHandlers.get(message.providerId);
      if (!toggle || !isPluginTaskListToggleRequest(message.request)) {
        throw new Error(
          "Task list provider is no longer registered or its toggle request is invalid.",
        );
      }
      const result: PluginTaskListToggleResult = await toggle(message.request);
      if (!isPluginTaskListToggleResult(result)) {
        throw new Error("Task list provider returned an invalid toggle result.");
      }
      send({
        type: "task-list-toggle-result",
        requestId: message.requestId,
        result,
      });
    } catch (error) {
      send({
        type: "task-list-toggle-result",
        requestId: message.requestId,
        error: errorMessage(error),
      });
    }
    return;
  }
  if (message.type === "note-event") {
    for (const listener of noteListeners) {
      try {
        await listener(message.event);
      } catch (error) {
        send({ type: "runtime-error", error: errorMessage(error) });
        return;
      }
    }
    return;
  }
  const failures = await cleanup();
  send({
    type: "deactivated",
    requestId: message.requestId,
    error: failures.length > 0 ? "Plugin cleanup failed." : undefined,
  });
}

function blockAmbientCapabilities(): void {
  const names = [
    "BroadcastChannel",
    "EventSource",
    "SharedWorker",
    "WebSocket",
    "WebTransport",
    "Worker",
    "XMLHttpRequest",
    "caches",
    "fetch",
    "importScripts",
    "indexedDB",
  ];
  for (const name of names) {
    Object.defineProperty(self, name, {
      configurable: false,
      enumerable: false,
      value: undefined,
      writable: false,
    });
  }
}

function isPlugin(value: unknown): value is DenotePlugin {
  return (
    isRecord(value) &&
    isRecord(value.manifest) &&
    typeof value.manifest.id === "string" &&
    typeof value.manifest.version === "string" &&
    typeof value.activate === "function"
  );
}

function isConnectMessage(value: unknown): value is PluginWorkerConnectMessage {
  return (
    isRecord(value) &&
    value.type === "connect" &&
    typeof value.moduleUrl === "string" &&
    typeof value.pluginId === "string" &&
    typeof value.expectedVersion === "string" &&
    Array.isArray(value.permissions) &&
    value.permissions.every((permission) => typeof permission === "string")
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function reportRuntimeError(error: unknown): void {
  send({ type: "runtime-error", error: errorMessage(error) });
}

self.onmessage = async (event: MessageEvent<unknown>) => {
  if (!isConnectMessage(event.data) || event.ports.length !== 1) {
    return;
  }
  const message = event.data;
  pluginId = message.pluginId;
  expectedVersion = message.expectedVersion;
  permissions = new Set(message.permissions);
  port = event.ports[0];
  self.onmessage = null;
  port.onmessage = (portEvent: MessageEvent<unknown>) => {
    if (!isPluginHostMessage(portEvent.data)) {
      const requestId = (portEvent.data as { requestId?: unknown } | null)?.requestId;
      send(typeof requestId === "string"
        ? {
            type: "request-rejected",
            requestId,
            error: "The plugin does not support this content. The change was discarded.",
          }
        : { type: "runtime-error", error: "Invalid plugin host message." });
      return;
    }
    const hostMessage: PluginHostMessage = portEvent.data;
    if (hostMessage.type === "host-response") {
      void handleMessage(hostMessage);
      return;
    }
    if (hostMessage.type === "code-request" || hostMessage.type === "cancel-code-request") {
      if (!cleaned && codeHandlers.size > 0) {
        void handleMessage(hostMessage).catch(reportRuntimeError);
      } else {
        hostMessageQueue = hostMessageQueue.then(() => handleMessage(hostMessage)).catch(reportRuntimeError);
      }
      return;
    }
    if (
      hostMessage.type === "run-source-control-action" &&
      hostMessage.action.id === CANCEL_SOURCE_CONTROL_ACTION
    ) {
      // Cancellation is the only action that runs concurrently, because the
      // operation it names is what would otherwise be holding the queue. It
      // still carries its own request ID and its own host-validated action
      // lease, so correlation, lease checks, and the failure result it reports
      // are exactly those of any other action.
      void handleMessage(hostMessage).catch(reportRuntimeError);
      return;
    }
    if (hostMessage.type === "project-context-change") {
      // A project change is delivered while an action is still in flight, so a
      // provider can invalidate a model update that belongs to the workspace
      // the user just left. Ordinary messages received afterwards still wait
      // for it, so nothing else becomes concurrent.
      const change = (projectContextQueue = projectContextQueue
        .then(() => handleMessage(hostMessage))
        .catch(reportRuntimeError));
      hostMessageQueue = hostMessageQueue.then(() => change);
      return;
    }
    hostMessageQueue = hostMessageQueue
      .then(() => handleMessage(hostMessage))
      .catch(reportRuntimeError);
  };
  port.start();
  try {
    blockAmbientCapabilities();
    const loaded: unknown = (
      await import(/* @vite-ignore */ message.moduleUrl)
    ).default;
    if (!isPlugin(loaded)) {
      throw new Error("Plugin entrypoint does not export a valid plugin.");
    }
    plugin = loaded;
    send({ type: "ready" });
  } catch (error) {
    send({ type: "activation-error", error: errorMessage(error) });
  }
};
