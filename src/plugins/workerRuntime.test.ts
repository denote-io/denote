import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import catalogJson from "../../plugins/catalog.json";
import type {
  PluginCalendarModel,
  PluginCalendarView,
  PluginKanbanBoardModel,
  PluginKanbanEdit,
  PluginKanbanEditResult,
  PluginKanbanSourceFormat,
  PluginGitResult,
  PluginEmojiPicker,
  PluginNoteGraphModel,
  PluginReminderModel,
  PluginReminderTargetsModel,
  PluginSourceControlViewModel,
  PluginStructuredViewModel,
  PluginTaskListModel,
  PluginTextSorterRegistration,
  PluginTaskListToggleResult,
  PluginAuthoringRegistration,
} from "@denote/plugin-sdk";
import { assertValidPluginCatalogEntry } from "../lib/pluginCatalog";
import type { PluginView } from "../types";
import { api } from "../lib/api";
import { PluginWorkerRuntime } from "./workerRuntime";

vi.mock("../lib/api", () => ({
  api: {
    readPluginEntrypoint: vi.fn(),
    getPluginSettings: vi.fn(),
    pluginStorageGet: vi.fn(),
    pluginStorageSet: vi.fn(),
    pluginStorageDelete: vi.fn(),
    pluginStorageClear: vi.fn(),
    pluginSecretGet: vi.fn(),
    pluginSecretSet: vi.fn(),
    pluginSecretDelete: vi.fn(),
    pluginProcessRequest: vi.fn(),
    pluginGitRequest: vi.fn(),
    pluginGithubListRepositories: vi.fn(),
    pluginGitCloneVault: vi.fn(),
    pluginGitCleanFailedClone: vi.fn(),
    startCodeSession: vi.fn(),
    codeProtocol: vi.fn(),
    stopCodeSessions: vi.fn(async () => {}),
    stopSensitiveTools: vi.fn(async () => {}),
  },
  errorMessage: (error: unknown) =>
    error instanceof Error ? error.message : String(error),
}));

