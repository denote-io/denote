import type { FindQuery } from "./lib/replace";
import type { MarkdownViewMode } from "./lib/markdownView";
import type { PdfViewState } from "./lib/pdf";
import type { PluginCatalogEntry } from "./lib/pluginCatalog";
import type { SourceLanguageOverride } from "./lib/syntaxLanguages";
import type {
  PluginBundle,
  PluginSourceControlDiffFile,
  PluginSourceControlDiffSource,
  PluginGitCloneVaultResult,
  PluginLifecycleState,
  PluginManifest,
  PluginPermissionRequest,
  PluginCodePosition,
} from "@denote/plugin-sdk";

export type PluginBundleMetadata = PluginBundle;

export type FileKind =
  | "folder"
  | "markdown"
  | "text"
  | "image"
  | "pdf"
  | "file";
export type FileEncoding = "utf8" | "base64";
export type FileLineEnding = "lf" | "crlf" | "cr";

export interface FileNode {
  path: string;
  name: string;
  kind: FileKind;
  children: FileNode[];
  size: number;
  modifiedAt: number | null;
  createdAt?: number | null;
  bookmarked: boolean;
  pinned: boolean;
  position?: number | null;
}

export interface NoteStats {
  openCount: number;
  editCount: number;
  saveCount: number;
  lastOpenedAt: string | null;
  lastEditedAt: string | null;
  lastSavedAt: string | null;
  bookmarked: boolean;
}

export interface NoteDocument {
  path: string;
  content: string;
  contentHash: string;
  encoding: FileEncoding;
  lineEnding: FileLineEnding;
  stats: NoteStats;
}

export interface PdfDocument {
  path: string;
  dataBase64: string;
  contentHash: string;
  stats: NoteStats;
}

export interface NoteListItem {
  path: string;
  title: string;
  lastOpenedAt: string | null;
  bookmarked: boolean;
}

export interface TrashItem {
  id: number;
  originalPath: string;
  deletedAt: string;
  isDirectory: boolean;
}

export interface KnownVault {
  id: number;
  name: string;
  path: string;
  lastOpenedAt: string;
  available: boolean;
  current: boolean;
  default: boolean;
}

export interface KnownVaultFile {
  vaultId: number;
  vaultName: string;
  path: string;
  fileName: string;
  current: boolean;
  default: boolean;
}

export interface KnownVaultFileBatch {
  files: KnownVaultFile[];
  skippedVaultCount: number;
  skippedEntryCount: number;
  truncated: boolean;
}

export type AppLinkResolution =
  | {
      status: "known";
      vaultId: number;
      vaultPath: string;
      path: string;
    }
  | {
      status: "importRequired";
    };

export interface ImportedAppLink {
  snapshot: WorkspaceSnapshot;
  path: string;
}

export interface TagColor {
  tag: string;
  color: string;
}

export interface RuntimeInfo {
  operatingSystem: string;
  architecture: string;
  bundleType: string;
  updateChannel: string;
  updaterConfigured: boolean;
}

export interface AvailableUpdate {
  version: string;
  notes: string | null;
}

export type UpdateProgress =
  | { event: "started"; data: { contentLength: number | null } }
  | { event: "progress"; data: { downloaded: number } }
  | { event: "finished" };

export interface TabGroup {
  id: string;
  name: string;
  collapsed: boolean;
}

export interface TabSessionTab {
  path: string;
  groupId: string | null;
}

export type PaneLayoutKind =
  | "single"
  | "horizontal"
  | "vertical"
  | "grid"
  | "left-stack"
  | "right-stack"
  | "top-stack"
  | "bottom-stack";

export interface PaneLayout {
  kind: PaneLayoutKind;
  sizes: number[];
}

export interface TabSessionPane {
  id: string;
  tabs: TabSessionTab[];
  groups: TabGroup[];
  activePath: string | null;
}

export interface TabSessionState {
  tabs: TabSessionTab[];
  groups: TabGroup[];
  activePath: string | null;
  panes?: TabSessionPane[];
  layout?: PaneLayout;
  focusedPaneId?: string | null;
}

export type EncryptionPhase = "encrypting" | "encrypted" | "decrypting";

export interface EncryptionStatus {
  enabled: boolean;
  unlocked: boolean;
  phase: EncryptionPhase | null;
  remainingRecoveryCodes: number;
}

export interface WelcomePagePreference {
  customPath: string | null;
  effectivePath: string | null;
}

export interface ProjectRoot {
  id: string;
  rootPath: string;
  available: boolean;
  explicit: boolean;
  workspaceId: string | null;
  gitRepository?: boolean;
}

