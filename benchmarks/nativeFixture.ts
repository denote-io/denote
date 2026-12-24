import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import type { AppLockStatus, DocumentBatch, FileNode, NoteStats, PluginView, WorkspaceSnapshot } from "../src/types";

interface BenchmarkState {
  inputLatencies: number[];
  openingLatency: number | null;
  unexpectedCommands: string[];
  documents: Record<string, string>;
  indexReads: string[][];
  appLock: AppLockStatus;
  vaultReads: number;
  noteReads: number;
  deviceAttempts: number;
  saves: string[];
}

declare global {
  interface Window {
    __DENOTE_BENCHMARK__: BenchmarkState;
    __DENOTE_LARGE_INDEX__?: boolean | "varied";
    __DENOTE_APP_LOCK__?: AppLockStatus;
    __DENOTE_SAFE_MODE__?: boolean;
    __DENOTE_PLUGIN_CATALOG__?: PluginView[];
    __DENOTE_SMALL_TREE__?: boolean;
    __DENOTE_REMOTE_IMAGE_NOTE__?: string;
  }
}

function markdown(sections: number): string {
  const paragraphs = Array.from({ length: sections }, (_, index) => [
    `## Synthetic section ${index}`,
    "",
    "Synthetic prose with **emphasis**, `inline code`, and [a reference][guide]. " +
      "The document is invented and contains no user data.",
    "",
    "- Synthetic first item",
    "- Synthetic second item",
    "",
    ...(index % 20 === 0
      ? ["```javascript", 'const synthetic = "local";', "```", ""]
      : []),
  ].join("\n"));
  return [
    "---",
    "title: Synthetic benchmark",
    "---",
    "",
    "# Synthetic benchmark",
    "",
    "<!-- toc -->",
    "- [Synthetic section 0](#synthetic-section-0)",
    "<!-- /toc -->",
    "",
    ...paragraphs,
    "[guide]: https://example.test/synthetic",
    "",
    "Typing target",
  ].join("\n");
}

