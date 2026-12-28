import type {
  PluginSensitiveToolRegistration,
  PluginAuthoringRegistration,
  PluginAuthoringRequest,
  PluginAuthoringResult,
  PluginCalendarModel,
  PluginCalendarRequest,
  PluginCalendarView,
  PluginCapability,
  PluginDiagramRenderer,
  PluginEmojiPicker,
  PluginKanbanBoardModel,
  PluginKanbanBoardRequest,
  PluginKanbanEditRequest,
  PluginKanbanEditResult,
  PluginKanbanSourceFormat,
  PluginNoteGraphIndexRequest,
  PluginNoteGraphModel,
  PluginNoteGraphQuery,
  PluginNoteEvent,
  PluginProjectContext,
  PluginProjectContextChangeEvent,
  PluginProjectRepositoryContext,
  PluginReminderModel,
  PluginReminderMutationRequest,
  PluginReminderQuery,
  PluginReminderTargetsModel,
  PluginReminderTargetsRequest,
  PluginSourceControlAction,
  PluginSourceControlViewModel,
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
  isPluginAuthoringResult,
  PLUGIN_SOURCE_CONTROL_MAX_FILE_STATS,
  isPluginCalendarModel,
  isPluginCalendarRequest,
  isPluginCalendarRegistration,
  isPluginEmojiPicker,
  isPluginDiagramRendererRegistration,
  isPluginKanbanBoardModel,
  isPluginKanbanBoardRequest,
  isPluginKanbanEditRequest,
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
  isPluginCodeRequest,
  isPluginCodeResult,
  isPluginCodeRegistration,
  isPluginTimeTrackingModel,
  isPluginTimeTrackingRequest,
  isPluginTimeTrackingRegistration,
  isPluginClockModel,
  isPluginClockRequest,
  isPluginClockRegistration,
} from "@denote/plugin-sdk";
import type { PluginCodeContribution } from "./codeIntelligence";
import {
  isToolRegistration, isToolParseRequest, isToolParseResult,
  type PluginToolRegistration, type PluginToolParseRequest, type PluginToolParseResult,
} from "@denote/plugin-sdk";
export type { PluginCodeContribution } from "./codeIntelligence";
export type { PluginEmojiPickerContribution } from "./emojiPickers";
import {
  isPluginAutomaticLocalCommitPayload,
  type PluginAutomaticLocalCommitPayload,
} from "./automaticCommits";

export type {
  PluginAutomaticLocalCommitContribution,
  PluginAutomaticLocalCommitPayload,
} from "./automaticCommits";

export interface PluginCommandContribution {
  pluginId: string;
  id: string;
  title: string;
}

export interface PluginAuthoringContribution extends PluginAuthoringRegistration {
  pluginId: string;
}

export interface PluginSidebarContribution {
  pluginId: string;
  id: string;
  title: string;
  content: string;
}

export interface PluginStatusContribution {
  pluginId: string;
  id: string;
  text: string;
}

export interface PluginDecorationContribution {
  pluginId: string;
  id: string;
  pattern: string;
  style: "highlight" | "warning" | "muted";
  caseSensitive: boolean;
}

export interface PluginSourceControlContribution {
  pluginId: string;
  id: string;
  title: string;
  model: PluginSourceControlViewModel;
}

export interface PluginStructuredViewerContribution {
  pluginId: string;
  id: string;
  title: string;
  extensions: string[];
}

export interface PluginKanbanBoardContribution {
  pluginId: string;
  id: string;
  title: string;
  fileSuffixes: string[];
  defaultFileName: string;
  sourceFormats?: PluginKanbanSourceFormat[];
}

export interface PluginNoteGraphContribution {
  pluginId: string;
  id: string;
  title: string;
}

export interface PluginTaskListContribution {
  pluginId: string;
  id: string;
  title: string;
}

export interface PluginTextSorterContribution {
  pluginId: string;
  id: string;
  title: string;
  notePath: string;
}

export interface PluginCalendarContribution {
  pluginId: string;
  id: string;
  title: string;
  views?: PluginCalendarView[];
}

export interface PluginReminderContribution {
  pluginId: string;
  id: string;
  title: string;
  defaultSnoozeMinutes: number;
}

export interface PluginTimeTrackingContribution {
  pluginId: string;
  id: string;
  title: string;
}

export interface PluginClockContribution {
  pluginId: string;
  id: string;
  title: string;
}

export interface PluginDiagramRendererContribution extends PluginDiagramRenderer {
  pluginId: string;
}

export interface PluginWorkerConnectMessage {
  type: "connect";
  moduleUrl: string;
  pluginId: string;
  expectedVersion: string;
  permissions: PluginCapability[];
}