const catalogValue: unknown = catalogJson[0];
assertValidPluginCatalogEntry(catalogValue);
const catalog = catalogValue;
const GIT_OPERATION_ID = "11111111-2222-4333-8444-555555555555";
const GIT_CANCEL_ID = "99999999-8888-4777-8666-555555555555";
const emojiPicker: PluginEmojiPicker = {
  id: "denote.reference.emoji",
  title: "Insert emoji",
  entries: [{
    id: "wave", name: "Waving hand", unicode: "\u{1f44b}", category: "People",
    keywords: ["hello"], shortcodes: ["wave"], variants: [],
  }],
  shortcodes: true,
  settingsKeys: { recents: "recents", favorites: "favorites", tone: "tone" },
};
/** Two synthetic vaults. Neither path may ever reach a plugin worker. */
const VAULT_ALPHA = "/synthetic/vault-alpha";
const VAULT_BETA = "/synthetic/vault-beta";
const sourceControlModel: PluginSourceControlViewModel = {
  selectedTab: "changes",
  selectedView: { kind: "repository" },
  repository: {
    repositoryId: "repo-1",
    label: "Synthetic repository",
    initialized: true,
    branch: "main",
    upstream: "origin/main",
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
const structuredViewModel: PluginStructuredViewModel = {
  rootId: "root",
  nodes: [
    {
      id: "root",
      parentId: null,
      label: "Root",
      type: "object",
      depth: 0,
      childCount: 1,
    },
    {
      id: "root/value",
      parentId: "root",
      label: "value",
      type: "number",
      value: "1",
      depth: 1,
      childCount: 0,
    },
  ],
  error: null,
  notices: [],
  truncated: false,
};
const kanbanBoardModel: PluginKanbanBoardModel = {
  title: "Synthetic board",
  columns: [
    {
      id: "column-backlog",
      title: "Backlog",
      cards: [],
    },
  ],
  error: null,
  notices: [],
  canInitialize: false,
};
const kanbanEditResult: PluginKanbanEditResult = {
  source: "updated Kanban source",
  model: kanbanBoardModel,
};
const noteGraphModel: PluginNoteGraphModel = {
  nodes: [
    {
      id: "Alpha.md",
      path: "Alpha.md",
      title: "Alpha",
      tags: [],
      incoming: 0,
      outgoing: 0,
      orphan: true,
      distance: null,
    },
  ],
  edges: [],
  totalNotes: 1,
  matchingNotes: 1,
  totalEdges: 0,
  activeNodeId: null,
  truncated: false,
  notices: [],
};
const taskListModel: PluginTaskListModel = {
  tasks: [
    {
      id: "Plan.md:1:1",
      path: "Plan.md",
      noteTitle: "Plan",
      line: 1,
      text: "Synthetic",
      checked: false,
      headingPath: [],
      tags: [],
      dueDate: null,
      locator: {
        path: "Plan.md",
        sourceLine: "- [ ] Synthetic",
        headingPath: [],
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
};
const taskListToggleResult: PluginTaskListToggleResult = {
  status: "applied",
  source: "- [x] Synthetic",
};

const reminderTargetsModel: PluginReminderTargetsModel = {
  targets: [
    {
      id: "note",
      kind: "note",
      path: "Plan.md",
      noteTitle: "Plan",
      line: null,
      label: "Whole note: Plan",
    },
  ],
  truncated: false,
  notices: [],
};

const reminderModel: PluginReminderModel = {
  reminders: [],
  truncated: false,
  notices: [],
};

class FakePort extends EventTarget {
  peer: FakePort | null = null;
  closed = false;
  messages: unknown[] = [];
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;

  constructor() {
    super();
    // The real pluginWorker.ts installs an `onmessage` handler rather than a
    // listener, so a delivered message has to reach both.
    this.addEventListener("message", (event: Event) => {
      this.onmessage?.(event as MessageEvent<unknown>);
    });
  }

  postMessage(message: unknown) {
    this.messages.push(message);
    queueMicrotask(() => {
      this.peer?.dispatchEvent(new MessageEvent("message", { data: message }));
    });
  }

  start() {}

  close() {
    this.closed = true;
  }
}

class FakeMessageChannel {
  port1 = new FakePort();
  port2 = new FakePort();

  constructor() {
    this.port1.peer = this.port2;
    this.port2.peer = this.port1;
  }
}

class FakeWorker extends EventTarget {
  static authoringOnActivate: PluginAuthoringRegistration | null = null;
  static authoringResult: unknown = { feature: "text-styling", action: "parse", spans: [], notices: [] };
  static instances: FakeWorker[] = [];
  static completeCommands = true;
  static completeReminderQueries = true;
  static commandIdOnActivate = "denote.reference.ping";
  static completeSourceControlActions = true;
  static sourceControlModelOnActivate: PluginSourceControlViewModel | null = null;
  static sourceControlUpdateOnDeactivate: PluginSourceControlViewModel | null = null;
  static messageOnDeactivate: Record<string, unknown> | null = null;
  static sourceControlProviderIdOnActivate = "denote.reference.git";
  static automaticCommitOnActivate: Record<string, unknown> | null = null;
  static emojiPickerOnActivate: PluginEmojiPicker | null = null;
  static structuredViewerOnActivate: {
    id: string;
    title: string;
    extensions: string[];
  } | null = null;
  static structuredViewModel: PluginStructuredViewModel = structuredViewModel;
  static kanbanBoardOnActivate: {
    id: string;
    title: string;
    fileSuffixes: string[];
    defaultFileName: string;
    sourceFormats?: PluginKanbanSourceFormat[];
  } | null = null;
  static kanbanBoardModel: PluginKanbanBoardModel = kanbanBoardModel;
  static kanbanEditResult: PluginKanbanEditResult = kanbanEditResult;
  static noteGraphOnActivate: {
    id: string;
    title: string;
  } | null = null;
  static noteGraphModel: PluginNoteGraphModel = noteGraphModel;
  static taskListOnActivate: {
    id: string;
    title: string;
  } | null = null;
  static taskListModel: PluginTaskListModel = taskListModel;
  static textSorterOnActivate: PluginTextSorterRegistration | null = null;
  static textSorterResult: unknown = null;
  static taskListToggleResult: PluginTaskListToggleResult =
    taskListToggleResult;
  static calendarOnActivate: { id: string; title: string; views?: PluginCalendarView[] } | null = null;
  static calendarModel: PluginCalendarModel = {
    days: [{ date: "2026-09-01", dailyNotePath: "Daily/2026-09-01.md", notes: [] }],
    notices: [], truncated: false,
  };
  static remindersOnActivate: {
    id: string;
    title: string;
    defaultSnoozeMinutes: number;
  } | null = null;
  static timeTrackingOnActivate: { id: string; title: string } | null = null;
  static reminderTargetsModel = reminderTargetsModel;
  static reminderModel = reminderModel;
  static completeNoteGraphIndexes = true;
  static sourceControlActionResultType:
    | "source-control-action-result"
    | "command-result" = "source-control-action-result";
  static failActivationAfterSourceControl = false;
  terminated = false;
  runtimePort: FakePort | null = null;
  received: unknown[] = [];
  connectMessage: unknown = null;

  constructor() {
    super();
    FakeWorker.instances.push(this);
  }

  postMessage(message: unknown, transfer?: Transferable[]) {
    if (!isRecord(message) || message.type !== "connect") {
      return;
    }
    this.connectMessage = message;
    const port = transfer?.[0];
    if (!(port instanceof FakePort)) {
      throw new Error("Missing runtime port.");
    }
    this.runtimePort = port;
    port.addEventListener("message", (event: Event) => {
      const data = (event as MessageEvent<unknown>).data;
      this.received.push(data);
      if (!isRecord(data)) {
        return;
      }
      if (data.type === "activate") {
        if (FakeWorker.authoringOnActivate) port.postMessage({ type: "register-authoring", ...FakeWorker.authoringOnActivate });
        port.postMessage({
          type: "register-command",
          id: FakeWorker.commandIdOnActivate,
          title: "Reference command",
        });
        if (FakeWorker.sourceControlModelOnActivate) {
          port.postMessage({
            type: "register-source-control",
            id: FakeWorker.sourceControlProviderIdOnActivate,
            title: "Git",
            model: FakeWorker.sourceControlModelOnActivate,
          });
        }
        if (FakeWorker.automaticCommitOnActivate) {
          port.postMessage({
            type: "register-automatic-local-commit",
            schedule: FakeWorker.automaticCommitOnActivate,
          });
        }
        if (FakeWorker.emojiPickerOnActivate) {
          port.postMessage({ type: "register-emoji-picker", picker: FakeWorker.emojiPickerOnActivate });
        }
        if (FakeWorker.structuredViewerOnActivate) {
          port.postMessage({
            type: "register-structured-viewer",
            ...FakeWorker.structuredViewerOnActivate,
          });
        }
        if (FakeWorker.kanbanBoardOnActivate) {
          port.postMessage({
            type: "register-kanban-board",
            ...FakeWorker.kanbanBoardOnActivate,
          });
        }
        if (FakeWorker.noteGraphOnActivate) {
          port.postMessage({
            type: "register-note-graph",
            ...FakeWorker.noteGraphOnActivate,
          });
        }
        if (FakeWorker.taskListOnActivate) {
          port.postMessage({
            type: "register-task-list",
            ...FakeWorker.taskListOnActivate,
          });
        }
        if (FakeWorker.textSorterOnActivate) {
          port.postMessage({ type: "register-text-sorter", ...FakeWorker.textSorterOnActivate });
        }
        if (FakeWorker.calendarOnActivate) {
          port.postMessage({ type: "register-calendar", ...FakeWorker.calendarOnActivate });
        }
        if (FakeWorker.timeTrackingOnActivate) {
          port.postMessage({ type: "register-time-tracking", ...FakeWorker.timeTrackingOnActivate });
        }
        if (FakeWorker.remindersOnActivate) {
          port.postMessage({
            type: "register-reminders",
            ...FakeWorker.remindersOnActivate,
          });
        }
        if (FakeWorker.failActivationAfterSourceControl) {
          port.postMessage({
            type: "activation-error",
            error: "Synthetic activation failure",
          });
          return;
        }
        port.postMessage({ type: "activated" });
      } else if (data.type === "authoring-request" && typeof data.requestId === "string") {
        port.postMessage({ type: "authoring-result", requestId: data.requestId, result: FakeWorker.authoringResult });
      } else if (
        data.type === "run-command" &&
        typeof data.requestId === "string" &&
        FakeWorker.completeCommands
      ) {
        port.postMessage({
          type: "command-result",
          requestId: data.requestId,
        });
      } else if (
        data.type === "run-source-control-action" &&
        typeof data.requestId === "string" &&
        FakeWorker.completeSourceControlActions
      ) {
        port.postMessage({
          type: FakeWorker.sourceControlActionResultType,
          requestId: data.requestId,
        });
      } else if (
        data.type === "parse-structured-view" &&
        typeof data.requestId === "string"
      ) {
        port.postMessage({
          type: "structured-view-result",
          requestId: data.requestId,
          model: FakeWorker.structuredViewModel,
        });
      } else if (
        data.type === "parse-kanban-board" &&
        typeof data.requestId === "string"
      ) {
        port.postMessage({
          type: "kanban-board-result",
          requestId: data.requestId,
          model: FakeWorker.kanbanBoardModel,
        });
      } else if (
        data.type === "edit-kanban-board" &&
        typeof data.requestId === "string"
      ) {
        port.postMessage({
          type: "kanban-edit-result",
          requestId: data.requestId,
          result: FakeWorker.kanbanEditResult,
        });
      } else if (
        data.type === "index-note-graph" &&
        typeof data.requestId === "string" &&
        FakeWorker.completeNoteGraphIndexes
      ) {
        port.postMessage({
          type: "note-graph-index-result",
          requestId: data.requestId,
        });
      } else if (
        data.type === "query-note-graph" &&
        typeof data.requestId === "string"
      ) {
        port.postMessage({
          type: "note-graph-query-result",
          requestId: data.requestId,
          model: FakeWorker.noteGraphModel,
        });
      } else if (
        data.type === "index-task-list" &&
        typeof data.requestId === "string"
      ) {
        port.postMessage({
          type: "task-list-index-result",
          requestId: data.requestId,
        });
      } else if (
        data.type === "query-task-list" &&
        typeof data.requestId === "string"
      ) {
        port.postMessage({
          type: "task-list-query-result",
          requestId: data.requestId,
          model: FakeWorker.taskListModel,
        });
      } else if (
        data.type === "toggle-task-list-item" &&
        typeof data.requestId === "string"
      ) {
        port.postMessage({
          type: "task-list-toggle-result",
          requestId: data.requestId,
          result: FakeWorker.taskListToggleResult,
        });
      } else if (data.type === "sort-text" && typeof data.requestId === "string") {
        port.postMessage({
          type: "text-sorter-result",
          requestId: data.requestId,
          result: FakeWorker.textSorterResult,
        });
      } else if (
        data.type === "query-calendar" &&
        typeof data.requestId === "string"
      ) {
        port.postMessage({
          type: "calendar-result",
          requestId: data.requestId,
          model: FakeWorker.calendarModel,
        });
      } else if (
        data.type === "parse-reminder-targets" &&
        typeof data.requestId === "string"
      ) {
        port.postMessage({
          type: "reminder-targets-result",
          requestId: data.requestId,
          model: FakeWorker.reminderTargetsModel,
        });
      } else if (
        data.type === "query-reminders" &&
        typeof data.requestId === "string"
      ) {
        if (!FakeWorker.completeReminderQueries) return;
        port.postMessage({
          type: "reminder-query-result",
          requestId: data.requestId,
          model: FakeWorker.reminderModel,
        });
      } else if (
        data.type === "mutate-reminders" &&
        typeof data.requestId === "string"
      ) {
        port.postMessage({
          type: "reminder-mutation-result",
          requestId: data.requestId,
          model: FakeWorker.reminderModel,
        });
      } else if (
        data.type === "deactivate" &&
        typeof data.requestId === "string"
      ) {
        if (FakeWorker.messageOnDeactivate) {
          port.postMessage(FakeWorker.messageOnDeactivate);
        }
        if (FakeWorker.sourceControlUpdateOnDeactivate) {
          port.postMessage({
            type: "update-source-control",
            id: "denote.reference.git",
            model: FakeWorker.sourceControlUpdateOnDeactivate,
          });
        }
        port.postMessage({
          type: "deactivated",
          requestId: data.requestId,
        });
      }
    });
    queueMicrotask(() => port.postMessage({ type: "ready" }));
  }

  terminate() {
    this.terminated = true;
  }
}

interface PluginWorkerScope {
  onmessage:
    | ((event: { data: unknown; ports: FakePort[] }) => Promise<void>)
    | null;
}

/**
 * Runs the real `pluginWorker.ts` module behind the runtime's `Worker`
 * interface, so an end-to-end test exercises the host runtime, the message
 * port protocol, and the worker's own dispatch instead of a canned double.
 */
class BridgedWorker extends EventTarget {
  static scope: PluginWorkerScope | null = null;
  static instances: BridgedWorker[] = [];
  terminated = false;
  runtimePort: FakePort | null = null;
  received: unknown[] = [];

  constructor() {
    super();
    BridgedWorker.instances.push(this);
  }

  postMessage(message: unknown, transfer?: Transferable[]) {
    const port = transfer?.[0];
    if (!(port instanceof FakePort)) {
      throw new Error("Missing runtime port.");
    }
    this.runtimePort = port;
    port.addEventListener("message", (event: Event) => {
      this.received.push((event as MessageEvent<unknown>).data);
    });
    void BridgedWorker.scope?.onmessage?.({ data: message, ports: [port] });
  }

  terminate() {
    this.terminated = true;
  }
}

async function bridgeRealPluginWorker(): Promise<void> {
  // Vite rewrites the runtime's `new URL("./pluginWorker.ts", import.meta.url)`
  // to resolve against `self.location`, so the stubbed worker scope has to
  // carry one.
  const scope: Record<string, unknown> & PluginWorkerScope = {
    onmessage: null,
    location: globalThis.location,
  };
  vi.stubGlobal("self", scope);
  vi.resetModules();
  await import("./pluginWorker");
  BridgedWorker.scope = scope;
  vi.stubGlobal("Worker", BridgedWorker);
}

/**
 * Distinct canonical UUIDs. The host refuses a Git operation ID that is not
 * one, and concurrent actions must not share a request ID.
 */
function sequentialUuids(): () => string {
  let issued = 0;
  return () => {
    issued += 1;
    return `00000000-0000-4000-8000-${String(issued).padStart(12, "0")}`;
  };
}

function plugin(): PluginView {
  return {
    catalog,
    status: "installing",
    enabled: false,
    error: null,
    approvedPermissions: catalog.manifest.permissions,
    settings: {},
    hasCredentials: false,
  };
}

function pluginWithProjectContext(): PluginView {
  return {
    ...plugin(),
    approvedPermissions: [
      ...catalog.manifest.permissions,
      { capability: "project-context" },
    ],
  };
}

function pluginWithSourceControl(projectContext = false): PluginView {
  return {
    ...plugin(),
    approvedPermissions: [
      ...catalog.manifest.permissions,
      { capability: "source-control" },
      ...(projectContext ? [{ capability: "project-context" } as const] : []),
    ],
  };
}

function pluginWithSourceControlId(pluginId: string): PluginView {
  const source = pluginWithSourceControl();
  return {
    ...source,
    catalog: {
      ...source.catalog,
      manifest: { ...source.catalog.manifest, id: pluginId },
    },
  };
}

function pluginWithAutomaticCommit(): PluginView {
  return {
    ...plugin(),
    approvedPermissions: [
      ...catalog.manifest.permissions,
      { capability: "automatic-local-commit" },
      { capability: "git" },
    ],
  };
}

function pluginWithEmojiPicker(): PluginView {
  const source = plugin();
  return {
    ...source,
    approvedPermissions: [...source.approvedPermissions, { capability: "emoji-picker" }],
    catalog: {
      ...source.catalog,
      manifest: {
        ...source.catalog.manifest,
        settings: {
          version: 1,
          properties: {
            recents: { title: "Recents", type: "string", default: "[]" },
            favorites: { title: "Favorites", type: "string", default: "[]" },
            tone: { title: "Tone", type: "number", default: 0, minimum: 0, maximum: 5 },
          },
        },
      },
    },
  };
}

function pluginWithStructuredViewer(): PluginView {
  const source = plugin();
  return {
    ...source,
    approvedPermissions: [
      ...source.approvedPermissions,
      { capability: "structured-viewer" },
    ],
  };
}

function pluginWithKanbanBoard(): PluginView {
  const source = plugin();
  return {
    ...source,
    approvedPermissions: [
      ...source.approvedPermissions,
      { capability: "kanban-board" },
    ],
  };
}

function pluginWithNoteGraph(): PluginView {
  const source = plugin();
  return {
    ...source,
    approvedPermissions: [
      ...source.approvedPermissions,
      { capability: "note-graph" },
    ],
  };
}

function pluginWithTaskList(): PluginView {
  const source = plugin();
  return {
    ...source,
    approvedPermissions: [
      ...source.approvedPermissions,
      { capability: "task-list" },
    ],
  };
}

function pluginWithTextSorter(): PluginView {
  const source = plugin();
  return { ...source, approvedPermissions: [...source.approvedPermissions, { capability: "text-sorter" }] };
}

function pluginWithReminders(): PluginView {
  const source = plugin();
  return {
    ...source,
    approvedPermissions: [
      ...source.approvedPermissions,
      { capability: "reminders" },
      { capability: "notifications" },
    ],
  };
}

function pluginWithDiagramRenderer(): PluginView {
  const source = plugin();
  const manifest = {
    ...source.catalog.manifest,
    permissions: [
      ...source.catalog.manifest.permissions,
      { capability: "diagram-renderer" as const },
    ],
    diagramRenderer: { entrypoint: "dist/renderer.js" },
  };
  return {
    ...source,
    catalog: { ...source.catalog, manifest },
    approvedPermissions: manifest.permissions,
  };
}

function pluginWithGit(): PluginView {
  return {
    ...plugin(),
    approvedPermissions: [
      ...catalog.manifest.permissions,
      { capability: "source-control" },
      { capability: "git" },
    ],
  };
}

function pluginWithGitAndProjectContext(): PluginView {
  const source = pluginWithGit();
  return {
    ...source,
    approvedPermissions: [
      ...source.approvedPermissions,
      { capability: "project-context" },
    ],
  };
}

describe("PluginWorkerRuntime", () => {
  it("bounds cancelled code handlers and stops a provider that ignores cancellation", async () => {
    vi.mocked(api.codeProtocol).mockResolvedValue(null);
    vi.stubGlobal("crypto", { randomUUID: vi.fn(sequentialUuids()) });
    await bridgeRealPluginWorker();
    const source = { ...plugin(), approvedPermissions: [...plugin().approvedPermissions, { capability: "code-intelligence" as const }] };
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(`
      export default {
        manifest: ${JSON.stringify(source.catalog.manifest)},
        activate(context) {
          context.subscriptions.add(context.capabilities.codeIntelligence.register({
            id: "denote.reference.code", title: "Synthetic code",
            languages: [{id: "rust", title: "Rust", server: "Synthetic", debugger: "Synthetic", setup: "Choose a tool."}],
            run() { return new Promise(() => {}); },
          }));
        },
      };
    `);
    const errors = vi.fn();
    const runtime = new PluginWorkerRuntime(vi.fn(), errors);
    runtime.setWorkspaceIdentity(VAULT_ALPHA);
    await runtime.start(source);
    vi.useFakeTimers();
    const request = { operation: "poll" as const, language: "rust" as const, scope: { projectId: null, rootPath: "" } };
    try {
      for (let index = 0; index < 64; index += 1) {
        const controller = new AbortController();
        const pending = runtime.runCodeRequest("denote.reference", "denote.reference.code", request, VAULT_ALPHA, controller.signal);
        const cancelled = expect(pending).rejects.toThrow(/cancelled/i);
        controller.abort();
        await cancelled;
      }
      const controller = new AbortController();
      const excess = runtime.runCodeRequest("denote.reference", "denote.reference.code", request, VAULT_ALPHA, controller.signal);
      const refused = expect(excess).rejects.toThrow(/request limit/i);
      controller.abort();
      await refused;
      expect(runtime.isRunning("denote.reference")).toBe(true);
      await vi.advanceTimersByTimeAsync(5001);
      expect(runtime.isRunning("denote.reference")).toBe(false);
      expect(errors).toHaveBeenCalledWith("denote.reference", expect.objectContaining({
        message: expect.stringMatching(/did not settle.*cancellation/i),
      }), "crash");
      expect(api.stopCodeSessions).toHaveBeenCalledWith("denote.reference");
      expect(BridgedWorker.instances[0].terminated).toBe(true);
    } finally {
      await runtime.forceStop("denote.reference");
      vi.useRealTimers();
    }
  });

  it("binds real code-worker actions, cancellation and teardown without granting ambient native execution", async () => {
    vi.stubGlobal("crypto", { randomUUID: vi.fn(sequentialUuids()) });
    await bridgeRealPluginWorker();
    const source = { ...plugin(), approvedPermissions: [...plugin().approvedPermissions, { capability: "code-intelligence" as const }] };
    const registration = {
      id: "denote.reference.code", title: "Code",
      languages: [{ id: "rust", title: "Rust", server: "Synthetic", debugger: "Synthetic", setup: "Choose an installed tool." }],
    };
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(`
      let session;
      export default {
        manifest: ${JSON.stringify(source.catalog.manifest)},
        activate(context) {
          context.subscriptions.add(context.capabilities.codeIntelligence.register({
            ...${JSON.stringify(registration)},
            async run(request, action) {
              if (request.operation === "start") {
                session = await action.transport.start("lsp");
                return {status: "Ready", capabilities: ["hover"]};
              }
              if (request.operation === "poll") {
                await new Promise((resolve, reject) => action.signal.addEventListener("abort", () => reject(Error("cancelled")), {once:true}));
              }
              const response = await action.transport.request(session.sessionId, "textDocument/hover", {});
              return {status: "Ready", hover: response.contents};
            },
          }));
        },
      };
    `);
    vi.mocked(api.startCodeSession).mockResolvedValue({ sessionId: "session-example", rootPath: "sample" });
    vi.mocked(api.codeProtocol).mockResolvedValue({ contents: "Synthetic hover" });
    const changed = vi.fn(), errors = vi.fn();
    const runtime = new PluginWorkerRuntime(vi.fn(), errors, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, changed);
    runtime.setWorkspaceIdentity(VAULT_ALPHA);
    await runtime.start(source);
    expect(changed).toHaveBeenLastCalledWith([{ pluginId: "denote.reference", ...registration }]);
    const request = {
      operation: "start" as const, language: "rust" as const,
      scope: { projectId: "project-example", rootPath: "sample" },
      document: { path: "sample/main.rs", language: "rust" as const, version: 1, text: "fn main() {}\n" },
    };
    await runtime.runCodeRequest("denote.reference", registration.id, request, VAULT_ALPHA);
    expect(api.startCodeSession).toHaveBeenCalledWith("denote.reference", {
      workspaceScope: VAULT_ALPHA, projectId: "project-example", documentPath: "sample/main.rs", language: "rust",
    }, "lsp");
    expect((await runtime.runCodeRequest("denote.reference", registration.id, { ...request, operation: "hover", position: { line: 0, character: 3 } }, VAULT_ALPHA)).hover)
      .toBe("Synthetic hover");
    expect(api.codeProtocol).toHaveBeenCalledWith("denote.reference", expect.objectContaining({
      operation: "request", scope: request.scope, language: "rust", workspaceScope: VAULT_ALPHA,
    }));
    const controller = new AbortController();
    const pending = runtime.runCodeRequest("denote.reference", registration.id, { ...request, operation: "poll" }, VAULT_ALPHA, controller.signal);
    const rejection = expect(pending).rejects.toThrow(/cancelled/i);
    controller.abort();
    await rejection;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(errors).not.toHaveBeenCalled();
    expect(runtime.isRunning("denote.reference")).toBe(true);
    await runtime.stop("denote.reference");
    expect(api.stopCodeSessions).toHaveBeenCalledWith("denote.reference");
    expect(changed).toHaveBeenLastCalledWith([]);
  });

  beforeEach(() => {
    vi.clearAllMocks();
    FakeWorker.authoringOnActivate = null;
    FakeWorker.authoringResult = { feature: "text-styling", action: "parse", spans: [], notices: [] };
    FakeWorker.instances = [];
    BridgedWorker.instances = [];
    BridgedWorker.scope = null;
    FakeWorker.completeCommands = true;
    FakeWorker.completeReminderQueries = true;
    FakeWorker.commandIdOnActivate = "denote.reference.ping";
    FakeWorker.completeSourceControlActions = true;
    FakeWorker.sourceControlModelOnActivate = null;
    FakeWorker.sourceControlUpdateOnDeactivate = null;
    FakeWorker.messageOnDeactivate = null;
    FakeWorker.sourceControlProviderIdOnActivate = "denote.reference.git";
    FakeWorker.automaticCommitOnActivate = null;
    FakeWorker.emojiPickerOnActivate = null;
    FakeWorker.structuredViewerOnActivate = null;
    FakeWorker.structuredViewModel = structuredViewModel;
    FakeWorker.kanbanBoardOnActivate = null;
    FakeWorker.kanbanBoardModel = kanbanBoardModel;
    FakeWorker.kanbanEditResult = kanbanEditResult;
    FakeWorker.noteGraphOnActivate = null;
    FakeWorker.taskListOnActivate = null;
    FakeWorker.textSorterOnActivate = null;
    FakeWorker.calendarOnActivate = null;
    FakeWorker.calendarModel = {
      days: [{ date: "2026-09-01", dailyNotePath: "Daily/2026-09-01.md", notes: [] }],
      notices: [], truncated: false,
    };
    FakeWorker.noteGraphModel = noteGraphModel;
    FakeWorker.taskListModel = taskListModel;
    FakeWorker.taskListToggleResult = taskListToggleResult;
    FakeWorker.remindersOnActivate = null;
    FakeWorker.timeTrackingOnActivate = null;
    FakeWorker.reminderTargetsModel = reminderTargetsModel;
    FakeWorker.reminderModel = reminderModel;
    FakeWorker.completeNoteGraphIndexes = true;
    FakeWorker.sourceControlActionResultType = "source-control-action-result";
    FakeWorker.failActivationAfterSourceControl = false;
    vi.stubGlobal("Worker", FakeWorker);
    vi.stubGlobal("MessageChannel", FakeMessageChannel);
    vi.stubGlobal("crypto", { randomUUID: vi.fn(() => "request-id") });
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(
      "export default {};",
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("requires authoring permission, validates correlated output, and rejects another vault", async () => {
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    runtime.setWorkspaceIdentity(VAULT_ALPHA);
    FakeWorker.authoringOnActivate = { id: "denote.reference.styles", title: "Styles", feature: "text-styling" };
    const source = { ...plugin(), approvedPermissions: [...plugin().approvedPermissions, { capability: "text-styling" as const }] };
    await runtime.start(source);
    const request = { feature: "text-styling", action: "parse", source: "Synthetic note" } as const;
    await expect(runtime.requestAuthoring("denote.reference", "denote.reference.styles", request))
      .resolves.toMatchObject({ feature: "text-styling" });
    FakeWorker.authoringResult = { feature: "note-comments", action: "anchor", anchor: null };
    await expect(runtime.requestAuthoring("denote.reference", "denote.reference.styles", request)).rejects.toThrow(/unsafe/i);
    runtime.setWorkspaceIdentity(VAULT_BETA);
    await expect(runtime.requestAuthoring("denote.reference", "denote.reference.styles", request)).rejects.toThrow(/unavailable/i);
    await runtime.forceStop("denote.reference");
  });

  it("rejects unauthorized authoring registrations rather than granting an editor surface", async () => {
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    FakeWorker.authoringOnActivate = { id: "denote.reference.styles", title: "Styles", feature: "text-styling" };
    await expect(runtime.start(plugin())).rejects.toThrow();
  });

  it("registers, runs, and removes a bounded structured viewer", async () => {
    const changed = vi.fn();
    FakeWorker.structuredViewerOnActivate = {
      id: "denote.reference.structured",
      title: "Structured data",
      extensions: ["json"],
    };
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      changed,
      undefined,
    );

    await runtime.start(pluginWithStructuredViewer());

    expect(changed).toHaveBeenLastCalledWith([
      {
        pluginId: "denote.reference",
        id: "denote.reference.structured",
        title: "Structured data",
        extensions: ["json"],
      },
    ]);
    await expect(
      runtime.parseStructuredView(
        "denote.reference",
        "denote.reference.structured",
        {
          path: "fixtures/data.json",
          format: "json",
          source: '{"value":1}',
        },
      ),
    ).resolves.toEqual(structuredViewModel);
    expect(FakeWorker.instances[0].received).toContainEqual(
      expect.objectContaining({
        type: "parse-structured-view",
        viewerId: "denote.reference.structured",
        request: {
          path: "fixtures/data.json",
          format: "json",
          source: '{"value":1}',
        },
      }),
    );

    await runtime.stop("denote.reference");
    expect(changed).toHaveBeenLastCalledWith([]);
  });

  it("registers and parses through the actual isolated structured-viewer capability", async () => {
    await bridgeRealPluginWorker();
    const source = pluginWithStructuredViewer();
    const registration = {
      id: "denote.reference.structured",
      title: "Structured data",
      extensions: ["json"],
    };
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(`
      export default {
        manifest: ${JSON.stringify(source.catalog.manifest)},
        activate(context) {
          const viewer = context.capabilities.structuredViewer;
          if (!viewer) throw Error("Missing structured viewer");
          context.subscriptions.add(viewer.register({
            ...${JSON.stringify(registration)},
            parse() {
              return ${JSON.stringify(structuredViewModel)};
            },
          }));
        },
      };
    `);
    const changed = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      changed,
    );

    await runtime.start(source);

    expect(changed).toHaveBeenLastCalledWith([
      { pluginId: "denote.reference", ...registration },
    ]);
    await expect(
      runtime.parseStructuredView(
        "denote.reference",
        registration.id,
        {
          path: "fixtures/data.json",
          format: "json",
          source: '{"value":1}',
        },
      ),
    ).resolves.toEqual(structuredViewModel);
    await runtime.stop("denote.reference");
    expect(changed).toHaveBeenLastCalledWith([]);
  });

  it("registers, parses, edits, and removes a bounded Kanban board provider", async () => {
    const changed = vi.fn();
    const registration = {
      id: "denote.reference.kanban",
      title: "Kanban boards",
      fileSuffixes: [".kanban.md"],
      defaultFileName: "Board.kanban.md",
    };
    FakeWorker.kanbanBoardOnActivate = registration;
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      changed,
    );

    await runtime.start(pluginWithKanbanBoard());

    expect(changed).toHaveBeenLastCalledWith([
      { pluginId: "denote.reference", ...registration },
    ]);
    await expect(
      runtime.parseKanbanBoard(
        "denote.reference",
        registration.id,
        {
          path: "Synthetic.kanban.md",
          source: "# Synthetic",
        },
      ),
    ).resolves.toEqual(kanbanBoardModel);
    await expect(
      runtime.editKanbanBoard(
        "denote.reference",
        registration.id,
        {
          path: "Synthetic.kanban.md",
          source: "# Synthetic",
          edit: {
            type: "add-column",
            title: "Doing",
            beforeColumnId: null,
          },
        },
      ),
    ).resolves.toEqual(kanbanEditResult);

    expect(FakeWorker.instances[0].received).toContainEqual(
      expect.objectContaining({
        type: "edit-kanban-board",
        providerId: registration.id,
      }),
    );
    await runtime.stop("denote.reference");
    expect(changed).toHaveBeenLastCalledWith([]);
  });

  it("keeps a real Kanban worker running through overlong titles and refused edits", async () => {
    await bridgeRealPluginWorker();
    const source = pluginWithKanbanBoard();
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(`
      export default {
        manifest: ${JSON.stringify(source.catalog.manifest)},
        activate(context) {
          context.subscriptions.add(context.capabilities.kanbanBoard.register({
            id: "denote.reference.kanban", title: "Synthetic board",
            fileSuffixes: [".kanban.md"], defaultFileName: "Board.kanban.md",
            parse() { throw new Error("unused"); },
            edit({ source, edit }) {
              return { source: JSON.stringify(edit), model: {
                title: "Synthetic", columns: [], error: null, notices: [], canInitialize: false,
              } };
            },
          }));
        },
      };
    `);
    const onError = vi.fn();
    const runtime = new PluginWorkerRuntime(vi.fn(), onError);
    await runtime.start(source);
    const send = (edit: PluginKanbanEdit, path = "Synthetic.kanban.md") =>
      runtime.editKanbanBoard("denote.reference", "denote.reference.kanban", { path, source: "", edit });
    const url = `https://example.test/products/item?_gl=1*abc*_up*MQ..&id=${"a".repeat(180)}`;

    const added = await send({
      type: "add-card", columnId: "column-a", title: url, body: "", beforeCardId: null,
    });
    const card = JSON.parse(added.source) as { title: string; body: string };
    expect(card.title).toHaveLength(200);
    expect(card.body).toBe(url);

    await expect(send({ type: "rename-column", columnId: "column-a", title: url })).rejects.toThrow(/200 characters/);
    // The worker itself refuses this one, because the host does not check paths.
    await expect(send({ type: "delete-card", cardId: "card-a" }, "/absolute.kanban.md")).rejects.toThrow(/discarded/);

    expect(onError).not.toHaveBeenCalled();
    expect(runtime.isRunning("denote.reference")).toBe(true);
    await expect(send({ type: "delete-card", cardId: "card-a" })).resolves.toMatchObject({ model: { title: "Synthetic" } });
    await runtime.forceStop("denote.reference");
  });

  it("keeps content format ownership unique and releases it when a Kanban provider stops", async () => {
    const onError = vi.fn();
    const runtime = new PluginWorkerRuntime(vi.fn(), onError);
    FakeWorker.kanbanBoardOnActivate = {
      id: "denote.reference.kanban",
      title: "First board",
      fileSuffixes: [".kanban.md"],
      defaultFileName: "Board.kanban.md",
      sourceFormats: ["obsidian-kanban"],
    };
    const first = pluginWithKanbanBoard();
    await runtime.start(first);
    const secondId = "denote.reference.other";
    const second = {
      ...first,
      catalog: {
        ...first.catalog,
        manifest: { ...first.catalog.manifest, id: secondId },
      },
    };
    FakeWorker.commandIdOnActivate = `${secondId}.ping`;
    FakeWorker.kanbanBoardOnActivate = {
      id: `${secondId}.kanban`,
      title: "Second board",
      fileSuffixes: [".tasks.md"],
      defaultFileName: "Board.tasks.md",
      sourceFormats: ["obsidian-kanban"],
    };

    await expect(runtime.start(second)).rejects.toThrow();
    await vi.waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        secondId,
        expect.objectContaining({
          message: expect.stringMatching(/Kanban board registration/),
        }),
      );
    });
    expect(FakeWorker.instances[0].terminated).toBe(false);
    expect(FakeWorker.instances[1].terminated).toBe(true);
    await runtime.stop("denote.reference");
    await expect(runtime.start(second)).resolves.toBeUndefined();
    await runtime.stop(secondId);
  });

  it("queries an approved calendar and rejects models for a different selected date", async () => {
    const changed = vi.fn();
    const failed = vi.fn();
    const registration = { id: "denote.reference.calendar", title: "Calendar" };
    FakeWorker.calendarOnActivate = registration;
    const runtime = new PluginWorkerRuntime(
      vi.fn(), failed, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, changed,
    );
    const source = plugin();
    await runtime.start({
      ...source,
      approvedPermissions: [...source.approvedPermissions, { capability: "calendar" }],
    });
    expect(changed).toHaveBeenLastCalledWith([{ pluginId: "denote.reference", ...registration }]);
    const request = {
      startDate: "2026-09-01", endDate: "2026-09-01",
      documents: [], skippedCount: 0, truncated: false,
    };
    await expect(runtime.queryCalendar("denote.reference", registration.id, request)).resolves.toEqual(FakeWorker.calendarModel);
    await expect(runtime.queryCalendar("denote.reference", registration.id, { ...request, startDate: "2026-08-31" })).rejects.toThrow(/calendar model/i);
    expect(failed).toHaveBeenCalled();
    expect(FakeWorker.instances[0].terminated).toBe(true);
    expect(changed).toHaveBeenLastCalledWith([]);
    await expect(runtime.queryCalendar("denote.reference", registration.id, request)).rejects.toThrow();
  });

  it("uses the actual isolated calendar capability and refuses queries after the vault changes", async () => {
    await bridgeRealPluginWorker();
    const source = plugin();
    source.approvedPermissions = [{ capability: "calendar" }];
    source.catalog = {
      ...source.catalog,
      manifest: { ...source.catalog.manifest, permissions: source.approvedPermissions },
    };
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(`
      export default {
        manifest: ${JSON.stringify(source.catalog.manifest)},
        activate(context) {
          if (context.capabilities.workspaceWrite || context.capabilities.network) throw Error("Unexpected privilege");
          context.subscriptions.add(context.capabilities.calendar.register({
            id: "denote.reference.calendar",
            title: "Calendar",
            views: ["dated", "created", "updated"],
            query(request) { return { ...${JSON.stringify(FakeWorker.calendarModel)}, view: request.view ?? "dated" }; },
          }));
        },
      };
    `);
    const changed = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(), vi.fn(), undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, changed,
    );
    await runtime.start(source);
    expect(changed).toHaveBeenLastCalledWith([{
      pluginId: "denote.reference", id: "denote.reference.calendar", title: "Calendar",
      views: ["dated", "created", "updated"],
    }]);
    const request = {
      startDate: "2026-09-01", endDate: "2026-09-01",
      view: "created" as const, timeZone: "UTC",
      documents: [], skippedCount: 0, truncated: false,
    };
    await expect(runtime.queryCalendar("denote.reference", "denote.reference.calendar", request))
      .resolves.toEqual({ ...FakeWorker.calendarModel, view: "created" });
    runtime.setWorkspaceIdentity("/synthetic/vault-beta");
    expect(changed).toHaveBeenLastCalledWith([]);
    await expect(runtime.queryCalendar("denote.reference", "denote.reference.calendar", request))
      .rejects.toThrow(/not registered/);
    await runtime.stop("denote.reference");
    expect(BridgedWorker.instances[0].terminated).toBe(true);
  });

  it("refuses a calendar registration without its approved permission", async () => {
    FakeWorker.calendarOnActivate = { id: "denote.reference.calendar", title: "Calendar" };
    const failed = vi.fn();
    const runtime = new PluginWorkerRuntime(vi.fn(), failed);
    await expect(runtime.start(plugin())).rejects.toThrow();
    expect(failed).toHaveBeenCalledWith("denote.reference", expect.any(Error));
    expect(FakeWorker.instances[0].terminated).toBe(true);
  });

  it("gates activity requests on the views declared by the installed provider", async () => {
    const registration = { id: "denote.reference.calendar", title: "Calendar" };
    FakeWorker.calendarOnActivate = registration;
    const changed = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(), vi.fn(), undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, changed,
    );
    const source = plugin();
    source.approvedPermissions = [...source.approvedPermissions, { capability: "calendar" }];
    const request = {
      startDate: "2026-09-01", endDate: "2026-09-01", view: "created" as const,
      timeZone: "UTC", documents: [], skippedCount: 0, truncated: false,
    };
    await runtime.start(source);
    await expect(runtime.queryCalendar("denote.reference", registration.id, request))
      .rejects.toThrow(/does not support/);
    expect(FakeWorker.instances[0].received).not.toContainEqual(expect.objectContaining({ type: "query-calendar" }));
    await runtime.stop("denote.reference");
    FakeWorker.calendarOnActivate = { ...registration, views: ["dated", "created", "updated"] };
    FakeWorker.calendarModel = { ...FakeWorker.calendarModel, view: "created" };
    await runtime.start(source);
    expect(changed).toHaveBeenLastCalledWith([{
      pluginId: "denote.reference", ...registration, views: ["dated", "created", "updated"],
    }]);
    await expect(runtime.queryCalendar("denote.reference", registration.id, request))
      .resolves.toMatchObject({ view: "created" });
    await runtime.stop("denote.reference");
  });

  it("registers, incrementally indexes, queries, and removes a note graph", async () => {
    const changed = vi.fn();
    const registration = {
      id: "denote.reference.graph",
      title: "Note graph",
    };
    FakeWorker.noteGraphOnActivate = registration;
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      changed,
    );

    await runtime.start(pluginWithNoteGraph());
    expect(changed).toHaveBeenLastCalledWith([
      { pluginId: "denote.reference", ...registration },
    ]);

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
    await expect(
      runtime.indexNoteGraph(
        "denote.reference",
        registration.id,
        indexRequest,
      ),
    ).resolves.toBeUndefined();
    const query = {
      scope: "global" as const,
      activePath: "Alpha.md",
      folder: null,
      tag: null,
      orphanFilter: "all" as const,
      depth: 2 as const,
    };
    await expect(
      runtime.queryNoteGraph("denote.reference", registration.id, query),
    ).resolves.toEqual(noteGraphModel);
    expect(FakeWorker.instances[0].received).toContainEqual(
      expect.objectContaining({
        type: "index-note-graph",
        providerId: registration.id,
        request: indexRequest,
      }),
    );

    await runtime.stop("denote.reference");
    expect(changed).toHaveBeenLastCalledWith([]);
  });

  it("registers, indexes, queries, toggles, and removes a task list", async () => {
    const changed = vi.fn();
    const registration = {
      id: "denote.reference.tasks",
      title: "Advanced task lists",
    };
    FakeWorker.taskListOnActivate = registration;
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      changed,
    );

    await runtime.start(pluginWithTaskList());
    expect(changed).toHaveBeenLastCalledWith([
      { pluginId: "denote.reference", ...registration },
    ]);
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
    await expect(
      runtime.indexTaskList(
        "denote.reference",
        registration.id,
        indexRequest,
      ),
    ).resolves.toBeUndefined();
    const query = {
      status: "open" as const,
      tag: null,
      path: "",
      due: "all" as const,
      today: "2026-09-27",
      timeZone: "UTC",
    };
    await expect(
      runtime.queryTaskList("denote.reference", registration.id, query),
    ).resolves.toEqual(taskListModel);
    const toggleRequest = {
      path: "Plan.md",
      source: "- [ ] Synthetic",
      locator: taskListModel.tasks[0].locator,
      checked: true,
    };
    await expect(
      runtime.toggleTaskListItem(
        "denote.reference",
        registration.id,
        toggleRequest,
      ),
    ).resolves.toEqual(taskListToggleResult);
    expect(FakeWorker.instances[0].received).toContainEqual(
      expect.objectContaining({
        type: "toggle-task-list-item",
        providerId: registration.id,
        request: toggleRequest,
      }),
    );

    await runtime.stop("denote.reference");
    expect(changed).toHaveBeenLastCalledWith([]);
  });

  describe("text sorter", () => {
    const registration = { id: "denote.reference.sorter", title: "Text Sorter", notePath: "Text inbox.md" };
    const request = { source: "Pay the invoice", notes: [], folders: ["Finance"], edit: null };
    const result = {
      source: request.source,
      blurbs: [{
        id: "1", text: request.source, category: "Finance", subcategory: null, assigned: false,
        terms: ["invoice"], target: { path: "Finance/Pay the invoice.md", create: true },
      }],
      categories: [{ name: "Finance", subcategories: [] }],
      notices: [],
    };

    const start = async (source: PluginView) => {
      const changed = vi.fn();
      const onError = vi.fn();
      FakeWorker.textSorterOnActivate = registration;
      const runtime = new PluginWorkerRuntime(
        vi.fn(),
        onError,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        changed,
      );
      await runtime.start(source).catch(() => undefined);
      return { runtime, changed, onError };
    };

    it("registers, sorts, and removes a provider", async () => {
      FakeWorker.textSorterResult = result;
      const { runtime, changed } = await start(pluginWithTextSorter());
      expect(changed).toHaveBeenLastCalledWith([{ pluginId: "denote.reference", ...registration }]);
      await expect(runtime.sortText("denote.reference", registration.id, request)).resolves.toEqual(result);
      await runtime.stop("denote.reference");
      expect(changed).toHaveBeenLastCalledWith([]);
    });

    it("stops a provider that files text into an unknown folder", async () => {
      FakeWorker.textSorterResult = {
        ...result, blurbs: [{ ...result.blurbs[0], target: { path: "Elsewhere/Note.md", create: true } }],
      };
      const { runtime, changed } = await start(pluginWithTextSorter());
      await expect(runtime.sortText("denote.reference", registration.id, request)).rejects.toThrow("does not match");
      expect(changed).toHaveBeenLastCalledWith([]);
    });

    it("refuses a provider without the permission", async () => {
      const { changed, onError } = await start(plugin());
      expect(onError).toHaveBeenCalled();
      expect(changed).not.toHaveBeenCalledWith([expect.anything()]);
    });
  });

  it("registers, parses, queries, mutates, and removes reminders", async () => {
    const changed = vi.fn();
    const registration = {
      id: "denote.reference.reminders",
      title: "Reminders",
      defaultSnoozeMinutes: 15,
    };
    FakeWorker.remindersOnActivate = registration;
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      changed,
    );

    await runtime.start(pluginWithReminders());
    expect(changed).toHaveBeenLastCalledWith([
      { pluginId: "denote.reference", ...registration },
    ]);
    const targetsRequest = {
      document: {
        path: "Plan.md",
        title: "Plan",
        source: "- [ ] Synthetic",
      },
    };
    await expect(
      runtime.parseReminderTargets(
        "denote.reference",
        registration.id,
        targetsRequest,
      ),
    ).resolves.toEqual(reminderTargetsModel);
    const query = {
      workspaceId: "synthetic-scope",
      now: Date.parse("2026-09-28T18:00:00Z"),
    };
    await expect(
      runtime.queryReminders("denote.reference", registration.id, query),
    ).resolves.toEqual(reminderModel);
    await expect(
      runtime.mutateReminders("denote.reference", registration.id, {
        ...query,
        mutation: {
          type: "dismiss",
          id: "synthetic-reminder",
          dismissedAt: query.now,
        },
      }),
    ).resolves.toEqual(reminderModel);

    await runtime.stop("denote.reference");
    expect(changed).toHaveBeenLastCalledWith([]);
  });

  it("keeps global clocks available across vault changes in the real isolated worker", async () => {
    await bridgeRealPluginWorker();
    const source = plugin();
    source.approvedPermissions = [{ capability: "clocks" }, { capability: "notifications" }];
    source.catalog = { ...source.catalog, manifest: { ...source.catalog.manifest, permissions: source.approvedPermissions } };
    const model = {
      stopwatch: { status: "idle", elapsedMs: 0, recoveryNotice: null },
      countdowns: [], alarms: [], notices: [],
    };
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(`export default {
      manifest: ${JSON.stringify(source.catalog.manifest)},
      activate(context) {
        if (context.capabilities.workspaceRead || context.capabilities.network) throw Error("Unexpected privilege");
        context.subscriptions.add(context.capabilities.clocks.register({
          id: "denote.reference.clocks", title: "Clocks",
          request() { return ${JSON.stringify(model)}; }
        }));
      }
    };`);
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    runtime.setWorkspaceIdentity(VAULT_ALPHA);
    await runtime.start(source);
    const request = { clock: { bootId: "synthetic", wallTimeMs: 1_000, monotonicMs: 0 } };
    await expect(runtime.requestClocks("denote.reference", "denote.reference.clocks", request)).resolves.toEqual(model);
    runtime.setWorkspaceIdentity(VAULT_BETA);
    await expect(runtime.requestClocks("denote.reference", "denote.reference.clocks", request)).resolves.toEqual(model);
    await runtime.stop("denote.reference");
    await expect(runtime.requestClocks("denote.reference", "denote.reference.clocks", request)).rejects.toThrow(/running|registered/i);
  });

  it("registers the isolated sync tool, keeps it across vault changes, and stops native sync on teardown", async () => {
    await bridgeRealPluginWorker();
    const source = plugin();
    source.approvedPermissions = [{ capability: "sync" }];
    source.catalog = { ...source.catalog, manifest: { ...source.catalog.manifest, permissions: source.approvedPermissions } };
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(`export default {
      manifest: ${JSON.stringify(source.catalog.manifest)},
      activate(context) {
        const granted = Object.keys(context.capabilities).filter((key) => context.capabilities[key]);
        if (granted.join() !== "sensitiveTools") throw Error("Unexpected privilege: " + granted.join());
        context.subscriptions.add(context.capabilities.sensitiveTools.register({
          id: "denote.reference.sync", title: "Sync", feature: "sync",
        }));
      }
    };`);
    const tools = vi.fn();
    // Every contribution callback before onAuthoringChanged and onSensitiveToolsChanged.
    const handlers = Array.from({ length: 17 }, () => undefined);
    const onError = vi.fn();
    const runtime = new PluginWorkerRuntime(vi.fn(), onError, ...handlers, vi.fn(), tools);
    runtime.setWorkspaceIdentity(VAULT_ALPHA);
    await runtime.start(source);
    const syncTool = { pluginId: "denote.reference", id: "denote.reference.sync", title: "Sync", feature: "sync" };
    await vi.waitFor(() => expect(tools).toHaveBeenLastCalledWith([syncTool]));
    runtime.setWorkspaceIdentity(VAULT_BETA);
    expect(runtime.isRunning("denote.reference")).toBe(true);
    await runtime.stop("denote.reference");
    expect(api.stopSensitiveTools).toHaveBeenCalledWith("denote.reference");
    expect(tools).toHaveBeenLastCalledWith([]);
    expect(onError).not.toHaveBeenCalled();
  });

  it("binds the isolated assistant tool to its vault and stops native work on an orderly stop", async () => {
    await bridgeRealPluginWorker();
    const source = plugin();
    source.approvedPermissions = [{ capability: "assistant" }];
    source.catalog = { ...source.catalog, manifest: { ...source.catalog.manifest, permissions: source.approvedPermissions } };
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(`export default {
      manifest: ${JSON.stringify(source.catalog.manifest)},
      activate(context) {
        const granted = Object.keys(context.capabilities).filter((key) => context.capabilities[key]);
        if (granted.join() !== "sensitiveTools") throw Error("Unexpected privilege: " + granted.join());
        context.subscriptions.add(context.capabilities.sensitiveTools.register({
          id: "denote.reference.assistant", title: "Assistant", feature: "assistant",
        }));
      }
    };`);
    const tools = vi.fn();
    const handlers = Array.from({ length: 17 }, () => undefined);
    const onError = vi.fn();
    const runtime = new PluginWorkerRuntime(vi.fn(), onError, ...handlers, vi.fn(), tools);
    runtime.setWorkspaceIdentity(VAULT_ALPHA);
    await runtime.start(source);
    const tool = { pluginId: "denote.reference", id: "denote.reference.assistant", title: "Assistant", feature: "assistant" };
    await vi.waitFor(() => expect(tools).toHaveBeenLastCalledWith([tool]));
    vi.mocked(api.stopSensitiveTools).mockClear();
    await runtime.stop("denote.reference");
    expect(api.stopSensitiveTools).toHaveBeenCalledWith("denote.reference");
    expect(tools).toHaveBeenLastCalledWith([]);
    expect(onError).not.toHaveBeenCalled();
  });

  it("runs time tracking in the real isolated worker and expires its vault scope", async () => {
    await bridgeRealPluginWorker();
    const source = plugin();
    source.approvedPermissions = [{ capability: "time-tracking" }];
    source.catalog = {
      ...source.catalog,
      manifest: { ...source.catalog.manifest, permissions: source.approvedPermissions },
    };
    const model = { sessions: [], activeSessionId: null, activeElsewhere: false, notices: [] };
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(`
      export default {
        manifest: ${JSON.stringify(source.catalog.manifest)},
        activate(context) {
          if (context.capabilities.workspaceRead || context.capabilities.network) throw Error("Unexpected privileges");
          context.subscriptions.add(context.capabilities.timeTracking.register({
            id: "denote.reference.timer", title: "Time tracking",
            request() { return ${JSON.stringify(model)}; },
          }));
        },
      };
    `);
    const error = vi.fn();
    const runtime = new PluginWorkerRuntime(vi.fn(), error);
    runtime.setWorkspaceIdentity(VAULT_ALPHA);
    await runtime.start(source);
    const request = {
      workspaceId: "vault-alpha",
      clock: { bootId: "synthetic-boot", wallTimeMs: 1_000, monotonicMs: 0 },
    };
    await expect(runtime.requestTimeTracking("denote.reference", "denote.reference.timer", request)).resolves.toEqual(model);
    runtime.setWorkspaceIdentity(VAULT_BETA);
    await expect(runtime.requestTimeTracking("denote.reference", "denote.reference.timer", request)).rejects.toThrow(/registered|vault/i);
    await runtime.stop("denote.reference");
    expect(error).not.toHaveBeenCalled();
  });

  it("allows only one time-tracking provider across enabled plugins", async () => {
    const first = plugin();
    const second = plugin();
    for (const [source, id] of [[first, "denote.reference"], [second, "denote.other"]] as const) {
      source.approvedPermissions = [...catalog.manifest.permissions, { capability: "time-tracking" }];
      source.catalog = {
        ...source.catalog,
        manifest: { ...source.catalog.manifest, id, permissions: source.approvedPermissions },
      };
    }
    const failed = vi.fn();
    const runtime = new PluginWorkerRuntime(vi.fn(), failed);
    FakeWorker.timeTrackingOnActivate = { id: "denote.reference.timer", title: "Time tracking" };
    await runtime.start(first);
    FakeWorker.commandIdOnActivate = "denote.other.command";
    FakeWorker.timeTrackingOnActivate = { id: "denote.other.timer", title: "Time tracking" };
    await expect(runtime.start(second)).rejects.toThrow();
    expect(failed).toHaveBeenCalledWith("denote.other", expect.objectContaining({
      message: expect.stringContaining("duplicate time-tracking"),
    }));
    expect(runtime.isRunning("denote.reference")).toBe(true);
    expect(runtime.isRunning("denote.other")).toBe(false);
    await runtime.stopAll();
  });

  it("exposes reminders through the actual isolated worker capability", async () => {
    await bridgeRealPluginWorker();
    const source = pluginWithReminders();
    const registration = {
      id: "denote.reference.reminders",
      title: "Reminders",
      defaultSnoozeMinutes: 15,
    };
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(`
      export default {
        manifest: ${JSON.stringify(source.catalog.manifest)},
        activate(context) {
          const reminders = context.capabilities.reminders;
          if (!reminders) throw Error("Missing reminders");
          context.subscriptions.add(reminders.register({
            ...${JSON.stringify(registration)},
            targets() {
              return ${JSON.stringify(reminderTargetsModel)};
            },
            query() {
              return ${JSON.stringify(reminderModel)};
            },
            mutate() {
              return ${JSON.stringify(reminderModel)};
            },
          }));
        },
      };
    `);
    const changed = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      changed,
    );

    await runtime.start(source);

    expect(changed).toHaveBeenLastCalledWith([
      { pluginId: "denote.reference", ...registration },
    ]);
    await expect(
      runtime.parseReminderTargets(
        "denote.reference",
        registration.id,
        {
          document: {
            path: "Plan.md",
            title: "Plan",
            source: "- [ ] Synthetic",
          },
        },
      ),
    ).resolves.toEqual(reminderTargetsModel);
    await runtime.stop("denote.reference");
    expect(changed).toHaveBeenLastCalledWith([]);
  });

  it("force stops a note graph without waiting for queued deactivation", async () => {
    const changed = vi.fn();
    const registration = {
      id: "denote.reference.graph",
      title: "Note graph",
    };
    FakeWorker.noteGraphOnActivate = registration;
    FakeWorker.completeNoteGraphIndexes = false;
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      changed,
    );
    await runtime.start(pluginWithNoteGraph());

    const indexing = runtime.indexNoteGraph(
      "denote.reference",
      registration.id,
      {
        mode: "replace",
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
      },
    );
    const rejected = expect(indexing).rejects.toThrow(/stopped/i);
    await runtime.forceStop("denote.reference");

    await rejected;
    expect(FakeWorker.instances[0].terminated).toBe(true);
    expect(changed).toHaveBeenLastCalledWith([]);
  });

  it("runs legacy Kanban parsing and migration through the actual isolated worker capability", async () => {
    await bridgeRealPluginWorker();
    const source = pluginWithKanbanBoard();
    const registration = {
      id: "denote.reference.kanban",
      title: "Kanban boards",
      fileSuffixes: [".kanban.md"],
      defaultFileName: "Board.kanban.md",
      sourceFormats: ["denote-kanban-v1", "obsidian-kanban"],
    };
    const legacyModel = {
      ...kanbanBoardModel,
      sourceFormat: "obsidian-kanban",
    };
    const migratedModel = {
      ...kanbanBoardModel,
      sourceFormat: "denote-kanban-v1",
    };
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(`
      export default {
        manifest: ${JSON.stringify(source.catalog.manifest)},
        activate(context) {
          const kanban = context.capabilities.kanbanBoard;
          if (!kanban) throw Error("Missing Kanban board");
          context.subscriptions.add(kanban.register({
            ...${JSON.stringify(registration)},
            parse() {
              return ${JSON.stringify(legacyModel)};
            },
            edit(request) {
              if (request.edit.type !== "migrate") throw Error("Expected migration");
              return {
                source: request.source + "\\nupdated",
                model: ${JSON.stringify(migratedModel)},
              };
            },
          }));
        },
      };
    `);
    const changed = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      changed,
    );

    await runtime.start(source);

    expect(changed).toHaveBeenLastCalledWith([
      { pluginId: "denote.reference", ...registration },
    ]);
    await expect(
      runtime.parseKanbanBoard("denote.reference", registration.id, {
        path: "Synthetic.kanban.md",
        source: "# Synthetic",
      }),
    ).resolves.toEqual(legacyModel);
    await expect(
      runtime.editKanbanBoard("denote.reference", registration.id, {
        path: "Synthetic.kanban.md",
        source: "# Synthetic",
        edit: {
          type: "migrate",
          title: "Updated",
        },
      }),
    ).resolves.toEqual({
      source: "# Synthetic\nupdated",
      model: migratedModel,
    });
    await runtime.stop("denote.reference");
  });

  it("terminates a Kanban registration without permission", async () => {
    const onError = vi.fn();
    FakeWorker.kanbanBoardOnActivate = {
      id: "denote.reference.kanban",
      title: "Kanban boards",
      fileSuffixes: [".kanban.md"],
      defaultFileName: "Board.kanban.md",
    };
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      onError,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      vi.fn(),
    );

    await runtime.start(plugin()).catch(() => {});

    await vi.waitFor(() => {
      expect(FakeWorker.instances[0].terminated).toBe(true);
      expect(onError).toHaveBeenCalledWith(
        "denote.reference",
        expect.objectContaining({
          message: expect.stringMatching(/Kanban board/i),
        }),
      );
    });
  });

  it("registers and removes a diagram renderer through the actual isolated worker capability", async () => {
    await bridgeRealPluginWorker();
    const source = pluginWithDiagramRenderer();
    const registration = {
      id: "denote.reference.mermaid",
      title: "Mermaid diagrams",
      languages: ["mermaid"],
    };
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(`
      export default {
        manifest: ${JSON.stringify(source.catalog.manifest)},
        activate(context) {
          const renderer = context.capabilities.diagramRenderer;
          if (!renderer) throw Error("Missing diagram renderer");
          context.subscriptions.add(renderer.register(${JSON.stringify(registration)}));
        },
      };
    `);
    const changed = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      changed,
    );

    await runtime.start(source);

    expect(changed).toHaveBeenLastCalledWith([
      { pluginId: "denote.reference", ...registration },
    ]);
    await runtime.stop("denote.reference");
    expect(changed).toHaveBeenLastCalledWith([]);
  });

  it("terminates an unauthorized diagram renderer registration", async () => {
    const source = plugin();
    const onError = vi.fn();
    const runtime = new PluginWorkerRuntime(vi.fn(), onError);

    await runtime.start(source);
    FakeWorker.instances[0].runtimePort?.postMessage({
      type: "register-diagram-renderer",
      id: "denote.reference.mermaid",
      title: "Mermaid diagrams",
      languages: ["mermaid"],
    });

    await vi.waitFor(() => {
      expect(onError).toHaveBeenCalledWith(
        "denote.reference",
        expect.objectContaining({
          message: expect.stringMatching(/diagram renderer/i),
        }),
      );
      expect(runtime.isRunning("denote.reference")).toBe(false);
    });
  });

  it("terminates a structured viewer registration without permission", async () => {
    const onError = vi.fn();
    FakeWorker.structuredViewerOnActivate = {
      id: "denote.reference.structured",
      title: "Structured data",
      extensions: ["json"],
    };
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      onError,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      vi.fn(),
    );

    await runtime.start(plugin()).catch(() => {});

    await vi.waitFor(() => {
      expect(FakeWorker.instances[0].terminated).toBe(true);
      expect(onError).toHaveBeenCalledWith(
        "denote.reference",
        expect.objectContaining({
          message: expect.stringMatching(/structured viewer/i),
        }),
      );
    });
  });

  it("registers emoji data transactionally and removes it immediately when stopping", async () => {
    const changed = vi.fn();
    FakeWorker.emojiPickerOnActivate = emojiPicker;
    const runtime = new PluginWorkerRuntime(
      vi.fn(), vi.fn(), undefined, undefined, undefined, undefined, undefined, undefined, changed,
    );
    await runtime.start(pluginWithEmojiPicker());
    expect(changed).toHaveBeenLastCalledWith([{ ...emojiPicker, pluginId: "denote.reference" }]);
    expect(runtime.getEmojiPicker("denote.reference", emojiPicker.id).entries).toEqual(emojiPicker.entries);
    const stop = runtime.stop("denote.reference");
    expect(changed).toHaveBeenLastCalledWith([]);
    expect(() => runtime.getEmojiPicker("denote.reference", emojiPicker.id)).toThrow();
    await stop;
    await runtime.start(pluginWithEmojiPicker());
    expect(changed).toHaveBeenLastCalledWith([{ ...emojiPicker, pluginId: "denote.reference" }]);
    FakeWorker.instances[0].runtimePort?.postMessage({ type: "runtime-error", error: "Late old worker" });
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(runtime.isRunning("denote.reference")).toBe(true);
    FakeWorker.instances[1].runtimePort?.postMessage({ type: "runtime-error", error: "Synthetic crash" });
    await vi.waitFor(() => expect(changed).toHaveBeenLastCalledWith([]));
  });

  it("discards staged emoji data on activation failure", async () => {
    const changed = vi.fn();
    FakeWorker.emojiPickerOnActivate = emojiPicker;
    FakeWorker.failActivationAfterSourceControl = true;
    const runtime = new PluginWorkerRuntime(
      vi.fn(), vi.fn(), undefined, undefined, undefined, undefined, undefined, undefined, changed,
    );
    await expect(runtime.start(pluginWithEmojiPicker())).rejects.toThrow();
    expect(changed.mock.calls.every(([pickers]) => pickers.length === 0)).toBe(true);
  });

  it("refuses emoji registration without permission, declared settings or unique identity", async () => {
    for (const source of [plugin(), {
      ...plugin(), approvedPermissions: [...catalog.manifest.permissions, { capability: "emoji-picker" } as const],
    }]) {
      FakeWorker.emojiPickerOnActivate = emojiPicker;
      const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
      await expect(runtime.start(source)).rejects.toThrow();
    }
    const errors = vi.fn();
    const runtime = new PluginWorkerRuntime(vi.fn(), errors);
    await runtime.start(pluginWithEmojiPicker());
    FakeWorker.instances[FakeWorker.instances.length - 1]?.runtimePort?.postMessage({
      type: "register-emoji-picker", picker: emojiPicker,
    });
    await vi.waitFor(() => expect(errors).toHaveBeenCalled());
    expect(runtime.isRunning("denote.reference")).toBe(false);
  });

  it("registers and disposes emoji data through the actual isolated worker capability", async () => {
    await bridgeRealPluginWorker();
    const source = pluginWithEmojiPicker();
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(`
      export default {
        manifest: ${JSON.stringify(source.catalog.manifest)},
        activate(context) {
          if (context.capabilities.workspaceWrite || context.capabilities.network) throw Error("Unexpected access");
          context.subscriptions.add(context.capabilities.emojiPicker.register(${JSON.stringify(emojiPicker)}));
        },
      };
    `);
    const changed = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(), vi.fn(), undefined, undefined, undefined, undefined, undefined, undefined, changed,
    );
    await runtime.start(source);
    expect(changed).toHaveBeenLastCalledWith([{ ...emojiPicker, pluginId: "denote.reference" }]);
    expect(BridgedWorker.instances[0].received).toEqual([{ type: "activate" }]);
    await runtime.stop("denote.reference");
    expect(changed).toHaveBeenLastCalledWith([]);
  });

  it("loads code only when started and publishes commands after activation", async () => {
    const onCommandsChanged = vi.fn();
    const runtime = new PluginWorkerRuntime(onCommandsChanged, vi.fn());

    expect(api.readPluginEntrypoint).not.toHaveBeenCalled();
    await runtime.start(plugin());
    const worker = FakeWorker.instances[0];

    expect(api.readPluginEntrypoint).toHaveBeenCalledWith("denote.reference");
    expect(worker.connectMessage).toEqual({
      type: "connect",
      moduleUrl: expect.stringMatching(/^data:text\/javascript;base64,/),
      pluginId: "denote.reference",
      expectedVersion: catalog.manifest.version,
      permissions: catalog.manifest.permissions.map(
        (permission) => permission.capability,
      ),
    });
    expect(onCommandsChanged).toHaveBeenLastCalledWith([
      {
        pluginId: "denote.reference",
        id: "denote.reference.ping",
        title: "Reference command",
      },
    ]);
    await runtime.runCommand(
      "denote.reference",
      "denote.reference.ping",
      { workspaceScope: "/vault", projectId: null, sourceControlActionId: null },
    );
    expect(worker.runtimePort?.messages).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          type: "command-result",
          requestId: "request-id",
        }),
      ]),
    );
  });

  it("tears down a worker that throws an uncaught error and reports the crash once", async () => {
    const onCommandsChanged = vi.fn();
    const onError = vi.fn();
    const runtime = new PluginWorkerRuntime(onCommandsChanged, onError);
    await runtime.start(plugin());
    const worker = FakeWorker.instances[0];
    expect(onCommandsChanged).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: "denote.reference.ping" }),
    ]);

    worker.dispatchEvent(new ErrorEvent("error", { message: "Synthetic uncaught failure" }));

    await vi.waitFor(() => expect(onError).toHaveBeenCalledOnce());
    expect(onError).toHaveBeenCalledWith(
      "denote.reference",
      expect.objectContaining({ message: "Synthetic uncaught failure" }),
      "crash",
    );
    expect(runtime.isRunning("denote.reference")).toBe(false);
    expect(worker.terminated).toBe(true);
    expect(onCommandsChanged).toHaveBeenLastCalledWith([]);
    worker.dispatchEvent(new ErrorEvent("error", { message: "Late duplicate failure" }));
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    expect(onError).toHaveBeenCalledOnce();
  });

  it("starts an installed version under its recorded manifest", async () => {
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    const installed = plugin();
    installed.runtimeManifest = {
      ...installed.catalog.manifest,
      version: "0.0.9",
    };

    await runtime.start(installed);

    expect(FakeWorker.instances[0].connectMessage).toMatchObject({
      pluginId: "denote.reference",
      expectedVersion: "0.0.9",
    });
  });

  it("stages, updates, dispatches, and removes source control contributions", async () => {
    FakeWorker.sourceControlModelOnActivate = sourceControlModel;
    const onSourceControlChanged = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      onSourceControlChanged,
    );

    await runtime.start(pluginWithSourceControl());
    const worker = FakeWorker.instances[0];
    expect(onSourceControlChanged).toHaveBeenLastCalledWith([
      {
        pluginId: "denote.reference",
        id: "denote.reference.git",
        title: "Git",
        model: sourceControlModel,
      },
    ]);

    const updatedModel: PluginSourceControlViewModel = {
      ...sourceControlModel,
      repository: {
        ...sourceControlModel.repository,
        busy: true,
        busyMessage: "Refreshing",
        activeOperationId: GIT_OPERATION_ID,
      },
    };
    worker.runtimePort?.postMessage({
      type: "update-source-control",
      id: "denote.reference.git",
      model: updatedModel,
    });
    await vi.waitFor(() => {
      expect(onSourceControlChanged).toHaveBeenLastCalledWith([
        expect.objectContaining({ model: updatedModel }),
      ]);
    });

    await runtime.runSourceControlAction(
      "denote.reference",
      "denote.reference.git",
      { id: "refresh", values: { force: true } },
      { workspaceScope: "/vault", projectId: null, sourceControlActionId: null },
    );
    expect(worker.received).toContainEqual({
      type: "run-source-control-action",
      providerId: "denote.reference.git",
      action: { id: "refresh", values: { force: true } },
      requestId: "request-id",
    });

    // The cancel control returns the provider's own operation ID to it.
    await runtime.runSourceControlAction(
      "denote.reference",
      "denote.reference.git",
      { id: "cancel-operation", values: { operationId: GIT_OPERATION_ID } },
      { workspaceScope: "/vault", projectId: null, sourceControlActionId: null },
    );
    expect(worker.received).toContainEqual({
      type: "run-source-control-action",
      providerId: "denote.reference.git",
      action: {
        id: "cancel-operation",
        values: { operationId: GIT_OPERATION_ID },
      },
      requestId: "request-id",
    });

    await runtime.stop("denote.reference");
    expect(onSourceControlChanged).toHaveBeenLastCalledWith([]);
  });

  it("ignores a source control update that races an orderly stop", async () => {
    FakeWorker.sourceControlModelOnActivate = sourceControlModel;
    FakeWorker.sourceControlUpdateOnDeactivate = sourceControlModel;
    const onError = vi.fn();
    const onSourceControlChanged = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      onError,
      undefined,
      undefined,
      undefined,
      onSourceControlChanged,
    );

    await runtime.start(pluginWithSourceControl());
    await runtime.stop("denote.reference");

    expect(onError).not.toHaveBeenCalled();
    expect(onSourceControlChanged).toHaveBeenLastCalledWith([]);
  });

  it.each([
    { type: "register-status", id: "denote.reference.status", text: "main · clean" },
    { type: "runtime-error", error: "Plugin runtime is stopping." },
  ])("ignores a late $type while an update stops the plugin", async (message) => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    FakeWorker.sourceControlModelOnActivate = sourceControlModel;
    FakeWorker.messageOnDeactivate = message;
    const onError = vi.fn();
    const runtime = new PluginWorkerRuntime(vi.fn(), onError);
    const plugin = pluginWithSourceControl();
    plugin.approvedPermissions = [...plugin.approvedPermissions, { capability: "status" }];

    await runtime.start(plugin);
    await runtime.stop("denote.reference");
    FakeWorker.messageOnDeactivate = null;
    await runtime.start(plugin);

    expect(onError).not.toHaveBeenCalled();
    expect(runtime.isRunning("denote.reference")).toBe(true);
    logged.mockRestore();
  });

  it("still stops a plugin that updates a source control provider it never registered", async () => {
    const onError = vi.fn();
    const runtime = new PluginWorkerRuntime(vi.fn(), onError);

    await runtime.start(pluginWithSourceControl());
    FakeWorker.instances[0].runtimePort?.postMessage({
      type: "update-source-control",
      id: "denote.reference.git",
      model: sourceControlModel,
    });

    await vi.waitFor(() =>
      expect(onError).toHaveBeenCalledWith(
        "denote.reference",
        expect.objectContaining({
          message:
            "Plugin denote.reference attempted to update an unregistered source control provider.",
        }),
      ),
    );
  });

  it("stages, replaces, and removes automatic local commit schedules", async () => {
    FakeWorker.automaticCommitOnActivate = {
      id: "denote.reference.nightly",
      intervalMinutes: 15,
      message: "Synthetic automatic commit",
      includePatterns: ["notes"],
      excludePatterns: ["notes/drafts"],
      authorName: null,
      authorEmail: null,
      pushAfterCommit: false,
    };
    const onAutomaticCommitsChanged = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      onAutomaticCommitsChanged,
    );

    await runtime.start(pluginWithAutomaticCommit());
    const worker = FakeWorker.instances[0];
    expect(onAutomaticCommitsChanged).toHaveBeenLastCalledWith([
      {
        pluginId: "denote.reference",
        id: "denote.reference.nightly",
        intervalMinutes: 15,
        message: "Synthetic automatic commit",
        includePatterns: ["notes"],
        excludePatterns: ["notes/drafts"],
        authorName: null,
        authorEmail: null,
        pushAfterCommit: false,
      },
    ]);

    worker.runtimePort?.postMessage({
      type: "update-automatic-local-commit",
      schedule: {
        id: "denote.reference.nightly",
        intervalMinutes: 30,
        message: "Synthetic automatic commit",
        includePatterns: [],
        excludePatterns: [],
        authorName: "Synthetic Author",
        authorEmail: "synthetic@example.invalid",
        pushAfterCommit: false,
      },
    });
    await vi.waitFor(() => {
      expect(onAutomaticCommitsChanged).toHaveBeenLastCalledWith([
        expect.objectContaining({
          intervalMinutes: 30,
          includePatterns: [],
          authorName: "Synthetic Author",
        }),
      ]);
    });

    worker.runtimePort?.postMessage({
      type: "unregister-automatic-local-commit",
      id: "denote.reference.nightly",
    });
    await vi.waitFor(() => {
      expect(onAutomaticCommitsChanged).toHaveBeenLastCalledWith([]);
    });
    expect(worker.terminated).toBe(false);
  });

  it("removes automatic local commit schedules when a plugin is disabled", async () => {
    FakeWorker.automaticCommitOnActivate = {
      id: "denote.reference.nightly",
      intervalMinutes: 5,
      message: "Synthetic automatic commit",
      includePatterns: [],
      excludePatterns: [],
      authorName: null,
      authorEmail: null,
      pushAfterCommit: false,
    };
    const onAutomaticCommitsChanged = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      onAutomaticCommitsChanged,
    );
    await runtime.start(pluginWithAutomaticCommit());
    expect(onAutomaticCommitsChanged).toHaveBeenLastCalledWith([
      expect.objectContaining({ id: "denote.reference.nightly" }),
    ]);

    await runtime.stop("denote.reference");

    expect(onAutomaticCommitsChanged).toHaveBeenLastCalledWith([]);
  });

  it("rolls back staged automatic local commit schedules when activation fails", async () => {
    FakeWorker.automaticCommitOnActivate = {
      id: "denote.reference.nightly",
      intervalMinutes: 5,
      message: "Synthetic automatic commit",
      includePatterns: [],
      excludePatterns: [],
      authorName: null,
      authorEmail: null,
      pushAfterCommit: false,
    };
    FakeWorker.failActivationAfterSourceControl = true;
    const onAutomaticCommitsChanged = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      onAutomaticCommitsChanged,
    );

    await expect(runtime.start(pluginWithAutomaticCommit())).rejects.toThrow(
      "Synthetic activation failure",
    );

    expect(
      onAutomaticCommitsChanged.mock.calls.some(
        ([schedules]) => Array.isArray(schedules) && schedules.length > 0,
      ),
    ).toBe(false);
    expect(FakeWorker.instances[0].terminated).toBe(true);
  });

  it("terminates automatic local commit registrations without permission", async () => {
    FakeWorker.automaticCommitOnActivate = {
      id: "denote.reference.nightly",
      intervalMinutes: 5,
      message: "Synthetic automatic commit",
      includePatterns: [],
      excludePatterns: [],
      authorName: null,
      authorEmail: null,
      pushAfterCommit: false,
    };
    const onError = vi.fn();
    const onAutomaticCommitsChanged = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      onError,
      undefined,
      undefined,
      undefined,
      undefined,
      onAutomaticCommitsChanged,
    );

    await runtime.start(plugin()).catch(() => {});

    await vi.waitFor(() => {
      expect(FakeWorker.instances[0].terminated).toBe(true);
      expect(onError).toHaveBeenCalledWith(
        "denote.reference",
        expect.objectContaining({
          message: expect.stringMatching(/automatic local commit/i),
        }),
      );
    });

    expect(
      onAutomaticCommitsChanged.mock.calls.every(
        ([schedules]) => Array.isArray(schedules) && schedules.length === 0,
      ),
    ).toBe(true);
  });

  it("terminates automatic push registrations without permission", async () => {
    FakeWorker.automaticCommitOnActivate = {
      id: "denote.reference.nightly",
      intervalMinutes: 5,
      message: "Synthetic automatic commit",
      includePatterns: [],
      excludePatterns: [],
      authorName: null,
      authorEmail: null,
      pushAfterCommit: true,
    };
    const onError = vi.fn();
    const onAutomaticCommitsChanged = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      onError,
      undefined,
      undefined,
      undefined,
      undefined,
      onAutomaticCommitsChanged,
    );

    await runtime.start(pluginWithAutomaticCommit()).catch(() => {});

    await vi.waitFor(() => {
      expect(FakeWorker.instances[0].terminated).toBe(true);
      expect(onError).toHaveBeenCalledWith(
        "denote.reference",
        expect.objectContaining({
          message: expect.stringMatching(/automatic local commit/i),
        }),
      );
    });
    expect(
      onAutomaticCommitsChanged.mock.calls.every(
        ([schedules]) => Array.isArray(schedules) && schedules.length === 0,
      ),
    ).toBe(true);
  });

  it("terminates an automatic local commit update for an unknown schedule", async () => {
    const onError = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      onError,
      undefined,
      undefined,
      undefined,
      undefined,
      vi.fn(),
    );
    await runtime.start(pluginWithAutomaticCommit());
    const worker = FakeWorker.instances[0];

    worker.runtimePort?.postMessage({
      type: "update-automatic-local-commit",
      schedule: {
        id: "denote.reference.nightly",
        intervalMinutes: 5,
        message: "Synthetic automatic commit",
        includePatterns: [],
        excludePatterns: [],
        authorName: null,
        authorEmail: null,
        pushAfterCommit: false,
      },
    });

    await vi.waitFor(() => {
      expect(worker.terminated).toBe(true);
      expect(onError).toHaveBeenCalledWith(
        "denote.reference",
        expect.objectContaining({
          message: expect.stringMatching(/automatic local commit/i),
        }),
      );
    });
  });

  it("registers and disposes real automatic local commit schedules", async () => {
    const workerScope: Record<string, unknown> & {
      onmessage:
        | ((event: { data: unknown; ports: FakePort[] }) => Promise<void>)
        | null;
    } = { onmessage: null };
    vi.stubGlobal("self", workerScope);
    vi.resetModules();
    await import("./pluginWorker");
    const pluginModule = dataModuleUrl(`
      export default {
        manifest: { id: "denote.reference", version: "0.1.0" },
        async activate(context) {
          const settings = await context.settings.getAll();
          const registration = context.capabilities.automaticLocalCommit.register({
            id: "denote.reference.nightly",
            intervalMinutes: settings.intervalMinutes,
            message: "Synthetic automatic commit",
            includePatterns: ["notes/"],
            pushAfterCommit: true,
          });
          registration.update({
            intervalMinutes: 45,
            message: "Synthetic automatic commit",
            excludePatterns: ["notes/drafts"],
          });
          context.subscriptions.add(registration);
          try {
            context.capabilities.automaticLocalCommit.register({
              id: "denote.reference.invalid",
              intervalMinutes: 0,
              message: "Synthetic automatic commit",
            });
          } catch (error) {
            context.logger.warn(error.message);
          }
        },
      };
    `);
    const port = new FakePort();

    await workerScope.onmessage?.({
      data: {
        type: "connect",
        moduleUrl: pluginModule,
        pluginId: "denote.reference",
        expectedVersion: "0.1.0",
        permissions: ["automatic-local-commit", "automatic-git-push"],
      },
      ports: [port],
    });
    await vi.waitFor(() =>
      expect(port.messages).toContainEqual({ type: "ready" }),
    );
    port.onmessage?.(
      new MessageEvent("message", { data: { type: "activate" } }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual(
        expect.objectContaining({ type: "host-request", operation: "settings.get" }),
      );
    });
    port.onmessage?.(
      new MessageEvent("message", {
        data: {
          type: "host-response",
          requestId: "request-id",
          value: { intervalMinutes: 20 },
        },
      }),
    );

    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({
        type: "register-automatic-local-commit",
        schedule: {
          id: "denote.reference.nightly",
          intervalMinutes: 20,
          message: "Synthetic automatic commit",
          // A trailing slash is normalized away, so a prefix always names a
          // path segment.
          includePatterns: ["notes"],
          excludePatterns: [],
          authorName: null,
          authorEmail: null,
          pushAfterCommit: true,
        },
      });
      expect(port.messages).toContainEqual({
        type: "update-automatic-local-commit",
        schedule: {
          id: "denote.reference.nightly",
          intervalMinutes: 45,
          message: "Synthetic automatic commit",
          includePatterns: [],
          excludePatterns: ["notes/drafts"],
          authorName: null,
          authorEmail: null,
          pushAfterCommit: false,
        },
      });
      expect(port.messages).toContainEqual({ type: "activated" });
    });
    // A zero interval is refused inside the worker, so an unusable schedule
    // never reaches the host at all.
    expect(port.messages).toContainEqual(
      expect.objectContaining({
        type: "log",
        level: "warn",
        message: expect.stringMatching(/interval must be a whole number/i),
      }),
    );
    expect(
      port.messages.filter(
        (message) =>
          isRecord(message) &&
          message.type === "register-automatic-local-commit",
      ),
    ).toHaveLength(1);

    port.onmessage?.(
      new MessageEvent("message", {
        data: { type: "deactivate", requestId: "deactivate-automatic-commit" },
      }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({
        type: "unregister-automatic-local-commit",
        id: "denote.reference.nightly",
      });
    });
  });

  it("rolls back staged source control contributions when activation fails", async () => {
    FakeWorker.sourceControlModelOnActivate = sourceControlModel;
    FakeWorker.failActivationAfterSourceControl = true;
    const onSourceControlChanged = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      onSourceControlChanged,
    );

    await expect(runtime.start(pluginWithSourceControl())).rejects.toThrow(
      "Synthetic activation failure",
    );

    expect(
      onSourceControlChanged.mock.calls.some(
        ([providers]) => Array.isArray(providers) && providers.length > 0,
      ),
    ).toBe(false);
    expect(FakeWorker.instances[0].terminated).toBe(true);
  });

  it("terminates duplicate source control registrations", async () => {
    FakeWorker.sourceControlModelOnActivate = sourceControlModel;
    const onError = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      onError,
      undefined,
      undefined,
      undefined,
      vi.fn(),
    );
    await runtime.start(pluginWithSourceControl());
    const worker = FakeWorker.instances[0];

    worker.runtimePort?.postMessage({
      type: "register-source-control",
      id: "denote.reference.git",
      title: "Duplicate",
      model: sourceControlModel,
    });

    await vi.waitFor(() => {
      expect(worker.terminated).toBe(true);
      expect(onError).toHaveBeenCalledWith(
        "denote.reference",
        expect.objectContaining({
          message: expect.stringMatching(/duplicate source control/i),
        }),
      );
    });
  });

  it("rejects source control provider IDs that collide across plugins", async () => {
    FakeWorker.sourceControlModelOnActivate = sourceControlModel;
    FakeWorker.commandIdOnActivate = "denote.reference.git.ping";
    FakeWorker.sourceControlProviderIdOnActivate =
      "denote.reference.git.provider";
    const onError = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      onError,
      undefined,
      undefined,
      undefined,
      vi.fn(),
    );
    await runtime.start(pluginWithSourceControlId("denote.reference"));

    await runtime
      .start(pluginWithSourceControlId("denote.reference.git"))
      .catch(() => {});

    await vi.waitFor(() => {
      expect(FakeWorker.instances[1]?.terminated).toBe(true);
      expect(onError).toHaveBeenCalledWith(
        "denote.reference.git",
        expect.objectContaining({
          message: expect.stringMatching(/duplicate source control/i),
        }),
      );
    });
  });

  it("rejects mismatched source control action result types", async () => {
    FakeWorker.sourceControlModelOnActivate = sourceControlModel;
    FakeWorker.sourceControlActionResultType = "command-result";
    const onError = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      onError,
      undefined,
      undefined,
      undefined,
      vi.fn(),
    );
    await runtime.start(pluginWithSourceControl());

    await expect(
      runtime.runSourceControlAction(
        "denote.reference",
        "denote.reference.git",
        { id: "refresh" },
        { workspaceScope: "/vault", projectId: null, sourceControlActionId: null },
      ),
    ).rejects.toThrow();

    expect(FakeWorker.instances[0].terminated).toBe(true);
    expect(onError).toHaveBeenCalledWith(
      "denote.reference",
      expect.objectContaining({
        message: expect.stringMatching(/unexpected command-result/i),
      }),
    );
  });

  it("expires source control action leases when project identity changes", async () => {
    FakeWorker.sourceControlModelOnActivate = sourceControlModel;
    FakeWorker.completeSourceControlActions = false;
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    runtime.setProjectContext({
      projectId: "project-alpha",
      rootPath: "code/alpha",
    });
    await runtime.start(pluginWithSourceControl(true));
    const worker = FakeWorker.instances[0];

    const action = runtime.runSourceControlAction(
      "denote.reference",
      "denote.reference.git",
      { id: "refresh" },
      { workspaceScope: "/vault", projectId: "project-alpha", sourceControlActionId: null },
    );
    runtime.setProjectContext({
      projectId: "project-beta",
      rootPath: "code/beta",
    });
    worker.runtimePort?.postMessage({
      type: "host-request",
      requestId: "source-control-host-request",
      actionId: "request-id",
      operation: "process.run",
      value: { executable: "/usr/bin/printf", arguments: [] },
    });

    await vi.waitFor(() => {
      expect(worker.received).toContainEqual({
        type: "host-response",
        requestId: "source-control-host-request",
        error: "Plugin action capability lease is invalid or expired.",
      });
    });
    expect(api.pluginProcessRequest).not.toHaveBeenCalled();
    worker.runtimePort?.postMessage({
      type: "source-control-action-result",
      requestId: "request-id",
    });
    await action;
  });

  it("carries the captured project ID through process requests after a same-ID root move", async () => {
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    runtime.setProjectContext({
      projectId: "project-alpha",
      rootPath: "code/alpha",
    });
    await runtime.start(pluginWithProjectContext());
    const worker = FakeWorker.instances[0];
    FakeWorker.completeCommands = false;

    const command = runtime.runCommand(
      "denote.reference",
      "denote.reference.ping",
      { workspaceScope: "/vault", projectId: "project-alpha", sourceControlActionId: null },
    );
    runtime.setProjectContext({
      projectId: "project-alpha",
      rootPath: "moved/alpha",
    });
    worker.runtimePort?.postMessage({
      type: "host-request",
      requestId: "process-request",
      actionId: "request-id",
      operation: "process.run",
      value: { executable: "/usr/bin/printf", arguments: ["hello"] },
    });

    await vi.waitFor(() => {
      expect(api.pluginProcessRequest).toHaveBeenCalledWith(
        "denote.reference",
        { executable: "/usr/bin/printf", arguments: ["hello"] },
        "project-alpha",
      );
    });
    worker.runtimePort?.postMessage({
      type: "command-result",
      requestId: "request-id",
    });
    await command;
  });

  it("keeps process-only commands unscoped across project changes", async () => {
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    runtime.setProjectContext({
      projectId: "project-alpha",
      rootPath: "code/alpha",
    });
    await runtime.start(plugin());
    const worker = FakeWorker.instances[0];
    FakeWorker.completeCommands = false;

    const command = runtime.runCommand(
      "denote.reference",
      "denote.reference.ping",
      { workspaceScope: "/vault", projectId: "project-alpha", sourceControlActionId: null },
    );
    runtime.setProjectContext({
      projectId: "project-beta",
      rootPath: "code/beta",
    });
    worker.runtimePort?.postMessage({
      type: "host-request",
      requestId: "process-request",
      actionId: "request-id",
      operation: "process.run",
      value: { executable: "/usr/bin/printf", arguments: [] },
    });

    await vi.waitFor(() => {
      expect(api.pluginProcessRequest).toHaveBeenCalledWith(
        "denote.reference",
        { executable: "/usr/bin/printf", arguments: [] },
        null,
      );
    });
    worker.runtimePort?.postMessage({
      type: "command-result",
      requestId: "request-id",
    });
    await command;
  });

  it("invalidates a project-scoped command when project identity changes", async () => {
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    runtime.setProjectContext({
      projectId: "project-alpha",
      rootPath: "code/alpha",
    });
    await runtime.start(pluginWithProjectContext());
    const worker = FakeWorker.instances[0];
    FakeWorker.completeCommands = false;

    const command = runtime.runCommand(
      "denote.reference",
      "denote.reference.ping",
      { workspaceScope: "/vault", projectId: "project-alpha", sourceControlActionId: null },
    );
    runtime.setProjectContext({
      projectId: "project-beta",
      rootPath: "code/beta",
    });
    worker.runtimePort?.postMessage({
      type: "host-request",
      requestId: "process-request",
      actionId: "request-id",
      operation: "process.run",
      value: { executable: "/usr/bin/printf", arguments: [] },
    });

    await vi.waitFor(() => {
      expect(worker.received).toContainEqual({
        type: "host-response",
        requestId: "process-request",
        error: "Plugin action capability lease is invalid or expired.",
      });
    });
    expect(api.pluginProcessRequest).not.toHaveBeenCalled();
    worker.runtimePort?.postMessage({
      type: "command-result",
      requestId: "request-id",
    });
    await command;
  });

  it("provides action-scoped capabilities to real pluginWorker.ts commands", async () => {
    const workerScope: Record<string, unknown> & {
      onmessage:
        | ((event: { data: unknown; ports: FakePort[] }) => Promise<void>)
        | null;
    } = { onmessage: null };
    vi.stubGlobal("self", workerScope);
    vi.resetModules();
    await import("./pluginWorker");

    const pluginModule = dataModuleUrl(`
      export default {
        manifest: { id: "denote.reference", version: "0.1.0" },
        async activate(context) {
          context.capabilities.commands.register({
            id: "denote.reference.read",
            title: "Read note",
            async run(action) {
              await action.capabilities.workspaceRead.readText("note.md");
            },
          });
        },
      };
    `);
    const port = new FakePort();

    await workerScope.onmessage?.({
      data: {
        type: "connect",
        moduleUrl: pluginModule,
        pluginId: "denote.reference",
        expectedVersion: "0.1.0",
        permissions: ["commands", "workspace-read"],
      },
      ports: [port],
    });
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({ type: "ready" });
    });
    expect(workerScope.onmessage).toBeNull();
    expect(workerScope.fetch).toBeUndefined();
    expect(workerScope.Worker).toBeUndefined();

    port.onmessage?.(
      new MessageEvent("message", { data: { type: "activate" } }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({ type: "activated" });
    });

    port.onmessage?.(
      new MessageEvent("message", {
        data: {
          type: "run-command",
          commandId: "denote.reference.read",
          requestId: "action-id",
        },
      }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual(
        expect.objectContaining({
          type: "host-request",
          operation: "workspace.read",
          actionId: "action-id",
        }),
      );
    });
    port.onmessage?.(
      new MessageEvent("message", {
        data: {
          type: "host-response",
          requestId: "request-id",
          value: { content: "note", version: "version" },
        },
      }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({
        type: "command-result",
        requestId: "action-id",
      });
    });
  });

  it("registers, updates, runs, and disposes real source control providers", async () => {
    const workerScope: Record<string, unknown> & {
      onmessage:
        | ((event: { data: unknown; ports: FakePort[] }) => Promise<void>)
        | null;
    } = { onmessage: null };
    vi.stubGlobal("self", workerScope);
    vi.resetModules();
    await import("./pluginWorker");

    const updatedModel: PluginSourceControlViewModel = {
      ...sourceControlModel,
      repository: {
        ...sourceControlModel.repository,
        label: "Updated repository",
      },
    };
    const pluginModule = dataModuleUrl(`
      let registration;
      const initialModel = ${JSON.stringify(sourceControlModel)};
      const updatedModel = ${JSON.stringify(updatedModel)};
      export default {
        manifest: { id: "denote.reference", version: "0.1.0" },
        async activate(context) {
          registration = context.capabilities.sourceControl.register({
            id: "denote.reference.git",
            title: "Git",
            initialModel,
            async runAction(action, userAction) {
              await userAction.capabilities.workspaceRead.readText("note.md");
              registration.update(updatedModel);
            },
          });
          context.subscriptions.add(registration);
        },
      };
    `);
    const port = new FakePort();

    await workerScope.onmessage?.({
      data: {
        type: "connect",
        moduleUrl: pluginModule,
        pluginId: "denote.reference",
        expectedVersion: "0.1.0",
        permissions: ["source-control", "workspace-read"],
      },
      ports: [port],
    });
    await vi.waitFor(() => expect(port.messages).toContainEqual({ type: "ready" }));
    port.onmessage?.(
      new MessageEvent("message", { data: { type: "activate" } }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({
        type: "register-source-control",
        id: "denote.reference.git",
        title: "Git",
        model: sourceControlModel,
      });
      expect(port.messages).toContainEqual({ type: "activated" });
    });

    port.onmessage?.(
      new MessageEvent("message", {
        data: {
          type: "run-source-control-action",
          providerId: "denote.reference.git",
          action: { id: "stage", values: { path: "note.md" } },
          requestId: "source-action-id",
        },
      }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual(
        expect.objectContaining({
          type: "host-request",
          operation: "workspace.read",
          actionId: "source-action-id",
        }),
      );
    });
    port.onmessage?.(
      new MessageEvent("message", {
        data: {
          type: "host-response",
          requestId: "request-id",
          value: { content: "synthetic", version: "version-1" },
        },
      }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({
        type: "update-source-control",
        id: "denote.reference.git",
        model: updatedModel,
      });
      expect(port.messages).toContainEqual({
        type: "source-control-action-result",
        requestId: "source-action-id",
      });
    });

    port.onmessage?.(
      new MessageEvent("message", {
        data: { type: "deactivate", requestId: "deactivate-source-control" },
      }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({
        type: "unregister-source-control",
        id: "denote.reference.git",
      });
    });
  });

  it("rejects duplicate source control provider IDs in the plugin worker", async () => {
    const workerScope: Record<string, unknown> & {
      onmessage:
        | ((event: { data: unknown; ports: FakePort[] }) => Promise<void>)
        | null;
    } = { onmessage: null };
    vi.stubGlobal("self", workerScope);
    vi.resetModules();
    await import("./pluginWorker");
    const pluginModule = dataModuleUrl(`
      const model = ${JSON.stringify(sourceControlModel)};
      export default {
        manifest: { id: "denote.reference", version: "0.1.0" },
        activate(context) {
          const provider = {
            id: "denote.reference.git",
            title: "Git",
            initialModel: model,
            runAction() {},
          };
          context.capabilities.sourceControl.register(provider);
          context.capabilities.sourceControl.register(provider);
        },
      };
    `);
    const port = new FakePort();

    await workerScope.onmessage?.({
      data: {
        type: "connect",
        moduleUrl: pluginModule,
        pluginId: "denote.reference",
        expectedVersion: "0.1.0",
        permissions: ["source-control"],
      },
      ports: [port],
    });
    await vi.waitFor(() => expect(port.messages).toContainEqual({ type: "ready" }));
    port.onmessage?.(
      new MessageEvent("message", { data: { type: "activate" } }),
    );

    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({
        type: "activation-error",
        error:
          "Source control provider denote.reference.git is already registered.",
      });
    });
  });

  it("provides current project context during activation and manages subscriptions", async () => {
    const workerScope: Record<string, unknown> & {
      onmessage:
        | ((event: { data: unknown; ports: FakePort[] }) => Promise<void>)
        | null;
    } = { onmessage: null };
    vi.stubGlobal("self", workerScope);
    vi.resetModules();
    await import("./pluginWorker");

    const pluginModule = dataModuleUrl(`
      export default {
        manifest: { id: "denote.reference", version: "0.1.0" },
        async activate(context) {
          const projects = context.capabilities.projectContext;
          context.logger.info("activation-project", { current: projects.getCurrent() });
          let once;
          once = projects.subscribe((event) => {
            context.logger.info("project-once", { current: event.current });
            once.dispose();
          });
          projects.subscribe((event) => {
            context.logger.info("project-retained", {
              previous: event.previous,
              current: event.current,
            });
          });
        },
      };
    `);
    const port = new FakePort();

    await workerScope.onmessage?.({
      data: {
        type: "connect",
        moduleUrl: pluginModule,
        pluginId: "denote.reference",
        expectedVersion: "0.1.0",
        permissions: ["project-context"],
      },
      ports: [port],
    });
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({ type: "ready" });
    });

    port.onmessage?.(
      new MessageEvent("message", {
        data: {
          type: "activate",
          projectContext: {
            projectId: "project-alpha",
            rootPath: "code/alpha",
          },
        },
      }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({
        type: "log",
        level: "info",
        message: "activation-project",
        details: {
          current: {
            projectId: "project-alpha",
            rootPath: "code/alpha",
          },
        },
      });
      expect(port.messages).toContainEqual({ type: "activated" });
    });

    port.onmessage?.(
      new MessageEvent("message", {
        data: {
          type: "project-context-change",
          event: {
            previous: {
              projectId: "project-alpha",
              rootPath: "code/alpha",
            },
            current: {
              projectId: "project-beta",
              rootPath: "code/beta",
            },
            workspaceChanged: false,
          },
        },
      }),
    );
    await vi.waitFor(() => {
      expect(
        port.messages.filter(
          (message) =>
            isRecord(message) && message.message === "project-once",
        ),
      ).toHaveLength(1);
      expect(
        port.messages.filter(
          (message) =>
            isRecord(message) && message.message === "project-retained",
        ),
      ).toHaveLength(1);
    });

    port.onmessage?.(
      new MessageEvent("message", {
        data: {
          type: "project-context-change",
          event: {
            previous: {
              projectId: "project-beta",
              rootPath: "code/beta",
            },
            current: null,
            workspaceChanged: false,
          },
        },
      }),
    );
    await vi.waitFor(() => {
      expect(
        port.messages.filter(
          (message) =>
            isRecord(message) && message.message === "project-retained",
        ),
      ).toHaveLength(2);
      expect(
        port.messages.filter(
          (message) =>
            isRecord(message) && message.message === "project-once",
        ),
      ).toHaveLength(1);
    });

    port.onmessage?.(
      new MessageEvent("message", {
        data: { type: "deactivate", requestId: "deactivate-project" },
      }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({
        type: "deactivated",
        requestId: "deactivate-project",
      });
    });
    port.onmessage?.(
      new MessageEvent("message", {
        data: {
          type: "project-context-change",
          event: {
            previous: null,
            current: {
              projectId: "project-gamma",
              rootPath: "code/gamma",
            },
            workspaceChanged: false,
          },
        },
      }),
    );
    await new Promise<void>((resolve) => queueMicrotask(() => resolve()));
    expect(
      port.messages.filter(
        (message) =>
          isRecord(message) && message.message === "project-retained",
      ),
    ).toHaveLength(2);
  });

  it("serializes project changes before commands while host responses bypass the queue", async () => {
    const workerScope: Record<string, unknown> & {
      onmessage:
        | ((event: { data: unknown; ports: FakePort[] }) => Promise<void>)
        | null;
    } = { onmessage: null };
    vi.stubGlobal("self", workerScope);
    vi.resetModules();
    await import("./pluginWorker");

    const pluginModule = dataModuleUrl(`
      let projectChangeComplete = false;
      export default {
        manifest: { id: "denote.reference", version: "0.1.0" },
        async activate(context) {
          context.capabilities.projectContext.subscribe(async () => {
            await context.storage.get("project-change-gate");
            projectChangeComplete = true;
          });
          context.capabilities.commands.register({
            id: "denote.reference.after-project-change",
            title: "Run after project change",
            run() {
              context.logger.info("command-order", { projectChangeComplete });
            },
          });
        },
      };
    `);
    const port = new FakePort();

    await workerScope.onmessage?.({
      data: {
        type: "connect",
        moduleUrl: pluginModule,
        pluginId: "denote.reference",
        expectedVersion: "0.1.0",
        permissions: ["commands", "project-context"],
      },
      ports: [port],
    });
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({ type: "ready" });
    });
    port.onmessage?.(
      new MessageEvent("message", {
        data: { type: "activate", projectContext: null },
      }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({ type: "activated" });
    });

    port.onmessage?.(
      new MessageEvent("message", {
        data: {
          type: "project-context-change",
          event: {
            previous: null,
            current: {
              projectId: "project-alpha",
              rootPath: "code/alpha",
            },
            workspaceChanged: false,
          },
        },
      }),
    );
    port.onmessage?.(
      new MessageEvent("message", {
        data: {
          type: "run-command",
          commandId: "denote.reference.after-project-change",
          requestId: "ordered-command",
        },
      }),
    );

    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({
        type: "host-request",
        requestId: "request-id",
        operation: "storage.get",
        key: "project-change-gate",
        value: undefined,
        actionId: undefined,
      });
    });
    expect(port.messages).not.toContainEqual({
      type: "command-result",
      requestId: "ordered-command",
    });

    port.onmessage?.(
      new MessageEvent("message", {
        data: {
          type: "host-response",
          requestId: "request-id",
          value: null,
        },
      }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({
        type: "log",
        level: "info",
        message: "command-order",
        details: { projectChangeComplete: true },
      });
      expect(port.messages).toContainEqual({
        type: "command-result",
        requestId: "ordered-command",
      });
    });
  });

  it("reports project context listener failures through runtime errors", async () => {
    const workerScope: Record<string, unknown> & {
      onmessage:
        | ((event: { data: unknown; ports: FakePort[] }) => Promise<void>)
        | null;
    } = { onmessage: null };
    vi.stubGlobal("self", workerScope);
    vi.resetModules();
    await import("./pluginWorker");

    const pluginModule = dataModuleUrl(`
      export default {
        manifest: { id: "denote.reference", version: "0.1.0" },
        async activate(context) {
          context.capabilities.projectContext.subscribe(() => {
            throw new Error("Synthetic project listener failure");
          });
        },
      };
    `);
    const port = new FakePort();

    await workerScope.onmessage?.({
      data: {
        type: "connect",
        moduleUrl: pluginModule,
        pluginId: "denote.reference",
        expectedVersion: "0.1.0",
        permissions: ["project-context"],
      },
      ports: [port],
    });
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({ type: "ready" });
    });
    port.onmessage?.(
      new MessageEvent("message", {
        data: { type: "activate", projectContext: null },
      }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({ type: "activated" });
    });

    port.onmessage?.(
      new MessageEvent("message", {
        data: {
          type: "project-context-change",
          event: {
            previous: null,
            current: {
              projectId: "project-failure",
              rootPath: "synthetic",
            },
            workspaceChanged: false,
          },
        },
      }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({
        type: "runtime-error",
        error: "Synthetic project listener failure",
      });
    });
  });

  it("rejects a plugin module whose manifest does not match the catalog", async () => {
    const workerScope: Record<string, unknown> & {
      onmessage:
        | ((event: { data: unknown; ports: FakePort[] }) => Promise<void>)
        | null;
    } = { onmessage: null };
    vi.stubGlobal("self", workerScope);
    vi.resetModules();
    await import("./pluginWorker");

    const pluginModule = dataModuleUrl(`
      export default {
        manifest: { id: "denote.reference", version: "9.9.9" },
        async activate() {},
      };
    `);
    const port = new FakePort();

    await workerScope.onmessage?.({
      data: {
        type: "connect",
        moduleUrl: pluginModule,
        pluginId: "denote.reference",
        expectedVersion: "0.1.0",
        permissions: ["commands"],
      },
      ports: [port],
    });
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual({ type: "ready" });
    });

    port.onmessage?.(
      new MessageEvent("message", { data: { type: "activate" } }),
    );
    await vi.waitFor(() => {
      expect(port.messages).toContainEqual(
        expect.objectContaining({ type: "activation-error" }),
      );
    });
  });

  it("terminates the worker and removes contributions on disable", async () => {
    const onCommandsChanged = vi.fn();
    const runtime = new PluginWorkerRuntime(onCommandsChanged, vi.fn());
    await runtime.start(plugin());
    const worker = FakeWorker.instances[0];

    await runtime.stop("denote.reference");

    expect(worker.terminated).toBe(true);
    expect(onCommandsChanged).toHaveBeenLastCalledWith([]);
  });

  it("serializes concurrent stop requests", async () => {
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    await runtime.start(plugin());
    const worker = FakeWorker.instances[0];

    await Promise.all([
      runtime.stop("denote.reference"),
      runtime.stop("denote.reference"),
    ]);

    expect(
      worker.received.filter(
        (message) => isRecord(message) && message.type === "deactivate",
      ),
    ).toHaveLength(1);
  });

  it("publishes sidebar contributions and forwards note events", async () => {
    const onSidebarViewsChanged = vi.fn();
    const onStatusItemsChanged = vi.fn();
    const onDecorationsChanged = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      onSidebarViewsChanged,
      onStatusItemsChanged,
      onDecorationsChanged,
    );
    await runtime.start(plugin());
    const worker = FakeWorker.instances[0];

    worker.runtimePort?.postMessage({
      type: "register-sidebar",
      id: "denote.reference.status",
      title: "Plugin reference",
      content: "Active",
    });
    worker.runtimePort?.postMessage({
      type: "register-status",
      id: "denote.reference.active",
      text: "Reference active",
    });
    worker.runtimePort?.postMessage({
      type: "register-decoration",
      id: "denote.reference.marker",
      pattern: "reference",
      style: "highlight",
      caseSensitive: false,
    });
    runtime.broadcastNoteEvent({
      path: "note.md",
      kind: "opened",
    });
    await new Promise<void>((resolve) => queueMicrotask(() => resolve()));

    expect(onSidebarViewsChanged).toHaveBeenLastCalledWith([
      {
        pluginId: "denote.reference",
        id: "denote.reference.status",
        title: "Plugin reference",
        content: "Active",
      },
    ]);
    expect(onStatusItemsChanged).toHaveBeenLastCalledWith([
      {
        pluginId: "denote.reference",
        id: "denote.reference.active",
        text: "Reference active",
      },
    ]);
    expect(onDecorationsChanged).toHaveBeenLastCalledWith([
      {
        pluginId: "denote.reference",
        id: "denote.reference.marker",
        pattern: "reference",
        style: "highlight",
        caseSensitive: false,
      },
    ]);
    expect(worker.received).toEqual(
      expect.arrayContaining([
        {
          type: "note-event",
          event: { path: "note.md", kind: "opened" },
        },
      ]),
    );
  });

  it("retains, deduplicates, and delivers only approved project context", async () => {
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    runtime.setProjectContext({
      projectId: "project-alpha",
      rootPath: "code/alpha",
    });
    await runtime.start(pluginWithProjectContext());
    const authorized = FakeWorker.instances[0];

    expect(authorized.received).toContainEqual({
      type: "activate",
      projectContext: {
        projectId: "project-alpha",
        rootPath: "code/alpha",
      },
    });

    runtime.setProjectContext({
      projectId: "project-alpha",
      rootPath: "code/alpha",
    });
    runtime.setProjectContext({
      projectId: "project-alpha",
      rootPath: "code/renamed-alpha",
    });
    runtime.setProjectContext(null);
    runtime.setProjectContext({
      projectId: "project-beta",
      rootPath: "code/beta",
    });
    await new Promise<void>((resolve) => queueMicrotask(() => resolve()));

    expect(
      authorized.received.filter(
        (message) =>
          isRecord(message) && message.type === "project-context-change",
      ),
    ).toEqual([
      {
        type: "project-context-change",
        event: {
          previous: {
            projectId: "project-alpha",
            rootPath: "code/alpha",
          },
          current: {
            projectId: "project-alpha",
            rootPath: "code/renamed-alpha",
          },
          workspaceChanged: false,
        },
      },
      {
        type: "project-context-change",
        event: {
          previous: {
            projectId: "project-alpha",
            rootPath: "code/renamed-alpha",
          },
          current: null,
          workspaceChanged: false,
        },
      },
      {
        type: "project-context-change",
        event: {
          previous: null,
          current: {
            projectId: "project-beta",
            rootPath: "code/beta",
          },
          workspaceChanged: false,
        },
      },
    ]);
  });

  it("replaces a refreshed vault model the moment the host switches vaults", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    await bridgeRealPluginWorker();
    vi.stubGlobal("crypto", { randomUUID: vi.fn(sequentialUuids()) });
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(vaultProviderModule());
    vi.mocked(api.pluginGitRequest).mockImplementation((_pluginId, _request, _scope, _projectId, operationId) =>
      Promise.resolve(gitResult(operationId, false)),
    );
    const onSourceControlChanged = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      onSourceControlChanged,
    );
    // Two vaults, neither of which has a project open, so the project context
    // is null on both sides of the switch.
    runtime.setWorkspaceIdentity(VAULT_ALPHA);
    runtime.setProjectContext(null);

    await runtime.start(pluginWithGitAndProjectContext());
    const worker = BridgedWorker.instances[0];
    const scope = { workspaceScope: VAULT_ALPHA, projectId: null, sourceControlActionId: null };
    await runtime.runSourceControlAction(
      "denote.reference",
      "denote.reference.git",
      { id: "refresh" },
      scope,
    );
    expect(publishedModel(onSourceControlChanged).repository).toMatchObject({
      label: "Vault",
      branch: "main",
      initialized: true,
    });
    expect(
      publishedModel(onSourceControlChanged).resourceGroups,
    ).toHaveLength(1);

    runtime.setWorkspaceIdentity(VAULT_BETA);

    await vi.waitFor(() => {
      expect(publishedModel(onSourceControlChanged).repository).toMatchObject({
        label: "Vault · refresh required",
        branch: null,
        initialized: false,
      });
    });
    // Nothing the previous vault produced is still on screen.
    expect(publishedModel(onSourceControlChanged).resourceGroups).toEqual([]);
    expect(workerLogs(worker, "workspace-changed")).toHaveLength(1);
    expect(workerLogs(worker, "project-changed")).toHaveLength(0);

    // Neither vault path ever crossed into the worker.
    const delivered = JSON.stringify(worker.received);
    expect(delivered).not.toContain(VAULT_ALPHA);
    expect(delivered).not.toContain(VAULT_BETA);

    // A lease bought against the previous vault buys nothing in the new one.
    const staleActionIds = dispatchedActionIds(worker);
    expect(staleActionIds).toHaveLength(1);
    for (const actionId of staleActionIds) {
      worker.runtimePort?.postMessage({
        type: "host-request",
        requestId: `stale-${actionId}`,
        actionId,
        operation: "git.run",
        operationId: "00000000-0000-4000-8000-000000009999",
        value: { operation: "status", scope: "vault" },
      });
    }
    await vi.waitFor(() => {
      for (const actionId of staleActionIds) {
        expect(worker.received).toContainEqual({
          type: "host-response",
          requestId: `stale-${actionId}`,
          error: "Plugin action capability lease is invalid or expired.",
        });
      }
    });
  });

  it("reports a workspace change to a plugin whose project context never changed", async () => {
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    runtime.setWorkspaceIdentity(VAULT_ALPHA);
    await runtime.start(pluginWithProjectContext());
    const authorized = FakeWorker.instances[0];

    runtime.setWorkspaceIdentity(VAULT_ALPHA);
    runtime.setWorkspaceIdentity(VAULT_BETA);
    await new Promise<void>((resolve) => queueMicrotask(() => resolve()));

    expect(
      authorized.received.filter(
        (message) =>
          isRecord(message) && message.type === "project-context-change",
      ),
    ).toEqual([
      {
        type: "project-context-change",
        event: { previous: null, current: null, workspaceChanged: true },
      },
    ]);
    expect(JSON.stringify(authorized.received)).not.toContain(VAULT_BETA);
  });

  it("does not expose a workspace change to workers without approval", async () => {
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    runtime.setWorkspaceIdentity(VAULT_ALPHA);
    await runtime.start(plugin());
    const unauthorized = FakeWorker.instances[0];

    runtime.setWorkspaceIdentity(VAULT_BETA);
    await new Promise<void>((resolve) => queueMicrotask(() => resolve()));

    expect(
      unauthorized.received.some(
        (message) =>
          isRecord(message) && message.type === "project-context-change",
      ),
    ).toBe(false);
  });

  it("invalidates leases held by a plugin that never asked for project context", async () => {
    await bridgeRealPluginWorker();
    vi.stubGlobal("crypto", { randomUUID: vi.fn(sequentialUuids()) });
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(vaultProviderModule());
    const status = deferred<PluginGitResult>();
    vi.mocked(api.pluginGitRequest).mockImplementation(() => status.promise);
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      vi.fn(),
    );
    runtime.setWorkspaceIdentity(VAULT_ALPHA);
    // No project-context permission, so the plugin is never told anything
    // about the switch. Its lease still has to stop working.
    await runtime.start(pluginWithGit());
    const worker = BridgedWorker.instances[0];
    const action = trackSettled(
      runtime.runSourceControlAction(
        "denote.reference",
        "denote.reference.git",
        { id: "refresh" },
        { workspaceScope: VAULT_ALPHA, projectId: null, sourceControlActionId: null },
      ),
    );
    await vi.waitFor(() => {
      expect(dispatchedActionIds(worker)).toHaveLength(1);
    });

    runtime.setWorkspaceIdentity(VAULT_BETA);

    const [actionId] = dispatchedActionIds(worker);
    worker.runtimePort?.postMessage({
      type: "host-request",
      requestId: `stale-${actionId}`,
      actionId,
      operation: "git.run",
      operationId: "00000000-0000-4000-8000-000000009999",
      value: { operation: "status", scope: "vault" },
    });
    await vi.waitFor(() => {
      expect(worker.received).toContainEqual({
        type: "host-response",
        requestId: `stale-${actionId}`,
        error: "Plugin action capability lease is invalid or expired.",
      });
    });
    expect(action.settled()).toBe(false);
    status.resolve(gitResult("00000000-0000-4000-8000-000000009999", false));
  });

  it("does not expose project context to workers without approval", async () => {
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    runtime.setProjectContext({
      projectId: "project-private",
      rootPath: "private/root",
    });
    await runtime.start(plugin());
    const unauthorized = FakeWorker.instances[0];

    expect(unauthorized.received).toContainEqual({ type: "activate" });
    expect(
      unauthorized.received.some(
        (message) =>
          isRecord(message) &&
          ("projectContext" in message ||
            message.type === "project-context-change"),
      ),
    ).toBe(false);

    runtime.setProjectContext(null);
    await new Promise<void>((resolve) => queueMicrotask(() => resolve()));
    expect(
      unauthorized.received.some(
        (message) =>
          isRecord(message) && message.type === "project-context-change",
      ),
    ).toBe(false);
  });

  it("rejects absolute project roots before runtime delivery", () => {
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());

    expect(() =>
      runtime.setProjectContext({
        projectId: "project-invalid",
        rootPath: "/Users/example/vault/code",
      }),
    ).toThrow(/vault-relative root path/i);
  });

  it("cancels a pending start before worker construction", async () => {
    let finishRead!: (value: string) => void;
    vi.mocked(api.readPluginEntrypoint).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishRead = resolve;
        }),
    );
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());

    const starting = runtime.start(plugin());
    const stopping = runtime.stop("denote.reference");
    finishRead("export default {};");

    await expect(starting).rejects.toThrow(/start was cancelled/i);
    await stopping;
    expect(FakeWorker.instances).toHaveLength(0);
  });

  it("terminates unauthorized command registrations", async () => {
    const onError = vi.fn();
    const runtime = new PluginWorkerRuntime(vi.fn(), onError);
    await runtime.start(plugin());
    const worker = FakeWorker.instances[0];

    worker.runtimePort?.postMessage({
      type: "register-command",
      id: "other.command",
      title: "Unauthorized",
    });
    await vi.waitFor(() => {
      expect(worker.terminated).toBe(true);
      expect(onError).toHaveBeenCalledWith(
        "denote.reference",
        expect.objectContaining({
          message: expect.stringMatching(/unauthorized command/i),
        }),
      );
    });
  });

  it("runs Git requests only inside a live source control action lease", async () => {
    FakeWorker.sourceControlModelOnActivate = sourceControlModel;
    FakeWorker.completeSourceControlActions = false;
    vi.mocked(api.pluginGitRequest).mockResolvedValue({
      operationId: GIT_OPERATION_ID,
      exitCode: 0,
      stdout: "",
      stderr: "",
      cancelled: false,
    });
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    await runtime.start(pluginWithGit());
    const worker = FakeWorker.instances[0];

    worker.runtimePort?.postMessage({
      type: "host-request",
      requestId: "unleased-git-request",
      operation: "git.run",
      operationId: GIT_OPERATION_ID,
      value: { operation: "status", scope: "vault" },
    });
    await vi.waitFor(() => {
      expect(worker.received).toContainEqual({
        type: "host-response",
        requestId: "unleased-git-request",
        error: "Plugin action capability lease is invalid or expired.",
      });
    });
    expect(api.pluginGitRequest).not.toHaveBeenCalled();

    const action = runtime.runSourceControlAction(
      "denote.reference",
      "denote.reference.git",
      { id: "refresh" },
      { workspaceScope: "/vault", projectId: null, sourceControlActionId: null },
    );
    worker.runtimePort?.postMessage({
      type: "host-request",
      requestId: "leased-git-request",
      actionId: "request-id",
      operation: "git.run",
      operationId: GIT_OPERATION_ID,
      value: { operation: "status", scope: "vault" },
    });

    await vi.waitFor(() => {
      // The executable is host-owned, read from persisted plugin settings, so
      // the invocation carries the request, scope, and operation ID only.
      expect(api.pluginGitRequest).toHaveBeenCalledWith(
        "denote.reference",
        { operation: "status", scope: "vault" },
        "/vault",
        null,
        GIT_OPERATION_ID,
      );
    });
    worker.runtimePort?.postMessage({
      type: "source-control-action-result",
      requestId: "request-id",
    });
    await action;
  });

  it("cancels a running Git operation from a concurrent source control action", async () => {
    FakeWorker.sourceControlModelOnActivate = sourceControlModel;
    FakeWorker.completeSourceControlActions = false;
    let nextRequestId = 0;
    vi.stubGlobal("crypto", {
      randomUUID: vi.fn(() => `request-${++nextRequestId}`),
    });
    vi.mocked(api.pluginGitRequest).mockResolvedValue({
      operationId: GIT_OPERATION_ID,
      exitCode: 0,
      stdout: "",
      stderr: "",
      cancelled: true,
    });
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    await runtime.start(pluginWithGit());
    const worker = FakeWorker.instances[0];

    const running = runtime.runSourceControlAction(
      "denote.reference",
      "denote.reference.git",
      { id: "push" },
      { workspaceScope: "/vault", projectId: null, sourceControlActionId: null },
    );
    const cancelling = runtime.runSourceControlAction(
      "denote.reference",
      "denote.reference.git",
      { id: "cancel" },
      { workspaceScope: "/vault", projectId: null, sourceControlActionId: null },
    );
    worker.runtimePort?.postMessage({
      type: "host-request",
      requestId: "cancel-git-request",
      actionId: "request-2",
      operation: "git.run",
      operationId: GIT_CANCEL_ID,
      value: { operation: "cancel", operationId: GIT_OPERATION_ID },
    });

    await vi.waitFor(() => {
      expect(api.pluginGitRequest).toHaveBeenCalledWith(
        "denote.reference",
        { operation: "cancel", operationId: GIT_OPERATION_ID },
        "/vault",
        null,
        GIT_CANCEL_ID,
      );
    });

    worker.runtimePort?.postMessage({
      type: "source-control-action-result",
      requestId: "request-2",
    });
    await cancelling;
    worker.runtimePort?.postMessage({
      type: "source-control-action-result",
      requestId: "request-1",
    });
    await running;
  });

  it("gives source control actions a bounded long lease while commands stay at 30 seconds", async () => {
    FakeWorker.sourceControlModelOnActivate = sourceControlModel;
    FakeWorker.completeSourceControlActions = false;
    FakeWorker.completeCommands = false;
    let nextRequestId = 0;
    vi.stubGlobal("crypto", {
      randomUUID: vi.fn(() => `request-${++nextRequestId}`),
    });
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    await runtime.start(pluginWithGit());

    vi.useFakeTimers();
    try {
      const command = trackSettled(
        runtime.runCommand("denote.reference", "denote.reference.ping", {
          workspaceScope: "/vault",
          projectId: null,
          sourceControlActionId: null,
        }),
      );
      const action = trackSettled(
        runtime.runSourceControlAction(
          "denote.reference",
          "denote.reference.git",
          { id: "push" },
          { workspaceScope: "/vault", projectId: null, sourceControlActionId: null },
        ),
      );

      await vi.advanceTimersByTimeAsync(30_001);
      expect(command.rejection()).toMatch(/took too long/i);
      expect(action.settled()).toBe(false);

      await vi.advanceTimersByTimeAsync(600_000);
      expect(action.rejection()).toMatch(/took too long/i);
    } finally {
      vi.useRealTimers();
    }
  });

  describe("when the page is paused during a request", () => {
    const query = {
      workspaceId: "synthetic-scope",
      now: Date.parse("2026-09-28T18:00:00Z"),
    };

    /** Starts a query the plugin has not answered, on a clock the test can pause. */
    async function startUnansweredQuery() {
      vi.useFakeTimers();
      const clock = performance.now.bind(performance);
      let pausedMs = 0;
      vi.spyOn(performance, "now").mockImplementation(() => clock() + pausedMs);
      FakeWorker.remindersOnActivate = {
        id: "denote.reference.reminders",
        title: "Reminders",
        defaultSnoozeMinutes: 15,
      };
      FakeWorker.completeReminderQueries = false;
      vi.stubGlobal("crypto", { randomUUID: vi.fn(() => "query-id") });
      const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
      await runtime.start(pluginWithReminders());
      const result = runtime.queryReminders(
        "denote.reference",
        "denote.reference.reminders",
        query,
      );
      return {
        result,
        state: trackSettled(result.then(() => undefined)),
        pause: (milliseconds: number) => {
          pausedMs += milliseconds;
        },
        answer: () =>
          FakeWorker.instances[0].runtimePort?.postMessage({
            type: "reminder-query-result",
            requestId: "query-id",
            model: reminderModel,
          }),
      };
    }

    afterEach(() => {
      vi.useRealTimers();
    });

    it("accepts the answer that arrives after the overdue timer", async () => {
      const { result, state, pause, answer } = await startUnansweredQuery();
      pause(3_600_000);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(state.settled()).toBe(false);

      answer();
      await expect(result).resolves.toEqual(reminderModel);
    });

    it("still times out when the plugin stays silent afterwards", async () => {
      const { state, pause } = await startUnansweredQuery();
      pause(3_600_000);
      await vi.advanceTimersByTimeAsync(15_000);
      expect(state.settled()).toBe(false);

      await vi.advanceTimersByTimeAsync(5_000);
      expect(state.rejection()).toMatch(/took too long/i);
    });

    it("times out on schedule when the page was not paused", async () => {
      const { state } = await startUnansweredQuery();
      await vi.advanceTimersByTimeAsync(14_999);
      expect(state.settled()).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(state.rejection()).toMatch(/took too long/i);
    });
  });

  it("does not count host work against a command's time limit", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    await bridgeRealPluginWorker();
    vi.stubGlobal("crypto", { randomUUID: vi.fn(sequentialUuids()) });
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(gitCommandModule());
    const status = deferred<PluginGitResult>();
    vi.mocked(api.pluginGitRequest).mockReturnValue(status.promise);
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    await runtime.start(pluginWithGit());

    vi.useFakeTimers();
    try {
      const command = trackSettled(
        runtime.runCommand("denote.reference", "denote.reference.ping", {
          workspaceScope: "/vault",
          projectId: null,
          sourceControlActionId: null,
        }),
      );
      await vi.advanceTimersByTimeAsync(90_000);
      expect(api.pluginGitRequest).toHaveBeenCalled();
      expect(command.settled()).toBe(false);

      status.resolve(gitResult("synthetic", false));
      await vi.advanceTimersByTimeAsync(0);
      expect(command.settled()).toBe(true);
      expect(command.rejection()).toBeNull();
    } finally {
      vi.useRealTimers();
      await runtime.forceStop("denote.reference");
    }
  });

  it("stops a plugin that is too busy to answer without failing", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    await bridgeRealPluginWorker();
    vi.stubGlobal("crypto", { randomUUID: vi.fn(sequentialUuids()) });
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(gitCommandModule());
    const status = deferred<PluginGitResult>();
    vi.mocked(api.pluginGitRequest).mockReturnValue(status.promise);
    const runtime = new PluginWorkerRuntime(vi.fn(), vi.fn());
    await runtime.start(pluginWithGit());

    vi.useFakeTimers();
    try {
      const command = trackSettled(
        runtime.runCommand("denote.reference", "denote.reference.ping", {
          workspaceScope: "/vault",
          projectId: null,
          sourceControlActionId: null,
        }),
      );
      await vi.advanceTimersByTimeAsync(0);
      const stop = trackSettled(runtime.stop("denote.reference"));
      await vi.advanceTimersByTimeAsync(5_001);
      // The Git process already running still finishes before the teardown.
      expect(stop.settled()).toBe(false);

      status.resolve(gitResult("synthetic", false));
      await vi.advanceTimersByTimeAsync(0);
      expect(stop.settled()).toBe(true);
      expect(stop.rejection()).toBeNull();
      expect(command.settled()).toBe(true);
      expect(runtime.isRunning("denote.reference")).toBe(false);
      expect(warn).toHaveBeenCalledWith(expect.stringMatching(/still busy/));
    } finally {
      vi.useRealTimers();
    }
  });

  it("cancels a running provider operation while its Git request is still pending", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    await bridgeRealPluginWorker();
    vi.stubGlobal("crypto", { randomUUID: vi.fn(sequentialUuids()) });
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(gitProviderModule());
    const gitRequests: { operation: string; operationId: string }[] = [];
    const status = deferred<PluginGitResult>();
    vi.mocked(api.pluginGitRequest).mockImplementation(
      (_pluginId, request, _workspaceScope, _projectId, operationId) => {
        gitRequests.push({ operation: request.operation, operationId });
        return request.operation === "cancel"
          ? Promise.resolve(gitResult(operationId, false))
          : status.promise;
      },
    );
    const onSourceControlChanged = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      onSourceControlChanged,
    );

    await runtime.start(pluginWithGit());
    const worker = BridgedWorker.instances[0];

    const scope = { workspaceScope: "/vault", projectId: null, sourceControlActionId: null };
    const refresh = runtime.runSourceControlAction(
      "denote.reference",
      "denote.reference.git",
      { id: "refresh" },
      scope,
    );
    const refreshState = trackSettled(refresh);
    await vi.waitFor(() => {
      expect(gitRequests).toHaveLength(1);
      expect(publishedModel(onSourceControlChanged).repository.busy).toBe(true);
    });
    const operationId =
      publishedModel(onSourceControlChanged).repository.activeOperationId;
    expect(operationId).toBe(gitRequests[0].operationId);

    // The cancel action is dispatched while the operation it names is still
    // waiting on its own Git request.
    const cancel = runtime.runSourceControlAction(
      "denote.reference",
      "denote.reference.git",
      { id: "cancel-operation", values: { operationId: operationId ?? "" } },
      scope,
    );
    await vi.waitFor(() => {
      expect(gitRequests.map((request) => request.operation)).toEqual([
        "status",
        "cancel",
      ]);
    });
    expect(refreshState.settled()).toBe(false);

    await cancel;
    expect(refreshState.settled()).toBe(false);
    expect(workerLogs(worker, "cancel-completed")).toHaveLength(1);

    status.resolve(gitResult(gitRequests[0].operationId, true));
    await refresh;
    expect(workerLogs(worker, "operation-settled")).toEqual([
      expect.objectContaining({ details: { cancelled: true } }),
    ]);

    // Both actions released their leases, so neither request ID can still buy
    // a privileged host operation.
    for (const actionId of dispatchedActionIds(worker)) {
      worker.runtimePort?.postMessage({
        type: "host-request",
        requestId: `stale-${actionId}`,
        actionId,
        operation: "git.run",
        operationId: "00000000-0000-4000-8000-000000009999",
        value: { operation: "status", scope: "vault" },
      });
    }
    await vi.waitFor(() => {
      for (const actionId of dispatchedActionIds(worker)) {
        expect(worker.received).toContainEqual({
          type: "host-response",
          requestId: `stale-${actionId}`,
          error: "Plugin action capability lease is invalid or expired.",
        });
      }
    });
    expect(gitRequests).toHaveLength(2);
  });

  it("delivers a project change to a provider whose operation is still running", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    await bridgeRealPluginWorker();
    vi.stubGlobal("crypto", { randomUUID: vi.fn(sequentialUuids()) });
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(gitProviderModule());
    const status = deferred<PluginGitResult>();
    vi.mocked(api.pluginGitRequest).mockImplementation(() => status.promise);
    const onSourceControlChanged = vi.fn();
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      onSourceControlChanged,
    );
    runtime.setProjectContext({
      projectId: "project-alpha",
      rootPath: "code/alpha",
    });

    await runtime.start(pluginWithGitAndProjectContext());
    const worker = BridgedWorker.instances[0];

    const refresh = runtime.runSourceControlAction(
      "denote.reference",
      "denote.reference.git",
      { id: "refresh" },
      { workspaceScope: "/vault", projectId: "project-alpha", sourceControlActionId: null },
    );
    const refreshState = trackSettled(refresh);
    await vi.waitFor(() => {
      expect(publishedModel(onSourceControlChanged).repository.busy).toBe(true);
    });
    const busyModel = publishedModel(onSourceControlChanged);

    runtime.setProjectContext({
      projectId: "project-beta",
      rootPath: "code/beta",
    });
    await vi.waitFor(() => {
      expect(workerLogs(worker, "project-changed")).toHaveLength(1);
    });
    expect(refreshState.settled()).toBe(false);

    status.resolve(gitResult("00000000-0000-4000-8000-000000009999", false));
    await refresh;
    expect(workerLogs(worker, "operation-discarded")).toHaveLength(1);
    expect(workerLogs(worker, "operation-settled")).toHaveLength(0);
    // The stale result never replaced the model the user is looking at.
    expect(publishedModel(onSourceControlChanged)).toEqual(busyModel);
  });

  it("only lets the clone and clean-up actions reach the host operations they name", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    await bridgeRealPluginWorker();
    vi.stubGlobal("crypto", { randomUUID: vi.fn(sequentialUuids()) });
    vi.mocked(api.readPluginEntrypoint).mockResolvedValue(
      cloneCapabilityModule(),
    );
    vi.mocked(api.pluginGitCloneVault).mockResolvedValue({
      outcome: { status: "cancelled" },
      snapshot: null,
    });
    vi.mocked(api.pluginGitCleanFailedClone).mockResolvedValue({
      cleaned: true,
      message: "Denote deleted the incomplete clone folder.",
    });
    const opened: unknown[] = [];
    const runtime = new PluginWorkerRuntime(
      vi.fn(),
      vi.fn(),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      (snapshot) => {
        opened.push(snapshot);
      },
    );
    await runtime.start(pluginWithGit());
    const worker = BridgedWorker.instances[0];
    const lease = {
      workspaceScope: VAULT_ALPHA,
      projectId: null,
      sourceControlActionId: null,
    };

    // The standardised clone action is the only lease a clone runs under.
    await runtime.runSourceControlAction(
      "denote.reference",
      "denote.reference.git",
      { id: "clone" },
      { ...lease, gitCloneDestinationToken: "synthetic-destination" },
    );
    expect(api.pluginGitCloneVault).toHaveBeenCalledTimes(1);
    expect(api.pluginGitCloneVault).toHaveBeenCalledWith(
      "denote.reference",
      { url: "https://example.invalid/repo.git", authMode: "public" },
      VAULT_ALPHA,
      expect.any(String),
      "synthetic-destination",
    );
    expect(workerLogs(worker, "clone-outcome")).toHaveLength(1);

    // A differently named action carries a different confirmation, so it
    // reaches neither the folder chooser nor the native command.
    await runtime.runSourceControlAction(
      "denote.reference",
      "denote.reference.git",
      { id: "refresh" },
      lease,
    );
    // A command has no source-control action at all.
    await runtime.runCommand(
      "denote.reference",
      "denote.reference.ping",
      lease,
    );
    expect(api.pluginGitCloneVault).toHaveBeenCalledTimes(1);
    const refusals = workerLogs(worker, "clone-refused");
    expect(refusals).toHaveLength(2);
    for (const refusal of refusals) {
      expect(JSON.stringify(refusal)).toContain(
        'requires the \\"clone\\" source-control action',
      );
    }

    // The same binding protects the deletion.
    await runtime.runSourceControlAction(
      "denote.reference",
      "denote.reference.git",
      { id: "clean-failed-clone" },
      lease,
    );
    expect(api.pluginGitCleanFailedClone).toHaveBeenCalledTimes(1);
    await runtime.runSourceControlAction(
      "denote.reference",
      "denote.reference.git",
      { id: "sneaky-cleanup" },
      lease,
    );
    expect(api.pluginGitCleanFailedClone).toHaveBeenCalledTimes(1);
    expect(workerLogs(worker, "cleanup-refused")).toHaveLength(1);
    // Nothing that was refused ever handed the renderer a workspace.
    expect(opened).toEqual([]);
  });
});