const documents: Record<string, string> = {
  "Small.md": window.__DENOTE_REMOTE_IMAGE_NOTE__ ?? "# Small synthetic page\n\nReady.",
  "Typing.md": markdown(180),
  "Reading.md": markdown(500),
  // More than twice a 15,000-word, 100,000-character note.
  "Huge.md": markdown(1100),
  "Source.txt": "Synthetic source line, no personal data.\n".repeat(2500),
};
/** Made-up words with a different mix in every note, "commonword" in all and "rareword" in three. */
function variedNote(index: number): string {
  let seed = index + 1;
  const random = () => (seed = Math.imul(seed ^ (seed >>> 15), 0x2c1b3c6d) + 0x297a2d39 >>> 0) / 2 ** 32;
  const syllables = ["ba", "ce", "di", "fo", "gu", "ka", "le", "mi", "no", "pu", "ra", "se", "ti", "vo", "zu"];
  const word = () => Array.from({ length: 2 + Math.floor(random() * 3) },
    () => syllables[Math.floor(random() ** 2 * syllables.length)]).join("");
  const text = Array.from({ length: 340 }, word).join(" ");
  return `# ${word()} ${word()}\n\ncommonword ${text}${index % 7000 === 11 ? " rareword" : ""}\n\n#${word()}\n`;
}
if (window.__DENOTE_LARGE_INDEX__ === "varied") {
  for (let index = 0; index < 20_000; index += 1) {
    documents[`Archive/Synthetic-${String(index).padStart(5, "0")}.md`] = variedNote(index);
  }
} else if (window.__DENOTE_LARGE_INDEX__) {
  const body = "---\ndate: 2026-09-01\n---\n\n# Synthetic index\n\n" +
    "Invented local text for incremental indexing and responsiveness. ".repeat(36) +
    "\n- [ ] Synthetic task\n\n#synthetic";
  for (let index = 0; index < 20_000; index += 1) {
    documents[`Archive/Synthetic-${String(index).padStart(5, "0")}.md`] = `${body}\n${index}`;
  }
}
const state: BenchmarkState = {
  inputLatencies: [],
  openingLatency: null,
  unexpectedCommands: [],
  documents,
  indexReads: [],
  appLock: window.__DENOTE_APP_LOCK__ ?? {
    enabled: false, locked: false, passwordEnabled: false, deviceAuthenticationEnabled: false,
    inactivityMinutes: null,
    deviceAuthentication: { available: false, name: "Device authentication", unavailableReason: "Synthetic unsupported device." },
  },
  vaultReads: 0,
  noteReads: 0,
  deviceAttempts: 0,
  saves: [],
};
window.__DENOTE_BENCHMARK__ = state;
const node = (path: string): FileNode => ({
  path,
  name: path.split("/").pop() ?? path,
  kind: path.endsWith(".md") ? "markdown" : "text",
  children: [],
  size: state.documents[path]?.length ?? 0,
  modifiedAt: null,
  bookmarked: false,
  pinned: false,
});
const snapshot: WorkspaceSnapshot = {
  vaultPath: "/synthetic-performance-vault",
  vaultName: "Synthetic performance vault",
  pluginScopeId: "synthetic-performance",
  default: false,
  tree: [
    ...["Small.md", "Typing.md", "Reading.md", "Huge.md", "Source.txt"].map(node),
    ...(window.__DENOTE_LARGE_INDEX__ ? [{
      ...node("Archive"), kind: "folder" as const,
      children: Object.keys(documents).filter((path) => path.startsWith("Archive/")).map(node),
    }] : window.__DENOTE_SMALL_TREE__ ? [] :
      Array.from({ length: 3000 }, (_, index) => node(`Synthetic ${index}.txt`))),
  ],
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
const stats: NoteStats = {
  openCount: 1,
  editCount: 1,
  saveCount: 1,
  lastOpenedAt: null,
  lastEditedAt: null,
  lastSavedAt: null,
  bookmarked: false,
};
let hash = 0;
const fileVersions = new Map<string, number>();
const documentHash = (path: string) => `synthetic-${path}-${fileVersions.get(path) ?? 0}`;

function argument(payload: unknown, name: string): string {
  if (!payload || typeof payload !== "object" || !(name in payload)) {
    throw new Error(`Missing synthetic argument ${name}`);
  }
  const value = Reflect.get(payload, name);
  if (typeof value !== "string") throw new Error(`Invalid synthetic argument ${name}`);
  return value;
}

mockWindows("main");
mockIPC((command, payload) => {
  if (state.appLock.locked && !command.startsWith("plugin:") &&
    !["get_app_lock_status", "unlock_app_with_password", "unlock_app_with_device", "complete_exit", "recover_plugin_transactions"].includes(command)) {
    state.unexpectedCommands.push(command);
    throw new Error("Denote is locked.");
  }
  switch (command) {
    case "get_plugin_startup_mode": return window.__DENOTE_SAFE_MODE__ === true;
    case "get_app_lock_status":
      return structuredClone(state.appLock);
    case "unlock_app_with_password":
      if (argument(payload, "password") !== "synthetic app password") throw new Error("Incorrect app password.");
      state.appLock.locked = false;
      return structuredClone(state.appLock);
    case "unlock_app_with_device":
      if (++state.deviceAttempts === 1) throw new Error("Device authentication was cancelled.");
      state.appLock.locked = false;
      return structuredClone(state.appLock);
    case "lock_app":
      state.appLock.locked = true;
      return structuredClone(state.appLock);
    case "get_runtime_info":
      return {
        operatingSystem: "linux",
        architecture: "x86_64",
        bundleType: "deb",
        updateChannel: "stable",
        updaterConfigured: false,
      };
    case "get_last_vault":
      state.vaultReads += 1;
      return snapshot;
    case "refresh_vault":
      return snapshot;
    case "list_plugins":
      return structuredClone(window.__DENOTE_PLUGIN_CATALOG__ ?? []);
    case "get_plugin_tool_statuses":
      return [];
    case "list_plugin_bundles":
    case "list_known_vaults":
    case "list_history":
      return [];
    case "list_known_vault_files":
      return { files: [], truncated: false };
    case "list_search_documents": {
      if (!window.__DENOTE_LARGE_INDEX__) return { documents: [], skippedCount: 0, truncated: false };
      const value: unknown = payload && typeof payload === "object" ? Reflect.get(payload, "paths") : undefined;
      if (!Array.isArray(value) || !value.every((path) => typeof path === "string")) {
        throw new Error("Large-vault indexing must request bounded file paths.");
      }
      const paths: string[] = value;
      state.indexReads.push([...paths]);
      const budget: unknown = payload && typeof payload === "object" ? Reflect.get(payload, "maxBytes") : undefined;
      if (typeof budget !== "number") throw new Error("Missing synthetic index byte budget");
      const batch: DocumentBatch = { documents: [], skippedCount: 0, skippedPaths: [], truncated: false };
      let bytes = 0;
      for (const path of paths) {
        const content = state.documents[path];
        if (content === undefined) continue;
        const size = new TextEncoder().encode(content).length;
        if (bytes + size > budget) { batch.truncated = true; break; }
        bytes += size;
        batch.documents.push({
          path, content, contentBytes: size, contentHash: documentHash(path),
          title: path.split("/").pop() ?? path, tags: ["synthetic"], kind: path.endsWith(".md") ? "markdown" : "text",
          encoding: "utf8", lineEnding: "lf", bookmarked: false, lastOpenedAt: null,
        });
      }
      return new Promise<DocumentBatch>((resolve) => setTimeout(() => resolve(batch), 0));
    }
    case "refresh_gitignore_status":
      return { scopePaths: [], ignoredPaths: [], complete: true };
    case "plugin:deep-link|get_current":
    case "recover_plugin_transactions":
    case "save_tab_session":
    case "watch_vault":
    case "prepare_exit":
    case "complete_exit":
      return null;
    case "read_note": {
      state.noteReads += 1;
      const path = argument(payload, "path");
      if (!(path in state.documents)) throw new Error(`Unknown synthetic document ${path}`);
      return {
        path,
        content: state.documents[path],
        contentHash: documentHash(path),
        encoding: "utf8",
        lineEnding: "lf",
        stats,
      };
    }
    case "list_note_drafts":
      return [];
    case "record_edit":
      return stats;
    case "read_image_data_url":
      if (argument(payload, "imageSource") !== "assets/local.svg" ||
          argument(payload, "notePath") !== "Small.md") throw new Error("Unknown synthetic local image");
      return `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="12" fill="green"/></svg>')}`;
    case "save_note": {
      const path = argument(payload, "path");
      state.saves.push(path);
      state.documents[path] = argument(payload, "content");
      fileVersions.set(path, ++hash);
      return {
        path,
        changed: true,
        savedAt: "2026-01-01T00:00:00Z",
        contentHash: documentHash(path),
        historyCount: 1,
        stats,
      };
    }
    case "read_plugin_guide":
      return argument(payload, "pluginId") === "denote.reference"
        ? "## Usage\n\nRun the `reference` command.\n\n> Synthetic [guide](https://example.test)"
        : null;
    case "set_vault_markdown_view_mode": {
      const mode = argument(payload, "mode");
      if (mode !== "source" && mode !== "rich-text") throw new Error("Invalid synthetic view mode");
      snapshot.markdownViewMode = mode;
      return null;
    }
    default:
      state.unexpectedCommands.push(command);
      throw new Error(`Unexpected benchmark IPC command: ${command}`);
  }
}, { shouldMockEvents: true });

document.addEventListener("beforeinput", (event) => {
  if (!(event.target instanceof HTMLElement) ||
      !event.target.closest('[contenteditable="true"]')) return;
  const start = event.timeStamp;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    state.inputLatencies.push(performance.now() - start);
  }));
}, true);