export type PluginHostMessage =
  | { type: "parse-tool-output"; providerId: string; requestId: string; request: PluginToolParseRequest }
  | { type: "authoring-request"; providerId: string; request: PluginAuthoringRequest; requestId: string }
  | { type: "clock-request"; providerId: string; request: PluginClockRequest; requestId: string }
  | { type: "time-tracking-request"; providerId: string; request: PluginTimeTrackingRequest; requestId: string }
  | { type: "code-request"; providerId: string; request: PluginCodeRequest; requestId: string }
  | { type: "cancel-code-request"; requestId: string }
  | {
      type: "parse-reminder-targets";
      providerId: string;
      request: PluginReminderTargetsRequest;
      requestId: string;
    }
  | {
      type: "query-reminders";
      providerId: string;
      request: PluginReminderQuery;
      requestId: string;
    }
  | {
      type: "mutate-reminders";
      providerId: string;
      request: PluginReminderMutationRequest;
      requestId: string;
    }
  | {
      type: "sort-text";
      providerId: string;
      request: PluginTextSorterRequest;
      requestId: string;
    }
  | {
      type: "query-calendar";
      providerId: string;
      request: PluginCalendarRequest;
      requestId: string;
    }
  | {
      type: "activate";
      projectContext?: PluginProjectContext | null;
      repositories?: PluginProjectRepositoryContext[];
    }
  | { type: "run-command"; commandId: string; requestId: string }
  | {
      type: "run-source-control-action";
      providerId: string;
      action: PluginSourceControlAction;
      requestId: string;
    }
  | {
      type: "parse-structured-view";
      viewerId: string;
      request: PluginStructuredViewerParseRequest;
      requestId: string;
    }
  | {
      type: "parse-kanban-board";
      providerId: string;
      request: PluginKanbanBoardRequest;
      requestId: string;
    }
  | {
      type: "edit-kanban-board";
      providerId: string;
      request: PluginKanbanEditRequest;
      requestId: string;
    }
  | {
      type: "index-note-graph";
      providerId: string;
      request: PluginNoteGraphIndexRequest;
      requestId: string;
    }
  | {
      type: "query-note-graph";
      providerId: string;
      request: PluginNoteGraphQuery;
      requestId: string;
    }
  | {
      type: "index-task-list";
      providerId: string;
      request: PluginTaskListIndexRequest;
      requestId: string;
    }
  | {
      type: "query-task-list";
      providerId: string;
      request: PluginTaskListQuery;
      requestId: string;
    }
  | {
      type: "toggle-task-list-item";
      providerId: string;
      request: PluginTaskListToggleRequest;
      requestId: string;
    }
  | { type: "note-event"; event: PluginNoteEvent }
  | {
      type: "project-context-change";
      event: PluginProjectContextChangeEvent;
    }
  | { type: "deactivate"; requestId: string }
  | {
      type: "host-response";
      requestId: string;
      value?: unknown;
      error?: string;
    };

export type PluginRuntimeMessage =
  | ({ type: "register-tool" } & PluginToolRegistration)
  | { type: "unregister-tool"; id: string }
  | { type: "tool-parse-result"; requestId: string; result?: PluginToolParseResult; error?: string }
  | ({ type: "register-sensitive-tool" } & PluginSensitiveToolRegistration)
  | { type: "unregister-sensitive-tool"; id: string }
  | ({ type: "register-authoring" } & PluginAuthoringRegistration)
  | { type: "unregister-authoring"; id: string }
  | { type: "authoring-result"; requestId: string; result?: PluginAuthoringResult; error?: string }
  | ({ type: "register-clocks" } & Omit<PluginClockContribution, "pluginId">)
  | { type: "unregister-clocks"; id: string }
  | { type: "clock-result"; requestId: string; model?: PluginClockModel; error?: string }
  | ({ type: "register-time-tracking" } & Omit<PluginTimeTrackingContribution, "pluginId">)
  | { type: "unregister-time-tracking"; id: string }
  | { type: "time-tracking-result"; requestId: string; model?: PluginTimeTrackingModel; error?: string }
  | ({ type: "register-code-intelligence" } & Omit<PluginCodeContribution, "pluginId">)
  | { type: "unregister-code-intelligence"; id: string }
  | { type: "code-result"; requestId: string; result?: PluginCodeResult; error?: string }
  | {
      type: "register-reminders";
      id: string;
      title: string;
      defaultSnoozeMinutes: number;
    }
  | { type: "unregister-reminders"; id: string }
  | {
      type: "reminder-targets-result";
      requestId: string;
      model?: PluginReminderTargetsModel;
      error?: string;
    }
  | {
      type: "reminder-query-result";
      requestId: string;
      model?: PluginReminderModel;
      error?: string;
    }
  | {
      type: "reminder-mutation-result";
      requestId: string;
      model?: PluginReminderModel;
      error?: string;
    }
  | { type: "register-calendar"; id: string; title: string; views?: PluginCalendarView[] }
  | { type: "unregister-calendar"; id: string }
  | { type: "register-text-sorter"; id: string; title: string; notePath: string }
  | { type: "unregister-text-sorter"; id: string }
  | {
      type: "text-sorter-result";
      requestId: string;
      result?: PluginTextSorterResult;
      error?: string;
    }
  | {
      type: "calendar-result";
      requestId: string;
      model?: PluginCalendarModel;
      error?: string;
    }
  | { type: "ready" }
  | { type: "activated" }
  | { type: "deactivated"; requestId: string; error?: string }
  | { type: "activation-error"; error: string }
  | { type: "runtime-error"; error: string }
  /** The worker refused one host request. Only that request fails. */
  | { type: "request-rejected"; requestId: string; error: string }
  | { type: "register-command"; id: string; title: string }
  | { type: "unregister-command"; id: string }
  | { type: "register-sidebar"; id: string; title: string; content: string }
  | { type: "unregister-sidebar"; id: string }
  | { type: "register-status"; id: string; text: string }
  | { type: "unregister-status"; id: string }
  | {
      type: "register-decoration";
      id: string;
      pattern: string;
      style: "highlight" | "warning" | "muted";
      caseSensitive: boolean;
    }
  | { type: "unregister-decoration"; id: string }
  | { type: "register-emoji-picker"; picker: PluginEmojiPicker }
  | { type: "unregister-emoji-picker"; id: string }
  | {
      type: "register-structured-viewer";
      id: string;
      title: string;
      extensions: string[];
    }
  | { type: "unregister-structured-viewer"; id: string }
  | {
      type: "register-kanban-board";
      id: string;
      title: string;
      fileSuffixes: string[];
      defaultFileName: string;
      sourceFormats?: PluginKanbanSourceFormat[];
    }
  | { type: "unregister-kanban-board"; id: string }
  | {
      type: "register-note-graph";
      id: string;
      title: string;
    }
  | { type: "unregister-note-graph"; id: string }
  | {
      type: "register-task-list";
      id: string;
      title: string;
    }
  | { type: "unregister-task-list"; id: string }
  | {
      type: "register-diagram-renderer";
      id: string;
      title: string;
      languages: string[];
    }
  | { type: "unregister-diagram-renderer"; id: string }
  | {
      type: "register-source-control";
      id: string;
      title: string;
      model: PluginSourceControlViewModel;
    }
  | {
      type: "update-source-control";
      id: string;
      model: PluginSourceControlViewModel;
    }
  | { type: "unregister-source-control"; id: string }
  | {
      type: "register-automatic-local-commit";
      schedule: PluginAutomaticLocalCommitPayload;
    }
  | {
      type: "update-automatic-local-commit";
      schedule: PluginAutomaticLocalCommitPayload;
    }
  | { type: "unregister-automatic-local-commit"; id: string }
  | {
      type: "host-request";
      requestId: string;
      operation: string;
      actionId?: string;
      key?: string;
      value?: unknown;
      /** Caller-generated ID for a cancellable native operation. */
      operationId?: string;
    }
  | { type: "command-result"; requestId: string; error?: string }
  | {
      type: "source-control-action-result";
      requestId: string;
      error?: string;
    }
  | {
      type: "structured-view-result";
      requestId: string;
      model?: PluginStructuredViewModel;
      error?: string;
    }
  | {
      type: "kanban-board-result";
      requestId: string;
      model?: PluginKanbanBoardModel;
      error?: string;
    }
  | {
      type: "kanban-edit-result";
      requestId: string;
      result?: PluginKanbanEditResult;
      error?: string;
    }
  | {
      type: "note-graph-index-result";
      requestId: string;
      error?: string;
    }
  | {
      type: "note-graph-query-result";
      requestId: string;
      model?: PluginNoteGraphModel;
      error?: string;
    }
  | {
      type: "task-list-index-result";
      requestId: string;
      error?: string;
    }
  | {
      type: "task-list-query-result";
      requestId: string;
      model?: PluginTaskListModel;
      error?: string;
    }
  | {
      type: "task-list-toggle-result";
      requestId: string;
      result?: PluginTaskListToggleResult;
      error?: string;
    }
  | {
      type: "log";
      level: "debug" | "info" | "warn" | "error";
      message: string;
      details?: Record<string, unknown>;
    };