export interface ProjectWorkspace {
  id: string;
  rootPath: string;
  available: boolean;
}

export interface ProjectConfiguration {
  projectRoots: ProjectRoot[];
  projectWorkspaces: ProjectWorkspace[];
  suggestGitProject: boolean;
  gitRepositoryRoot?: boolean;
}

export interface GitignoreStatusUpdate {
  scopePaths: string[];
  ignoredPaths: string[];
  complete: boolean;
}

export interface WorkspaceSnapshot {
  vaultPath: string;
  vaultName: string;
  pluginScopeId: string;
  default: boolean;
  tree: FileNode[];
  bookmarks: NoteListItem[];
  recent: NoteListItem[];
  trash: TrashItem[];
  tagColors: TagColor[];
  markdownViewMode: MarkdownViewMode | null;
  restoreTabs: boolean;
  tabSession: TabSessionState | null;
  welcomePage: WelcomePagePreference;
  projectRoots: ProjectRoot[];
  projectWorkspaces: ProjectWorkspace[];
  suggestGitProject: boolean;
  gitRepositoryRoot?: boolean;
  ignoredPaths: string[];
  fromCache: boolean;
  encryption: EncryptionStatus;
}

export interface EncryptionSetupResult {
  snapshot: WorkspaceSnapshot;
  recoveryCodes: string[];
}

export interface RecoveryCodesResult {
  remainingRecoveryCodes: number;
  recoveryCodes: string[];
}

export interface SaveOutcome {
  path: string;
  changed: boolean;
  savedAt: string;
  contentHash: string;
  historyCount: number;
  stats: NoteStats;
}

export interface HistoryRevision {
  id: number;
  createdAt: string;
  reason: string;
  preview: string;
  byteCount: number;
  encoding: FileEncoding;
  lineEnding: FileLineEnding;
}

export interface SearchDocument {
  path: string;
  title: string;
  content: string;
  contentHash: string;
  contentBytes?: number;
  encoding: FileEncoding;
  lineEnding: FileLineEnding;
  tags: string[];
  kind: Exclude<FileKind, "folder">;
  bookmarked: boolean;
  lastOpenedAt: string | null;
  createdAt?: number | null;
  modifiedAt?: number | null;
}

export interface DocumentBatch {
  documents: SearchDocument[];
  skippedCount: number;
  skippedPaths?: string[];
  truncated: boolean;
  /** True when the byte limit left visible Markdown notes out, not only other files. */
  notesTruncated?: boolean;
}

export interface LinkRewriteBatch extends DocumentBatch {
  availablePaths: string[];
}

export interface PluginView {
  catalog: PluginCatalogEntry;
  development?: boolean;
  runtimeManifest?: PluginManifest | null;
  status: PluginLifecycleState;
  enabled: boolean;
  error: string | null;
  approvedPermissions: PluginPermissionRequest[];
  previouslyApproved?: boolean;
  settings: Record<string, unknown>;
  hasCredentials: boolean;
}

export interface InstalledPlugin {
  pluginId: string;
  version: string;
  entrypoint: string;
  transactionId: string;
}

export interface PluginToolStatus {
  tool: "Git" | "GitHub CLI";
  selectedSource: "Disabled" | "Bundled" | "System" | "Custom";
  resolvedPath: string | null;
  version: string | null;
  validationStatus: "valid" | "invalid" | "disabled" | "not-downloaded";
  message: string;
  guidance: string;
}

/** A native folder selection retained only by the host, never plugin code. */
export interface PluginCloneDestination {
  token: string;
  path: string;
  withinVault: boolean;
}

export interface GitSigningStatus {
  format: "openpgp" | "ssh" | "x509";
  program: string;
  key: string | null;
  keySource: string;
  credentialId: string | null;
  hasSavedPassphrase: boolean;
  guidance: string;
}

/**
 * One host-scheduled automatic local commit. The renderer supplies the vault
 * scope and the project separately, so nothing here identifies a repository.
 */
export interface PluginAutomaticCommitRequest {
  scheduleId: string;
  message: string;
  includePatterns: string[];
  excludePatterns: string[];
  authorName: string | null;
  authorEmail: string | null;
  pushAfterCommit: boolean;
  includeNewFiles: boolean;
}

export type PluginAutomaticCommitStatus =
  | "committed"
  | "unchanged"
  | "skipped";

export type PluginAutomaticPushStatus = "pushed" | "skipped" | "failed";

export interface PluginAutomaticCommitOutcome {
  status: PluginAutomaticCommitStatus;
  message: string;
  commitId: string | null;
  push: {
    status: PluginAutomaticPushStatus;
    message: string;
  } | null;
}