function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let settle: (value: T) => void = () => {};
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, resolve: (value: T) => settle(value) };
}

function gitResult(operationId: string, cancelled: boolean): PluginGitResult {
  return { operationId, exitCode: 0, stdout: "", stderr: "", cancelled };
}

function publishedModel(
  onSourceControlChanged: ReturnType<typeof vi.fn>,
): PluginSourceControlViewModel {
  const calls = onSourceControlChanged.mock.calls;
  const providers = calls[calls.length - 1][0] as {
    model: PluginSourceControlViewModel;
  }[];
  return providers[0].model;
}

function workerLogs(worker: BridgedWorker, message: string): unknown[] {
  return (worker.runtimePort?.messages ?? []).filter(
    (entry) =>
      isRecord(entry) && entry.type === "log" && entry.message === message,
  );
}

function dispatchedActionIds(worker: BridgedWorker): string[] {
  return worker.received.flatMap((entry) =>
    isRecord(entry) &&
    entry.type === "run-source-control-action" &&
    typeof entry.requestId === "string"
      ? [entry.requestId]
      : [],
  );
}

/**
 * A synthetic vault-scoped provider modelled on the Git plugin: it refreshes
 * into a described repository, and resets to the unrefreshed model whenever the
 * host reports a workspace change, even though the scope identity never moves.
 */