export function isPluginRuntimeMessage(
  value: unknown,
): value is PluginRuntimeMessage {
  if (!isRecord(value) || typeof value.type !== "string") {
    return false;
  }
  switch (value.type) {
    case "register-tool":
      return isToolRegistration(value);
    case "unregister-tool":
      return typeof value.id === "string";
    case "tool-parse-result":
      return typeof value.requestId === "string" &&
        ((typeof value.error === "string" && value.result === undefined) ||
          (value.error === undefined && isToolParseResult(value.result)));
    case "register-sensitive-tool":
      return isPluginSensitiveToolRegistration(value);
    case "unregister-sensitive-tool":
      return typeof value.id === "string" && Object.keys(value).every((key) => key === "type" || key === "id");
    case "register-authoring":
      return isPluginAuthoringRegistration(value);
    case "unregister-authoring":
      return typeof value.id === "string";
    case "authoring-result":
      return typeof value.requestId === "string" &&
        (typeof value.error === "string" && value.result === undefined ||
          value.error === undefined && isPluginAuthoringResult(value.result));
    case "register-code-intelligence":
      return isPluginCodeRegistration(value);
    case "unregister-code-intelligence":
      return typeof value.id === "string";
    case "code-result":
      return typeof value.requestId === "string" &&
        ((typeof value.error === "string" && value.result === undefined) ||
          (value.error === undefined && isPluginCodeResult(value.result)));
    case "ready":
    case "activated":
      return true;
    case "request-rejected":
      return typeof value.requestId === "string" && typeof value.error === "string";
    case "activation-error":
    case "runtime-error":
      return typeof value.error === "string";
    case "deactivated":
    case "command-result":
    case "source-control-action-result":
    case "note-graph-index-result":
    case "task-list-index-result":
      return (
        typeof value.requestId === "string" &&
        (value.error === undefined || typeof value.error === "string")
      );
    case "structured-view-result":
      return (
        typeof value.requestId === "string" &&
        (value.error === undefined || typeof value.error === "string") &&
        ((value.error !== undefined && value.model === undefined) ||
          (value.error === undefined &&
            isPluginStructuredViewModel(value.model)))
      );
    case "kanban-board-result":
      return (
        typeof value.requestId === "string" &&
        (value.error === undefined || typeof value.error === "string") &&
        ((value.error !== undefined && value.model === undefined) ||
          (value.error === undefined &&
            isPluginKanbanBoardModel(value.model)))
      );
    case "kanban-edit-result":
      return (
        typeof value.requestId === "string" &&
        (value.error === undefined || typeof value.error === "string") &&
        ((value.error !== undefined && value.result === undefined) ||
          (value.error === undefined &&
            isPluginKanbanEditResult(value.result)))
      );
    case "note-graph-query-result":
      return (
        typeof value.requestId === "string" &&
        (value.error === undefined || typeof value.error === "string") &&
        ((value.error !== undefined && value.model === undefined) ||
          (value.error === undefined && isPluginNoteGraphModel(value.model)))
      );
    case "task-list-query-result":
      return (
        typeof value.requestId === "string" &&
        (value.error === undefined || typeof value.error === "string") &&
        ((value.error !== undefined && value.model === undefined) ||
          (value.error === undefined && isPluginTaskListModel(value.model)))
      );
    case "reminder-targets-result":
      return (
        typeof value.requestId === "string" &&
        (value.error === undefined || typeof value.error === "string") &&
        ((value.error !== undefined && value.model === undefined) ||
          (value.error === undefined &&
            isPluginReminderTargetsModel(value.model)))
      );
    case "clock-result":
      return typeof value.requestId === "string" &&
        ((typeof value.error === "string" && value.model === undefined) ||
          (value.error === undefined && isPluginClockModel(value.model)));
    case "register-clocks":
      return isPluginClockRegistration(value);
    case "unregister-clocks":
      return typeof value.id === "string";
    case "time-tracking-result":
      return (
        typeof value.requestId === "string" &&
        ((typeof value.error === "string" && value.model === undefined) ||
          (value.error === undefined && isPluginTimeTrackingModel(value.model)))
      );
    case "register-time-tracking":
      return isPluginTimeTrackingRegistration(value);
    case "unregister-time-tracking":
      return typeof value.id === "string";
    case "reminder-query-result":
    case "reminder-mutation-result":
      return (
        typeof value.requestId === "string" &&
        (value.error === undefined || typeof value.error === "string") &&
        ((value.error !== undefined && value.model === undefined) ||
          (value.error === undefined && isPluginReminderModel(value.model)))
      );
    case "task-list-toggle-result":
      return (
        typeof value.requestId === "string" &&
        (value.error === undefined || typeof value.error === "string") &&
        ((value.error !== undefined && value.result === undefined) ||
          (value.error === undefined &&
            isPluginTaskListToggleResult(value.result)))
      );
    case "calendar-result":
      return (
        typeof value.requestId === "string" &&
        ((typeof value.error === "string" && value.model === undefined) ||
          (value.error === undefined && isPluginCalendarModel(value.model)))
      );
    case "text-sorter-result":
      return (
        typeof value.requestId === "string" &&
        ((typeof value.error === "string" && value.result === undefined) ||
          (value.error === undefined && isPluginTextSorterResult(value.result)))
      );
    case "register-text-sorter":
      return isPluginTextSorterRegistration(value);
    case "unregister-text-sorter":
      return typeof value.id === "string";
    case "register-calendar":
      return isPluginCalendarRegistration(value);
    case "unregister-calendar":
      return typeof value.id === "string";
    case "register-reminders":
      return isPluginReminderRegistration(value);
    case "unregister-reminders":
      return typeof value.id === "string";
    case "register-command":
      return typeof value.id === "string" && typeof value.title === "string";
    case "unregister-command":
      return typeof value.id === "string";
    case "register-sidebar":
      return (
        typeof value.id === "string" &&
        typeof value.title === "string" &&
        typeof value.content === "string"
      );
    case "unregister-sidebar":
      return typeof value.id === "string";
    case "register-status":
      return typeof value.id === "string" && typeof value.text === "string";
    case "unregister-status":
      return typeof value.id === "string";
    case "register-decoration":
      return (
        typeof value.id === "string" &&
        typeof value.pattern === "string" &&
        ["highlight", "warning", "muted"].includes(String(value.style)) &&
        typeof value.caseSensitive === "boolean"
      );
    case "unregister-decoration":
      return typeof value.id === "string";
    case "register-emoji-picker":
      return isPluginEmojiPicker(value.picker);
    case "unregister-emoji-picker":
      return typeof value.id === "string";
    case "register-structured-viewer":
      return isPluginStructuredViewerRegistration(value);
    case "unregister-structured-viewer":
      return typeof value.id === "string";
    case "register-kanban-board":
      return isPluginKanbanRegistration(value);
    case "unregister-kanban-board":
      return typeof value.id === "string";
    case "register-note-graph":
      return isPluginNoteGraphRegistration(value);
    case "unregister-note-graph":
      return typeof value.id === "string";
    case "register-task-list":
      return isPluginTaskListRegistration(value);
    case "unregister-task-list":
      return typeof value.id === "string";
    case "register-diagram-renderer":
      return isPluginDiagramRendererRegistration(value);
    case "unregister-diagram-renderer":
      return typeof value.id === "string";
    case "register-source-control":
      return (
        typeof value.id === "string" &&
        typeof value.title === "string" &&
        isPluginSourceControlViewModel(value.model)
      );
    case "update-source-control":
      return (
        typeof value.id === "string" &&
        isPluginSourceControlViewModel(value.model)
      );
    case "unregister-source-control":
      return typeof value.id === "string";
    case "register-automatic-local-commit":
    case "update-automatic-local-commit":
      return isPluginAutomaticLocalCommitPayload(value.schedule);
    case "unregister-automatic-local-commit":
      return typeof value.id === "string";
    case "host-request":
      return (
        typeof value.requestId === "string" &&
        typeof value.operation === "string" &&
        (value.key === undefined || typeof value.key === "string") &&
        (value.actionId === undefined || typeof value.actionId === "string") &&
        (value.operationId === undefined ||
          typeof value.operationId === "string")
      );
    case "log":
      return (
        ["debug", "info", "warn", "error"].includes(String(value.level)) &&
        typeof value.message === "string"
      );
    default:
      return false;
  }
}