/**
 * What a host clone returns to the renderer.
 *
 * `outcome` is the only half the plugin runtime forwards to a plugin. The
 * snapshot is a renderer-only value: it identifies the new vault, so it is
 * consumed by the host and never crosses the plugin boundary.
 */
export interface PluginCloneVaultResponse {
  outcome: PluginGitCloneVaultResult;
  snapshot: WorkspaceSnapshot | null;
}

export interface MoveEntryResult {
  path: string;
  rewriteToken: string;
}

export interface SearchResult {
  document: SearchDocument;
  score: number;
  snippet: string;
  match: SearchMatch | null;
  occurrence: number | null;
}

export interface SearchMatch {
  from: number;
  to: number;
}

export interface EditorSearchNavigation extends SearchMatch {
  request: number;
  text: string;
  /** Set by find, which keeps keyboard focus in its own fields. */
  find?: {
    query: FindQuery;
    /** The match as CodeMirror counts it, with one character per line break. */
    range: SearchMatch;
    /** Opens Source when Rich view cannot show the match. */
    explicit: boolean;
  };
}

export type TabDiskState = "changed" | "missing" | "unreadable" | "unwritable";

export interface DiskPathStatus {
  path: string;
  state: "missing" | "directory" | "file" | "unreadable";
  contentHash: string | null;
  inGitRepository: boolean;
}

export interface NoteDraft {
  path: string;
  content: string;
  encoding: FileEncoding;
  lineEnding: FileLineEnding;
  baseHash: string | null;
  updatedAt: string;
}

export interface RecreatedNote {
  contentHash: string;
  setAside: string | null;
  stats: NoteStats;
}

export type GitRestoreSource = "local" | "remote";

export interface GitNotePreview {
  content: string;
  encoding: FileEncoding;
  lineEnding: FileLineEnding;
  commit: string;
  committedAt: string;
  branch: string | null;
}

export interface VaultChangedEvent {
  vaultPath: string;
  paths: string[];
  rescan: boolean;
}

export interface EditorTab {
  path: string;
  title: string;
  kind: Exclude<FileKind, "folder">;
  content: string;
  savedContent: string;
  savedHash?: string;
  encoding: FileEncoding;
  lineEnding: FileLineEnding;
  placeholder: boolean;
  groupId: string | null;
  navigationHistory?: string[];
  navigationIndex?: number;
  navigationPositions?: Array<PluginCodePosition | null>;
  cursorPosition?: PluginCodePosition;
  stats?: NoteStats;
  imageDataUrl?: string;
  pdfData?: Uint8Array;
  pdfViewState?: PdfViewState;
  rawEditing: boolean;
  readOnly?: boolean;
  languageOverride?: SourceLanguageOverride;
  structuredViewState?: {
    pluginId: string;
    viewerId: string;
    expandedNodeIds: string[];
  };
  editorRevision: number;
  editRecorded: boolean;
  saveState: "saved" | "dirty" | "saving" | "error";
  /** Why the file on disk and this tab cannot be brought together yet. */
  diskState?: TabDiskState;
  /** A missing or unreadable file that Git may still hold. */
  gitRestorable?: boolean;
  /** A sanitized version on screen that has not been accepted or saved. */
  sanitizeAttempt?: { original: string; failure?: string };
  transient?: "diff" | "note-graph";
  noteGraph?: {
    pluginId: string;
    providerId: string;
    notePath: string | null;
  };
  sourceControlDiff?: {
    pluginId: string;
    providerId: string;
    repositoryId: string;
    repositoryLabel: string;
    repositoryPath: string;
    files: PluginSourceControlDiffFile[];
    source: PluginSourceControlDiffSource;
  };
}

export type SidebarView = "files" | "search" | "bookmarks" | "recent" | "trash";

export interface WorkspacePane {
  id: string;
  tabs: EditorTab[];
  groups: TabGroup[];
  activePath: string | null;
}

export interface HeadingItem {
  depth: number;
  text: string;
  slug: string;
}
export interface DeviceAuthenticationStatus {
  available: boolean;
  name: string;
  unavailableReason: string | null;
}

export interface AppLockStatus {
  enabled: boolean;
  locked: boolean;
  passwordEnabled: boolean;
  deviceAuthenticationEnabled: boolean;
  inactivityMinutes: number | null;
  deviceAuthentication: DeviceAuthenticationStatus;
}

export interface AppLockConfigurationRequest {
  password:
    | { kind: "keep" }
    | { kind: "set"; value: string }
    | { kind: "remove" };
  currentPassword: string | null;
  deviceAuthenticationEnabled: boolean;
  inactivityMinutes: number | null;
}