function vaultProviderModule(): string {
  const unrefreshed = {
    ...sourceControlModel,
    repository: {
      ...sourceControlModel.repository,
      repositoryId: "vault",
      label: "Vault · refresh required",
      initialized: false,
      branch: null,
      upstream: null,
    },
    resourceGroups: [],
  };
  const refreshed = {
    ...sourceControlModel,
    repository: {
      ...sourceControlModel.repository,
      repositoryId: "vault",
      label: "Vault",
    },
    resourceGroups: [
      {
        kind: "unstaged",
        label: "Changes",
        resources: [
          {
            path: "notes/synthetic.md",
            status: "modified",
            additions: 1,
            deletions: 0,
            binary: false,
          },
        ],
      },
    ],
  };
  return `
    const unrefreshed = ${JSON.stringify(unrefreshed)};
    const refreshed = ${JSON.stringify(refreshed)};
    let registration;
    export default {
      manifest: {
        id: ${JSON.stringify(catalog.manifest.id)},
        version: ${JSON.stringify(catalog.manifest.version)},
      },
      async activate(context) {
        if (context.capabilities.projectContext) {
          context.capabilities.projectContext.subscribe((event) => {
            if (event.workspaceChanged) {
              context.logger.info("workspace-changed");
              registration.update(unrefreshed);
              return;
            }
            context.logger.info("project-changed");
          });
        }
        registration = context.capabilities.sourceControl.register({
          id: "denote.reference.git",
          title: "Git",
          initialModel: unrefreshed,
          async runAction(action, userAction) {
            await userAction.capabilities.git.run({
              operation: "status",
              scope: "vault",
            }).result;
            registration.update(refreshed);
          },
        });
        context.subscriptions.add(registration);
      },
    };
  `;
}