export function isPluginHostMessage(value: unknown): value is PluginHostMessage {
  if (!isRecord(value) || typeof value.type !== "string") {
    return false;
  }
  switch (value.type) {
    case "parse-tool-output":
      return typeof value.providerId === "string" && typeof value.requestId === "string" &&
        isToolParseRequest(value.request);
    case "authoring-request":
      return typeof value.providerId === "string" && typeof value.requestId === "string" &&
        isPluginAuthoringRequest(value.request);
    case "code-request":
      return typeof value.providerId === "string" && typeof value.requestId === "string" && isPluginCodeRequest(value.request);
    case "cancel-code-request":
      return typeof value.requestId === "string";
    case "activate":
      return (
        (value.projectContext === undefined ||
          value.projectContext === null ||
          isProjectContext(value.projectContext)) &&
        (value.repositories === undefined ||
          isArrayOf(value.repositories, isProjectRepositoryContext))
      );
    case "run-command":
      return (
        typeof value.commandId === "string" &&
        typeof value.requestId === "string"
      );
    case "run-source-control-action":
      return (
        typeof value.providerId === "string" &&
        typeof value.requestId === "string" &&
        isPluginSourceControlAction(value.action)
      );
    case "parse-structured-view":
      return (
        typeof value.viewerId === "string" &&
        typeof value.requestId === "string" &&
        isStructuredViewerParseRequest(value.request)
      );
    case "parse-kanban-board":
      return (
        typeof value.providerId === "string" &&
        typeof value.requestId === "string" &&
        isPluginKanbanBoardRequest(value.request)
      );
    case "edit-kanban-board":
      return (
        typeof value.providerId === "string" &&
        typeof value.requestId === "string" &&
        isPluginKanbanEditRequest(value.request)
      );
    case "index-note-graph":
      return (
        typeof value.providerId === "string" &&
        typeof value.requestId === "string" &&
        isPluginNoteGraphIndexRequest(value.request)
      );
    case "query-note-graph":
      return (
        typeof value.providerId === "string" &&
        typeof value.requestId === "string" &&
        isPluginNoteGraphQuery(value.request)
      );
    case "index-task-list":
      return (
        typeof value.providerId === "string" &&
        typeof value.requestId === "string" &&
        isPluginTaskListIndexRequest(value.request)
      );
    case "query-task-list":
      return (
        typeof value.providerId === "string" &&
        typeof value.requestId === "string" &&
        isPluginTaskListQuery(value.request)
      );
    case "toggle-task-list-item":
      return (
        typeof value.providerId === "string" &&
        typeof value.requestId === "string" &&
        isPluginTaskListToggleRequest(value.request)
      );
    case "clock-request":
      return typeof value.providerId === "string" && typeof value.requestId === "string" &&
        isPluginClockRequest(value.request);
    case "time-tracking-request":
      return (
        typeof value.providerId === "string" &&
        typeof value.requestId === "string" &&
        isPluginTimeTrackingRequest(value.request)
      );
    case "sort-text":
      return (
        typeof value.providerId === "string" &&
        typeof value.requestId === "string" &&
        isPluginTextSorterRequest(value.request)
      );
    case "query-calendar":
      return (
        typeof value.providerId === "string" &&
        typeof value.requestId === "string" &&
        isPluginCalendarRequest(value.request)
      );
    case "parse-reminder-targets":
      return (
        typeof value.providerId === "string" &&
        typeof value.requestId === "string" &&
        isPluginReminderTargetsRequest(value.request)
      );
    case "query-reminders":
      return (
        typeof value.providerId === "string" &&
        typeof value.requestId === "string" &&
        isPluginReminderQuery(value.request)
      );
    case "mutate-reminders":
      return (
        typeof value.providerId === "string" &&
        typeof value.requestId === "string" &&
        isPluginReminderMutationRequest(value.request)
      );
    case "note-event":
      return (
        isRecord(value.event) &&
        typeof value.event.path === "string" &&
        ["opened", "changed", "saved", "closed"].includes(
          String(value.event.kind),
        )
      );
    case "project-context-change":
      return (
        isRecord(value.event) &&
        isNullableProjectContext(value.event.previous) &&
        isNullableProjectContext(value.event.current) &&
        (value.event.repositories === undefined ||
          isArrayOf(value.event.repositories, isProjectRepositoryContext)) &&
        typeof value.event.workspaceChanged === "boolean"
      );
    case "deactivate":
      return typeof value.requestId === "string";
    case "host-response":
      return (
        typeof value.requestId === "string" &&
        (value.error === undefined || typeof value.error === "string")
      );
    default:
      return false;
  }
}

