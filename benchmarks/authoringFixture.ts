/// <reference types="vite/client" />
import { mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { parsePluginManifest } from "@denote/plugin-sdk";
import type { FileNode, NoteStats, PluginView, WorkspaceSnapshot } from "../src/types";
import type { AssistantState } from "../src/lib/assistant";
import { isNoteCommentsSnapshot, type NoteCommentsSnapshot } from "../src/lib/noteComments";
import catalogJson from "../plugins/catalog.json";
// Released bundles staged by `npm run fetch:plugins`.
import stylingCode from "../.plugin-artifacts/denote.text-styling/dist/index.js?raw";
import commentsCode from "../.plugin-artifacts/denote.note-comments/dist/index.js?raw";
import slidesCode from "../.plugin-artifacts/denote.presentations/dist/index.js?raw";
import speechCode from "../.plugin-artifacts/denote.speech/dist/index.js?raw";
import credentialsCode from "../.plugin-artifacts/denote.credential-store/dist/index.js?raw";

interface AuthoringFixtureState {
  documents: Record<string, string>;
  comments: NoteCommentsSnapshot;
  saves: string[];
  unexpectedCommands: string[];
  terminatedWorkers: number;
  nativeFullscreen: boolean;
  commentReads: number;
  audio: Record<string, string>;
  credentialActions: string[];
  speechActions: string[];
  externalLinks: string[];
  microphoneRequests: number;
  activeMicrophoneTracks: number;
  releaseSpeech: () => void;
}
declare global {
  interface Window {
    __DENOTE_AUTHORING__: AuthoringFixtureState;
    __DENOTE_DEFER_SPEECH__?: boolean;
  }
}

const documents = {
  "Authoring.md": "# Local practice\n\nA short phrase for review.\n\n=red=Existing excerpt=red=\n\nKeep **this**, [a link](https://example.test/), and trailing spaces.  \n",
  "Deck.md": [
    "---", "title: Synthetic deck", "custom: keep this field", "presentation:", "  advance-seconds: 1",
    "  loop: false", "---", "# First slide", "", "- A synthetic list", "- [ ] A synthetic task", "",
    "| Item | Count |", "| --- | --- |", "| Example | 2 |", "",
    "===", "", "# Second slide", "", "> [!NOTE]", "> A local callout.", "",
    "```javascript", "const example = 1;", "```", "", "![Synthetic circle](assets/circle.svg)", "",
  ].join("\n"),
};
const pendingSpeech: Array<() => void> = [];
const state: AuthoringFixtureState = {
  documents, comments: { contentHash: "0".repeat(64), document: { schemaVersion: 1, owner: "denote.note-comments", notes: {} } },
  saves: [], unexpectedCommands: [], terminatedWorkers: 0, nativeFullscreen: false, commentReads: 0,
  audio: {}, credentialActions: [], speechActions: [], externalLinks: [], microphoneRequests: 0, activeMicrophoneTracks: 0,
  releaseSpeech: () => {
    window.__DENOTE_DEFER_SPEECH__ = false;
    for (const resolve of pendingSpeech.splice(0)) resolve();
  },
};
window.__DENOTE_AUTHORING__ = state;
const microphoneTracks: MediaStreamTrack[] = [];
Object.defineProperty(state, "activeMicrophoneTracks", { enumerable: true, get: () => microphoneTracks.filter((track) => track.readyState === "live").length });
if (navigator.mediaDevices?.getUserMedia) {
  const getUserMedia = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async (constraints) => {
    state.microphoneRequests++;
    const stream = await getUserMedia(constraints);
    microphoneTracks.push(...stream.getTracks());
    return stream;
  };
}
function catalogManifest(id: string): unknown {
  const entry = catalogJson.find((candidate) => candidate.manifest.id === id);
  if (!entry) throw new Error(`Missing catalog entry: ${id}`);
  return entry.manifest;
}
const stylingManifest = parsePluginManifest(catalogManifest("denote.text-styling"));
const commentsManifest = parsePluginManifest(catalogManifest("denote.note-comments"));
const slidesManifest = parsePluginManifest(catalogManifest("denote.presentations"));
const speechManifest = parsePluginManifest(catalogManifest("denote.speech"));
const credentialsManifest = parsePluginManifest(catalogManifest("denote.credential-store"));
const NativeWorker = window.Worker;
window.Worker = class extends NativeWorker {
  terminate() { state.terminatedWorkers++; super.terminate(); }
};
const sources = new Map([
  [stylingManifest.id, stylingCode], [commentsManifest.id, commentsCode], [slidesManifest.id, slidesCode],
  [speechManifest.id, speechCode], [credentialsManifest.id, credentialsCode],
]);
const plugins: PluginView[] = [stylingManifest, commentsManifest, slidesManifest, speechManifest, credentialsManifest].map((manifest) => {
  return {
    catalog: { manifest, artifact: {
      url: `https://github.com/mbianchidev/denote/releases/download/v0.11.0/${manifest.id}-${manifest.version}.tgz`,
      sha256: "a".repeat(64), sizeBytes: 100,
    }, provenance: { publisherId: "denote", sourceCommit: "a".repeat(40), trusted: true } },
    enabled: true, status: "enabled", error: null, approvedPermissions: manifest.permissions,
    settings: {}, hasCredentials: false, previouslyApproved: true,
  };
});
const nodes: FileNode[] = Object.entries(documents).map(([path, content]) => ({
  path, name: path, kind: "markdown", children: [], size: content.length, modifiedAt: null, bookmarked: false, pinned: false,
}));
const snapshot: WorkspaceSnapshot = {
  vaultPath: "/synthetic-authoring-vault", vaultName: "Synthetic authoring", pluginScopeId: "synthetic-authoring", default: false,
  tree: nodes, bookmarks: [], recent: [], trash: [], tagColors: [], markdownViewMode: "rich-text",
  restoreTabs: false, tabSession: null, welcomePage: { customPath: null, effectivePath: null },
  projectRoots: [], projectWorkspaces: [], suggestGitProject: false, ignoredPaths: [], fromCache: false,
  encryption: { enabled: false, unlocked: true, phase: null, remainingRecoveryCodes: 0 },
};
const stats: NoteStats = { openCount: 1, editCount: 0, saveCount: 0, lastOpenedAt: null, lastEditedAt: null, lastSavedAt: null, bookmarked: false };
const versions = new Map<string, number>();
let trashedEntries = 0;
const hash = (path: string) => `synthetic-${path}-${versions.get(path) ?? 0}`;
function field(payload: unknown, name: string): unknown {
  return payload && typeof payload === "object" ? Reflect.get(payload, name) : undefined;
}
function argument(payload: unknown, name: string): string {
  const value = field(payload, name);
  if (typeof value !== "string") throw new Error(`Missing synthetic argument: ${name}`);
  return value;
}
const credentialEntries = [{
  id: "11111111-2222-4333-8444-555555555555", service: "Synthetic service", username: "synthetic-user", url: "https://synthetic.invalid", notes: "",
}];
mockWindows("main");
mockIPC((command, payload) => {
  switch (command) {
    case "get_plugin_startup_mode": return window.__DENOTE_SAFE_MODE__ === true;
    case "stop_sensitive_tools": return null;
    case "open_external_uri": state.externalLinks.push(argument(payload, "uri")); return null;
    case "speech_engine_status": return {
      installed: true, modelCached: true, supported: true, model: "Synthetic local model", modelBytes: 742090464, runtimeBytes: 100,
      sourceUrl: "https://synthetic.invalid", licenseUrl: "https://synthetic.invalid/license", locales: ["auto", "en-US"],
    };
    case "transcribe_speech":
      state.speechActions.push("transcribe");
      return { text: "An invented local transcript.", words: [{ text: "Invented", startMs: 0, endMs: 200 }] };
    case "cancel_speech_operation": state.speechActions.push("cancel"); return null;
    case "save_voice_note": {
      const path = argument(payload, "notePath");
      if (argument(payload, "expectedHash") !== hash(path)) throw new Error("Synthetic voice-note save conflict");
      const from = field(payload, "from");
      const to = field(payload, "to");
      const wav = argument(payload, "wav");
      const bytes = atob(wav);
      if (bytes.slice(0, 4) !== "RIFF" || bytes.length <= 44 || typeof from !== "number" || typeof to !== "number" ||
          from < 0 || from > to || to > state.documents[path].length) throw new Error("Invalid synthetic voice-note request");
      const audio = `assets/synthetic-voice-${Object.keys(state.audio).length + 1}.wav`;
      state.audio[audio] = wav;
      state.documents[path] = state.documents[path].slice(0, from) + `[Voice note](${audio})` + state.documents[path].slice(to);
      versions.set(path, (versions.get(path) ?? 0) + 1);
      state.saves.push(path);
      state.speechActions.push("save");
      return { path, content: state.documents[path], contentHash: hash(path), encoding: "utf8", lineEnding: "lf", stats };
    }
    case "read_speech_audio": {
      const href = argument(payload, "href");
      if (!state.audio[href]) throw new Error("Missing synthetic audio");
      return { base64: state.audio[href], mime: "audio/wav" };
    }
    case "credential_store": {
      const request = field(payload, "request");
      const action = argument(request, "action");
      state.credentialActions.push(action);
      const snapshot = () => ({ kind: "snapshot", session: "synthetic-session", hash: "a".repeat(64), entries: structuredClone(credentialEntries) });
      if (action === "status") return { kind: "status", exists: true };
      if (action === "unlock") {
        if (argument(request, "password") !== "synthetic master password") throw new Error("Synthetic authentication failed.");
        return snapshot();
      }
      if (action === "list") return snapshot();
      if (action === "upsert") {
        const input = field(request, "entry");
        const id = field(input, "id");
        const entry = {
          id: typeof id === "string" ? id : crypto.randomUUID(),
          service: argument(input, "service"), username: argument(input, "username"),
          url: argument(input, "url"), notes: argument(input, "notes"),
        };
        const previous = credentialEntries.findIndex((candidate) => candidate.id === entry.id);
        if (previous < 0) credentialEntries.push(entry);
        else credentialEntries[previous] = entry;
        return snapshot();
      }
      if (action === "delete") {
        const index = credentialEntries.findIndex((entry) => entry.id === argument(request, "id"));
        if (index < 0) throw new Error("Missing synthetic credential entry.");
        credentialEntries.splice(index, 1);
        return snapshot();
      }
      if (action === "copy") state.credentialActions.push(`copy-${argument(request, "field")}`);
      if (action === "reveal") return { kind: "revealed", value: "invented-secret-canary" };
      if (action === "export" && (argument(request, "password") !== "synthetic master password" || field(request, "confirmed") !== true)) {
        throw new Error("Synthetic export requires reauthentication and confirmation.");
      }
      return { kind: "done" };
    }
    case "credential_transfer": return { kind: "prepared", ticket: "synthetic-transfer" };
    case "sync_status": return {
      state: "not-configured", backend: null, rememberPassphrase: false,
      options: { intervalMinutes: 15, paused: false, syncHistory: true, syncPreferences: true, syncPluginData: true },
      progress: null, lastRun: null, device: null, devices: [], vaults: [], conflicts: [],
      pluginSuggestions: [], warnings: [],
    };
    case "sync_put_preferences": return null;
    case "assistant_state": return {
      providers: [], encrypted: false,
      settings: { providerId: null, model: "", folders: [], excluded: [], embedding: null },
    } satisfies AssistantState;
    case "plugin:window|is_fullscreen": return state.nativeFullscreen;
    case "plugin:window|set_fullscreen": {
      const value = field(payload, "value");
      if (typeof value !== "boolean") throw new Error("Invalid synthetic fullscreen state");
      state.nativeFullscreen = value;
      return null;
    }
    case "get_runtime_info": return { operatingSystem: "macos", architecture: "aarch64", bundleType: "app", updateChannel: "stable", updaterConfigured: false };
    case "get_app_lock_status": return {
      enabled: false, locked: false, passwordEnabled: false, deviceAuthenticationEnabled: false,
      inactivityMinutes: null,
      deviceAuthentication: { available: false, name: "Device authentication", unavailableReason: "Synthetic unsupported device." },
    };
    case "get_last_vault":
    case "refresh_vault": return structuredClone(snapshot);
    case "list_plugins": return structuredClone(plugins);
    case "list_plugin_bundles":
    case "list_known_vaults":
    case "list_history":
    case "get_plugin_tool_status": return [];
    case "list_known_vault_files": return {
      files: Object.keys(state.documents).map((path) => ({
        vaultId: 1, vaultName: snapshot.vaultName, path, fileName: path, current: true, default: false,
      })),
      skippedVaultCount: 0, skippedEntryCount: 0, truncated: false,
    };
    case "get_plugin_settings": return {};
    case "read_plugin_entrypoint": {
      const pluginId = argument(payload, "pluginId");
      const code = sources.get(pluginId);
      if (!code) throw new Error("Unknown synthetic plugin");
      if (pluginId === speechManifest.id && window.__DENOTE_DEFER_SPEECH__) {
        return new Promise<string>((resolve) => pendingSpeech.push(() => resolve(code)));
      }
      return code;
    }
    case "disable_plugin": {
      const plugin = plugins.find((plugin) => plugin.catalog.manifest.id === argument(payload, "pluginId"));
      if (!plugin) throw new Error("Unknown synthetic plugin");
      plugin.enabled = false; plugin.status = "disabled";
      return null;
    }
    case "refresh_gitignore_status": return { scopePaths: [], ignoredPaths: [], complete: true };
    case "plugin:deep-link|get_current":
    case "recover_plugin_transactions":
    case "save_tab_session":
    case "watch_vault":
    case "prepare_exit": return null;
    case "list_search_documents": {
      const paths = field(payload, "paths");
      if (!Array.isArray(paths)) throw new Error("Expected scoped synthetic reads");
      return { documents: Object.entries(state.documents).filter(([path]) => paths.includes(path)).map(([path, content]) => ({
        path, content, contentHash: hash(path), contentBytes: new TextEncoder().encode(content).length, title: path,
        tags: [], encoding: "utf8", lineEnding: "lf", kind: "markdown", bookmarked: false, lastOpenedAt: null,
      })), skippedCount: 0, truncated: false };
    }
    case "read_note": {
      const path = argument(payload, "path");
      return { path, content: state.documents[path], contentHash: hash(path), encoding: "utf8", lineEnding: "lf", stats };
    }
    case "list_note_drafts": return [];
    case "trash_entry": return { id: ++trashedEntries, originalPath: argument(payload, "path"), deletedAt: "2026-01-01T00:00:00Z" };
    case "record_edit": return stats;
    case "save_note": {
      const path = argument(payload, "path");
      if (field(payload, "expectedHash") !== hash(path)) throw new Error("Synthetic note save conflict");
      state.documents[path] = argument(payload, "content");
      versions.set(path, (versions.get(path) ?? 0) + 1);
      state.saves.push(path);
      return { path, changed: true, savedAt: "2026-01-01T00:00:00Z", contentHash: hash(path), historyCount: 1, stats };
    }
    case "read_note_comments":
      state.commentReads++;
      return structuredClone(state.comments);
    case "save_note_comments": {
      const path = argument(payload, "notePath");
      if (argument(payload, "expectedNoteHash") !== hash(path) || argument(payload, "expectedHash") !== state.comments.contentHash) {
        throw new Error("Synthetic comment conflict");
      }
      const result = { contentHash: crypto.randomUUID().replace(/-/g, "").padEnd(64, "0"), document: field(payload, "document") };
      if (!isNoteCommentsSnapshot(result)) throw new Error("Invalid synthetic sidecar write");
      state.comments = structuredClone(result);
      return result;
    }
    case "read_image_data_url": return `data:image/svg+xml;base64,${btoa('<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle cx="40" cy="40" r="25" fill="#9fbe85"/></svg>')}`;
    case "set_vault_markdown_view_mode": {
      const mode = argument(payload, "mode");
      if (mode !== "source" && mode !== "rich-text") throw new Error("Invalid synthetic mode");
      snapshot.markdownViewMode = mode;
      return null;
    }
    default:
      state.unexpectedCommands.push(command);
      throw new Error(`Unexpected authoring IPC command: ${command}`);
  }
}, { shouldMockEvents: true });