/**
 * A synthetic provider and command that both reach for the two host-owned
 * operations a source-control action has to authorise: cloning into a folder
 * the user picks, and deleting what a failed clone left behind.
 */
function cloneCapabilityModule(): string {
  return `
    const model = ${JSON.stringify(sourceControlModel)};
    export default {
      manifest: {
        id: ${JSON.stringify(catalog.manifest.id)},
        version: ${JSON.stringify(catalog.manifest.version)},
      },
      async activate(context) {
        const clone = async (git, label) => {
          try {
            const operation = git.cloneVault({
              url: "https://example.invalid/repo.git",
              authMode: "public",
            });
            const outcome = await operation.result;
            context.logger.info("clone-outcome", {
              label,
              status: outcome.status,
              operationId: operation.operationId,
            });
          } catch (error) {
            context.logger.info("clone-refused", {
              label,
              message: String(error && error.message ? error.message : error),
            });
          }
        };
        const cleanup = async (git, label) => {
          try {
            await git.cleanFailedClone("11111111-2222-4333-8444-555555555555");
            context.logger.info("cleanup-outcome", { label });
          } catch (error) {
            context.logger.info("cleanup-refused", {
              label,
              message: String(error && error.message ? error.message : error),
            });
          }
        };
        const registration = context.capabilities.sourceControl.register({
          id: "denote.reference.git",
          title: "Git",
          initialModel: model,
          async runAction(action, userAction) {
            const git = userAction.capabilities.git;
            if (action.id === "clean-failed-clone" || action.id === "sneaky-cleanup") {
              await cleanup(git, action.id);
              return;
            }
            await clone(git, action.id);
          },
        });
        context.subscriptions.add(registration);
        context.subscriptions.add(
          context.capabilities.commands.register({
            id: "denote.reference.ping",
            title: "Ping",
            run: (userAction) => clone(userAction.capabilities.git, "command"),
          }),
        );
      },
    };
  `;
}