function isStructuredViewerParseRequest(
  value: unknown,
): value is PluginStructuredViewerParseRequest {
  return (
    isRecord(value) &&
    typeof value.path === "string" &&
    (value.format === "json" || value.format === "yaml") &&
    typeof value.source === "string"
  );
}

export function isPluginSourceControlAction(
  value: unknown,
): value is PluginSourceControlAction {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    (value.values === undefined ||
      (isRecord(value.values) &&
        Object.values(value.values).every(
          (entry) =>
            typeof entry === "string" ||
            typeof entry === "boolean" ||
            (typeof entry === "number" && Number.isFinite(entry)),
        )))
  );
}

export function isPluginSourceControlViewModel(
  value: unknown,
): value is PluginSourceControlViewModel {
  if (
    !isRecord(value) ||
    !isRepository(value.repository) ||
    !isArrayOf(value.resourceGroups, isResourceGroup) ||
    !isArrayOf(value.branches, isBranch) ||
    !isArrayOf(value.remotes, isRemote) ||
    !isArrayOf(value.history, isHistoryEntry) ||
    !isHistoryPage(value.historyPage) ||
    !isCommitDetail(value.commitDetail) ||
    !isArrayOf(value.diffFiles, isDiffFile) ||
    !isDiffSource(value.diffSource) ||
    !isArrayOf(value.conflicts, isConflict) ||
    !isConflictDetail(value.conflictDetail) ||
    !isOperationProgress(value.operationProgress) ||
    !isOperationPlan(value.operationPlan) ||
    !isRecovery(value.recovery) ||
    !isRemoteAccess(value.remoteAccess) ||
    !isPendingBranchSwitch(value.pendingBranchSwitch) ||
    !isRecord(value.selectedView)
  ) {
    return false;
  }
  if (value.selectedTab === "changes") {
    return (
      value.selectedView.kind === "repository" ||
      ((value.selectedView.kind === "diff" ||
        value.selectedView.kind === "conflict") &&
        typeof value.selectedView.path === "string")
    );
  }
  if (value.selectedTab === "history") {
    return (
      value.selectedView.kind === "history" ||
      (value.selectedView.kind === "commit" &&
        typeof value.selectedView.commitId === "string") ||
      (value.selectedView.kind === "diff" &&
        typeof value.selectedView.path === "string" &&
        typeof value.selectedView.commitId === "string")
    );
  }
  return (
    value.selectedTab === "branches" &&
    (value.selectedView.kind === "branches" ||
      value.selectedView.kind === "remotes")
  );
}