/**
 * A synthetic provider that publishes the operation ID of a running Git
 * request, cancels by ID, and discards a result that belongs to a project the
 * user already left.
 */
function gitCommandModule(): string {
  return `
    export default {
      manifest: {
        id: ${JSON.stringify(catalog.manifest.id)},
        version: ${JSON.stringify(catalog.manifest.version)},
      },
      activate(context) {
        context.subscriptions.add(context.capabilities.commands.register({
          id: "denote.reference.ping",
          title: "Read status",
          async run(action) {
            await action.capabilities.git.run({ operation: "status", scope: "vault" }).result;
          },
        }));
      },
    };
  `;
}

function gitProviderModule(): string {  return `
    const model = ${JSON.stringify(sourceControlModel)};
    let registration;
    let generation = 0;
    export default {
      manifest: {
        id: ${JSON.stringify(catalog.manifest.id)},
        version: ${JSON.stringify(catalog.manifest.version)},
      },
      async activate(context) {
        if (context.capabilities.projectContext) {
          context.capabilities.projectContext.subscribe((event) => {
            generation += 1;
            context.logger.info("project-changed", {
              projectId: event.current ? event.current.projectId : null,
            });
          });
        }
        registration = context.capabilities.sourceControl.register({
          id: "denote.reference.git",
          title: "Git",
          initialModel: model,
          async runAction(action, userAction) {
            const git = userAction.capabilities.git;
            if (action.id === "cancel-operation") {
              await git.cancel(String(action.values.operationId));
              context.logger.info("cancel-completed");
              return;
            }
            const started = generation;
            const operation = git.run({ operation: "status", scope: "vault" });
            registration.update({
              ...model,
              repository: {
                ...model.repository,
                busy: true,
                busyMessage: "Reading the working tree",
                activeOperationId: operation.operationId,
              },
            });
            const result = await operation.result;
            if (started !== generation) {
              context.logger.info("operation-discarded");
              return;
            }
            context.logger.info("operation-settled", {
              cancelled: result.cancelled,
            });
            registration.update(model);
          },
        });
        context.subscriptions.add(registration);
      },
    };
  `;
}

function trackSettled(promise: Promise<void>): {
  settled: () => boolean;
  rejection: () => string | null;
} {
  let error: string | null = null;
  let done = false;
  void promise.then(
    () => {
      done = true;
    },
    (reason: unknown) => {
      done = true;
      error = reason instanceof Error ? reason.message : String(reason);
    },
  );
  return { settled: () => done, rejection: () => error };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function dataModuleUrl(source: string): string {
  const bytes = new TextEncoder().encode(source);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return `data:text/javascript;base64,${btoa(binary)}`;
}