function isRepository(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.repositoryId === "string" &&
    typeof value.label === "string" &&
    typeof value.initialized === "boolean" &&
    isNullableString(value.branch) &&
    isNullableString(value.upstream) &&
    isNonNegativeInteger(value.ahead) &&
    isNonNegativeInteger(value.behind) &&
    (value.latestCommit === null || isCommitSummary(value.latestCommit)) &&
    typeof value.busy === "boolean" &&
    (value.busyMessage === undefined || typeof value.busyMessage === "string") &&
    (value.activeOperationId === undefined ||
      typeof value.activeOperationId === "string")
  );
}

function isCommitSummary(value: unknown): boolean {
  return (
    isRecord(value) &&
    ["id", "shortId", "summary", "authorName", "authoredAt"].every(
      (key) => typeof value[key] === "string",
    )
  );
}

function isResourceGroup(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.kind === "string" &&
    ["staged", "unstaged", "untracked", "conflicted", "ignored"].includes(
      value.kind,
    ) &&
    typeof value.label === "string" &&
    isArrayOf(value.resources, isResource)
  );
}

function isResource(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.path === "string" &&
    isResourceStatus(value.status) &&
    isNonNegativeInteger(value.additions) &&
    isNonNegativeInteger(value.deletions) &&
    typeof value.binary === "boolean" &&
    (value.lineCountsKnown === undefined || typeof value.lineCountsKnown === "boolean")
  );
}

function isBranch(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    typeof value.current === "boolean" &&
    typeof value.remote === "boolean" &&
    isNullableString(value.upstream) &&
    isNonNegativeInteger(value.ahead) &&
    isNonNegativeInteger(value.behind)
  );
}

function isRemoteAccess(value: unknown): boolean {
  return (
    isRecord(value) &&
    (value.pullStrategy === undefined || isPullStrategy(value.pullStrategy)) &&
    typeof value.authMode === "string" &&
    ["system", "public", "ssh-agent", "github-https"].includes(
      value.authMode,
    ) &&
    typeof value.cloneAvailable === "boolean" &&
    typeof value.githubAvailable === "boolean" &&
    isArrayOf(value.repositories, isRepositoryChoice) &&
    (value.cleanup === null || isCloneCleanup(value.cleanup)) &&
    (value.review === null || isOperationReview(value.review))
  );
}

function isRepositoryChoice(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.nameWithOwner === "string" &&
    typeof value.httpsUrl === "string" &&
    typeof value.sshUrl === "string" &&
    isNullableString(value.defaultBranch) &&
    typeof value.private === "boolean"
  );
}

function isCloneCleanup(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.token === "string" &&
    typeof value.label === "string"
  );
}

function isOperationReview(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.operation === "string" &&
    typeof value.outcome === "string" &&
    ["succeeded", "failed", "cancelled"].includes(value.outcome) &&
    typeof value.summary === "string" &&
    isNullableString(value.detail) &&
    (value.files === undefined ||
      (Array.isArray(value.files) &&
        value.files.length <= PLUGIN_SOURCE_CONTROL_MAX_FILE_STATS &&
        value.files.every(isFileStat))) &&
    (value.retryActionId === undefined ||
      typeof value.retryActionId === "string")
  );
}

function isFileStat(value: unknown): boolean {
  const isPath = (path: unknown) =>
    typeof path === "string" && path.length > 0 && path.length <= 4096;
  return (
    isRecord(value) &&
    isPath(value.path) &&
    (value.previousPath === null || isPath(value.previousPath)) &&
    isNonNegativeInteger(value.additions) &&
    isNonNegativeInteger(value.deletions) &&
    typeof value.binary === "boolean"
  );
}

function isRemote(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.name === "string" &&
    isNullableString(value.fetchUrl) &&
    isNullableString(value.pushUrl)
  );
}

function isHistoryEntry(value: unknown): boolean {
  return (
    isCommitSummary(value) &&
    isRecord(value) &&
    isArrayOf(value.parentIds, isString) &&
    isArrayOf(value.refs, isString)
  );
}

/**
 * A history page describes the bounded window a provider read. Both counts are
 * whole numbers, so a surface cannot be asked to render a page of unknown or
 * negative size.
 */
function isHistoryPage(value: unknown): boolean {
  return (
    isRecord(value) &&
    isNonNegativeInteger(value.pageIndex) &&
    isNonNegativeInteger(value.pageSize) &&
    typeof value.hasPrevious === "boolean" &&
    typeof value.hasNext === "boolean" &&
    typeof value.loading === "boolean" &&
    isNullableString(value.error)
  );
}

function isCommitDetail(value: unknown): boolean {
  if (value === null) {
    return true;
  }
  return (
    isRecord(value) &&
    isHistoryEntry(value.commit) &&
    isArrayOf(value.files, isDiffFile) &&
    isNullableString(value.limitation)
  );
}

/**
 * Which comparison produced the diff a model carries. Only the two directions
 * the host can apply a hunk in, and a commit that names the exact revision it
 * came from, are accepted.
 */
function isDiffSource(value: unknown): boolean {
  if (value === null) {
    return true;
  }
  if (!isRecord(value)) {
    return false;
  }
  return (
    value.kind === "worktree" ||
    value.kind === "index" ||
    (value.kind === "commit" && typeof value.commitId === "string")
  );
}

function isDiffFile(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.path === "string" &&
    isNullableString(value.previousPath) &&
    isResourceStatus(value.status) &&
    isNonNegativeInteger(value.additions) &&
    isNonNegativeInteger(value.deletions) &&
    typeof value.binary === "boolean" &&
    isArrayOf(value.hunks, isDiffHunk)
  );
}

function isDiffHunk(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.header === "string" &&
    isNonNegativeInteger(value.oldStart) &&
    isNonNegativeInteger(value.oldLines) &&
    isNonNegativeInteger(value.newStart) &&
    isNonNegativeInteger(value.newLines) &&
    isArrayOf(value.lines, isDiffLine)
  );
}

function isDiffLine(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.kind === "string" &&
    ["context", "addition", "deletion"].includes(value.kind) &&
    isNullableNonNegativeInteger(value.oldLineNumber) &&
    isNullableNonNegativeInteger(value.newLineNumber) &&
    typeof value.content === "string"
  );
}

function isConflict(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.path === "string" &&
    isResourceStatus(value.status) &&
    typeof value.oursLabel === "string" &&
    typeof value.theirsLabel === "string" &&
    isNullableString(value.baseLabel)
  );
}

const ADVANCED_OPERATIONS = ["merge", "rebase", "cherry-pick", "revert"];
const CONFLICT_SIDES = ["base", "ours", "theirs"];

/**
 * The conflict a provider has open. Every side is described structurally, and
 * every chunk carries the three recorded sides as line arrays, so a surface
 * renders text a provider read out of the index and nothing else.
 */
function isConflictDetail(value: unknown): boolean {
  if (value === null) {
    return true;
  }
  return (
    isRecord(value) &&
    typeof value.path === "string" &&
    (value.operation === null ||
      (typeof value.operation === "string" &&
        ADVANCED_OPERATIONS.includes(value.operation))) &&
    typeof value.binary === "boolean" &&
    typeof value.encrypted === "boolean" &&
    isConflictSide(value.base, "base") &&
    isConflictSide(value.ours, "ours") &&
    isConflictSide(value.theirs, "theirs") &&
    isArrayOf(value.chunks, isConflictChunk) &&
    isNullableString(value.result) &&
    typeof value.unsavedResult === "boolean" &&
    isNonNegativeInteger(value.unresolvedChunks) &&
    typeof value.wholeSideOnly === "boolean" &&
    isNullableString(value.limitation) &&
    isNullableString(value.status) &&
    isNullableString(value.error) &&
    typeof value.loading === "boolean"
  );
}

function isConflictSide(value: unknown, side: string): boolean {
  return (
    isRecord(value) &&
    value.side === side &&
    typeof value.label === "string" &&
    typeof value.present === "boolean" &&
    isNullableString(value.text) &&
    isNonNegativeInteger(value.byteLength)
  );
}

function isConflictChunk(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.kind === "string" &&
    ["stable", "resolved", "conflict"].includes(value.kind) &&
    isArrayOf(value.base, isText) &&
    isArrayOf(value.ours, isText) &&
    isArrayOf(value.theirs, isText) &&
    (value.choice === null ||
      (typeof value.choice === "string" &&
        CONFLICT_SIDES.includes(value.choice))) &&
    typeof value.automatic === "boolean"
  );
}

/**
 * The operation Git reports is in progress. Only the four operations Denote
 * can resume are accepted, so a model can never ask the host to offer Continue
 * for something Denote does not run.
 */
function isOperationProgress(value: unknown): boolean {
  if (value === null) {
    return true;
  }
  return (
    isRecord(value) &&
    typeof value.operation === "string" &&
    ADVANCED_OPERATIONS.includes(value.operation) &&
    typeof value.summary === "string" &&
    isArrayOf(value.conflictedPaths, isText) &&
    typeof value.continueAvailable === "boolean" &&
    isNullableString(value.continueUnavailableReason) &&
    typeof value.skipAvailable === "boolean" &&
    typeof value.abortAvailable === "boolean"
  );
}

/** One prepared operation that is waiting for an explicit answer. */
function isOperationPlan(value: unknown): boolean {
  if (value === null) {
    return true;
  }
  return (
    isRecord(value) &&
    typeof value.operation === "string" &&
    ADVANCED_OPERATIONS.includes(value.operation) &&
    typeof value.source === "string" &&
    isNullableString(value.sourceDetail) &&
    isNullableString(value.currentBranch) &&
    typeof value.risk === "string" &&
    ["creates-commit", "may-conflict", "rewrites-history"].includes(
      value.risk,
    ) &&
    typeof value.summary === "string" &&
    isArrayOf(value.affectedPaths, isText) &&
    isNullableString(value.affectedPathsLimitation) &&
    typeof value.startActionId === "string" &&
    typeof value.cancelActionId === "string"
  );
}

/**
 * A pending branch switch names the exact ref, the exact paths it would
 * disturb, and the three action IDs a surface may return. Anything else is
 * rejected, so a model can never ask the host to render an unstructured
 * prompt.
 */
function isPendingBranchSwitch(value: unknown): boolean {
  if (value === null) {
    return true;
  }
  return (
    isRecord(value) &&
    typeof value.operation === "string" &&
    ["checkout", ...ADVANCED_OPERATIONS].includes(value.operation) &&
    typeof value.target === "string" &&
    (value.localBranch === null || typeof value.localBranch === "string") &&
    (value.fromBranch === null || typeof value.fromBranch === "string") &&
    isArrayOf(value.stagedPaths, isText) &&
    isArrayOf(value.unstagedPaths, isText) &&
    isArrayOf(value.untrackedPaths, isText) &&
    typeof value.commitAvailable === "boolean" &&
    typeof value.stashAvailable === "boolean" &&
    (value.stashUnavailableReason === null ||
      typeof value.stashUnavailableReason === "string") &&
    typeof value.commitActionId === "string" &&
    typeof value.stashActionId === "string" &&
    typeof value.cancelActionId === "string"
  );
}

function isText(value: unknown): boolean {
  return typeof value === "string";
}

function isRecovery(value: unknown): boolean {  if (!isRecord(value)) {
    return false;
  }
  if (value.state === "idle") {
    return true;
  }
  if (
    (value.state !== "running" && value.state !== "failed") ||
    typeof value.operationId !== "string" ||
    typeof value.message !== "string"
  ) {
    return false;
  }
  return (
    value.state === "running" ||
    ((value.retryActionId === undefined ||
      typeof value.retryActionId === "string") &&
      (value.dismissActionId === undefined ||
        typeof value.dismissActionId === "string") &&
      (value.remoteSync === undefined || isRemoteSyncRecovery(value.remoteSync)))
  );
}

function isPullStrategy(value: unknown): boolean {
  return value === "merge" || value === "rebase" || value === "fast-forward-only";
}

function isRemoteSyncRecovery(value: unknown): boolean {
  const target = (name: unknown) => typeof name === "string" && name.length > 0 &&
    name.length <= 255 && !name.startsWith("-") && !/[\u0000-\u001f\u007f]/.test(name);
  return isRecord(value) && (value.reason === "remote-ahead" || value.reason === "diverged") &&
    target(value.remote) && target(value.branch) && target(value.localBranch) && isPullStrategy(value.pullStrategy);
}

function isResourceStatus(value: unknown): boolean {
  return (
    typeof value === "string" &&
    [
      "added",
      "modified",
      "deleted",
      "renamed",
      "copied",
      "type-changed",
      "unmerged",
      "unknown",
    ].includes(value)
  );
}

function isProjectContext(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.projectId === "string" &&
    typeof value.rootPath === "string"
  );
}

function isProjectRepositoryContext(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.repositoryId === "string" &&
    value.repositoryId.length > 0 &&
    (value.projectId === null ||
      (typeof value.projectId === "string" && value.projectId.length > 0)) &&
    typeof value.label === "string" &&
    value.label.length > 0
  );
}

function isNullableProjectContext(value: unknown): boolean {
  return value === null || isProjectContext(value);
}

function isArrayOf(
  value: unknown,
  predicate: (entry: unknown) => boolean,
): boolean {
  return Array.isArray(value) && value.every(predicate);
}

function isString(value: unknown): boolean {
  return typeof value === "string";
}

function isNullableString(value: unknown): boolean {
  return value === null || typeof value === "string";
}

function isNonNegativeInteger(value: unknown): boolean {
  return (
    typeof value === "number" && Number.isSafeInteger(value) && value >= 0
  );
}

function isNullableNonNegativeInteger(value: unknown): boolean {
    return value === null || isNonNegativeInteger(value);
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
