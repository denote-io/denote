import { getCurrentWindow } from "@tauri-apps/api/window";
import { RemoteImagesAllowedContext, useRemoteImagePreference } from "./lib/remoteImages";
import { namedAnchorRange } from "./lib/safeRichHtml";
import { useUpdateChannelPreference, withUpdateChannel } from "./lib/updateChannel";
import { listen } from "@tauri-apps/api/event";
import { openPath, revealItemInDir } from "@tauri-apps/plugin-opener";
import { forceParsing, syntaxTree } from "@codemirror/language";
import { EditorView } from "@codemirror/view";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  BookOpen,
  Bookmark,
  BookmarkCheck,
  ChevronsUpDown,
  ClipboardCopy,
  Copy,
  Eye,
  EyeOff,
  ExternalLink as ExternalLinkIcon,
  FileCode2,
  FilePlus2,
  Folder,
  FolderOpen,
  FolderPlus,
  History,
  Image as ImageIcon,
  ListTree,
  Network,
  Pencil,
  Paperclip,
  Pin,
  PinOff,
  RefreshCw,
  Replace as ReplaceIcon,
  RotateCcw,
  Settings2,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
} from "react";
import type {
  PluginEmojiPreferences,
  PluginProjectRepositoryContext,
  PluginSourceControlAction,
  PluginSourceControlDiffFile,
  PluginSourceControlDiffSource,
  PluginTaskListItem,
  PluginTextSorterBlurb,
  PluginTextSorterEdit,
  PluginTextSorterResult,
  PluginCodeLocation,
  PluginCodePosition,
} from "@denote/plugin-sdk";
import { codeLanguageForPath, isCodePath, isCodeRange } from "@denote/plugin-sdk";
import { CodeIntelligenceHost, codeRequestCancelled } from "./plugins/codeHost";
import { ToolingHost } from "./plugins/toolingHost";
import { TerminalHost } from "./plugins/terminalHost";
import { CodeTooltips } from "./lib/codeEditor";
import { ActivityRail } from "./components/ActivityRail";
import {
  AboutDialog,
  type UpdateUiState,
} from "./components/AboutDialog";
import { ActionDialog } from "./components/ActionDialog";
import { AppLockBoundary, type AppLockActions } from "./components/AppLockBoundary";
import {
  CommandPalette,
  type CommandPaletteCommand,
} from "./components/CommandPalette";
import { EncryptionDialog } from "./components/EncryptionDialog";
import { EditorSettingsDialog } from "./components/EditorSettingsDialog";
import { ErrorBanner } from "./components/ErrorBanner";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { gitCommitNewFiles } from "./lib/booleanPreference";
import { ExternalLinkDialog } from "./components/ExternalLinkDialog";
import { FileTree } from "./components/FileTree";
import {
  SelectionToolbar,
  type SelectionActionHandlers,
} from "./components/SelectionActions";
import { rekeyMovedPath, type EntryMove } from "./lib/linkRewriter";
import { entriesLabel, parentPath, selectedEntries } from "./lib/treeSelection";
import type { AssistantRequest } from "./components/AssistantPanel";
import { chatNotePath, type ApprovedChange, type AssistantSource, type UsableChange } from "./lib/assistant";
import { useAssistantSession } from "./lib/assistantSession";
import { useEditorSelection } from "./lib/useEditorSelection";
import { GitProjectSuggestion } from "./components/GitProjectSuggestion";
import {
  FileActionsDropdown,
  type FileActionHandlers,
} from "./components/FileActionsMenu";
import { OutlineResizer } from "./components/OutlineResizer";
import { PaneDockOverlay } from "./components/PaneDockOverlay";
import { PaneResizer } from "./components/PaneResizer";
import { SidebarResizer } from "./components/SidebarResizer";
import { DiskConflictBanner } from "./components/DiskConflictBanner";
import { SanitizeBanner } from "./components/SanitizeBanner";
import { DiskVersionDialog } from "./components/DiskVersionDialog";
import { HistoryDialog } from "./components/HistoryDialog";
import type { MarkdownEditorDiagnostic } from "./components/MarkdownEditor";
import type { AuthoringEditorBinding } from "./lib/authoring";
import { useEditorPlugins } from "./plugins/useEditorPlugins";
import { useHighlightIndex } from "./plugins/useHighlightIndex";
import { useNoteCommentCount } from "./plugins/useNoteCommentCount";
import { NativeFullscreenHost } from "./lib/nativeFullscreen";
import { PlainTextEditor } from "./components/PlainTextEditor";
import { PaneSurface } from "./components/PaneSurface";
import { PdfReader } from "./components/PdfReader";
import { StructuredDataViewer } from "./components/StructuredDataViewer";
import { KanbanBoardEditor } from "./components/KanbanBoardEditor";
import { NoteGraphPanel } from "./components/NoteGraphPanel";
import { CalendarPanel } from "./components/CalendarPanel";
import { TaskListPanel } from "./components/TaskListPanel";
import { TextSorterPanel } from "./components/TextSorterPanel";
import { ReminderPanel } from "./components/ReminderPanel";
import { TimeTrackingPanel } from "./components/TimeTrackingPanel";
import { useTimeTracking } from "./plugins/useTimeTracking";
import { useClocks } from "./plugins/useClocks";
import { ClockPanel } from "./components/ClockPanel";
import { ClockBanners } from "./components/ClockBanners";
import type { PluginTimeTrackingTarget, PluginClockMode } from "@denote/plugin-sdk";
import { ReminderBanners } from "./components/ReminderBanners";
import { createCalendarSnapshot } from "./plugins/calendars";
import { calendarToday } from "./lib/calendar";
import { isCalendarDate, isCalendarNotePath, MAX_PLUGIN_TEXT_SORTER_SOURCE_BYTES, type PluginCalendarDay } from "@denote/plugin-sdk";
import type {
  PluginCalendarContribution,
  PluginTaskListContribution,
  PluginTextSorterContribution,
} from "./plugins/workerRuntime";
import { EmojiHostSurface, EmojiToolbar } from "./components/EmojiPicker";
import { EmojiHost, isEmojiPickerShortcut } from "./lib/emojiHost";
import { emojiIndex, type EmojiContribution } from "./lib/emoji";
import { speechBase64 } from "./lib/speech";
import { readEmojiPreferences } from "./plugins/emojiPickers";
import { structuredViewerForPath } from "./plugins/structuredViewers";
import { kanbanBoardForPath } from "./plugins/kanbanBoards";
import {
  createNoteGraphSnapshot,
  noteGraphTabPath,
  rekeyNoteGraphTab,
} from "./plugins/noteGraphs";
import {
  createTaskListSnapshot,
  verifyTaskToggleDelta,
} from "./plugins/taskLists";
import {
  reminderProviderKey,
  useReminderScheduler,
} from "./plugins/useReminderScheduler";
import { TaskListCoordinator } from "./plugins/taskListCoordinator";
import {
  appendText,
  sameTextSorterDestination,
  textSorterVault,
  verifyTextSorterEdit,
} from "./plugins/textSorters";
import { FindReplaceBar, type FindBarRequest } from "./components/FindReplaceBar";
import { SearchPanel } from "./components/SearchPanel";
import { SourceControlPanel } from "./components/SourceControlPanel";
import type { SourceControlActionHostOptions } from "./components/SourceControlPanel";
import { SourceControlDiffEditor } from "./components/SourceControlDiffEditor";
import { SourceOutline } from "./components/SourceOutline";
import { SourceLanguageStatus } from "./components/SourceLanguageStatus";
import { TableOfContents } from "./components/TableOfContents";
import { TagChip } from "./components/TagChip";
import { Tabs } from "./components/Tabs";
import { VaultUnlockScreen } from "./components/VaultUnlockScreen";
import { VaultSwitcherDialog } from "./components/VaultSwitcherDialog";
import { Welcome } from "./components/Welcome";
import { api, errorMessage } from "./lib/api";
import {
  diskDifference,
  inspectPaths,
  inspectSettledPaths,
  isParked,
  reloadedTab,
} from "./lib/diskState";
import { kindFromPath } from "./lib/fileKind";
import { useExternalChanges } from "./lib/useExternalChanges";
import { useNoteDrafts } from "./lib/useNoteDrafts";
import { useAppInactivityLock } from "./lib/useAppInactivityLock";
import { systemPathForDisplay } from "./lib/systemPath";
import {
  appErrorsReducer,
  INITIAL_APP_ERRORS,
  markdownAppErrorForPath,
  visibleAppError,
  type AppError,
} from "./lib/appErrors";
import { BUILD_INFO } from "./lib/buildInfo";
import { MAX_WORD_COUNT_CHARACTERS } from "./lib/documentStatistics";
import type { LinkExtractionResponse } from "./workers/linkExtraction.worker";
import {
  appendDiagnostic,
  buildBugReportUrl,
  type DiagnosticEvent,
} from "./lib/bugReport";
import {
  allowExternalDomain,
  DEFAULT_EXTERNAL_DOMAIN_POLICY,
  externalDomain,
  getExternalDomainPolicy,
  isExternalDomainAllowed,
  saveExternalDomainPolicy,
  type ExternalDomainPolicy,
} from "./lib/externalDomains";
import {
  extractHeadings,
  extractTags,
  markdownEditorSource,
  nextHeadingSlug,
  recoverMarkdownLinkTarget,
  resolveInternalLink,
  slugifyHeading,
} from "./lib/markdown";
import {
  computeLinkRewriteUpdates,
} from "./lib/linkRewriteWorker";
import {
  getMarkdownViewMode,
  saveMarkdownViewMode,
  type MarkdownViewMode,
} from "./lib/markdownView";
import {
  createEmptySearchFilters,
  type SearchFilters,
  type SearchRequest,
} from "./lib/search";
import { VaultSearchWorker } from "./lib/searchWorker";
import { readSearchSnapshot, VaultSearchDocuments, visibleNoteBatch } from "./lib/searchDocuments";
import {
  resolveSourceLanguage,
  type SourceLanguageOverride,
} from "./lib/syntaxLanguages";
import {
  shouldPublishOutline,
  type StableOutlineSnapshot,
} from "./lib/outlineStability";
import { buildProjectCommands } from "./lib/projectCommands";
import { welcomePageTarget } from "./lib/welcomePage";
import { getKanbanCardLimit, saveKanbanCardLimit } from "./lib/kanbanSettings";
import { getLinkUpdateMode, saveLinkUpdateMode, type LinkUpdateMode } from "./lib/linkUpdates";
import {
  getShowDotfiles,
  getVaultDotfileSettings,
  isDotEntryVisible,
  isHiddenPath,
  saveShowDotfiles,
  saveVaultDotfileSetting,
} from "./lib/fileVisibility";
import {
  applyGitignoreStatusUpdate,
  enqueueGitignoreStatusOperation,
  gitignoreRefreshScope,
  ignoredPathsAfterWorkspaceSnapshot,
  isGitignorePath,
  removeIgnoredPathsAtOrBelow,
} from "./lib/gitignoreStatus";
import {
  MAX_TAB_SESSION_GROUPS,
  MAX_TAB_SESSION_TABS,
  moveTabInLayout,
  placeOpenedTab,
  placeTabInGroup,
  rekeyTabNavigation,
  restoreTabHistoryTarget,
  tabHasUnsavedChanges,
  tabHistoryTarget,
  tabReferencedPaths,
  tabsReferencePath,
  tabsInVisualOrder,
  recordTabCursor,
  pushTabLocation,
  pruneTabCursorPositions,
} from "./lib/tabs";
import {
  addPane,
  applyPaneSessionState,
  buildPaneSessionState,
  closePane,
  createPaneWorkspace,
  dockTab,
  findPaneByGroup,
  findPaneByPath,
  focusedPaneOf,
  layoutsForPaneCount,
  MAX_PANES,
  movePaneTab,
  normalizePaneLayout,
  PANE_LAYOUT_LABELS,
  paneAccessibleLabel,
  paneAreas,
  paneGroupOffset,
  paneGroups,
  paneLayoutTracks,
  paneSeparators,
  paneTabs,
  prunePaneGroups,
  removePaneTabs,
  resizePaneLayout,
  setPaneActivePath,
  setPaneLayoutKind,
  updatePane,
  upgradeTabSession,
  type PaneDockPosition,
  type PaneWorkspaceState,
} from "./lib/panes";
import { RecentEditors, VISIBLE_SURFACE } from "./lib/recentEditors";
import type { RegisterSourceUpdate, SourceUpdate } from "./lib/sourceChange";
import {
  paneDockTargetFromPoint,
  sameDockTarget,
  type PaneDockTarget,
} from "./lib/paneDocking";
import {
  applyWorkspaceBulkAction,
  closestAvailableProjectRoot,
  initialWorkspaceFolderPaths,
  insertWorkspaceNode,
  projectConfigurationFields,
  projectRootLabel,
  removeProjectConfigurationAtOrBelow,
  removeWorkspacePath,
  workspaceBulkActionState,
  workspaceBulkExpansion,
  workspaceAncestorPaths,
  workspacePathMatches,
  withProjectConfiguration,
} from "./lib/workspaceTree";
import {
  usesMarkdownSourceEditor,
  usesRichMarkdownEditor,
} from "./lib/editorRouting";
import { acquireWorkspaceLockAndDrainProjectMutations } from "./lib/workspaceOperation";
import { resolveTagColor, type TagColorMap } from "./lib/tagColors";
import {
  editorZoomShortcut,
  isClosePaneShortcut,
  isCommandPaletteShortcut,
  isDictationShortcut,
  isDictationTarget,
  isNewFileShortcut,
  isNewTabShortcut,
  isFindShortcut,
  isReplaceShortcut,
  isVaultSearchShortcut,
  isSettingsShortcut,
  isSplitPaneShortcut,
  paneFocusShortcut,
} from "./lib/shortcuts";
import { DEFAULT_SPEECH_SHORTCUT, formatSpeechShortcut, loadSpeechShortcut, parseSpeechShortcut, saveSpeechShortcut } from "./lib/speechShortcut";
import {
  pathMatcher,
  previewReplacements,
  type FindQuery,
  type ReplaceApplySummary,
  type ReplacePreview,
  type ReplaceRequest,
  type ReplaceSource,
  type ReplaceUndo,
} from "./lib/replace";
import { probeRegex } from "./lib/regexProbe";
import { documentRange } from "./lib/editorFind";
import { whenIdle } from "./lib/idle";
import { preloadable } from "./lib/preloadable";
import {
  applyTheme,
  getThemePreference,
  observeSystemTheme,
  observeThemePreference,
  resolveTheme,
  saveThemePreference,
  systemTheme,
  THEME_STORAGE_KEY,
  type Theme,
  type ThemePreference,
} from "./lib/theme";
import { usePlugins } from "./plugins/usePlugins";
import { useSyncBridge } from "./lib/useSyncBridge";
import { NoteGraphCoordinator } from "./plugins/noteGraphCoordinator";
import { useAutomaticLocalCommits } from "./plugins/useAutomaticLocalCommits";
import { resolveCommitMessage } from "./plugins/commitMessages";
import type {
  PluginAutomaticLocalCommitContribution,
  PluginNoteGraphContribution,
} from "./plugins/workerRuntime";
import { getOutlineWidth, saveOutlineWidth } from "./lib/outlineWidth";
import { getSidebarWidth, saveSidebarWidth } from "./lib/sidebarWidth";
import {
  DEFAULT_EDITOR_FONT_SIZE,
  editorDisplaySettingsKey,
  getEditorDisplaySettings,
  MAX_EDITOR_FONT_SIZE,
  MIN_EDITOR_FONT_SIZE,
  normalizeEditorFontSize,
  saveEditorDisplaySettings,
  type EditorDisplaySettings,
} from "./lib/editorDisplay";
import {
  externalLinkTarget,
  hasUriScheme,
  implicitHttpsTarget,
  isBlockedExternalScheme,
  isLocalFileUrl,
  isWebLink,
} from "./lib/links";
import { listenForAppLinks } from "./lib/appLinks";
import { markdownErrorSourceIdentity } from "./lib/markdownErrors";
import {
  useMarkdownSanitizer,
  withoutSanitizeAttempt,
} from "./lib/useMarkdownSanitizer";
import {
  bytesToBase64,
  decodeBase64Bytes,
  defaultPdfViewState,
  releasePdfBytes,
  type PdfReaderCommand,
  type PdfViewState,
} from "./lib/pdf";
import {
  type FolderImportSource,
  pastedImageName,
  subscribeExternalFileDrops,
} from "./lib/folderImport";
import {
  sourceControlDiffPath,
  sourceControlDiffTitle,
  sourceControlPatch,
} from "./lib/sourceControlDiff";
import type {
  SourceEditorNavigation,
  SourceViewport,
} from "./lib/sourceOutline";
import type {
  EditorSearchNavigation,
  SearchMatch,
  DiskPathStatus,
  EditorTab,
  DocumentBatch,
  FileNode,
  GitignoreStatusUpdate,
  HeadingItem,
  HistoryRevision,
  KnownVaultFile,
  PaneLayoutKind,
  ProjectConfiguration,
  ProjectRoot,
  ProjectWorkspace,
  RuntimeInfo,
  SearchResult,
  SidebarView,
  TabGroup,
  TabSessionState,
  TagColor,
  TrashItem,
  WorkspacePane,
  WorkspaceSnapshot,
  AvailableUpdate,
} from "./types";

const MarkdownEditor = preloadable(() =>
  import("./components/MarkdownEditor").then((module) => module.MarkdownEditor),
);
const CodeToolPanel = lazy(() =>
  import("./components/CodeToolPanel").then((module) => ({ default: module.CodeToolPanel })),
);
const ProjectToolPanel = lazy(() =>
  import("./components/ProjectToolPanel").then((module) => ({ default: module.ProjectToolPanel })),
);
const TerminalPanel = lazy(() =>
  import("./components/TerminalPanel").then((module) => ({ default: module.TerminalPanel })),
);
const AdvancedAuthoring = lazy(() =>
  import("./components/AdvancedAuthoring").then((module) => ({ default: module.AdvancedAuthoring })),
);
const CredentialStorePanel = lazy(() =>
  import("./components/CredentialStorePanel").then((module) => ({ default: module.CredentialStorePanel })),
);
const AssistantPanel = lazy(() =>
  import("./components/AssistantPanel").then((module) => ({ default: module.AssistantPanel })),
);
const SyncPanel = lazy(() =>
  import("./components/SyncPanel").then((module) => ({ default: module.SyncPanel })),
);
const SyncDialog = lazy(() =>
  import("./components/SyncPanel").then((module) => ({ default: module.SyncDialog })),
);

const DESIGN_CONTRACT = `<!--
THESIS: Denote is a quiet file-native workbench, not a dashboard of cards.
OWN-WORLD: Graphite workspace chrome, paper-like editor surface, fine dividers, and one moss accent.
STORY: Choose a folder, find a note, write in place, and recover every important change.
FIRST VIEWPORT: Narrow activity rail, ordered vault tree, tabbed writing canvas, and optional outline.
FORM: Familiar Obsidian structure with Typora-style rich editing; canon path chosen from the user brief.
-->`;

interface ActionDialogState {
  mode: "text" | "confirm";
  title: string;
  message: string;
  initialValue: string;
  confirmLabel: string;
  cancelLabel?: string;
  dangerous: boolean;
}

interface PendingAttachmentInsertion {
  completion: Promise<boolean>;
  source: string | null;
  settle: (succeeded: boolean) => void;
}

interface LinkRewriteSave {
  content: string;
  outcome: Awaited<ReturnType<typeof api.saveNote>>;
  encoding: EditorTab["encoding"];
  lineEnding: EditorTab["lineEnding"];
}

interface LinkRewriteResult {
  updates: Map<string, LinkRewriteSave>;
  skippedCount: number;
  truncated: boolean;
  failedCount: number;
  declinedCount: number;
}

type EntryMoveAction = "Renamed" | "Moved";

const NO_SELECTION: ReadonlySet<string> = new Set();

interface EntryFailure {
  node: FileNode;
  error: unknown;
}

function entryFailureMessage(action: string, failures: readonly EntryFailure[]): string {
  if (failures.length === 1) {
    const { node, error } = failures[0];
    return `Could not ${action} “${node.name}”: ${errorMessage(error)}`;
  }
  const shown = failures
    .slice(0, 3)
    .map(({ node, error }) => `“${node.name}”: ${errorMessage(error)}`);
  const hidden = failures.length - shown.length;
  return `Could not ${action} ${failures.length} items. ${shown.join(" ")}${
    hidden > 0 ? ` And ${hidden} more.` : ""
  }`;
}

function privateWorkspaceNames(workspace: WorkspaceSnapshot | null): string[] {
  if (!workspace) return [];
  const names = [workspace.vaultPath, workspace.vaultPath.split(/[\\/]/).pop() ?? ""];
  const pending = [...workspace.tree];
  while (pending.length > 0) {
    const node = pending.pop()!;
    names.push(node.path, node.name, node.name.replace(/\.[^.]+$/, ""));
    for (const child of node.children) pending.push(child);
  }
  return names;
}

function codeProjectPaths(configuration: Pick<WorkspaceSnapshot, "projectRoots" | "projectWorkspaces">): string[] {
  return [...configuration.projectRoots, ...configuration.projectWorkspaces]
    .filter((project) => project.available)
    .map((project) => project.rootPath);
}

function entryMoveStatus(
  action: EntryMoveAction,
  name: string,
  result: LinkRewriteResult,
): string {
  const updatedCount = result.updates.size;
  const summary = `${action} ${name}${
    updatedCount > 0
      ? ` and updated ${updatedCount} linked file${updatedCount === 1 ? "" : "s"}`
      : ""
  }`;
  const limitations: string[] = [];
  if (result.declinedCount > 0) {
    return `${summary}; kept old links in ${result.declinedCount} file${result.declinedCount === 1 ? "" : "s"}`;
  }
  if (result.skippedCount > 0) {
    limitations.push(
      `skipped ${result.skippedCount} file${result.skippedCount === 1 ? "" : "s"}`,
    );
  }
  if (result.truncated) {
    limitations.push("reached its size limit");
  }
  return limitations.length > 0
    ? `${summary}; link scan ${limitations.join(" and ")}`
    : summary;
}

interface OutlineCacheEntry {
  ready: boolean;
  snapshot: StableOutlineSnapshot | null;
}

/** Text to save over the version it was made from. */
interface Replacement extends Omit<ReplaceSource, "content"> {
  occurrences: number;
  /** Kept for undo. An undo itself has none. */
  before?: string;
  after: string;
}

function hasReplaceableText(tab: EditorTab): boolean {
  return tab.kind !== "pdf" && (tab.kind !== "image" || Boolean(tab.rawEditing));
}

function releaseEditorTabPdf(tab: EditorTab | null | undefined): void {
  releasePdfBytes(tab?.pdfData);
}

function outlineCacheKey(
  vaultPath: string,
  path: string,
  languageId: string | null,
): string {
  return `${vaultPath}\u0000${path}\u0000${languageId ?? "markdown"}`;
}

function sourceViewportCacheKey(
  vaultPath: string,
  paneId: string,
  path: string,
): string {
  return `${vaultPath}\u0000${paneId}\u0000${path}`;
}

const DOCK_POSITION_LABELS: Record<PaneDockPosition, string> = {
  center: "into the pane",
  "tab-strip": "into the pane",
  left: "to the left",
  right: "to the right",
  top: "above",
  bottom: "below",
};

const WORKSPACE_MUTATING_SOURCE_CONTROL_ACTIONS = new Set([
  "initialize",
  "stage",
  "unstage",
  "stage-all",
  "unstage-all",
  "restore-from-upstream",
  "restore-all-from-upstream",
  "stage-hunk",
  "unstage-hunk",
  "commit",
  "commit-and-push",
  "pull",
  "add-remote",
  "set-remote-url",
  "remove-remote",
  "create-branch",
  "switch-branch",
  "checkout-remote-branch",
  "rename-branch",
  "delete-branch",
  "rename-remote-branch",
  "delete-remote-branch",
  "branch-switch-commit",
  "branch-switch-stash",
  "stash",
  "merge",
  "rebase",
  "cherry-pick",
  "revert",
  "continue",
  "skip",
  "abort",
  "resolve-conflict",
  "resolve-conflict-stage",
  "clone",
]);

/**
 * Source-control actions that can replace what is on disk.
 *
 * A checkout, a merge, and everything that resumes one rewrite tracked files
 * underneath the editor. Every open note was already flushed before the action
 * started, so after one of these the workspace is read again and every open tab
 * is reloaded from disk: what the editor shows is then the branch the
 * repository is actually on, never a mixture of two.
 */
const WORKTREE_CHANGING_SOURCE_CONTROL_ACTIONS = new Set([
  "switch-branch",
  "checkout-remote-branch",
  "create-branch",
  "branch-switch-commit",
  "branch-switch-stash",
  "pull",
  "merge",
  "rebase",
  "cherry-pick",
  "revert",
  "continue",
  "skip",
  "abort",
  // Resolving a conflict writes the chosen content into the vault, so the
  // editor has to read that file again like any other checkout would.
  "resolve-conflict",
  "resolve-conflict-stage",
]);

/**
 * The four operations Denote runs, and the labels it uses for them.
 *
 * A confirmation is built from this map alone, so an action can only ever be
 * confirmed as one of the operations the host itself knows: a provider cannot
 * supply wording, and a value that is not one of these is confirmed in the
 * neutral wording below instead.
 */
const ADVANCED_OPERATION_LABELS: Record<string, string> = {
  merge: "merge",
  rebase: "rebase",
  "cherry-pick": "cherry-pick",
  revert: "revert",
};

const CONFLICT_SIDE_LABELS: Record<string, string> = {
  base: "the common ancestor",
  ours: "this branch's side",
  theirs: "the incoming side",
};

/** The typed operation an action names, or null when it names none. */
function advancedOperation(values: Record<string, unknown>): string | null {
  const operation = values.operation ?? values.sequencer;
  return typeof operation === "string" &&
    operation in ADVANCED_OPERATION_LABELS
    ? operation
    : null;
}

/**
 * Confirmations the host owns for source-control actions that reach a remote,
 * change where a remote points, or delete something.
 *
 * The exact remote, URL, and branch are always named, so a confirmation can
 * never be about a different repository than the one the user is looking at. A
 * plugin cannot suppress, reword, or pre-answer one: the host reads the action
 * it was given and decides.
 */
function sourceControlConfirmation(
  action: PluginSourceControlAction,
  repositoryLabel = "",
  cloneDestinationPath = "",
): Omit<ActionDialogState, "mode" | "initialValue"> | null {
  const values = action.values ?? {};
  const value = (key: string) =>
    typeof values[key] === "string" ? (values[key] as string) : "";
  const flag = (key: string) => values[key] === true;
  const remote = value("remote");
  const branch = value("branch");
  const name = value("name");
  const url = value("url");
  const path = value("path");
  const from = value("from");
  const newName = value("newName");
  const startPoint = value("startPoint");
  const remoteBranch = value("remoteBranch");
  const localName = value("localName");
  const leaving = from ? `"${from}"` : "the current branch";
  switch (action.id) {
    case "switch-branch":
      return {
        title: "Switch branches",
        message: `Switch from ${leaving} to "${branch}"? Denote saves open notes first, and the checkout can change, add, or remove files in this vault.`,
        confirmLabel: "Switch branch",
        dangerous: false,
      };
    case "create-branch":
      return {
        title: flag("checkout") ? "Create and switch" : "Create a branch",
        message: `Create "${name}" from ${startPoint ? `"${startPoint}"` : leaving}${
          flag("checkout")
            ? ", then switch to it? Denote saves open notes first, and the checkout can change, add, or remove files in this vault."
            : "? You stay on the branch you are on and nothing in this vault changes."
        }`,
        confirmLabel: flag("checkout") ? "Create and switch" : "Create branch",
        dangerous: false,
      };
    case "checkout-remote-branch":
      return {
        title: "Check out a remote branch",
        message: `Create the local branch "${localName}" from "${remoteBranch}" and switch to it from ${leaving}? Denote saves open notes first, and the checkout can change, add, or remove files in this vault.`,
        confirmLabel: "Check out",
        dangerous: false,
      };
    case "rename-branch":
      return {
        title: "Rename a branch",
        message: `Rename the local branch "${name}" to "${newName}"? Its commits stay exactly as they are, and any remote branch keeps its own name.`,
        confirmLabel: "Rename branch",
        dangerous: false,
      };
    case "delete-branch":
      return {
        title: "Delete a branch",
        message: `Delete the local branch "${name}"? Commits that exist only on it can become unreachable. Denote never deletes the branch you are on, and never deletes a remote branch.`,
        confirmLabel: "Delete branch",
        dangerous: true,
      };
    case "rename-remote-branch":
      return {
        title: "Rename a remote branch",
        message: `Rename the remote branch "${name}" to "${newName}"? Denote first creates the new remote branch, then removes the old one. If the second step fails, both names remain and Denote reports it.`,
        confirmLabel: "Rename remote branch",
        dangerous: true,
      };
    case "delete-remote-branch":
      return {
        title: "Delete a remote branch",
        message: `Delete the remote branch "${name}"? Other people may still be using it. Local branches and commits remain unchanged.`,
        confirmLabel: "Delete remote branch",
        dangerous: true,
      };
    case "branch-switch-commit":
    case "branch-switch-stash": {
      // The review can be holding a checkout or one of the four operations, so
      // the confirmation names whichever typed operation will actually run.
      const operation = advancedOperation(values);
      const preserving =
        action.id === "branch-switch-commit"
          ? {
              title: "Commit everything, then ",
              lead: `Commit every listed change on ${leaving}`,
              tail: "Denote commits exactly the files it listed and discards nothing.",
              label: "Commit and ",
            }
          : {
              title: "Stash everything, then ",
              lead: `Stash every listed change from ${leaving}`,
              tail: "The work is kept in the repository's stash; Denote never drops a stash for you.",
              label: "Stash and ",
            };
      if (!operation) {
        return {
          title: `${preserving.title}switch`,
          message: `${preserving.lead} and then switch to "${branch}"? ${preserving.tail}`,
          confirmLabel: `${preserving.label}switch`,
          dangerous: false,
        };
      }
      const named = ADVANCED_OPERATION_LABELS[operation];
      return {
        title: `${preserving.title}${named}`,
        message: `${preserving.lead} and then ${named} "${branch}"? ${preserving.tail}${
          operation === "rebase"
            ? ` The rebase then rewrites the commits on ${leaving}: they are recorded again with new identities.`
            : ""
        }`,
        confirmLabel: `${preserving.label}${named}`,
        dangerous: operation === "rebase",
      };
    }
    case "pull": {
      const strategy = value("strategy");
      const changing = from ? `"${from}"` : "the current branch";
      const label = strategy === "rebase" ? "Pull with rebase" : strategy === "merge" ? "Pull with merge" : "Pull";
      return {
        title: strategy === "rebase" || strategy === "merge" ? label : "Pull from a remote",
        message: `Pull "${branch}" from "${remote}" into ${changing}? ${
          strategy === "rebase" ? "Rebase rewrites your local commits on top of the remote branch; their identities change." :
          strategy === "merge" ? "Merge keeps both histories and may record a merge commit." :
          strategy === "fast-forward-only" ? "Fast-forward only stops if the histories have diverged." : ""
        } Denote saves open notes first. The pull can change files and may stop with conflicts to resolve in the Git plugin.`,
        confirmLabel: label,
        dangerous: strategy === "rebase",
      };
    }
    case "restore-from-upstream":
    case "restore-all-from-upstream":
      return {
        title: "Restore from the remote branch",
        message: `Replace ${
          action.id === "restore-all-from-upstream"
            ? "all tracked staged and working-tree changes"
            : `the staged and working-tree versions of "${path}"`
        }${
          repositoryLabel ? ` in ${repositoryLabel}` : ""
        } with the version on its current upstream branch? Local changes to ${
          action.id === "restore-all-from-upstream"
            ? "those tracked files"
            : "this tracked file"
        } will be lost. Untracked files are never removed.`,
        confirmLabel:
          action.id === "restore-all-from-upstream"
            ? "Restore tracked files"
            : "Restore file",
        dangerous: true,
      };
    case "push":
      return {
        title: "Push to a remote",
        message: `Push "${branch}" to "${remote}"? This publishes the commits on that branch to the remote.`,
        confirmLabel: "Push",
        dangerous: false,
      };
    case "commit-and-push":
      return {
        title: "Commit and push",
        message: `Commit the staged changes, then push "${branch}" to "${remote}"? If the commit succeeds but the push fails, the commit stays safely recorded locally.`,
        confirmLabel: "Commit and push",
        dangerous: false,
      };
    case "set-remote-url":
      return {
        title: "Change a remote URL",
        message: `Point the "${name}" remote at ${url}? Every later fetch, pull, and push for "${name}" will use that address instead.`,
        confirmLabel: "Change URL",
        dangerous: true,
      };
    case "remove-remote":
      return {
        title: "Remove a remote",
        message: `Remove the "${name}" remote? Its remote-tracking branches are removed with it. Your commits and files stay exactly as they are.`,
        confirmLabel: "Remove remote",
        dangerous: true,
      };
    case "clone":
      return {
        title: "Clone a repository",
        message: `Clone ${url}${branch ? ` on branch "${branch}"` : ""} into ${cloneDestinationPath}? Denote saves and closes the current vault, then opens the clone as a vault.`,
        confirmLabel: "Clone",
        dangerous: false,
      };
    case "clean-failed-clone":
      return {
        title: "Delete the incomplete clone",
        message:
          "Permanently delete the folder that the failed clone left behind? Everything inside it is removed. Denote checks first that the folder is still that failed clone and nothing else.",
        confirmLabel: "Delete the folder",
        dangerous: true,
      };
    case "merge":
    case "rebase":
    case "cherry-pick":
    case "revert": {
      // The action ID is the operation, so the wording can never describe
      // something other than what will run.
      const operation = action.id;
      const target = operation === "merge" || operation === "rebase"
        ? `"${value("ref")}"`
        : `commit ${value("commitId")}`;
      // The review names the branch it was prepared on, so the confirmation
      // says which branch changes rather than "the current branch". The only
      // wording left for a missing name is the state that has no branch.
      const changing = from ? `"${from}"` : "the detached HEAD you are on";
      const rewrites = operation === "rebase";
      return {
        title: `Start a ${operation}`,
        message: rewrites
          ? `Rebase ${changing} onto ${target}? This rewrites the commits on ${changing}: they are recorded again with new identities, and anyone who already has them will see a different history. Denote saves open notes first, and the rebase can change, add, or remove files in this vault.`
          : `${operation === "merge" ? "Merge" : operation === "cherry-pick" ? "Cherry-pick" : "Revert"} ${target} into ${changing}? Denote saves open notes first, and the operation can change, add, or remove files in this vault. It may stop with conflicts for you to resolve.`,
        confirmLabel: `Start ${operation}`,
        dangerous: rewrites,
      };
    }
    case "continue":
    case "skip":
    case "abort": {
      const operation = advancedOperation(values);
      const named = operation
        ? `the ${ADVANCED_OPERATION_LABELS[operation]}`
        : "the operation in progress";
      if (action.id === "continue") {
        return {
          title: "Continue the operation",
          message: `Continue ${named}? Git records what you have staged and carries on. Denote saves open notes first, and the vault can change as it does.`,
          confirmLabel: "Continue",
          dangerous: false,
        };
      }
      if (action.id === "skip") {
        return {
          title: "Skip this step",
          message: `Skip this step of ${named}? The commit being replayed is dropped: its change is not recorded anywhere, and this cannot be undone from Denote.`,
          confirmLabel: "Skip the step",
          dangerous: true,
        };
      }
      return {
        title: "Abort the operation",
        message: `Abort ${named}? The repository goes back to the state it was in before the operation started, and every conflict resolution you have made in it is discarded.`,
        confirmLabel: "Abort",
        dangerous: true,
      };
    }
    case "resolve-conflict":
      return {
        title: "Mark the conflict resolved",
        message:
          "Write the merged result into the vault and stage it? The conflicted copy of that file is replaced by the result you reviewed. Every other conflicted file stays as it is.",
        confirmLabel: "Mark resolved",
        dangerous: false,
      };
    case "resolve-conflict-stage": {
      const side = value("side");
      const named =
        side in CONFLICT_SIDE_LABELS
          ? CONFLICT_SIDE_LABELS[side]
          : "the chosen side";
      return {
        title: "Resolve with one whole side",
        message: `Replace the conflicted file with ${named}, exactly as Git recorded it, and stage it? The other sides of that file are not kept in the vault.`,
        confirmLabel: "Use that side",
        dangerous: true,
      };
    }
    default:
      return null;
  }
}

function App() {
  return <AppLockBoundary>{(appLock) => <Workspace appLock={appLock} />}</AppLockBoundary>;
}

function Workspace({ appLock }: { appLock: AppLockActions }) {
  const [themePreference, setThemePreference] = useState<ThemePreference>(() =>
    getThemePreference(),
  );

  const [currentSystemTheme, setCurrentSystemTheme] = useState<Theme>(() =>
    systemTheme(),
  );
  const theme = resolveTheme(themePreference, currentSystemTheme);
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [appLinksReady, setAppLinksReady] = useState(false);
  const [sidebarView, setSidebarView] = useState<SidebarView>("files");
  const [activePluginSidebar, setActivePluginSidebar] = useState<string | null>(
    null,
  );
  const [activeSourceControlProvider, setActiveSourceControlProvider] =
    useState<{
      pluginId: string;
      providerId: string;
    } | null>(null);
  const [activeNoteGraph, setActiveNoteGraph] = useState<{
    pluginId: string;
    providerId: string;
  } | null>(null);
  const [activeCalendar, setActiveCalendar] = useState<{
    pluginId: string;
    providerId: string;
  } | null>(null);
  const [activeTaskList, setActiveTaskList] = useState<{
    pluginId: string;
    providerId: string;
  } | null>(null);
  const [activeReminder, setActiveReminder] = useState<{
    pluginId: string;
    providerId: string;
  } | null>(null);
  const [activeTimeTracking, setActiveTimeTracking] = useState<{
    pluginId: string; providerId: string;
  } | null>(null);
  const [clockMode, setClockMode] = useState<PluginClockMode>("timer");
  const clockModeRef = useRef(clockMode);
  clockModeRef.current = clockMode;
  const showSidebarView = useCallback((view: SidebarView) => {
    setActiveSourceControlProvider(null);
    setActivePluginSidebar(null);
    setActiveNoteGraph(null);
    setActiveCalendar(null);
    setActiveTaskList(null);
    setActiveReminder(null);
    setActiveTimeTracking(null);
    setSidebarView(view);
  }, []);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [treeSelection, setTreeSelection] = useState<ReadonlySet<string>>(NO_SELECTION);
  const [expandedPaths, setExpandedPaths] = useState<Set<string>>(new Set());
  const [globalShowDotfiles, setGlobalShowDotfiles] = useState(() => getShowDotfiles());
  const [vaultDotfileSettings, setVaultDotfileSettings] = useState(() => getVaultDotfileSettings());
  const [kanbanCardLimit, setKanbanCardLimit] = useState(() => getKanbanCardLimit());
  const [linkUpdateMode, setLinkUpdateMode] = useState(() => getLinkUpdateMode());
  const [paneState, setPaneState] = useState<PaneWorkspaceState>(() =>
    createPaneWorkspace(),
  );
  const [dockTarget, setDockTarget] = useState<PaneDockTarget | null>(null);
  const [showOutline, setShowOutline] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchLocation, setSearchLocation] = useState("*");
  const [searchFilters, setSearchFilters] = useState<SearchFilters>(() =>
    createEmptySearchFilters(),
  );
  const [searchQueryFocusRequest, setSearchQueryFocusRequest] = useState(0);
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [searchDocumentBatch, setSearchDocumentBatch] = useState<{
    generation: number;
    batch: DocumentBatch;
  } | null>(null);
  const [searchNavigation, setSearchNavigation] = useState<
    (EditorSearchNavigation & { path: string }) | null
  >(null);
  const [indexing, setIndexing] = useState(false);
  const [errors, dispatchErrors] = useReducer(
    appErrorsReducer,
    INITIAL_APP_ERRORS,
  );
  const [status, setStatus] = useState("Ready");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [findBar, setFindBar] = useState<FindBarRequest | null>(null);
  const findBarSequence = useRef(0);
  const [editorSettingsOpen, setEditorSettingsOpen] = useState(false);
  const [editorDisplaySettings, setEditorDisplaySettings] =
    useState<EditorDisplaySettings>(() => getEditorDisplaySettings());
  const [markdownViewMode, setMarkdownViewMode] =
    useState<MarkdownViewMode>(() => getMarkdownViewMode());
  const [encryptionOpen, setEncryptionOpen] = useState(false);
  const [vaultSwitcherOpen, setVaultSwitcherOpen] = useState(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [runtimeInfo, setRuntimeInfo] = useState<RuntimeInfo | null>(null);
  const [updateState, setUpdateState] = useState<UpdateUiState>({
    status: "idle",
  });
  const [externalDomainPolicy, setExternalDomainPolicy] =
    useState<ExternalDomainPolicy>(() => getExternalDomainPolicy());
  const [pendingExternalLink, setPendingExternalLink] = useState<{
    url: string;
    kind: "domain" | "protocol";
    subject: string;
    remainingUrls: string[];
    opened: number;
    failed: number;
    sensitive?: boolean;
  } | null>(null);
  const [activeDocumentAnalysis, setActiveDocumentAnalysis] = useState<{
    vaultPath: string;
    path: string;
    content: string;
    links: string[];
    wordCount: string;
  } | null>(null);
  const outlineCache = useRef(new Map<string, OutlineCacheEntry>());
  const outlineGeneration = useRef(new Map<string, number>());
  const [, setOutlineRevision] = useState(0);
  const [sourceViewports, setSourceViewports] = useState<
    Record<string, SourceViewport>
  >({});
  const [sourceNavigation, setSourceNavigation] = useState<
    (SourceEditorNavigation & { path: string }) | null
  >(null);
  const sourceNavigationSequence = useRef(0);
  const codeCursorPositions = useRef(new Map<string, PluginCodePosition>());
  const cursorWorkspace = useRef<string | null>(null);
  const [pdfSearchFocus, setPdfSearchFocus] = useState<{
    path: string;
    request: number;
  } | null>(null);
  const [pdfCommand, setPdfCommand] = useState<
    (PdfReaderCommand & { path: string }) | null
  >(null);
  const pdfCommandSequence = useRef(0);
  const pdfSearchSequence = useRef(0);
  const errorSequence = useRef(0);
  const recentDiagnostics = useRef<DiagnosticEvent[]>([]);
  const [headingNavigation, setHeadingNavigation] = useState<{
    path: string;
    anchor: string;
  } | null>(null);
  const [sidebarWidth, setSidebarWidth] = useState(() => getSidebarWidth());
  const [outlineWidth, setOutlineWidth] = useState(() => getOutlineWidth());
  const [workspaceLocked, setWorkspaceLocked] = useState(false);
  const [recentEditors] = useState(() => new RecentEditors());
  const sourceUpdates = useRef(new Map<string, SourceUpdate>());
  const registerSourceUpdate = useCallback<RegisterSourceUpdate>((path, update) => {
    sourceUpdates.current.set(path, update);
    return () => {
      if (sourceUpdates.current.get(path) === update) sourceUpdates.current.delete(path);
    };
  }, []);
  const [commitNewFiles, setCommitNewFiles] = useState(gitCommitNewFiles.get);
  const commitNewFilesRef = useRef(commitNewFiles);
  const [actionDialog, setActionDialog] = useState<ActionDialogState | null>(
    null,
  );
  const [historyRevisions, setHistoryRevisions] = useState<HistoryRevision[]>(
    [],
  );
  const [historyTarget, setHistoryTarget] = useState<{
    path: string;
    title: string;
  } | null>(null);
  const searchIndex = useRef(new VaultSearchWorker((error) => showError(error)));
  const searchDocuments = useRef(new VaultSearchDocuments());
  const includeHiddenSearch = useRef(false);
  const previousCalendarSnapshot = useRef<{
    key: string; value: ReturnType<typeof createCalendarSnapshot>;
  } | null>(null);
  const indexWork = useRef<Promise<void>>(Promise.resolve());
  const indexTree = useRef<FileNode[] | null>(null);
  const pendingIndexPaths = useRef(new Set<string>());
  const searchIndexReady = useRef(false);
  const searchRequestRef = useRef<SearchRequest>({
    query: searchQuery,
    location: searchLocation,
    filters: searchFilters,
  });
  const rebuildRequest = useRef(0);
  const workspaceRefreshRequest = useRef(0);
  const queryRequest = useRef(0);
  const tabsRef = useRef<EditorTab[]>([]);
  const tabGroupsRef = useRef<TabGroup[]>([]);
  const tabSessionTimer = useRef<number | null>(null);
  const tabSessionWrite = useRef<Promise<boolean>>(Promise.resolve(true));
  const persistTabSessionRef = useRef<() => Promise<boolean>>(async () => true);
  const pendingTabSession = useRef<TabSessionState | null>(null);
  const restoringTabSession = useRef(false);
  const pendingDraftRestore = useRef(false);
  const saveTimers = useRef(new Map<string, number>());
  const saveQueues = useRef(new Map<string, Promise<boolean>>());
  const saveGenerations = useRef(new Map<string, number>());
  const editQueues = useRef(new Map<string, Promise<boolean>>());
  const viewModeQueues = useRef(new Map<string, Promise<boolean>>());
  const viewModeWrites = useRef(new Set<Promise<boolean>>());
  const preferenceWrites = useRef(new Set<Promise<void>>());
  const attachmentUploads = useRef(new Set<Promise<boolean>>());
  const criticalOperations = useRef(new Set<Promise<void>>());
  const pendingAttachmentInsertions = useRef(
    new Map<string, Set<PendingAttachmentInsertion>>(),
  );
  const flushAllTabsRef = useRef<() => Promise<boolean>>(async () => true);
  const beginWorkspaceOperationRef = useRef<() => Promise<boolean>>(
    async () => true,
  );
  const appLinkHandlerRef = useRef<(uri: string) => Promise<void>>(
    async () => {},
  );
  const refreshExternalWorkspaceRef = useRef<() => Promise<unknown>>(
    async () => {},
  );
  /**
   * Opens the vault a host clone produced. It is held in a ref because the
   * plugin runtime is created before the workspace loader exists, and because
   * the snapshot must never travel any further than the host renderer.
   */
  const clonedVaultHandler = useRef<
    (snapshot: WorkspaceSnapshot) => Promise<void>
  >(async () => {});
  const indexTimer = useRef<number | null>(null);
  const appMounted = useRef(false);
  const automaticUpdateStarted = useRef(false);
  const pendingWelcomePage = useRef<string | null>(null);
  const pendingWorkspaceFile = useRef<{
    vaultPath: string;
    path: string;
  } | null>(null);
  const activePathRef = useRef<string | null>(null);
  const searchNavigationRequest = useRef(0);
  const paneStateRef = useRef<PaneWorkspaceState>(paneState);
  const openFileRequests = useRef(new Map<string, number>());
  const openFileQueue = useRef<Promise<void>>(Promise.resolve());
  const paneResizeBase = useRef<PaneWorkspaceState["layout"] | null>(null);
  const newTabSequence = useRef(0);
  const tabGroupSequence = useRef(0);
  const vaultGeneration = useRef(0);
  const workspaceVaultPathRef = useRef<string | null>(
    workspace?.vaultPath ?? null,
  );
  workspaceVaultPathRef.current = workspace?.vaultPath ?? null;
  const workspaceRef = useRef(workspace);
  workspaceRef.current = workspace;
  const closingWindow = useRef(false);
  const appLockOperation = useRef<Promise<void> | null>(null);
  const workspaceLockedRef = useRef(false);
  const modalOpenRef = useRef(false);
  const commandPaletteCommandsRef = useRef<CommandPaletteCommand[]>([]);
  const previousActiveProjectId = useRef<string | null>(null);
  const projectConfigurationRevision = useRef(0);
  const projectConfigurationMutationTail = useRef<Promise<void>>(
    Promise.resolve(),
  );
  const gitignoreStatusTail = useRef<Promise<void>>(Promise.resolve());
  const gitignoreSnapshotUpdates = useRef(
    new Map<number, GitignoreStatusUpdate[]>(),
  );
  const workspaceLockTail = useRef<Promise<void>>(Promise.resolve());
  const workspaceLockRelease = useRef<(() => void) | null>(null);
  const actionDialogResolver = useRef<((value: string | null) => void) | null>(
    null,
  );
  const actionDialogReturnFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    appMounted.current = true;
    return () => {
      appMounted.current = false;
      for (const tab of tabsRef.current) {
        releaseEditorTabPdf(tab);
      }
      vaultGeneration.current += 1;
      rebuildRequest.current += 1;
      searchIndex.current.dispose();
      previousCalendarSnapshot.current = null;
      if (indexTimer.current !== null) window.clearTimeout(indexTimer.current);
      if (tabSessionTimer.current !== null) window.clearTimeout(tabSessionTimer.current);
      for (const timer of saveTimers.current.values()) window.clearTimeout(timer);
      saveTimers.current.clear();
    };
  }, []);

  const commitPaneState = useCallback(
    (updater: (current: PaneWorkspaceState) => PaneWorkspaceState) => {
      const updated = updater(paneStateRef.current);
      if (updated === paneStateRef.current) {
        return;
      }
      const panes =
        updated.panes.length > 0
          ? updated.panes.map(prunePaneGroups)
          : createPaneWorkspace().panes;
      const next: PaneWorkspaceState = {
        panes,
        layout: normalizePaneLayout(updated.layout, panes.length),
        focusedPaneId: panes.some((pane) => pane.id === updated.focusedPaneId)
          ? updated.focusedPaneId
          : panes[0].id,
      };
      paneStateRef.current = next;
      tabsRef.current = paneTabs(next.panes);
      tabGroupsRef.current = paneGroups(next.panes);
      activePathRef.current = focusedPaneOf(next).activePath;
      setPaneState(next);
    },
    [],
  );
  const commitPanes = useCallback(
    (updater: (current: WorkspacePane[]) => WorkspacePane[]) => {
      commitPaneState((current) => ({
        ...current,
        panes: updater(current.panes),
      }));
    },
    [commitPaneState],
  );
  const commitTabs = useCallback(
    (updater: (current: EditorTab[]) => EditorTab[]) => {
      commitPanes((panes) =>
        panes.map((pane) => {
          const tabs = updater(pane.tabs);
          const unchanged =
            tabs.length === pane.tabs.length &&
            tabs.every((tab, index) => tab === pane.tabs[index]);
          return unchanged ? pane : { ...pane, tabs };
        }),
      );
    },
    [commitPanes],
  );
  const nextOpenRequest = useCallback((paneId: string) => {
    const next = (openFileRequests.current.get(paneId) ?? 0) + 1;
    openFileRequests.current.set(paneId, next);
    return next;
  }, []);
  const openRequestCurrent = useCallback(
    (paneId: string, request: number) =>
      (openFileRequests.current.get(paneId) ?? 0) === request,
    [],
  );
  const invalidateOpenRequests = useCallback(() => {
    const paneIds = new Set([
      ...openFileRequests.current.keys(),
      ...paneStateRef.current.panes.map((pane) => pane.id),
    ]);
    for (const paneId of paneIds) {
      openFileRequests.current.set(
        paneId,
        (openFileRequests.current.get(paneId) ?? 0) + 1,
      );
    }
  }, []);
  const setWorkspaceLock = useCallback((locked: boolean) => {
    workspaceLockedRef.current = locked;
    setWorkspaceLocked(locked);
    if (!locked) {
      const release = workspaceLockRelease.current;
      workspaceLockRelease.current = null;
      release?.();
    }
  }, []);
  const acquireWorkspaceLock = useCallback(async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const previous = workspaceLockTail.current;
    workspaceLockTail.current = previous.then(() => gate);
    await previous;
    workspaceLockRelease.current = release;
    setWorkspaceLock(true);
  }, [setWorkspaceLock]);
  const cancelPendingPath = useCallback((path: string) => {
    const timer = saveTimers.current.get(path);
    if (timer) {
      window.clearTimeout(timer);
    }
    saveTimers.current.delete(path);
    saveGenerations.current.set(
      path,
      (saveGenerations.current.get(path) ?? 0) + 1,
    );
    saveQueues.current.delete(path);
    editQueues.current.delete(path);
  }, []);
  const requestText = useCallback(
    (options: Omit<ActionDialogState, "mode" | "dangerous">) =>
      new Promise<string | null>((resolve) => {
        actionDialogReturnFocus.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        actionDialogResolver.current = resolve;
        setActionDialog({ ...options, mode: "text", dangerous: false });
      }),
    [],
  );
  const requestConfirmation = useCallback(
    (options: Omit<ActionDialogState, "mode" | "initialValue">) =>
      new Promise<boolean>((resolve) => {
        actionDialogReturnFocus.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
        actionDialogResolver.current = (value) => resolve(value !== null);
        setActionDialog({ ...options, mode: "confirm", initialValue: "" });
      }),
    [],
  );
  const finishActionDialog = useCallback((value: string | null) => {
    const resolver = actionDialogResolver.current;
    const returnFocus = actionDialogReturnFocus.current;
    actionDialogResolver.current = null;
    actionDialogReturnFocus.current = null;
    setActionDialog(null);
    resolver?.(value);
    window.setTimeout(() => returnFocus?.focus(), 0);
  }, []);

  const panes = paneState.panes;
  const paneLayout = paneState.layout;
  const focusedPaneId = paneState.focusedPaneId;
  const focusedPane = focusedPaneOf(paneState);
  const tabs = focusedPane.tabs;
  const openCursorPaths = panes.flatMap((pane) => pane.tabs.map((tab) => tab.path)).join("\0");
  useLayoutEffect(() => {
    const changed = cursorWorkspace.current !== (workspace?.vaultPath ?? null);
    pruneTabCursorPositions(codeCursorPositions.current, new Set(openCursorPaths.split("\0")), changed);
    cursorWorkspace.current = workspace?.vaultPath ?? null;
  }, [workspace?.vaultPath, openCursorPaths]);
  const tabGroups = focusedPane.groups;
  const activePath = focusedPane.activePath;
  useEffect(() => {
    setSearchNavigation((current) =>
      current?.path === activePath ? current : null,
    );
    setSourceNavigation((current) =>
      current?.path === activePath ? current : null,
    );
    setPdfCommand((current) =>
      current?.path === activePath ? current : null,
    );
    setPdfSearchFocus((current) =>
      current?.path === activePath ? current : null,
    );
  }, [activePath]);
  const activeTab = useMemo(
    () => tabs.find((tab) => tab.path === activePath) ?? null,
    [activePath, tabs],
  );
  const activeFileTab =
    activeTab?.placeholder || activeTab?.transient ? null : activeTab;
  const activeProject = useMemo(
    () =>
      closestAvailableProjectRoot(
        workspace?.projectRoots ?? [],
        activeFileTab?.path ?? null,
      ),
    [activeFileTab?.path, workspace?.projectRoots],
  );
  const vaultIsWorkspace =
    workspace?.projectWorkspaces.some(
      (projectWorkspace) =>
        projectWorkspace.available && projectWorkspace.rootPath === "",
    ) ?? false;
  const activeCodeContext = activeProject !== null || vaultIsWorkspace;
  const activeSourceOutlineAvailable =
    activeCodeContext &&
    activeFileTab !== null &&
    activeFileTab.encoding === "utf8" &&
    activeFileTab.kind !== "markdown" &&
    activeFileTab.kind !== "image" &&
    activeFileTab.kind !== "pdf";
  const activeSourceLanguageId = activeSourceOutlineAvailable
    ? (resolveSourceLanguage(
        activeFileTab.path,
        activeFileTab.languageOverride ?? null,
      ).language?.id ?? null)
    : null;
  const outlineAvailable =
    activeFileTab?.encoding === "utf8" &&
    (activeFileTab.kind === "markdown" || activeSourceOutlineAvailable);
  const outlineVisible = showOutline && outlineAvailable;
  useEffect(() => {
    const nextProjectId = activeProject?.id ?? null;
    if (nextProjectId === previousActiveProjectId.current) {
      return;
    }
    previousActiveProjectId.current = nextProjectId;
    setStatus(
      activeProject
        ? `Active project: ${activeProject.rootPath || "Vault root"}`
        : "No active project",
    );
  }, [activeProject]);
  const activeMarkdownSource =
    activeProject === null &&
    activeFileTab?.kind === "markdown" &&
    activeFileTab.encoding === "utf8" &&
    errors.markdownByPath[activeFileTab.path]
      ? markdownErrorSourceIdentity(
          markdownEditorSource(activeFileTab.content),
        )
      : null;
  const visibleError = visibleAppError(
    errors,
    activePath,
    activeMarkdownSource,
  );
  const visibleErrorId = visibleError?.id ?? null;
  const dismissVisibleError = useCallback(() => {
    if (visibleErrorId !== null) {
      dispatchErrors({ type: "dismiss", id: visibleErrorId });
    }
  }, [visibleErrorId]);
  const activeNode = useMemo(
    () => (workspace ? findNode(workspace.tree, activeFileTab?.path ?? null) : null),
    [activeFileTab?.path, workspace],
  );
  const selectedNode = useMemo(
    () => (workspace ? findNode(workspace.tree, selectedPath) : null),
    [selectedPath, workspace],
  );
  // A refresh can drop selected entries, so only those still listed count.
  const liveTreeSelection = useMemo(
    () =>
      workspace && treeSelection.size > 0
        ? new Set([...treeSelection].filter((path) => findNode(workspace.tree, path)))
        : NO_SELECTION,
    [treeSelection, workspace],
  );
  const selectedNodes = useMemo(
    () => selectedEntries(workspace?.tree ?? [], liveTreeSelection),
    [liveTreeSelection, workspace],
  );
  // Runs before paint, so it cannot clear a selection made in the vault it opens.
  useLayoutEffect(() => setTreeSelection(NO_SELECTION), [workspace?.vaultPath]);
  const allFiles = useMemo(
    () => (workspace ? flattenNodes(workspace.tree) : []),
    [workspace],
  );
  const vaultShowDotfiles = workspace ? vaultDotfileSettings[workspace.vaultPath] : undefined;
  const showDotfiles = vaultShowDotfiles ?? globalShowDotfiles;
  const projectPaths = useMemo(
    () => (workspace ? codeProjectPaths(workspace) : []),
    [workspace?.projectRoots, workspace?.projectWorkspaces],
  );
  const folderExpansion = useMemo(
    () =>
      workspace
        ? workspaceBulkExpansion(workspace.tree, showDotfiles, projectPaths)
        : { folderPaths: [], excludedRootPaths: [], hiddenRootPaths: [] },
    [projectPaths, showDotfiles, workspace],
  );
  const folderBulkAction = useMemo(
    () => workspaceBulkActionState(folderExpansion, expandedPaths),
    [expandedPaths, folderExpansion],
  );
  const ignoredPaths = useMemo(
    () => new Set(workspace?.ignoredPaths ?? []),
    [workspace?.ignoredPaths],
  );
  const selectedMoveAvailability = useMemo(() => {
    if (!workspace || !selectedNode) {
      return { up: false, down: false };
    }
    const siblings = findSiblings(workspace.tree, selectedNode.path);
    const index = siblings.findIndex((node) => node.path === selectedNode.path);
    return {
      up: index > 0 && siblings[index - 1].pinned === selectedNode.pinned,
      down:
        index >= 0 &&
        index < siblings.length - 1 &&
        siblings[index + 1].pinned === selectedNode.pinned,
    };
  }, [selectedNode, workspace]);
  const tags = useMemo(
    () =>
      activeFileTab &&
      activeFileTab.encoding === "utf8" &&
      (activeFileTab.kind !== "image" || activeFileTab.rawEditing)
        ? extractTags(activeFileTab.content)
        : [],
    [activeFileTab],
  );
  const activeOutlineKey =
    workspace && activeFileTab
      ? outlineCacheKey(
          workspace.vaultPath,
          activeFileTab.path,
          activeFileTab.kind === "markdown" ? null : activeSourceLanguageId,
        )
      : null;
  const activeOutlineEntry = activeOutlineKey
    ? outlineCache.current.get(activeOutlineKey)
    : undefined;
  const stableOutline = activeOutlineEntry?.snapshot ?? null;
  const outlineLoading = activeOutlineEntry?.ready !== true;
  const analysisMatchesActiveFile =
    activeFileTab &&
    activeDocumentAnalysis?.vaultPath === workspace?.vaultPath &&
    activeDocumentAnalysis?.path === activeFileTab.path &&
    activeDocumentAnalysis.content === activeFileTab.content;
  const activeWordCount =
    (activeFileTab?.content.length ?? 0) > MAX_WORD_COUNT_CHARACTERS
      ? "word count paused"
      : activeDocumentAnalysis?.vaultPath === workspace?.vaultPath &&
          activeDocumentAnalysis?.path === activeFileTab?.path
        ? activeDocumentAnalysis?.wordCount ?? "counting words"
        : "counting words";
  const headings =
    activeFileTab?.kind === "markdown"
      ? (stableOutline?.headings ?? [])
      : [];
  const sourceSymbols =
    activeSourceOutlineAvailable
      ? (stableOutline?.symbols ?? [])
      : [];
  const sourceMinimap =
    activeSourceOutlineAvailable
      ? (stableOutline?.minimap ?? [])
      : [];
  const activeWebLinks = analysisMatchesActiveFile
    ? activeDocumentAnalysis.links
    : [];
  useEffect(() => {
    if (
      !activeFileTab ||
      activeFileTab.encoding !== "utf8" ||
      !workspace ||
      !activeOutlineKey
    ) {
      return;
    }
    const generation = (outlineGeneration.current.get(activeOutlineKey) ?? 0) + 1;
    outlineGeneration.current.set(activeOutlineKey, generation);
    const currentEntry = outlineCache.current.get(activeOutlineKey);
    if (!currentEntry) {
      outlineCache.current.set(activeOutlineKey, { ready: false, snapshot: null });
    }

    let worker: Worker | null = null;
    let settleTimer: number | null = null;
    const failAnalysis = (error: unknown) => {
      worker?.terminate();
      worker = null;
      if (outlineGeneration.current.get(activeOutlineKey) !== generation) {
        return;
      }
      console.error(`Unable to analyze ${activeFileTab.path}:`, error);
      setActiveDocumentAnalysis({
        vaultPath: workspace.vaultPath,
        path: activeFileTab.path,
        content: activeFileTab.content,
        links: [],
        wordCount: "word count unavailable",
      });
      const failedEntry = outlineCache.current.get(activeOutlineKey);
      outlineCache.current.set(activeOutlineKey, {
        ready: failedEntry?.ready ?? false,
        snapshot: failedEntry?.snapshot ?? null,
      });
      setOutlineRevision((current) => current + 1);
    };
    const timer = window.setTimeout(() => {
      try {
        worker = new Worker(
          new URL("./workers/linkExtraction.worker.ts", import.meta.url),
          { type: "module" },
        );
        worker.onmessage = (
          event: MessageEvent<LinkExtractionResponse>,
        ) => {
          worker?.terminate();
          worker = null;
          if (outlineGeneration.current.get(activeOutlineKey) !== generation) {
            return;
          }
          if ("error" in event.data) {
            failAnalysis(event.data.error);
            return;
          }
          setActiveDocumentAnalysis({
            vaultPath: workspace.vaultPath,
            path: activeFileTab.path,
            content: activeFileTab.content,
            links: event.data.links,
            wordCount: event.data.wordCount,
          });
          const candidate: StableOutlineSnapshot = {
            headings: event.data.headings,
            symbols: event.data.symbols,
            minimap: event.data.minimap,
          };
          const publish = () => {
            if (outlineGeneration.current.get(activeOutlineKey) !== generation) {
              return;
            }
            outlineCache.current.set(activeOutlineKey, {
              ready: true,
              snapshot: candidate,
            });
            setOutlineRevision((current) => current + 1);
          };
          const previous =
            outlineCache.current.get(activeOutlineKey)?.snapshot ?? null;
          const incomplete = event.data.incompleteHeading === true;
          if (
            shouldPublishOutline(previous, candidate, {
              incomplete,
              settled: false,
            })
          ) {
            publish();
          } else if (!incomplete || previous === null) {
            settleTimer = window.setTimeout(publish, 400);
          } else {
            const pendingEntry = outlineCache.current.get(activeOutlineKey);
            outlineCache.current.set(activeOutlineKey, {
              ready: pendingEntry?.ready ?? false,
              snapshot: pendingEntry?.snapshot ?? null,
            });
            setOutlineRevision((current) => current + 1);
          }
        };
        worker.onerror = (event) => {
          failAnalysis(event.message);
        };
        worker.postMessage({
          markdown: activeFileTab.content,
          languageId: activeSourceLanguageId,
          includeSourceOutline: activeSourceOutlineAvailable,
        });
      } catch (caught) {
        failAnalysis(caught);
      }
    }, 200);

    return () => {
      if (outlineGeneration.current.get(activeOutlineKey) === generation) {
        outlineGeneration.current.set(activeOutlineKey, generation + 1);
      }
      window.clearTimeout(timer);
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
      }
      worker?.terminate();
    };
  }, [
    activeFileTab?.content,
    activeFileTab?.encoding,
    activeFileTab?.path,
    activeOutlineKey,
    activeSourceOutlineAvailable,
    activeSourceLanguageId,
    workspace?.vaultPath,
  ]);
  const tagColorMap = useMemo<TagColorMap>(
    () =>
      Object.fromEntries(
        (workspace?.tagColors ?? []).map(({ tag, color }) => [tag, color]),
      ),
    [workspace?.tagColors],
  );
  const editorDisplayKey = editorDisplaySettingsKey(editorDisplaySettings);
  const projectDisplaySettings = useMemo(
    () => ({ ...editorDisplaySettings, showLineNumbers: true }),
    [editorDisplaySettings],
  );

  const recordDiagnostic = useCallback((event: DiagnosticEvent) => {
    recentDiagnostics.current = appendDiagnostic(
      recentDiagnostics.current,
      event,
      privateWorkspaceNames(workspaceRef.current),
    );
  }, []);
  const showError = useCallback((value: unknown) => {
    const message = errorMessage(value);
    recordDiagnostic({
      code: "APPLICATION_ERROR",
      summary: message,
    });
    dispatchErrors({
      type: "show-global",
      error: {
        id: ++errorSequence.current,
        message,
        kind: "generic",
      },
    });
    setStatus("Action failed");
  }, []);
  const drafts = useNoteDrafts(showError);
  const updateThemePreference = useCallback(
    (preference: ThemePreference) => {
      try {
        saveThemePreference(preference);
        setThemePreference(preference);
      } catch (caught) {
        showError(caught);
      }
    },
    [showError],
  );
  const remoteImages = useRemoteImagePreference(showError);
  const updateChannel = useUpdateChannelPreference(showError);
  const updateRuntimeInfo = useMemo(
    () => withUpdateChannel(runtimeInfo, updateChannel.channel),
    [runtimeInfo, updateChannel.channel],
  );
  const toggleTheme = useCallback(() => {
    updateThemePreference(theme === "dark" ? "light" : "dark");
  }, [theme, updateThemePreference]);
  useEffect(() => {
    if (
      selectedPath &&
      isHiddenPath(selectedPath) &&
      !isDotEntryVisible(selectedPath, showDotfiles, projectPaths)
    ) {
      setSelectedPath(null);
    }
  }, [projectPaths, selectedPath, showDotfiles]);
  const updateGlobalDotfiles = useCallback((show: boolean) => {
    try {
      setGlobalShowDotfiles(saveShowDotfiles(show));
    } catch (caught) {
      showError(caught);
    }
  }, [showError]);
  const updateVaultDotfiles = useCallback((show: boolean | null) => {
    if (!workspace) return;
    try {
      setVaultDotfileSettings(saveVaultDotfileSetting(workspace.vaultPath, show));
    } catch (caught) {
      showError(caught);
    }
  }, [showError, workspace?.vaultPath]);
  const toggleDotfileVisibility = useCallback(() => {
    if (vaultShowDotfiles === undefined) updateGlobalDotfiles(!showDotfiles);
    else updateVaultDotfiles(!showDotfiles);
  }, [showDotfiles, updateGlobalDotfiles, updateVaultDotfiles, vaultShowDotfiles]);
  const updateKanbanCardLimit = useCallback((limit: number) => {
    try {
      setKanbanCardLimit(saveKanbanCardLimit(limit));
    } catch (caught) {
      showError(caught);
    }
  }, [showError]);
  const updateLinkUpdateMode = useCallback((mode: LinkUpdateMode) => {
    try {
      saveLinkUpdateMode(mode);
      setLinkUpdateMode(mode);
    } catch (caught) {
      showError(caught);
    }
  }, [showError]);
  const pluginProjectContext = useMemo(
    () =>
      activeProject
        ? {
            projectId: activeProject.id,
            rootPath: activeProject.rootPath,
          }
        : null,
    [activeProject?.id, activeProject?.rootPath],
  );
  const pluginRepositoryKey = (workspace?.projectRoots ?? [])
    .map(
      (project) =>
        `${project.id}\u0000${project.rootPath}\u0000${project.available}\u0000${project.gitRepository === true}`,
    )
    .join("\u0001");
  const pluginProjectRepositories = useMemo<PluginProjectRepositoryContext[]>(
    () => {
      if (!workspace) {
        return [];
      }
      const repositories: PluginProjectRepositoryContext[] = [];
      if (workspace.gitRepositoryRoot) {
        repositories.push({
          repositoryId: "vault",
          projectId: null,
          label: workspace.vaultName,
        });
      }
      for (const project of workspace.projectRoots) {
        if (
          project.available &&
          project.gitRepository &&
          project.rootPath.length > 0
        ) {
          repositories.push({
            repositoryId: `project:${project.id}`,
            projectId: project.id,
            label: projectRootLabel(project),
          });
        }
      }
      return repositories;
    },
    [
      pluginRepositoryKey,
      workspace?.gitRepositoryRoot,
      workspace?.vaultName,
    ],
  );
  const pluginController = usePlugins(
    showError,
    pluginProjectContext,
    workspace?.vaultPath ?? null,
    (snapshot) => clonedVaultHandler.current(snapshot),
    pluginProjectRepositories,
    workspace !== null &&
      (!workspace.encryption.enabled || workspace.encryption.unlocked),
    (names) => requestConfirmation({
      title: "Stop timers and alarms?",
      message: `Disabling ${names.join(", ")} stops note timers, the standalone timer, countdowns, and alarms, including while a vault is locked. Saved data remains unless you also chose to delete it.`,
      confirmLabel: "Stop clocks and disable",
      dangerous: false,
    }),
  );
  const [codeHost] = useState(() => new CodeIntelligenceHost(showError));
  const [toolingHost] = useState(() => new ToolingHost(showError));
  const [terminalHost] = useState(() => new TerminalHost(showError));
  const confirmTerminalShutdown = useCallback((action: string): Promise<boolean> => !terminalHost.hasRunning()
    ? Promise.resolve(true)
    : requestConfirmation({
      title: `${action} with running terminals?`,
      message: "This terminates every terminal shell and its running jobs. Save work inside terminals first.",
      confirmLabel: `Terminate terminals and ${action.toLowerCase()}`, dangerous: false,
    }), [terminalHost, requestConfirmation]);
  const [nativeFullscreenHost] = useState(() => new NativeFullscreenHost(getCurrentWindow()));
  useEffect(() => {
    nativeFullscreenHost.activate();
    return () => {
      void nativeFullscreenHost.dispose().catch((error) => console.error("Unable to restore presentation window:", error));
    };
  }, [nativeFullscreenHost]);
  const authoringProviders = useMemo(() => (pluginController.authoringProviders ?? []).filter((provider) =>
    !pluginController.busyPluginIds.has(provider.pluginId) &&
    pluginController.plugins.some((plugin) => plugin.enabled && plugin.catalog.manifest.id === provider.pluginId)),
  [pluginController.authoringProviders, pluginController.busyPluginIds, pluginController.plugins]);
  const [speechShortcutSettings, setSpeechShortcutSettings] = useState(() => {
    try { return { value: loadSpeechShortcut(navigator.platform), error: null }; }
    catch { return { value: { ...DEFAULT_SPEECH_SHORTCUT }, error: "The saved dictation shortcut could not be loaded. Ctrl+Space is active; set it again in Speech." }; }
  });
  const speechShortcut = speechShortcutSettings.value;
  const speechShortcutLabel = formatSpeechShortcut(speechShortcut);
  useEffect(() => {
    if (speechShortcutSettings.error) showError(speechShortcutSettings.error);
  }, [speechShortcutSettings.error, showError]);
  const updateSpeechShortcut = useCallback((value: string) => {
    const next = parseSpeechShortcut(value, navigator.platform);
    saveSpeechShortcut(next);
    setSpeechShortcutSettings({ value: next, error: null });
    return formatSpeechShortcut(next);
  }, []);
  const textStylingProvider = authoringProviders.find((provider) => provider.feature === "text-styling") ?? null;
  const noteCommentsProvider = authoringProviders.find((provider) => provider.feature === "note-comments") ?? null;
  const sensitiveTools = useMemo(() => (pluginController.sensitiveTools ?? []).filter((tool) =>
    !pluginController.busyPluginIds.has(tool.pluginId) &&
    pluginController.plugins.some((plugin) => plugin.enabled && plugin.catalog.manifest.id === tool.pluginId)),
  [pluginController.sensitiveTools, pluginController.busyPluginIds, pluginController.plugins]);
  const activeSensitiveTool = sensitiveTools.find((tool) => tool.id === activePluginSidebar) ?? null;
  const credentialTool = activeSensitiveTool?.feature === "credential-store" ? activeSensitiveTool :
    sensitiveTools.find((tool) => tool.feature === "credential-store") ?? null;
  const speechTool = activeSensitiveTool?.feature === "speech" ? activeSensitiveTool :
    sensitiveTools.find((tool) => tool.feature === "speech") ?? null;
  const syncTool = activeSensitiveTool?.feature === "sync" ? activeSensitiveTool :
    sensitiveTools.find((tool) => tool.feature === "sync") ?? null;
  const assistantTool = activeSensitiveTool?.feature === "assistant" ? activeSensitiveTool :
    sensitiveTools.find((tool) => tool.feature === "assistant") ?? null;
  const [syncDialogOpen, setSyncDialogOpen] = useState(false);
  const [settingsSection, setSettingsSection] = useState<"plugins" | undefined>(undefined);
  const [settingsPluginId, setSettingsPluginId] = useState<string | null>(null);
  useSyncBridge({
    pluginId: syncTool?.pluginId ?? null,
    onError: showError,
    onApplied: (event, changed) => {
      if (changed.includes(THEME_STORAGE_KEY)) setThemePreference(getThemePreference());
      if (changed.includes("denote-editor-display")) setEditorDisplaySettings(getEditorDisplaySettings());
      if (changed.includes("denote-show-dotfiles")) setGlobalShowDotfiles(getShowDotfiles());
      if (changed.includes("denote.speech-shortcut.v1")) {
        try { setSpeechShortcutSettings({ value: loadSpeechShortcut(navigator.platform), error: null }); }
        catch { showError("The synced dictation shortcut is invalid. The previous shortcut stays active."); }
      }
      // The default Markdown view mode only seeds vaults without their own
      // mode, and the activity rail observes its own key.
      const vault = workspaceVaultPathRef.current;
      if (vault && event.vaultRoots.includes(vault)) void refreshExternalWorkspaceRef.current().catch(showError);
      if (event.pluginIds.length) void pluginController.reloadSyncedPlugins(event.pluginIds);
    },
  });
  const [speechContainer, setSpeechContainer] = useState<HTMLElement | null>(null);
  const speechOpeners = useRef(new Map<string, { vault: string; path: string; open: (dictation: boolean) => void }>());
  const sensitiveSidebarScope = useRef<{ id: string; vault: string } | null>(null);
  const showPluginSidebar = useCallback((id: string) => {
    showSidebarView("files");
    setActivePluginSidebar(id);
  }, [showSidebarView]);
  const syncInSidebar = workspace !== null && (!workspace.encryption.enabled || workspace.encryption.unlocked);
  // The dialog only stands in for the sidebar on the Welcome and locked-vault screens.
  useEffect(() => { if (!syncTool || syncInSidebar) setSyncDialogOpen(false); }, [syncTool, syncInSidebar]);
  const openSync = useCallback(() => {
    if (!syncTool) return;
    if (syncInSidebar) showPluginSidebar(syncTool.id);
    else setSyncDialogOpen(true);
  }, [syncTool, syncInSidebar, showPluginSidebar]);
  const openPluginSettings = useCallback((pluginId: string) => {
    setSettingsSection("plugins");
    setSettingsPluginId(pluginId);
    setEditorSettingsOpen(true);
  }, []);
  const openSpeech = useCallback((dictation = false) => {
    if (!speechTool) return;
    const entry = speechOpeners.current.get(paneStateRef.current.focusedPaneId);
    const focused = paneStateRef.current.panes.find((pane) => pane.id === paneStateRef.current.focusedPaneId);
    if (entry && entry.vault === workspaceVaultPathRef.current && entry.path === focused?.activePath &&
        !workspaceLockedRef.current) entry.open(dictation);
    else {
      showPluginSidebar(speechTool.id);
      if (dictation) showError("Open an editable Markdown note before starting dictation.");
    }
  }, [speechTool?.id, showPluginSidebar, showError]);
  const clearCredentialLink = useCallback(() => {
    setPendingExternalLink((pending) => pending?.sensitive ? null : pending);
  }, []);
  useEffect(() => {
    const previous = sensitiveSidebarScope.current;
    const available = workspace && (!workspace.encryption.enabled || workspace.encryption.unlocked);
    // Sync is app-wide: it stays open across vault switches.
    const appWide = activeSensitiveTool?.feature === "sync";
    if (previous?.id === activePluginSidebar &&
        (!activeSensitiveTool || !available || (!appWide && previous.vault !== workspace?.vaultPath))) {
      showSidebarView("files");
      clearCredentialLink();
    }
    sensitiveSidebarScope.current = activeSensitiveTool && available ? { id: activeSensitiveTool.id, vault: workspace.vaultPath } : null;
  }, [activeSensitiveTool, activePluginSidebar, workspace?.vaultPath, workspace?.encryption.enabled, workspace?.encryption.unlocked,
    showSidebarView, clearCredentialLink]);
  const commentOpeners = useRef(new Map<string, { vault: string; path: string; open: () => void }>());
  const authoringOpeners = useRef(new Map<string, { vault: string; path: string; open: () => void }>());
  const readComments = useCallback(async (pluginId: string, vault: string) => {
    const generation = vaultGeneration.current;
    if (workspaceLockedRef.current || workspaceVaultPathRef.current !== vault) {
      throw new Error("Comments request expired after a vault switch or lock.");
    }
    const result = await api.readNoteComments(pluginId, vault);
    if (generation !== vaultGeneration.current || workspaceLockedRef.current || workspaceVaultPathRef.current !== vault) {
      throw new Error("Comments request expired after a vault switch or lock.");
    }
    return result;
  }, []);
  const highlightIndex = useHighlightIndex(
    workspace?.vaultPath ?? null, textStylingProvider, pluginController.requestAuthoring,
    searchDocumentBatch?.generation === vaultGeneration.current ? searchDocumentBatch.batch : null,
  );
  useEffect(() => {
    if (!textStylingProvider) setSearchFilters((filters) => filters.highlights ? { ...filters, highlights: false } : filters);
  }, [textStylingProvider]);
  const codeProvider = (pluginController.codeProviders ?? []).find((provider) =>
    !pluginController.busyPluginIds.has(provider.pluginId) &&
    pluginController.plugins.some((plugin) => plugin.enabled && plugin.catalog.manifest.id === provider.pluginId)) ?? null;
  useLayoutEffect(() => {
    codeHost.configure(codeProvider, pluginController.runCodeRequest, workspace?.vaultPath ?? null,
      `${pluginProjectContext?.projectId ?? ""}:${pluginProjectContext?.rootPath ?? ""}`, workspace?.encryption.enabled ?? false);
  }, [codeHost, codeProvider, pluginController.runCodeRequest, workspace?.vaultPath, workspace?.encryption.enabled,
    pluginProjectContext?.projectId, pluginProjectContext?.rootPath]);
  useEffect(() => () => codeHost.dispose(), [codeHost]);
  const showCodeTools = useCallback(() => {
    if (!codeProvider) return;
    setActiveSourceControlProvider(null); setActiveNoteGraph(null); setActiveCalendar(null);
    setActiveTaskList(null); setActiveReminder(null); setActivePluginSidebar(codeProvider.id);
    setActiveTimeTracking(null);
  }, [codeProvider]);
  const activeCodeProvider = codeProvider?.id === activePluginSidebar ? codeProvider : null;
  const toolProviders = useMemo(() => (pluginController.toolProviders ?? []).filter((provider) =>
    !pluginController.busyPluginIds.has(provider.pluginId) &&
    pluginController.plugins.some((plugin) => plugin.enabled && plugin.catalog.manifest.id === provider.pluginId)),
  [pluginController.toolProviders, pluginController.busyPluginIds, pluginController.plugins]);
  const projectToolProviders = useMemo(() => toolProviders.filter((provider) => provider.kind !== "terminal"), [toolProviders]);
  const terminalProviders = useMemo(() => toolProviders.filter((provider) => provider.kind === "terminal"), [toolProviders]);
  const activeProjectTool = projectToolProviders.find((provider) => provider.id === activePluginSidebar) ?? null;
  const activeTerminalProvider = terminalProviders.find((provider) => provider.id === activePluginSidebar) ?? null;
  useLayoutEffect(() => {
    const identity = `${pluginProjectContext?.projectId ?? ""}:${pluginProjectContext?.rootPath ?? ""}`;
    toolingHost.configure(projectToolProviders, pluginController.parseToolOutput, workspace?.vaultPath ?? null, identity, workspace?.encryption.enabled ?? false);
    terminalHost.configure(terminalProviders, workspace?.vaultPath ?? null, identity, workspace?.encryption.enabled ?? false);
  }, [toolingHost, terminalHost, projectToolProviders, terminalProviders, pluginController.parseToolOutput,
    workspace?.vaultPath, workspace?.encryption.enabled, pluginProjectContext?.projectId, pluginProjectContext?.rootPath]);
  useLayoutEffect(() => {
    if (!projectToolProviders.length || !workspace || workspace.encryption.enabled) return;
    toolingHost.setFiles(allFiles.filter((file) => file.kind !== "folder" && file.kind !== "image" && file.kind !== "pdf" &&
      file.size <= 4 * 1024 * 1024).map((file) => file.path), ignoredPaths);
  }, [toolingHost, projectToolProviders, workspace?.vaultPath, workspace?.encryption.enabled, allFiles, ignoredPaths]);
  useLayoutEffect(() => {
    if (!projectToolProviders.length || !workspace || workspace.encryption.enabled) return;
    toolingHost.syncDocuments([...new Map(panes.flatMap((pane) => pane.tabs).filter((tab) =>
      !tab.placeholder && !tab.transient && tab.kind !== "pdf" && tab.encoding === "utf8").map((tab) => [tab.path, {
        path: tab.path, content: tab.content, savedContent: tab.savedContent, savedHash: tab.savedHash, lineEnding: tab.lineEnding,
        projectId: closestAvailableProjectRoot(workspace.projectRoots, tab.path)?.id ?? null,
      }])).values()]);
  }, [toolingHost, projectToolProviders, panes, workspace]);
  useEffect(() => () => { toolingHost.dispose(); terminalHost.dispose(); }, [toolingHost, terminalHost]);
  const [noteGraphCoordinator] = useState(
    () => new NoteGraphCoordinator(),
  );
  const [taskListCoordinator] = useState(
    () => new TaskListCoordinator(),
  );
  useEffect(
    () => () => {
      noteGraphCoordinator.clear();
      taskListCoordinator.clear();
    },
    [noteGraphCoordinator, taskListCoordinator],
  );
  const [emojiHost] = useState(() => new EmojiHost());
  const emojiPickerOpen = useSyncExternalStore(emojiHost.subscribe, emojiHost.isPickerOpen);
  const contributedEmojiPickers = useMemo(() => pluginController.emojiPickers.filter((picker) =>
    !pluginController.busyPluginIds.has(picker.pluginId) &&
    pluginController.plugins.some((plugin) => plugin.catalog.manifest.id === picker.pluginId && plugin.enabled)),
  [pluginController.emojiPickers, pluginController.busyPluginIds, pluginController.plugins]);
  const structuredViewers = useMemo(
    () =>
      pluginController.structuredViewers.filter(
        (viewer) =>
          !pluginController.busyPluginIds.has(viewer.pluginId) &&
          pluginController.plugins.some(
            (plugin) =>
              plugin.catalog.manifest.id === viewer.pluginId && plugin.enabled,
          ),
      ),
    [
      pluginController.busyPluginIds,
      pluginController.plugins,
      pluginController.structuredViewers,
    ],
  );
  const kanbanBoards = useMemo(
    () =>
      pluginController.kanbanBoards.filter(
        (board) =>
          !pluginController.busyPluginIds.has(board.pluginId) &&
          pluginController.plugins.some(
            (plugin) =>
              plugin.catalog.manifest.id === board.pluginId && plugin.enabled,
          ),
      ),
    [
      pluginController.busyPluginIds,
      pluginController.kanbanBoards,
      pluginController.plugins,
    ],
  );
  const noteGraphs = useMemo(
    () =>
      pluginController.noteGraphs.filter(
        (graph) =>
          !pluginController.busyPluginIds.has(graph.pluginId) &&
          pluginController.plugins.some(
            (plugin) =>
              plugin.catalog.manifest.id === graph.pluginId && plugin.enabled,
          ),
      ),
    [
      pluginController.busyPluginIds,
      pluginController.noteGraphs,
      pluginController.plugins,
    ],
  );
  const taskLists = useMemo(
    () =>
      pluginController.taskLists.filter(
        (taskList) =>
          !pluginController.busyPluginIds.has(taskList.pluginId) &&
          pluginController.plugins.some(
            (plugin) =>
              plugin.catalog.manifest.id === taskList.pluginId &&
              plugin.enabled,
          ),
      ),
    [
      pluginController.busyPluginIds,
      pluginController.plugins,
      pluginController.taskLists,
    ],
  );
  const taskListsRef = useRef(taskLists);
  taskListsRef.current = taskLists;
  const availableTaskListKeys = useMemo(
    () =>
      new Set(
        taskLists.map(
          (taskList) => `${taskList.pluginId}\u0000${taskList.id}`,
        ),
      ),
    [taskLists],
  );
  const availableNoteGraphKeys = useMemo(
    () =>
      new Set(
        noteGraphs.map(
          (graph) => `${graph.pluginId}\u0000${graph.id}`,
        ),
      ),
    [noteGraphs],
  );
  const calendars = useMemo(
    () => pluginController.calendars.filter((calendar) =>
      !pluginController.busyPluginIds.has(calendar.pluginId) &&
      pluginController.plugins.some((plugin) =>
        plugin.enabled && plugin.catalog.manifest.id === calendar.pluginId)),
    [pluginController.calendars, pluginController.busyPluginIds, pluginController.plugins],
  );
  const calendarsRef = useRef(calendars);
  calendarsRef.current = calendars;
  const reminders = useMemo(
    () =>
      pluginController.reminders.filter(
        (reminder) =>
          !pluginController.busyPluginIds.has(reminder.pluginId) &&
          pluginController.plugins.some(
            (plugin) =>
              plugin.enabled &&
              plugin.catalog.manifest.id === reminder.pluginId,
          ),
      ),
    [
      pluginController.busyPluginIds,
      pluginController.plugins,
      pluginController.reminders,
    ],
  );
  const remindersRef = useRef(reminders);
  remindersRef.current = reminders;
  const timeTrackers = useMemo(
    () => pluginController.timeTrackers.filter((provider) =>
      !pluginController.busyPluginIds.has(provider.pluginId) &&
      pluginController.plugins.some((plugin) => plugin.enabled && plugin.catalog.manifest.id === provider.pluginId)),
    [pluginController.timeTrackers, pluginController.busyPluginIds, pluginController.plugins],
  );
  const timeTrackersRef = useRef(timeTrackers);
  timeTrackersRef.current = timeTrackers;
  const clocks = useMemo(
    () => pluginController.clocks.filter((provider) =>
      pluginController.plugins.some((plugin) => plugin.enabled && plugin.catalog.manifest.id === provider.pluginId)),
    [pluginController.clocks, pluginController.plugins],
  );
  const timeViews = useMemo(() => [
    ...timeTrackers,
    ...clocks.filter((provider) => !timeTrackers.some((notes) => notes.pluginId === provider.pluginId)),
  ], [clocks, timeTrackers]);
  const clockController = useClocks({
    providers: clocks, request: pluginController.requestClocks, reportError: showError,
  });
  const clockAlertCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const alert of clockController.alerts) counts[alert.provider.pluginId] = (counts[alert.provider.pluginId] ?? 0) + 1;
    return counts;
  }, [clockController.alerts]);
  const timeTracking = useTimeTracking({
    providers: timeTrackers,
    workspaceId: workspace?.pluginScopeId ?? null,
    request: pluginController.requestTimeTracking,
    reportError: showError,
  });
  const timeTrackingTarget = useMemo<PluginTimeTrackingTarget | null>(
    () => activeFileTab?.kind === "markdown" && activeFileTab.encoding === "utf8"
      ? { path: activeFileTab.path, tags, project: pluginProjectContext } : null,
    [activeFileTab?.kind, activeFileTab?.encoding, activeFileTab?.path, tags, pluginProjectContext],
  );
  const reminderScheduler = useReminderScheduler({
    providers: reminders,
    workspaceId: workspace?.pluginScopeId ?? null,
    queryReminders: pluginController.queryReminders,
    mutateReminders: pluginController.mutateReminders,
    reportError: showError,
  });
  const reminderDueCounts = useMemo(
    () =>
      Object.fromEntries(
        reminders.map((reminder) => [
          reminderProviderKey(reminder),
          reminderScheduler.dueCountFor(reminder),
        ]),
      ),
    [reminderScheduler, reminders],
  );
  const noteBatch = useMemo(
    () => searchDocumentBatch?.generation === vaultGeneration.current
      ? visibleNoteBatch(searchDocumentBatch.batch) : null,
    [searchDocumentBatch],
  );
  const buildCalendarSnapshot = useCallback(
    () => {
      const key = `${workspace?.vaultPath}\u0000${vaultGeneration.current}`;
      const value = createCalendarSnapshot(
        allFiles.filter((file) => file.kind === "markdown" && !isHiddenPath(file.path)),
        noteBatch,
        previousCalendarSnapshot.current?.key === key ? previousCalendarSnapshot.current.value : null,
      );
      previousCalendarSnapshot.current = { key, value };
      return value;
    },
    [allFiles, noteBatch, workspace?.vaultPath],
  );
  const calendarSnapshot = useMemo(
    () => workspace && activeCalendar ? buildCalendarSnapshot() : null,
    [activeCalendar, buildCalendarSnapshot, workspace?.vaultPath],
  );
  useEffect(() => {
    noteGraphCoordinator.retainProviders(availableNoteGraphKeys);
  }, [availableNoteGraphKeys, noteGraphCoordinator]);
  useEffect(() => {
    taskListCoordinator.retainProviders(availableTaskListKeys);
  }, [availableTaskListKeys, taskListCoordinator]);
  const noteGraphSurfaceState = useMemo(() => {
    const graphTabs = panes
      .flatMap((pane) => pane.tabs)
      .filter(
        (tab) =>
          tab.transient === "note-graph" &&
          tab.noteGraph &&
          availableNoteGraphKeys.has(
            `${tab.noteGraph.pluginId}\u0000${tab.noteGraph.providerId}`,
          ),
      );
    const priorityPaths = [
      ...new Set(
        [
          activeNoteGraph
            ? (activeFileTab?.path ??
              activeTab?.noteGraph?.notePath ??
              null)
            : activeTab?.noteGraph?.notePath,
          ...graphTabs.map((tab) => tab.noteGraph?.notePath ?? null),
        ].filter((path): path is string => path !== null && path !== undefined),
      ),
    ];
    return {
      openTabCount: graphTabs.length,
      prioritySignature: priorityPaths.join("\u0000"),
    };
  }, [
    activeFileTab?.path,
    activeNoteGraph,
    activeTab?.noteGraph?.notePath,
    availableNoteGraphKeys,
    panes,
  ]);
  const noteGraphPriorityPaths = useMemo(
    () =>
      noteGraphSurfaceState.prioritySignature
        ? noteGraphSurfaceState.prioritySignature.split("\u0000")
        : [],
    [noteGraphSurfaceState.prioritySignature],
  );
  const noteGraphSnapshot = useMemo(
    () =>
      workspace &&
      noteGraphs.length > 0 &&
      (activeNoteGraph || noteGraphSurfaceState.openTabCount > 0)
        ? createNoteGraphSnapshot(
            `${workspace.vaultPath}\u0000${searchDocumentBatch?.generation ?? -1}`,
            noteBatch,
            noteGraphPriorityPaths,
          )
        : null,
    [
      activeNoteGraph,
      noteBatch,
      noteGraphPriorityPaths,
      noteGraphs.length,
      noteGraphSurfaceState.openTabCount,
      searchDocumentBatch?.generation,
      workspace?.vaultPath,
    ],
  );
  const textSorters = useMemo(
    () => (pluginController.textSorters ?? []).filter((sorter) =>
      !pluginController.busyPluginIds.has(sorter.pluginId) &&
      pluginController.plugins.some((plugin) =>
        plugin.enabled && plugin.catalog.manifest.id === sorter.pluginId)),
    [pluginController.textSorters, pluginController.busyPluginIds, pluginController.plugins],
  );
  const textSortersRef = useRef(textSorters);
  textSortersRef.current = textSorters;
  const activeTextSorter = textSorters.find((sorter) => sorter.id === activePluginSidebar) ?? null;
  const textSorterDraft = useRef("");
  const noteBatchRef = useRef(noteBatch);
  noteBatchRef.current = noteBatch;
  const textSorterTabContent = activeTextSorter
    ? tabs.find((tab) => tab.path === activeTextSorter.notePath)?.content : undefined;
  const textSorterRevision = useMemo(
    () => ({}),
    [noteBatch, textSorterTabContent, workspace?.tree],
  );
  const taskListSnapshot = useMemo(
    () =>
      workspace && taskLists.length > 0 && activeTaskList
        ? createTaskListSnapshot(
            `${workspace.vaultPath}\u0000${searchDocumentBatch?.generation ?? -1}`,
            noteBatch,
            activeFileTab?.kind === "markdown" ? activeFileTab.path : null,
          )
        : null,
    [
      activeFileTab?.kind,
      activeFileTab?.path,
      activeTaskList,
      noteBatch,
      searchDocumentBatch?.generation,
      taskLists.length,
      workspace?.vaultPath,
    ],
  );
  const reminderDocument = useMemo(
    () =>
      activeFileTab?.kind === "markdown" &&
      activeFileTab.encoding === "utf8"
        ? {
            path: activeFileTab.path,
            title: activeFileTab.title,
            source: activeFileTab.content,
          }
        : null,
    [
      activeFileTab?.content,
      activeFileTab?.encoding,
      activeFileTab?.kind,
      activeFileTab?.path,
      activeFileTab?.title,
    ],
  );
  const diagramRenderers = useMemo(
    () =>
      pluginController.diagramRenderers.filter(
        (renderer) =>
          !pluginController.busyPluginIds.has(renderer.pluginId) &&
          pluginController.plugins.some(
            (plugin) =>
              plugin.catalog.manifest.id === renderer.pluginId &&
              plugin.enabled,
          ),
      ),
    [
      pluginController.busyPluginIds,
      pluginController.diagramRenderers,
      pluginController.plugins,
    ],
  );
  const editorPlugins = useEditorPlugins({
    authoring: authoringProviders,
    tools: sensitiveTools,
    diagrams: diagramRenderers,
    decorations: pluginController.decorations,
  });
  const editorSpeechTool = editorPlugins.tools.find((tool) => tool.feature === "speech") ?? null;
  const diagramRendererKey = editorPlugins.diagrams
    .map((renderer) => `${renderer.pluginId}\u0000${renderer.id}`)
    .join("\u0001");
  const activeStructuredViewer =
    activeFileTab?.encoding === "utf8"
      ? structuredViewerForPath(structuredViewers, activeFileTab.path)
      : null;
  const activeKanbanBoard =
    activeFileTab?.encoding === "utf8" && !activeFileTab.transient
      ? kanbanBoardForPath(kanbanBoards, activeFileTab.path, activeFileTab.content)
      : null;
  const commentsPath = activeFileTab?.encoding === "utf8" &&
    /\.(md|markdown)$/i.test(activeFileTab.path) && !activeKanbanBoard && !activeStructuredViewer
    ? activeFileTab.path : null;
  const commentCount = useNoteCommentCount(
    workspace && (!workspace.encryption.enabled || workspace.encryption.unlocked) && !workspaceLocked
      ? workspace.vaultPath : null,
    noteCommentsProvider, commentsPath, readComments,
  );
  useEffect(() => { if (commentCount.error) showError(commentCount.error); }, [commentCount.error, showError]);
  const openNoteComments = useCallback(() => {
    const opener = commentOpeners.current.get(paneStateRef.current.focusedPaneId);
    if (!opener || opener.path !== commentsPath || opener.vault !== workspaceVaultPathRef.current || workspaceLockedRef.current) {
      showError("Return to an available Markdown note before opening comments.");
      return;
    }
    opener.open();
  }, [commentsPath, showError]);
  const effectiveOutlineAvailable =
    outlineAvailable &&
    (!activeStructuredViewer || (activeFileTab?.rawEditing ?? false)) &&
    (!activeKanbanBoard || (activeFileTab?.rawEditing ?? false));
  const effectiveOutlineVisible = outlineVisible && effectiveOutlineAvailable;
  const structuredViewerKey = structuredViewers
    .map((viewer) => `${viewer.pluginId}\u0000${viewer.id}`)
    .join("\u0001");
  useEffect(() => {
    const available = new Set(
      structuredViewers.map(
        (viewer) => `${viewer.pluginId}\u0000${viewer.id}`,
      ),
    );
    commitTabs((current) =>
      current.map((tab) => {
        const state = tab.structuredViewState;
        return state &&
          !available.has(`${state.pluginId}\u0000${state.viewerId}`)
          ? { ...tab, structuredViewState: undefined }
          : tab;
      }),
    );
  }, [commitTabs, structuredViewerKey]);
  const pluginNoteEventsEnabled = useMemo(
    () =>
      pluginController.plugins.some(
        (plugin) =>
          plugin.enabled &&
          plugin.approvedPermissions.some(
            (permission) => permission.capability === "note-events",
          ),
      ),
    [pluginController.plugins],
  );
  const vaultOpen = workspace !== null;
  useEffect(() => vaultOpen ? whenIdle(() => void MarkdownEditor.preload()) : undefined, [vaultOpen]);
  const [emojiPreferences, setEmojiPreferences] = useState(new Map<EmojiContribution, PluginEmojiPreferences>());
  const emojiPickers = useMemo(() => contributedEmojiPickers.filter((picker) => emojiPreferences.has(picker)),
    [contributedEmojiPickers, emojiPreferences]);
  useEffect(() => {
    if (!workspace) return;
    const preferences = new Map<EmojiContribution, PluginEmojiPreferences>();
    const validPickers: EmojiContribution[] = [];
    for (const picker of contributedEmojiPickers) {
      try {
        preferences.set(picker, readEmojiPreferences(picker,
          pluginController.plugins.find((plugin) => plugin.catalog.manifest.id === picker.pluginId)?.settings ?? {}));
        validPickers.push(picker);
      } catch (error) {
        showError(error);
      }
    }
    setEmojiPreferences(preferences);
    if (validPickers.length === 0) return;
    const warmIndexes = () => {
      for (const picker of validPickers) {
        emojiIndex(picker);
      }
    };
    return whenIdle(warmIndexes);
  }, [contributedEmojiPickers, pluginController.plugins, showError, workspace?.vaultPath]);
  const emojiScope = (paneId: string, path: string) =>
    `${workspace?.vaultPath ?? ""}\u0000${vaultGeneration.current}\u0000${paneId}\u0000${path}`;
  emojiHost.configure({
    pickers: emojiPickers,
    allowed: (scope) => {
      const currentPane = focusedPaneOf(paneStateRef.current);
      const tab = currentPane.tabs.find((item) => item.path === currentPane.activePath);
      return !!workspace && (!workspace.encryption.enabled || workspace.encryption.unlocked) &&
        !workspaceLockedRef.current && !closingWindow.current && !!tab &&
        !tab.readOnly && !tab.placeholder && !tab.transient && tab.encoding === "utf8" &&
        /\.(md|markdown)$/i.test(tab.path) && scope === emojiScope(currentPane.id, tab.path);
    },
    preferences: (picker) => emojiPreferences.get(picker) ?? { recents: [], favorites: [], tone: 0 },
    save: (picker, preferences) =>
      pluginController.saveEmojiPreferences(picker.pluginId, picker.id, preferences),
    error: showError,
  });
  useLayoutEffect(() => {
    const state = emojiHost.getSnapshot();
    if (state.picker || state.suggestion) emojiHost.reconcile();
  });
  const pluginDecorationKey = editorPlugins.decorations
    .map(
      (decoration) =>
        `${decoration.id}:${decoration.pattern}:${decoration.style}:${decoration.caseSensitive}`,
    )
    .join("\u0000");
  const shutdownPlugins = pluginController.shutdown;
  const emitPluginNoteEvent = pluginController.emitNoteEvent;
  const invalidatePluginActions = pluginController.invalidateActionLeases;
  const runPluginSourceControlAction =
    pluginController.runSourceControlAction;
  useEffect(() => {
    invalidatePluginActions();
  }, [invalidatePluginActions, workspace?.vaultPath]);
  const previousPluginNotes = useRef(
    new Map<
      string,
      {
        content: string;
        saveState: EditorTab["saveState"];
      }
    >(),
  );
  useEffect(() => {
    if (!pluginNoteEventsEnabled) {
      previousPluginNotes.current.clear();
      return;
    }
    const previous = previousPluginNotes.current;
    const current = new Map<
      string,
      {
        content: string;
        saveState: EditorTab["saveState"];
      }
    >();
    for (const pane of panes) {
      for (const tab of pane.tabs) {
        if (tab.placeholder || tab.transient) {
          continue;
        }
        current.set(tab.path, {
          content: tab.content,
          saveState: tab.saveState,
        });
      }
    }
    for (const path of previous.keys()) {
      if (!current.has(path)) {
        emitPluginNoteEvent({ path, kind: "closed" });
      }
    }
    for (const [path, note] of current) {
      const prior = previous.get(path);
      if (!prior) {
        emitPluginNoteEvent({ path, kind: "opened" });
      } else {
        if (prior.content !== note.content) {
          emitPluginNoteEvent({ path, kind: "changed" });
        }
        if (prior.saveState === "saving" && note.saveState === "saved") {
          emitPluginNoteEvent({ path, kind: "saved" });
        }
      }
    }
    previousPluginNotes.current = current;
  }, [emitPluginNoteEvent, panes, pluginNoteEventsEnabled]);

  const showLinkError = useCallback((value: unknown) => {
    const message = errorMessage(value);
    recordDiagnostic({
      code: "EXTERNAL_LINK_ERROR",
      summary: message,
    });
    dispatchErrors({
      type: "show-link",
      error: {
        id: ++errorSequence.current,
        message,
        kind: "link",
      },
    });
    setStatus("Link failed");
  }, []);

  const showMarkdownError = useCallback(
    (path: string, diagnostic: MarkdownEditorDiagnostic) => {
      if (!tabsReferencePath(tabsRef.current, path)) {
        return;
      }
      const location = diagnostic.location ?? undefined;
      recordDiagnostic({
        code: "MARKDOWN_PARSE_ERROR",
        summary: location
          ? `Line ${location.line}, column ${location.column}: ${diagnostic.message}`
          : diagnostic.message,
      });
      dispatchErrors({
        type: "show-markdown",
        error: {
          id: ++errorSequence.current,
          message: location
            ? `Line ${location.line}, column ${location.column}: ${diagnostic.message}`
            : diagnostic.message,
          kind: "markdown",
          path,
          source: markdownErrorSourceIdentity(diagnostic.source),
          location,
          navigationRequest: 0,
        },
      });
      setStatus("Markdown error");
    },
    [],
  );

  const clearMarkdownError = useCallback((path: string) => {
    dispatchErrors({ type: "clear-markdown", path });
  }, []);

  const updateEditorDisplaySettings = useCallback(
    (settings: EditorDisplaySettings) => {
      try {
        const normalized = {
          ...settings,
          fontSize: normalizeEditorFontSize(settings.fontSize),
        };
        saveEditorDisplaySettings(normalized);
        setEditorDisplaySettings(normalized);
        setStatus("Editor settings updated");
      } catch (caught) {
        showError(caught);
      }
    },
    [showError],
  );
  const updateEditorFontSize = useCallback(
    (fontSize: number) => {
      const normalized = normalizeEditorFontSize(fontSize);
      updateEditorDisplaySettings({
        ...editorDisplaySettings,
        fontSize: normalized,
      });
      setStatus(`Editor font size ${normalized}px`);
    },
    [editorDisplaySettings, updateEditorDisplaySettings],
  );
  const persistExternalDomainPolicy = useCallback(
    (policy: ExternalDomainPolicy) => {
      try {
        const saved = saveExternalDomainPolicy(policy);
        setExternalDomainPolicy(saved);
        return saved;
      } catch (caught) {
        showError(caught);
        return null;
      }
    },
    [showError],
  );
  const removeExternalDomain = useCallback(
    (domain: string) => {
      const next =
        domain === "*"
          ? { ...externalDomainPolicy, allowAll: false }
          : {
              ...externalDomainPolicy,
              domains: externalDomainPolicy.domains.filter(
                (candidate) => candidate !== domain,
              ),
            };
      if (persistExternalDomainPolicy(next)) {
        setStatus("External domain permissions updated");
      }
    },
    [externalDomainPolicy, persistExternalDomainPolicy],
  );
  const clearExternalDomains = useCallback(() => {
    if (persistExternalDomainPolicy(DEFAULT_EXTERNAL_DOMAIN_POLICY)) {
      setStatus("External domain permissions cleared");
    }
  }, [persistExternalDomainPolicy]);

  const updateRestoreTabs = useCallback(
    (enabled: boolean) => {
      const vaultPath = workspace?.vaultPath;
      if (!vaultPath || workspaceLockedRef.current) {
        return;
      }
      setWorkspace((current) =>
        current ? { ...current, restoreTabs: enabled } : current,
      );
      const generation = vaultGeneration.current;
      const queueKey = `${vaultPath}:restore-tabs`;
      const previous =
        viewModeQueues.current.get(queueKey) ?? Promise.resolve(true);
      const write = previous
        .then(() => api.setRestoreTabs(enabled))
        .then(() => true)
        .catch((caught) => {
          if (generation === vaultGeneration.current) {
            showError(caught);
          } else {
            console.error(
              `Unable to save tab restore settings for ${vaultPath}:`,
              caught,
            );
          }
          return false;
        });
      viewModeQueues.current.set(queueKey, write);
      const tracked = write.then(() => undefined);
      preferenceWrites.current.add(tracked);
      void write.finally(() => {
        preferenceWrites.current.delete(tracked);
        if (viewModeQueues.current.get(queueKey) === write) {
          viewModeQueues.current.delete(queueKey);
        }
      });
    },
    [showError, workspace?.vaultPath],
  );

  const queueVaultViewModeWrite = useCallback(
    (vaultPath: string, mode: MarkdownViewMode, generation: number) => {
      const previous =
        viewModeQueues.current.get(vaultPath) ?? Promise.resolve(true);
      const write = previous
        .then(() => api.setVaultMarkdownViewMode(mode))
        .then(() => true)
        .catch((caught) => {
          if (generation === vaultGeneration.current) {
            showError(caught);
          } else {
            console.error(
              `Unable to save the view mode for ${vaultPath}:`,
              caught,
            );
          }
          return false;
        });
      viewModeQueues.current.set(vaultPath, write);
      viewModeWrites.current.add(write);
      void write.finally(() => {
        viewModeWrites.current.delete(write);
        if (viewModeQueues.current.get(vaultPath) === write) {
          viewModeQueues.current.delete(vaultPath);
        }
      });
    },
    [showError],
  );

  const updateMarkdownViewMode = useCallback(
    (mode: MarkdownViewMode) => {
      const vaultPath = workspace?.vaultPath;
      if (!vaultPath) {
        return;
      }
      try {
        saveMarkdownViewMode(mode);
        setMarkdownViewMode(mode);
        setWorkspace((current) =>
          current ? { ...current, markdownViewMode: mode } : current,
        );
        queueVaultViewModeWrite(
          vaultPath,
          mode,
          vaultGeneration.current,
        );
      } catch (caught) {
        showError(caught);
      }
    },
    [queueVaultViewModeWrite, showError, workspace?.vaultPath],
  );

  const updateTagColor = useCallback(
    async (tag: string, color: string) => {
      const generation = vaultGeneration.current;
      try {
        const saved = await api.setTagColor(tag, color);
        if (generation !== vaultGeneration.current) {
          return;
        }
        setWorkspace((current) =>
          current
            ? {
                ...current,
                tagColors: upsertTagColor(current.tagColors, saved),
              }
            : current,
        );
        setStatus(`Updated #${saved.tag} color`);
      } catch (caught) {
        if (generation === vaultGeneration.current) {
          showError(caught);
        }
      }
    },
    [showError],
  );

  const rebuildSearchIndex = useCallback(
    async (generation = vaultGeneration.current, paths?: string[], tree?: FileNode[]) => {
      if (!appMounted.current || generation !== vaultGeneration.current) return;
      const index = searchIndex.current;
      const documents = searchDocuments.current;
      const operation = indexWork.current.catch(() => undefined).then(async () => {
        if (!appMounted.current || generation !== vaultGeneration.current || index !== searchIndex.current) return;
        if (tree) indexTree.current = tree;
        const request = ++rebuildRequest.current;
        setIndexing(true);
        try {
          if (paths && searchIndexReady.current) {
            for (let start = 0; start < paths.length; start += 256) {
              const roots = paths.slice(start, start + 256);
              const startedAt = documents.revision;
              const batch = await api.listSearchDocuments(
                roots, documents.availableBytes(roots), includeHiddenSearch.current,
              );
              if (generation !== vaultGeneration.current || index !== searchIndex.current) return;
              documents.update(roots, batch, startedAt);
            }
          } else {
            const startedAt = documents.revision;
            const inventory = tree ?? indexTree.current;
            if (!inventory) throw new Error("The vault file listing is unavailable for indexing.");
            const includeHidden = includeHiddenSearch.current;
            const batch = await readSearchSnapshot(
              inventory,
              (batchPaths, maxBytes) => api.listSearchDocuments(batchPaths, maxBytes, includeHidden),
              () => appMounted.current && generation === vaultGeneration.current && index === searchIndex.current,
              includeHidden,
            );
            if (generation !== vaultGeneration.current || index !== searchIndex.current) return;
            documents.replace(batch, startedAt);
          }
          let batch = documents.snapshot;
          while (true) {
            await index.rebuild(batch.documents);
            if (generation !== vaultGeneration.current || index !== searchIndex.current) return;
            if (batch === documents.snapshot) break;
            batch = documents.snapshot;
          }
          if (generation !== vaultGeneration.current || request !== rebuildRequest.current) return;
          searchIndexReady.current = true;
          setSearchDocumentBatch((current) => current?.generation === generation && current.batch === batch
            ? current : { generation, batch });
          const searchRequest = searchRequestRef.current;
          const results = await index.query(searchRequest);
          if (generation === vaultGeneration.current && request === rebuildRequest.current &&
            searchRequest === searchRequestRef.current) {
            setSearchResults(results);
            if (batch.skippedCount > 0 || batch.truncated) {
              setStatus(`Search skipped ${batch.skippedCount} file${batch.skippedCount === 1 ? "" : "s"}${
                batch.truncated ? " and stopped at the 64 MB index limit" : ""}`);
            }
          }
        } catch (caught) {
          if (generation === vaultGeneration.current && !(caught instanceof Error && caught.name === "AbortError")) showError(caught);
        } finally {
          if (generation === vaultGeneration.current && request === rebuildRequest.current) setIndexing(false);
        }
      });
      indexWork.current = operation;
      await operation;
    },
    [showError],
  );

  useEffect(() => {
    const includeHidden = searchFilters.hidden ?? false;
    if (includeHiddenSearch.current === includeHidden) return;
    includeHiddenSearch.current = includeHidden;
    if (indexTree.current) void rebuildSearchIndex();
  }, [rebuildSearchIndex, searchFilters.hidden]);

  const refreshCachedWorkspace = useCallback(
    async (generation: number) => {
      const request = ++workspaceRefreshRequest.current;
      const ignoredUpdates: GitignoreStatusUpdate[] = [];
      gitignoreSnapshotUpdates.current.set(request, ignoredUpdates);
      const configurationRevision = projectConfigurationRevision.current;
      try {
        const snapshot = await api.refreshVault();
        if (
          generation !== vaultGeneration.current ||
          request !== workspaceRefreshRequest.current
        ) {
          return;
        }
        setWorkspace((current) => {
          const next =
            configurationRevision === projectConfigurationRevision.current
              ? snapshot
              : withProjectConfiguration(snapshot, current ?? snapshot);
          return {
            ...next,
            ignoredPaths: ignoredPathsAfterWorkspaceSnapshot(
              next.ignoredPaths,
              ignoredUpdates,
            ),
          };
        });
        await rebuildSearchIndex(generation, undefined, snapshot.tree);
      } catch (caught) {
        if (
          generation === vaultGeneration.current &&
          request === workspaceRefreshRequest.current
        ) {
          setIndexing(false);
          showError(caught);
        }
      } finally {
        gitignoreSnapshotUpdates.current.delete(request);
      }
    },
    [rebuildSearchIndex, showError],
  );

  const loadWorkspace = useCallback(
    async (snapshot: WorkspaceSnapshot, resetTabs: boolean) => {
      if (resetTabs) {
        finishActionDialog(null);
      }
      invalidateOpenRequests();
      const vaultLocked =
        snapshot.encryption.enabled && !snapshot.encryption.unlocked;
      if (indexTimer.current) {
        window.clearTimeout(indexTimer.current);
        indexTimer.current = null;
      }
      rebuildRequest.current += 1;
      workspaceRefreshRequest.current += 1;
      gitignoreSnapshotUpdates.current.clear();
      queryRequest.current += 1;
      searchIndex.current.dispose();
      searchIndex.current = new VaultSearchWorker((error) => showError(error));
      searchDocuments.current = new VaultSearchDocuments();
      previousCalendarSnapshot.current = null;
      indexTree.current = snapshot.tree;
      indexWork.current = Promise.resolve();
      pendingIndexPaths.current.clear();
      searchIndexReady.current = false;
      setSearchDocumentBatch(null);
      setSearchResults([]);
      setSearchNavigation(null);
      if (resetTabs || vaultLocked) {
        dispatchErrors({ type: "clear-all" });
        setSearchQuery("");
        setHistoryOpen(false);
        setHistoryRevisions([]);
        setFindBar(null);
        setEncryptionOpen(false);
        setEditorSettingsOpen(false);
        setVaultSwitcherOpen(false);
        setCommandPaletteOpen(false);
        setPendingExternalLink(null);
        setHeadingNavigation(null);
      }
      if (resetTabs) {
        if (
          pendingWorkspaceFile.current &&
          pendingWorkspaceFile.current.vaultPath !== snapshot.vaultPath
        ) {
          pendingWorkspaceFile.current = null;
        }
        const hasPendingWorkspaceFile =
          pendingWorkspaceFile.current?.vaultPath === snapshot.vaultPath;
        pendingTabSession.current =
          !hasPendingWorkspaceFile && snapshot.restoreTabs
            ? (snapshot.tabSession ?? null)
            : null;
        restoringTabSession.current = pendingTabSession.current !== null;
        pendingWelcomePage.current = welcomePageTarget(
          {
            effectivePath: snapshot.welcomePage.effectivePath,
            hasTabSession: snapshot.tabSession !== null,
          },
          hasPendingWorkspaceFile,
        );
      }
      setIndexing(false);
      const vaultViewMode =
        snapshot.markdownViewMode ?? getMarkdownViewMode();
      setMarkdownViewMode(vaultViewMode);
      setWorkspace({ ...snapshot, markdownViewMode: vaultViewMode });
      setSelectedPath(null);
      setExpandedPaths(
        new Set(
          initialWorkspaceFolderPaths(
            snapshot.tree,
            8,
            getVaultDotfileSettings()[snapshot.vaultPath] ?? getShowDotfiles(),
            codeProjectPaths(snapshot),
          ),
        ),
      );
      if (resetTabs || vaultLocked) {
        for (const tab of tabsRef.current) {
          releaseEditorTabPdf(tab);
        }
        for (const timer of saveTimers.current.values()) {
          window.clearTimeout(timer);
        }
        saveTimers.current.clear();
        for (const path of saveGenerations.current.keys()) {
          saveGenerations.current.set(
            path,
            (saveGenerations.current.get(path) ?? 0) + 1,
          );
        }
        drafts.clear();
        saveQueues.current.clear();
        editQueues.current.clear();
        viewModeQueues.current.clear();
        viewModeWrites.current.clear();
        preferenceWrites.current.clear();
        if (tabSessionTimer.current) {
          window.clearTimeout(tabSessionTimer.current);
          tabSessionTimer.current = null;
        }
        commitPaneState(() => createPaneWorkspace());
        openFileRequests.current.clear();
      }
      if (snapshot.markdownViewMode === null) {
        queueVaultViewModeWrite(
          snapshot.vaultPath,
          vaultViewMode,
          vaultGeneration.current,
        );
      }
      if (vaultLocked) {
        setStatus(`${snapshot.vaultName} is locked`);
      } else {
        pendingDraftRestore.current = true;
        setStatus(`Opened ${snapshot.vaultName}`);
        const generation = vaultGeneration.current;
        if (snapshot.fromCache) {
          setIndexing(true);
          void refreshCachedWorkspace(generation);
        } else {
          void rebuildSearchIndex(generation, undefined, snapshot.tree);
        }
      }
    },
    [
      commitPaneState,
      drafts,
      finishActionDialog,
      invalidateOpenRequests,
      queueVaultViewModeWrite,
      rebuildSearchIndex,
      refreshCachedWorkspace,
    ],
  );

  const refreshWorkspace = useCallback(
    async (reindex: boolean | string[] = false): Promise<WorkspaceSnapshot | null> => {
      if (!workspace) {
        return null;
      }
      const generation = vaultGeneration.current;
      const request = ++workspaceRefreshRequest.current;
      const ignoredUpdates: GitignoreStatusUpdate[] = [];
      gitignoreSnapshotUpdates.current.set(request, ignoredUpdates);
      const configurationRevision = projectConfigurationRevision.current;
      let applied: WorkspaceSnapshot | null = null;
      try {
        const snapshot = await api.refreshVault();
        if (
          generation === vaultGeneration.current &&
          request === workspaceRefreshRequest.current
        ) {
          setWorkspace((current) => {
            const next =
              configurationRevision === projectConfigurationRevision.current
                ? snapshot
                : withProjectConfiguration(snapshot, current ?? snapshot);
            return {
              ...next,
              ignoredPaths: ignoredPathsAfterWorkspaceSnapshot(
                next.ignoredPaths,
                ignoredUpdates,
              ),
            };
          });
          // Only the file tree is reported back, and it is the same in either
          // branch of the updater above, so it is read from the snapshot
          // rather than from a state updater React may run later.
          applied = snapshot;
          if (reindex || !searchIndexReady.current) {
            await rebuildSearchIndex(generation, Array.isArray(reindex) ? reindex : undefined, snapshot.tree);
          }
        }
      } catch (caught) {
        if (
          generation === vaultGeneration.current &&
          request === workspaceRefreshRequest.current
        ) {
          setIndexing(false);
          showError(caught);
        }
      } finally {
        gitignoreSnapshotUpdates.current.delete(request);
      }
      return applied;
    },
    [rebuildSearchIndex, showError, workspace],
  );

  const refreshAndReindex = useCallback(async (paths?: string[]) => {
    if (!workspace) {
      return null;
    }
    return refreshWorkspace(paths ?? true);
  }, [refreshWorkspace, workspace]);

  const applyProjectConfiguration = useCallback(
    (
      configuration: ProjectConfiguration,
      expectedGeneration: number,
      expectedVaultPath: string,
    ) => {
      if (expectedGeneration !== vaultGeneration.current) {
        return;
      }
      setWorkspace((current) =>
        current?.vaultPath === expectedVaultPath
          ? withProjectConfiguration(current, configuration)
          : current,
      );
    },
    [],
  );

  const refreshIgnoredStatus = useCallback(
    async (
      expectedGeneration: number,
      expectedVaultPath: string,
      scopePaths: string[],
    ): Promise<boolean> => {
      const operation = async (): Promise<boolean> => {
        if (
          expectedGeneration !== vaultGeneration.current ||
          workspaceVaultPathRef.current !== expectedVaultPath
        ) {
          return false;
        }
        try {
          const update = await api.refreshGitignoreStatus(
            expectedVaultPath,
            scopePaths,
          );
          if (
            expectedGeneration !== vaultGeneration.current ||
            workspaceVaultPathRef.current !== expectedVaultPath ||
            !update.complete
          ) {
            return false;
          }
          for (const updates of gitignoreSnapshotUpdates.current.values()) {
            updates.push(update);
          }
          setWorkspace((current) =>
            current?.vaultPath === expectedVaultPath
              ? {
                  ...current,
                  ignoredPaths: applyGitignoreStatusUpdate(
                    current.ignoredPaths,
                    update,
                  ),
                }
              : current,
          );
          return true;
        } catch (caught) {
          if (
            expectedGeneration === vaultGeneration.current &&
            workspaceVaultPathRef.current === expectedVaultPath
          ) {
            console.error("Unable to refresh .gitignore status:", caught);
          }
          return false;
        }
      };
      const queued = enqueueGitignoreStatusOperation(
        gitignoreStatusTail.current,
        operation,
      );
      gitignoreStatusTail.current = queued.tail;
      return await queued.result;
    },
    [],
  );

  const enqueueProjectConfigurationMutation = useCallback(
    async (operation: () => Promise<void>) => {
      const queued = projectConfigurationMutationTail.current.then(operation);
      projectConfigurationMutationTail.current = queued.catch(() => {});
      await queued;
    },
    [],
  );

  const markProject = useCallback(
    async (path: string) => {
      if (!workspace || workspaceLockedRef.current) {
        return;
      }
      const expectedGeneration = vaultGeneration.current;
      const expectedVaultPath = workspace.vaultPath;
      await enqueueProjectConfigurationMutation(async () => {
        if (expectedGeneration !== vaultGeneration.current) {
          return;
        }
        try {
          const configuration = await api.markProjectRoot(
            expectedVaultPath,
            path,
          );
          applyProjectConfiguration(
            configuration,
            expectedGeneration,
            expectedVaultPath,
          );
          projectConfigurationRevision.current += 1;
          await refreshIgnoredStatus(
            expectedGeneration,
            expectedVaultPath,
            [],
          );
          if (
            expectedGeneration === vaultGeneration.current &&
            workspace.vaultPath === expectedVaultPath
          ) {
            setStatus(
              path === ""
                ? "Marked the vault root as a project"
                : `Marked ${path} as a project`,
            );
          }
        } catch (caught) {
          if (
            expectedGeneration === vaultGeneration.current &&
            workspace.vaultPath === expectedVaultPath
          ) {
            showError(caught);
          } else {
            console.error(`Unable to mark project root ${path}:`, caught);
          }
        }
      });
    },
    [
      applyProjectConfiguration,
      enqueueProjectConfigurationMutation,
      refreshIgnoredStatus,
      showError,
      workspace,
    ],
  );

  const unmarkProject = useCallback(
    async (projectRoot: ProjectRoot) => {
      if (!workspace || workspaceLockedRef.current) {
        return;
      }
      const expectedGeneration = vaultGeneration.current;
      const expectedVaultPath = workspace.vaultPath;
      await enqueueProjectConfigurationMutation(async () => {
        if (expectedGeneration !== vaultGeneration.current) {
          return;
        }
        try {
          const configuration = await api.unmarkProjectRoot(
            expectedVaultPath,
            projectRoot.id,
          );
          applyProjectConfiguration(
            configuration,
            expectedGeneration,
            expectedVaultPath,
          );
          projectConfigurationRevision.current += 1;
          await refreshIgnoredStatus(
            expectedGeneration,
            expectedVaultPath,
            [],
          );
          if (
            expectedGeneration === vaultGeneration.current &&
            workspace.vaultPath === expectedVaultPath
          ) {
            setStatus(
              projectRoot.rootPath === ""
                ? "Unmarked the vault root project"
                : `Unmarked ${projectRoot.rootPath} as a project`,
            );
          }
        } catch (caught) {
          if (
            expectedGeneration === vaultGeneration.current &&
            workspace.vaultPath === expectedVaultPath
          ) {
            showError(caught);
          } else {
            console.error(
              `Unable to unmark project root ${projectRoot.rootPath}:`,
              caught,
            );
          }
        }
      });
    },
    [
      applyProjectConfiguration,
      enqueueProjectConfigurationMutation,
      refreshIgnoredStatus,
      showError,
      workspace,
    ],
  );

  const unmarkAllProjects = useCallback(async () => {
    const explicitProjectRoots =
      workspace?.projectRoots.filter((projectRoot) => projectRoot.explicit) ?? [];
    if (
      !workspace ||
      workspaceLockedRef.current ||
      explicitProjectRoots.length === 0
    ) {
      return;
    }
    const expectedGeneration = vaultGeneration.current;
    const expectedVaultPath = workspace.vaultPath;
    await enqueueProjectConfigurationMutation(async () => {
      const failures: string[] = [];
      let authoritativeConfiguration = projectConfigurationFields(workspace);
      let changed = false;
      for (const projectRoot of explicitProjectRoots) {
        if (
          expectedGeneration !== vaultGeneration.current ||
          workspace.vaultPath !== expectedVaultPath
        ) {
          return;
        }
        try {
          authoritativeConfiguration = await api.unmarkProjectRoot(
            expectedVaultPath,
            projectRoot.id,
          );
          changed = true;
        } catch (caught) {
          failures.push(
            `${projectRoot.rootPath || "Vault root"}: ${errorMessage(caught)}`,
          );
        }
      }
      applyProjectConfiguration(
        authoritativeConfiguration,
        expectedGeneration,
        expectedVaultPath,
      );
      if (changed) {
        projectConfigurationRevision.current += 1;
        await refreshIgnoredStatus(
          expectedGeneration,
          expectedVaultPath,
          [],
        );
      }
      if (failures.length > 0) {
        showError(
          new Error(
            `Could not unmark ${failures.length} project root${
              failures.length === 1 ? "" : "s"
            }. ${failures.join(" ")}`,
          ),
        );
        return;
      }
      if (
        expectedGeneration === vaultGeneration.current &&
        workspace.vaultPath === expectedVaultPath
      ) {
        setStatus(
          `Unmarked ${explicitProjectRoots.length} project root${
            explicitProjectRoots.length === 1 ? "" : "s"
          }`,
        );
      }
    });
  }, [
    applyProjectConfiguration,
    enqueueProjectConfigurationMutation,
    refreshIgnoredStatus,
    showError,
    workspace,
  ]);

  const markWorkspace = useCallback(
    async (path: string) => {
      if (!workspace || workspaceLockedRef.current) {
        return;
      }
      const expectedGeneration = vaultGeneration.current;
      const expectedVaultPath = workspace.vaultPath;
      await enqueueProjectConfigurationMutation(async () => {
        if (expectedGeneration !== vaultGeneration.current) {
          return;
        }
        try {
          const configuration = await api.markProjectWorkspace(
            expectedVaultPath,
            path,
          );
          applyProjectConfiguration(
            configuration,
            expectedGeneration,
            expectedVaultPath,
          );
          projectConfigurationRevision.current += 1;
          await refreshIgnoredStatus(
            expectedGeneration,
            expectedVaultPath,
            [],
          );
          if (
            expectedGeneration === vaultGeneration.current &&
            workspace.vaultPath === expectedVaultPath
          ) {
            setStatus(
              path === ""
                ? "Marked the vault root as a workspace"
                : `Marked ${path} as a workspace`,
            );
          }
        } catch (caught) {
          if (
            expectedGeneration === vaultGeneration.current &&
            workspace.vaultPath === expectedVaultPath
          ) {
            showError(caught);
          } else {
            console.error(`Unable to mark workspace root ${path}:`, caught);
          }
        }
      });
    },
    [
      applyProjectConfiguration,
      enqueueProjectConfigurationMutation,
      refreshIgnoredStatus,
      showError,
      workspace,
    ],
  );

  const unmarkWorkspace = useCallback(
    async (projectWorkspace: ProjectWorkspace) => {
      if (!workspace || workspaceLockedRef.current) {
        return;
      }
      const expectedGeneration = vaultGeneration.current;
      const expectedVaultPath = workspace.vaultPath;
      await enqueueProjectConfigurationMutation(async () => {
        if (expectedGeneration !== vaultGeneration.current) {
          return;
        }
        try {
          const configuration = await api.unmarkProjectWorkspace(
            expectedVaultPath,
            projectWorkspace.id,
          );
          applyProjectConfiguration(
            configuration,
            expectedGeneration,
            expectedVaultPath,
          );
          projectConfigurationRevision.current += 1;
          await refreshIgnoredStatus(
            expectedGeneration,
            expectedVaultPath,
            [],
          );
          if (
            expectedGeneration === vaultGeneration.current &&
            workspace.vaultPath === expectedVaultPath
          ) {
            setStatus(
              projectWorkspace.rootPath === ""
                ? "Unmarked the vault root workspace"
                : `Unmarked ${projectWorkspace.rootPath} as a workspace`,
            );
          }
        } catch (caught) {
          if (
            expectedGeneration === vaultGeneration.current &&
            workspace.vaultPath === expectedVaultPath
          ) {
            showError(caught);
          } else {
            console.error(
              `Unable to unmark workspace root ${projectWorkspace.rootPath}:`,
              caught,
            );
          }
        }
      });
    },
    [
      applyProjectConfiguration,
      enqueueProjectConfigurationMutation,
      refreshIgnoredStatus,
      showError,
      workspace,
    ],
  );

  const unmarkAllWorkspaces = useCallback(async () => {
    if (
      !workspace ||
      workspaceLockedRef.current ||
      workspace.projectWorkspaces.length === 0
    ) {
      return;
    }
    const expectedGeneration = vaultGeneration.current;
    const expectedVaultPath = workspace.vaultPath;
    const projectWorkspaces = [...workspace.projectWorkspaces];
    await enqueueProjectConfigurationMutation(async () => {
      const failures: string[] = [];
      let authoritativeConfiguration = projectConfigurationFields(workspace);
      let changed = false;
      for (const projectWorkspace of projectWorkspaces) {
        if (
          expectedGeneration !== vaultGeneration.current ||
          workspace.vaultPath !== expectedVaultPath
        ) {
          return;
        }
        try {
          authoritativeConfiguration = await api.unmarkProjectWorkspace(
            expectedVaultPath,
            projectWorkspace.id,
          );
          changed = true;
        } catch (caught) {
          failures.push(
            `${projectWorkspace.rootPath || "Vault root"}: ${errorMessage(
              caught,
            )}`,
          );
        }
      }
      applyProjectConfiguration(
        authoritativeConfiguration,
        expectedGeneration,
        expectedVaultPath,
      );
      if (changed) {
        projectConfigurationRevision.current += 1;
        await refreshIgnoredStatus(
          expectedGeneration,
          expectedVaultPath,
          [],
        );
      }
      if (failures.length > 0) {
        showError(
          new Error(
            `Could not unmark ${failures.length} workspace root${
              failures.length === 1 ? "" : "s"
            }. ${failures.join(" ")}`,
          ),
        );
        return;
      }
      if (
        expectedGeneration === vaultGeneration.current &&
        workspace.vaultPath === expectedVaultPath
      ) {
        setStatus(
          `Unmarked ${projectWorkspaces.length} workspace root${
            projectWorkspaces.length === 1 ? "" : "s"
          }`,
        );
      }
    });
  }, [
    applyProjectConfiguration,
    enqueueProjectConfigurationMutation,
    refreshIgnoredStatus,
    showError,
    workspace,
  ]);

  const dismissGitProjectSuggestion = useCallback(async () => {
    if (!workspace || workspaceLockedRef.current) {
      return;
    }
    const expectedGeneration = vaultGeneration.current;
    const expectedVaultPath = workspace.vaultPath;
    await enqueueProjectConfigurationMutation(async () => {
      if (expectedGeneration !== vaultGeneration.current) {
        return;
      }
      try {
        const configuration =
          await api.dismissGitProjectSuggestion(expectedVaultPath);
        applyProjectConfiguration(
          configuration,
          expectedGeneration,
          expectedVaultPath,
        );
        projectConfigurationRevision.current += 1;
        if (
          expectedGeneration === vaultGeneration.current &&
          workspace.vaultPath === expectedVaultPath
        ) {
          setStatus("Dismissed the Git project suggestion");
        }
      } catch (caught) {
        if (
          expectedGeneration === vaultGeneration.current &&
          workspace.vaultPath === expectedVaultPath
        ) {
          showError(caught);
        } else {
          console.error(
            "Unable to dismiss the Git project suggestion:",
            caught,
          );
        }
      }
    });
  }, [
    applyProjectConfiguration,
    enqueueProjectConfigurationMutation,
    showError,
    workspace,
  ]);

  const refreshProjectConfiguration = useCallback(
    async (expectedGeneration: number, expectedVaultPath: string) => {
      await enqueueProjectConfigurationMutation(async () => {
        if (expectedGeneration !== vaultGeneration.current) {
          return;
        }
        try {
          const configuration =
            await api.refreshProjectConfiguration(expectedVaultPath);
          applyProjectConfiguration(
            configuration,
            expectedGeneration,
            expectedVaultPath,
          );
          projectConfigurationRevision.current += 1;
          await refreshIgnoredStatus(
            expectedGeneration,
            expectedVaultPath,
            [],
          );
        } catch (caught) {
          if (
            expectedGeneration === vaultGeneration.current &&
            workspace?.vaultPath === expectedVaultPath
          ) {
            showError(caught);
          } else {
            console.error(
              "Unable to refresh project configuration:",
              caught,
            );
          }
        }
      });
    },
    [
      applyProjectConfiguration,
      enqueueProjectConfigurationMutation,
      refreshIgnoredStatus,
      showError,
      workspace?.vaultPath,
    ],
  );

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => observeSystemTheme(setCurrentSystemTheme), []);

  useEffect(() => observeThemePreference(setThemePreference), []);

  useEffect(() => {
    let active = true;
    void api
      .getRuntimeInfo()
      .then((info) => {
        if (active) {
          setRuntimeInfo(info);
        }
      })
      .catch((caught) => {
        if (active) {
          showError(caught);
        }
      });
    return () => {
      active = false;
    };
  }, [showError]);

  useEffect(() => {
    activePathRef.current = activePath;
  }, [activePath]);

  const activateTab = useCallback(
    (path: string) => {
      const pane = findPaneByPath(paneStateRef.current.panes, path);
      if (!pane) {
        return;
      }
      nextOpenRequest(pane.id);
      commitPaneState((current) => ({
        ...current,
        focusedPaneId: pane.id,
        panes: setPaneActivePath(current.panes, pane.id, path),
      }));
      const tab = pane.tabs.find((candidate) => candidate.path === path);
      setSelectedPath(tab?.placeholder || tab?.transient ? null : path);
    },
    [commitPaneState, nextOpenRequest],
  );

  const focusPane = useCallback(
    (paneId: string) => {
      const current = paneStateRef.current;
      if (current.focusedPaneId === paneId) {
        return;
      }
      const pane = current.panes.find((candidate) => candidate.id === paneId);
      if (!pane) {
        return;
      }
      commitPaneState((state) => ({ ...state, focusedPaneId: paneId }));
      const active = pane.tabs.find((tab) => tab.path === pane.activePath);
      setSelectedPath(
        active && !active.placeholder && !active.transient ? active.path : null,
      );
    },
    [commitPaneState],
  );

  const focusPaneAtIndex = useCallback(
    (index: number) => {
      const pane = paneStateRef.current.panes[index];
      if (!pane) {
        return;
      }
      focusPane(pane.id);
      window.setTimeout(() => {
        document
          .querySelector<HTMLElement>(
            `[data-pane-id="${CSS.escape(pane.id)}"] .tab__activate, [data-pane-id="${CSS.escape(pane.id)}"] .tab-new`,
          )
          ?.focus();
      }, 0);
    },
    [focusPane],
  );

  const stepFocusedPane = useCallback(
    (direction: -1 | 1) => {
      const current = paneStateRef.current;
      if (current.panes.length < 2) {
        return;
      }
      const index = current.panes.findIndex(
        (pane) => pane.id === current.focusedPaneId,
      );
      focusPaneAtIndex(
        (index + direction + current.panes.length) % current.panes.length,
      );
    },
    [focusPaneAtIndex],
  );

  const addWorkspacePane = useCallback(() => {
    if (paneStateRef.current.panes.length >= MAX_PANES) {
      showError(`Denote supports up to ${MAX_PANES} panes.`);
      return;
    }
    commitPaneState((current) => addPane(current));
    setSelectedPath(null);
    setStatus(`Added pane ${paneStateRef.current.panes.length}`);
    window.setTimeout(() => {
      document
        .querySelector<HTMLElement>(
          `[data-pane-id="${CSS.escape(paneStateRef.current.focusedPaneId)}"] .tab-new`,
        )
        ?.focus();
    }, 0);
  }, [commitPaneState, showError]);

  const closeWorkspacePane = useCallback(
    (paneId: string) => {
      const current = paneStateRef.current;
      if (current.panes.length <= 1) {
        return;
      }
      const closing = current.panes.find((pane) => pane.id === paneId);
      const moved = closing?.tabs.length ?? 0;
      commitPaneState((state) => closePane(state, paneId));
      setStatus(
        moved > 0
          ? `Closed pane and kept ${moved} tab${moved === 1 ? "" : "s"}`
          : "Closed pane",
      );
      window.setTimeout(() => {
        document
          .querySelector<HTMLElement>(
            `[data-pane-id="${CSS.escape(paneStateRef.current.focusedPaneId)}"] .tab__activate, [data-pane-id="${CSS.escape(paneStateRef.current.focusedPaneId)}"] .tab-new`,
          )
          ?.focus();
      }, 0);
    },
    [commitPaneState],
  );

  const changePaneLayout = useCallback(
    (kind: PaneLayoutKind) => {
      commitPaneState((current) => setPaneLayoutKind(current, kind));
      setStatus(`${PANE_LAYOUT_LABELS[kind]} layout`);
    },
    [commitPaneState],
  );

  const resizePane = useCallback(
    (groupIndex: number, index: number, delta: number) => {
      const base = paneResizeBase.current ?? paneStateRef.current.layout;
      paneResizeBase.current = base;
      commitPaneState((current) => ({
        ...current,
        layout: resizePaneLayout(
          base,
          current.panes.length,
          groupIndex,
          index,
          delta,
        ),
      }));
    },
    [commitPaneState],
  );

  const finishPaneResize = useCallback(() => {
    paneResizeBase.current = null;
  }, []);

  const createNewTab = useCallback(
    (targetPaneId?: string) => {
      if (tabsRef.current.length >= MAX_TAB_SESSION_TABS) {
        showError(`A vault can have up to ${MAX_TAB_SESSION_TABS} open tabs.`);
        return;
      }
      const paneId = targetPaneId ?? paneStateRef.current.focusedPaneId;
      const path = `denote:new-tab:${++newTabSequence.current}`;
      const tab: EditorTab = {
        path,
        title: "New tab",
        kind: "text",
        content: "",
        savedContent: "",
        encoding: "utf8",
        lineEnding: "lf",
        placeholder: true,
        groupId: null,
        rawEditing: false,
        readOnly: false,
        editorRevision: 0,
        editRecorded: false,
        saveState: "saved",
      };
      nextOpenRequest(paneId);
      commitPaneState((current) => ({
        ...current,
        focusedPaneId: paneId,
        panes: updatePane(current.panes, paneId, (pane) => ({
          ...pane,
          tabs: [...pane.tabs, tab],
          activePath: path,
        })),
      }));
      setSelectedPath(null);
      setStatus("New tab");
    },
    [commitPaneState, nextOpenRequest, showError],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const snapshot = await api.getLastVault();
        if (!cancelled && snapshot) {
          vaultGeneration.current += 1;
          await loadWorkspace(snapshot, true);
        }
      } catch (caught) {
        if (!cancelled) {
          showError(caught);
        }
      } finally {
        if (!cancelled) {
          setInitializing(false);
          setAppLinksReady(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadWorkspace, showError]);

  useEffect(() => {
    let cancelled = false;
    const request = ++queryRequest.current;
    const searchRequest: SearchRequest = {
      query: searchQuery,
      location: searchLocation,
      filters: searchFilters,
      highlightMatches: searchFilters.highlights ? highlightIndex.matches : undefined,
    };
    searchRequestRef.current = searchRequest;
    void (async () => {
      const index = searchIndex.current;
      const results = await index.query(searchRequest);
      if (
        !cancelled &&
        request === queryRequest.current &&
        searchRequest === searchRequestRef.current &&
        index === searchIndex.current
      ) {
        setSearchResults(results);
      }
    })().catch((error) => {
      if (!cancelled && request === queryRequest.current && !(error instanceof Error && error.name === "AbortError")) showError(error);
    });
    return () => {
      cancelled = true;
    };
  }, [searchFilters, searchLocation, searchQuery, highlightIndex.matches, showError]);

  const chooseVault = useCallback(async () => {
    setVaultSwitcherOpen(false);
    if (!await confirmTerminalShutdown("Switch vaults")) return;
    setInitializing(true);
    try {
      if (!(await beginWorkspaceOperationRef.current())) {
        setStatus("Vault switch cancelled because a note could not be saved");
        return;
      }
      const snapshot = await api.chooseVault();
      if (snapshot) {
        vaultGeneration.current += 1;
        await loadWorkspace(snapshot, true);
      }
    } catch (caught) {
      showError(caught);
    } finally {
      setInitializing(false);
      setWorkspaceLock(false);
    }
  }, [loadWorkspace, setWorkspaceLock, showError, confirmTerminalShutdown]);

  const switchKnownVault = useCallback(
    async (vaultId: number, filePath?: string) => {
      if (!await confirmTerminalShutdown("Switch vaults")) return;
      setInitializing(true);
      try {
        if (!(await beginWorkspaceOperationRef.current())) {
          throw new Error(
            "Vault switch cancelled because a note could not be saved.",
          );
        }
        const snapshot = await api.openKnownVault(vaultId);
        const pendingFile = filePath
          ? { vaultPath: snapshot.vaultPath, path: filePath }
          : null;
        if (pendingFile) {
          pendingWorkspaceFile.current = pendingFile;
        }
        vaultGeneration.current += 1;
        try {
          await loadWorkspace(snapshot, true);
        } catch (caught) {
          if (pendingWorkspaceFile.current === pendingFile) {
            pendingWorkspaceFile.current = null;
          }
          throw caught;
        }
      } finally {
        setInitializing(false);
        setWorkspaceLock(false);
      }
    },
    [loadWorkspace, setWorkspaceLock, confirmTerminalShutdown],
  );

  const deleteKnownVault = useCallback(
    async (vaultId: number, trashFiles: boolean) => {
      await api.deleteKnownVault(vaultId, trashFiles);
      setStatus(
        trashFiles
          ? "Moved vault folder to system Trash"
          : "Removed vault from recent list",
      );
    },
    [],
  );

  const applyEncryptionSnapshot = useCallback(
    async (snapshot: WorkspaceSnapshot, resetTabs: boolean) => {
      vaultGeneration.current += 1;
      await loadWorkspace(snapshot, resetTabs);
    },
    [loadWorkspace],
  );

  const enableVaultEncryption = useCallback(
    async (password: string): Promise<string[]> => {
      if (!await confirmTerminalShutdown("Enable encryption")) throw new Error("Vault encryption was cancelled.");
      if (!(await beginWorkspaceOperationRef.current())) {
        throw new Error("Encryption cancelled because a file could not be saved.");
      }
      try {
        const result = await api.enableVaultEncryption(password);
        await applyEncryptionSnapshot(result.snapshot, false);
        setStatus("Vault encryption enabled");
        return result.recoveryCodes;
      } catch (caught) {
        try {
          const snapshot = await api.refreshVault();
          if (snapshot.encryption.enabled) {
            const lockedSnapshot = await api.lockVault();
            await applyEncryptionSnapshot(lockedSnapshot, true);
          }
        } catch (recoveryError) {
          console.error(
            "Unable to lock the vault after encryption failed:",
            recoveryError,
          );
        }
        showError(caught);
        throw caught;
      } finally {
        setWorkspaceLock(false);
      }
    },
    [applyEncryptionSnapshot, setWorkspaceLock, showError, confirmTerminalShutdown],
  );

  const lockEncryptedVault = useCallback(async () => {
    if (!(await beginWorkspaceOperationRef.current())) {
      throw new Error("Lock cancelled because a file could not be saved.");
    }
    try {
      const snapshot = await api.lockVault();
      setEncryptionOpen(false);
      await applyEncryptionSnapshot(snapshot, true);
    } finally {
      setWorkspaceLock(false);
    }
  }, [applyEncryptionSnapshot, setWorkspaceLock]);

  const lockApplication = useCallback((automatic = false): Promise<void> => {
    if (appLockOperation.current) return appLockOperation.current;
    const operation = (async () => {
      try {
        if (!automatic && !await confirmTerminalShutdown("Lock app")) {
          throw new Error("App locking was cancelled.");
        }
        await Promise.all([...criticalOperations.current]);
        if (!await beginWorkspaceOperationRef.current()) {
          throw new Error("App locking was cancelled because a file could not be saved.");
        }
        await shutdownPlugins();
        await appLock.lock();
      } finally {
        setWorkspaceLock(false);
      }
    })();
    appLockOperation.current = operation;
    const settled = () => {
      if (appLockOperation.current === operation) appLockOperation.current = null;
    };
    void operation.then(settled, settled);
    return operation;
  }, [appLock.lock, confirmTerminalShutdown, setWorkspaceLock, shutdownPlugins]);
  useAppInactivityLock(
    appLock.status.enabled ? appLock.status.inactivityMinutes : null,
    () => lockApplication(true),
    showError,
  );

  const unlockEncryptedVault = useCallback(
    async (credential: string, recovery: boolean) => {
      const snapshot = recovery
        ? await api.unlockVaultWithRecoveryCode(credential)
        : await api.unlockVaultWithPassword(credential);
      await applyEncryptionSnapshot(snapshot, true);
      setStatus(
        recovery
          ? "Vault unlocked; recovery code consumed"
          : "Vault unlocked",
      );
    },
    [applyEncryptionSnapshot],
  );

  const changeVaultPassword = useCallback(async (password: string) => {
    await api.changeVaultPassword(password);
    setStatus("Vault password changed");
  }, []);

  const regenerateRecoveryCodes = useCallback(async (): Promise<string[]> => {
    const result = await api.regenerateVaultRecoveryCodes();
    const snapshot = await api.refreshVault();
    setWorkspace(snapshot);
    setStatus("Recovery codes replaced");
    return result.recoveryCodes;
  }, []);

  const disableVaultEncryption = useCallback(async () => {
    if (!(await beginWorkspaceOperationRef.current())) {
      throw new Error("Decryption cancelled because a file could not be saved.");
    }
    try {
      const snapshot = await api.disableVaultEncryption();
      await applyEncryptionSnapshot(snapshot, false);
      setStatus("Vault decrypted; encryption disabled");
    } catch (caught) {
      try {
        const lockedSnapshot = await api.lockVault();
        await applyEncryptionSnapshot(lockedSnapshot, true);
      } catch (recoveryError) {
        console.error(
          "Unable to lock the vault after decryption failed:",
          recoveryError,
        );
      }
      showError(caught);
      throw caught;
    } finally {
      setWorkspaceLock(false);
    }
  }, [applyEncryptionSnapshot, setWorkspaceLock, showError]);

  const scheduleIndexRebuild = useCallback((paths: string[]) => {
    if (!workspace || !appMounted.current) {
      return;
    }
    if (indexTimer.current) {
      window.clearTimeout(indexTimer.current);
    }
    for (const path of paths) pendingIndexPaths.current.add(path);
    const generation = vaultGeneration.current;
    indexTimer.current = window.setTimeout(() => {
      indexTimer.current = null;
      const paths = [...pendingIndexPaths.current];
      pendingIndexPaths.current.clear();
      void rebuildSearchIndex(generation, paths);
    }, 900);
  }, [rebuildSearchIndex, workspace]);

  const saveTab = useCallback(
    (path: string, content: string, reason = "autosave"): Promise<boolean> => {
      if (!workspace) {
        return Promise.resolve(false);
      }
      const expectedVaultPath = workspace.vaultPath;
      const expectedVaultGeneration = vaultGeneration.current;
      commitTabs((current) =>
        current.map((tab) =>
          tab.path === path && tab.content === content
            ? { ...tab, saveState: "saving" }
            : tab,
        ),
      );
      const previous = saveQueues.current.get(path) ?? Promise.resolve(true);
      const generation = saveGenerations.current.get(path) ?? 0;
      const task = previous
        .catch(() => false)
        .then(async () => {
          if ((saveGenerations.current.get(path) ?? 0) !== generation) {
            return true;
          }
          const currentTab = tabsRef.current.find(
            (tab) => tab.path === path,
          );
          try {
            const outcome = await api.saveNote(
              path,
              content,
              currentTab?.encoding ?? "utf8",
              currentTab?.lineEnding ?? "lf",
              reason,
              currentTab?.savedHash,
            );
            if ((saveGenerations.current.get(path) ?? 0) !== generation) {
              return true;
            }
            commitTabs((current) =>
              current.map((tab) =>
                tab.path === path
                  ? {
                      ...tab,
                      savedContent: content,
                      savedHash: outcome.contentHash,
                      saveState:
                        tab.content === content ? "saved" : ("dirty" as const),
                      editRecorded:
                        tab.content === content ? false : tab.editRecorded,
                      stats: outcome.stats,
                      diskState: undefined,
                      gitRestorable: undefined,
                    }
                  : tab,
              ),
            );
            await drafts.forget(path);
            if (currentTab?.kind === "image") {
              try {
                const imageDataUrl = await api.readImageDataUrl(path);
                commitTabs((current) =>
                  current.map((tab) =>
                    tab.path === path ? { ...tab, imageDataUrl } : tab,
                  ),
                );
              } catch (caught) {
                showError(caught);
              }
            }
            setStatus(outcome.changed ? "Saved" : "No changes");
            if (expectedVaultGeneration === vaultGeneration.current) {
              void codeHost.saved(path, content).catch((caught) => {
                if (!codeRequestCancelled(caught)) showError(new Error(
                  `Source was saved, but the language server did not receive the save notification: ${errorMessage(caught)}`,
                ));
              });
              void toolingHost.saved(path, content, outcome.contentHash).catch((caught) => {
                showError(new Error(`Source was saved, but tooling did not receive the save notification: ${errorMessage(caught)}`));
              });
            }
            if (expectedVaultGeneration === vaultGeneration.current) scheduleIndexRebuild([path]);
            if (isGitignorePath(path)) {
              await refreshIgnoredStatus(
                expectedVaultGeneration,
                expectedVaultPath,
                gitignoreRefreshScope(path),
              );
            }
            return true;
          } catch (caught) {
            let status: DiskPathStatus | undefined;
            try {
              status = (await inspectSettledPaths([path], [path])).get(path);
            } catch (inspection) {
              console.error(`Unable to inspect ${path}:`, inspection);
            }
            const difference = diskDifference(status, currentTab?.savedHash);
            const kept = currentTab
              ? await drafts.keep({ ...currentTab, content })
              : false;
            if ((saveGenerations.current.get(path) ?? 0) !== generation) {
              return true;
            }
            commitTabs((current) =>
              current.map((tab) =>
                tab.path === path
                  ? {
                      ...tab,
                      saveState:
                        tab.content === content && kept
                          ? "error"
                          : ("dirty" as const),
                      diskState: difference ?? "unwritable",
                      gitRestorable: status?.inGitRepository,
                    }
                  : tab,
              ),
            );
            if (difference === null) {
              showError(caught);
            } else if (kept) {
              setStatus(`${path} changed outside Denote. Your draft is kept.`);
            }
            return false;
          }
        });
      saveQueues.current.set(path, task);
      void task.finally(() => {
        if (saveQueues.current.get(path) === task) {
          saveQueues.current.delete(path);
          editQueues.current.delete(path);
        }
      });
      return task;
    },
    [
      commitTabs,
      codeHost,
      drafts,
      toolingHost,
      refreshIgnoredStatus,
      scheduleIndexRebuild,
      showError,
      workspace,
    ],
  );

  const flushTab = useCallback(
    async (path: string, reportParked = true): Promise<boolean> => {
      const unsaved = () => {
        if (
          reportParked &&
          tabsRef.current.some(
            (tab) =>
              tab.path === path &&
              isParked(tab) &&
              // A failed write has already shown its own error.
              tab.diskState !== "unwritable",
          )
        ) {
          showError(
            `${path} has a draft that is not in the file. Settle it in its tab, then try again.`,
          );
        }
        return false;
      };
      const timer = saveTimers.current.get(path);
      if (timer) {
        window.clearTimeout(timer);
        saveTimers.current.delete(path);
      }
      // Nothing but the user's own choice may write an undecided attempt.
      if (tabsRef.current.some((tab) => tab.path === path && tab.sanitizeAttempt)) {
        commitTabs((current) =>
          current.map((tab) =>
            tab.path === path ? withoutSanitizeAttempt(tab) : tab,
          ),
        );
      }
      await editQueues.current.get(path);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const pending = saveQueues.current.get(path);
        const settled = !pending || (await pending);
        const tab = tabsRef.current.find((candidate) => candidate.path === path);
        if (!settled && (!tab || !isParked(tab) || drafts.isKept(tab))) {
          return unsaved();
        }
        if (!tab || tab.content === tab.savedContent) {
          return true;
        }
        if (!(await saveTab(path, tab.content, "flush"))) {
          return unsaved();
        }
      }
      showError(`Unable to settle concurrent edits for ${path}. Try again.`);
      return false;
    },
    [commitTabs, drafts, saveTab, showError],
  );

  const sanitizer = useMarkdownSanitizer({
    tabsRef,
    workspaceLockedRef,
    commitTabs,
    flushTab,
    saveTab,
    clearMarkdownError,
    setStatus,
    showError,
  });

  /**
   * Settles every tab before the workspace changes. A tab that cannot reach its
   * file does not hold up the others once its draft is stored.
   */
  const flushAllTabs = useCallback(async (): Promise<boolean> => {
    const draftKept = (path: string) =>
      tabsRef.current.some((tab) => tab.path === path && drafts.isKept(tab));
    for (let attempt = 0; attempt < 5; attempt += 1) {
      for (const tab of [...tabsRef.current]) {
        if (!(await flushTab(tab.path, false)) && !draftKept(tab.path)) {
          return false;
        }
      }
      if (
        tabsRef.current.every(
          (tab) => tab.content === tab.savedContent || drafts.isKept(tab),
        )
      ) {
        return true;
      }
    }
    showError("Unable to settle concurrent workspace edits. Try again.");
    return false;
  }, [drafts, flushTab, showError]);
  flushAllTabsRef.current = flushAllTabs;

  /** Unlike `flushAllTabs`, a stored draft does not count as a saved file. */
  const saveAllFiles = useCallback(
    async (): Promise<boolean> =>
      (await flushAllTabs()) && !tabsRef.current.some(tabHasUnsavedChanges),
    [flushAllTabs],
  );

  const beginWorkspaceOperation = useCallback(async (): Promise<boolean> => {
    await acquireWorkspaceLockAndDrainProjectMutations(
      acquireWorkspaceLock,
      () => projectConfigurationMutationTail.current,
    );
    await gitignoreStatusTail.current;
    try {
      if (tabSessionTimer.current) {
        window.clearTimeout(tabSessionTimer.current);
        tabSessionTimer.current = null;
      }
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const uploads = await Promise.all([...attachmentUploads.current]);
        if (uploads.some((succeeded) => !succeeded)) {
          setWorkspaceLock(false);
          return false;
        }
        const viewModes = await Promise.all([...viewModeWrites.current]);
        if (viewModes.some((saved) => !saved)) {
          setWorkspaceLock(false);
          return false;
        }
        await tabSessionWrite.current;
        await Promise.all([...preferenceWrites.current]);
        if (
          attachmentUploads.current.size > 0 ||
          viewModeWrites.current.size > 0 ||
          preferenceWrites.current.size > 0
        ) {
          continue;
        }
        if (await flushAllTabsRef.current()) {
          if (!await persistTabSessionRef.current()) {
            setWorkspaceLock(false);
            return false;
          }
          await Promise.all([...preferenceWrites.current]);
          if (
            attachmentUploads.current.size > 0 ||
            viewModeWrites.current.size > 0 ||
            preferenceWrites.current.size > 0
          ) {
            continue;
          }
          return true;
        }
        setWorkspaceLock(false);
        return false;
      }
      setWorkspaceLock(false);
      showError("Unable to settle attachment uploads. Try again.");
      return false;
    } catch (caught) {
      setWorkspaceLock(false);
      throw caught;
    }
  }, [acquireWorkspaceLock, setWorkspaceLock, showError]);
  beginWorkspaceOperationRef.current = beginWorkspaceOperation;

  const checkForUpdates = useCallback(
    async (): Promise<AvailableUpdate | null> => {
      if (!runtimeInfo?.updaterConfigured) {
        setUpdateState({
          status: "error",
          message:
            runtimeInfo?.updateChannel === "development"
              ? "Updates are unavailable in Denote Development."
              : "The stable update channel is not configured with a trusted public key.",
        });
        return null;
      }
      setUpdateState({ status: "checking" });
      try {
        const update = await api.checkForUpdate(updateChannel.channel);
        if (!update) {
          setUpdateState({ status: "current" });
        }
        return update;
      } catch (caught) {
        const message = errorMessage(caught);
        recordDiagnostic({ code: "UPDATE_CHECK_ERROR", summary: message });
        setUpdateState({ status: "error", message });
        return null;
      }
    },
    [runtimeInfo, updateChannel.channel],
  );

  const downloadUpdate = useCallback(
    async (update: AvailableUpdate) => {
      setUpdateState({
        status: "downloading",
        update,
        downloaded: 0,
        total: null,
      });
      try {
        const verified = await api.downloadUpdate(updateChannel.channel, update.version, (progress) => {
          if (progress.event === "started") {
            setUpdateState({
              status: "downloading",
              update,
              downloaded: 0,
              total: progress.data.contentLength,
            });
          } else if (progress.event === "progress") {
            setUpdateState((current) =>
              current.status === "downloading"
                ? {
                    ...current,
                    downloaded: progress.data.downloaded,
                  }
                : current,
            );
          }
        });
        setUpdateState({ status: "ready", update: verified });
        setAboutOpen(true);
      } catch (caught) {
        const message = errorMessage(caught);
        recordDiagnostic({ code: "UPDATE_DOWNLOAD_ERROR", summary: message });
        void api.discardPreparedUpdate().catch((discardError) => {
          console.error("Unable to discard prepared update:", discardError);
        });
        setUpdateState({ status: "error", message });
      }
    },
    [updateChannel.channel],
  );

  const checkAndDownloadUpdate = useCallback(async () => {
    const update = await checkForUpdates();
    if (update && appMounted.current) {
      await downloadUpdate(update);
    }
  }, [checkForUpdates, downloadUpdate]);

  const restartWithUpdate = useCallback(
    async (update: AvailableUpdate) => {
      try {
        if (!(await beginWorkspaceOperation())) {
          setUpdateState({ status: "ready", update });
          showError(
            "The update is ready, but open work could not be saved. Resolve the save error and try restarting again.",
          );
          return;
        }
        await api.prepareExit();
        setUpdateState({ status: "installing", update });
        await api.installPreparedUpdate(update.version);
      } catch (caught) {
        const message = errorMessage(caught);
        recordDiagnostic({ code: "UPDATE_INSTALL_ERROR", summary: message });
        void api.discardPreparedUpdate().catch((discardError) => {
          console.error("Unable to discard prepared update:", discardError);
        });
        setWorkspaceLock(false);
        setUpdateState({ status: "error", message });
      }
    },
    [beginWorkspaceOperation, setWorkspaceLock, showError],
  );

  useEffect(() => {
    if (
      initializing ||
      !runtimeInfo?.updaterConfigured ||
      automaticUpdateStarted.current
    ) {
      return;
    }
    automaticUpdateStarted.current = true;
    void checkAndDownloadUpdate();
  }, [
    checkAndDownloadUpdate,
    initializing,
    runtimeInfo?.updaterConfigured,
  ]);

  const beginFileOpenOperation = useCallback(
    async (replacedPath: string | null): Promise<void> => {
      try {
        await acquireWorkspaceLockAndDrainProjectMutations(
          acquireWorkspaceLock,
          () => projectConfigurationMutationTail.current,
        );
        await gitignoreStatusTail.current;
        if (replacedPath) {
          await saveQueues.current.get(replacedPath);
        }
        const pendingInsertions = replacedPath
          ? pendingAttachmentInsertions.current.get(replacedPath)
          : null;
        if (pendingInsertions) {
          const uploads = await Promise.all(
            [...pendingInsertions].map(({ completion }) => completion),
          );
          if (uploads.some((succeeded) => !succeeded)) {
            throw new Error(
              `Unable to finish an attachment insertion in ${replacedPath}.`,
            );
          }
        }
      } catch (caught) {
        setWorkspaceLock(false);
        throw caught;
      }
    },
    [acquireWorkspaceLock, setWorkspaceLock],
  );

  const beginEntryMutation = useCallback(
    async (
      expectedGeneration: number,
      isAffected: (path: string) => boolean,
    ): Promise<boolean> => {
      await acquireWorkspaceLockAndDrainProjectMutations(
        acquireWorkspaceLock,
        () => projectConfigurationMutationTail.current,
      );
      await gitignoreStatusTail.current;
      try {
        if (expectedGeneration !== vaultGeneration.current) {
          setWorkspaceLock(false);
          return false;
        }
        if (
          [...pendingAttachmentInsertions.current.keys()].some(isAffected)
        ) {
          const uploads = await Promise.all([...attachmentUploads.current]);
          if (uploads.some((succeeded) => !succeeded)) {
            setWorkspaceLock(false);
            return false;
          }
        }
        for (const tab of tabsRef.current) {
          if (
            !tab.placeholder &&
            isAffected(tab.path) &&
            !(await flushTab(tab.path))
          ) {
            setWorkspaceLock(false);
            return false;
          }
        }
        if (expectedGeneration !== vaultGeneration.current) {
          setWorkspaceLock(false);
          return false;
        }
        return true;
      } catch (caught) {
        setWorkspaceLock(false);
        throw caught;
      }
    },
    [acquireWorkspaceLock, flushTab, setWorkspaceLock],
  );

  const uploadAttachment = useCallback(
    (notePath: string, file: File): Promise<string> => {
      if (workspaceLockedRef.current) {
        return Promise.reject(new Error("Workspace is busy. Try the upload again."));
      }
      let resolveTracked: (succeeded: boolean) => void = () => {};
      const tracked = new Promise<boolean>((resolve) => {
        resolveTracked = resolve;
      });
      const insertion: PendingAttachmentInsertion = {
        completion: tracked,
        source: null,
        settle: () => {},
      };
      const settle = (succeeded: boolean) => {
        const pending = pendingAttachmentInsertions.current.get(notePath);
        pending?.delete(insertion);
        if (pending?.size === 0) {
          pendingAttachmentInsertions.current.delete(notePath);
        }
        attachmentUploads.current.delete(tracked);
        window.clearTimeout(timeout);
        resolveTracked(succeeded);
      };
      insertion.settle = settle;
      const pending =
        pendingAttachmentInsertions.current.get(notePath) ?? new Set();
      pending.add(insertion);
      pendingAttachmentInsertions.current.set(notePath, pending);
      const timeout = window.setTimeout(() => {
        showError(`Image insertion timed out in ${notePath}.`);
        settle(false);
      }, 10_000);
      const operation = api
        .saveAttachment(notePath, file)
        .then((source) => {
          insertion.source = source;
          return source;
        })
        .catch((caught) => {
          showError(caught);
          settle(false);
          throw caught;
        });
      attachmentUploads.current.add(tracked);
      return operation;
    },
    [showError],
  );

  /** Closing or switching vaults waits for these, as it does for uploads. */
  const trackAttachmentChange = useCallback(
    async <Result,>(change: Promise<Result>): Promise<Result> => {
      const tracked = change.then(() => true, () => false);
      attachmentUploads.current.add(tracked);
      try {
        return await change;
      } catch (caught) {
        showError(caught);
        throw caught;
      } finally {
        attachmentUploads.current.delete(tracked);
      }
    },
    [showError],
  );

  const discardAttachment = useCallback(
    (notePath: string, source: string, file: File) =>
      trackAttachmentChange(api.discardAttachment(notePath, source, file)),
    [trackAttachmentChange],
  );

  const restoreAttachment = useCallback(
    (notePath: string, source: string, file: File) =>
      trackAttachmentChange(api.restoreAttachment(notePath, source, file)),
    [trackAttachmentChange],
  );

  const completeSafeExit = useCallback(async () => {
    if (closingWindow.current) {
      return;
    }
    closingWindow.current = true;
    if (!await confirmTerminalShutdown("Quit")) {
      closingWindow.current = false;
      return;
    }
    await Promise.all([...criticalOperations.current]);
    if (await beginWorkspaceOperationRef.current()) {
      try {
        await api.prepareExit();
        await shutdownPlugins();
        await api.completeExit();
      } catch (caught) {
        closingWindow.current = false;
        setWorkspaceLock(false);
        showError(caught);
      }
    } else {
      closingWindow.current = false;
      setWorkspaceLock(false);
      setStatus("Close cancelled because a note could not be saved");
    }
  }, [setWorkspaceLock, showError, shutdownPlugins, confirmTerminalShutdown]);

  useEffect(() => {
    let unlistenClose: (() => void) | undefined;
    let unlistenExit: (() => void) | undefined;
    let unlistenFocus: (() => void) | undefined;
    const appWindow = getCurrentWindow();
    void appWindow
      .onCloseRequested(async (event) => {
        event.preventDefault();
        await completeSafeExit();
      })
      .then((cleanup) => {
        unlistenClose = cleanup;
      })
      .catch(showError);
    void listen("denote://exit-requested", () => completeSafeExit())
      .then((cleanup) => {
        unlistenExit = cleanup;
      })
      .catch(showError);
    void appWindow
      .onFocusChanged((event) => {
        if (event.payload) {
          void refreshExternalWorkspaceRef.current().catch(showError);
        }
      })
      .then((cleanup) => {
        unlistenFocus = cleanup;
      })
      .catch(showError);
    return () => {
      unlistenClose?.();
      unlistenExit?.();
      unlistenFocus?.();
    };
  }, [completeSafeExit, showError]);

  const readEditorTab = useCallback(
    async (
      path: string,
      kind: EditorTab["kind"],
      title: string,
      read = api.readNote,
    ): Promise<EditorTab> =>
      kind === "image"
        ? Promise.all([read(path), api.readImageDataUrl(path)]).then(
            ([document, imageDataUrl]) => ({
              path,
              title,
              kind: "image" as const,
              content: document.content,
              savedContent: document.content,
              savedHash: document.contentHash,
              encoding: document.encoding,
              lineEnding: document.lineEnding,
              placeholder: false,
              groupId: null,
              navigationHistory: [path],
              navigationIndex: 0,
              imageDataUrl,
              rawEditing: false,
              readOnly: false,
              editorRevision: 0,
              stats: document.stats,
              editRecorded: false,
              saveState: "saved" as const,
            }),
          )
        : kind === "pdf"
          ? api.readPdf(path).then((document) => ({
              path,
              title,
              kind: "pdf" as const,
              content: "",
              savedContent: "",
              savedHash: document.contentHash,
              encoding: "base64" as const,
              lineEnding: "lf" as const,
              placeholder: false,
              groupId: null,
              navigationHistory: [path],
              navigationIndex: 0,
              pdfData: decodeBase64Bytes(document.dataBase64),
              pdfViewState: defaultPdfViewState(),
              rawEditing: false,
              readOnly: true,
              editorRevision: 0,
              stats: document.stats,
              editRecorded: false,
              saveState: "saved" as const,
            }))
          : read(path).then((document) => ({
            path,
            title,
            kind,
            content: document.content,
            savedContent: document.content,
            savedHash: document.contentHash,
            encoding: document.encoding,
            lineEnding: document.lineEnding,
            placeholder: false,
            groupId: null,
            navigationHistory: [path],
            navigationIndex: 0,
            rawEditing: false,
            readOnly: false,
            editorRevision: 0,
            stats: document.stats,
            editRecorded: false,
            saveState: "saved" as const,
            })),
    [],
  );

  const openFileNow = useCallback(
    async (
      path: string,
      anchor: string | null | undefined,
      paneId: string,
      request: number,
      transientErrors: boolean,
    ) => {
      if (!workspace || workspaceLockedRef.current) {
        return;
      }
      if (!openRequestCurrent(paneId, request)) {
        return;
      }
      const existing = tabsRef.current.find((tab) => tab.path === path);
      if (existing) {
        setHeadingNavigation(
          anchor ? { path, anchor } : null,
        );
        activateTab(path);
        return;
      }
      const targetPane = paneStateRef.current.panes.find(
        (pane) => pane.id === paneId,
      );
      if (!targetPane) {
        return;
      }
      const replacePath = targetPane.activePath;
      const node = findNode(workspace.tree, path);
      const pathKind = kindFromPath(path);
      const kind = pathKind === "pdf" ? pathKind : (node?.kind ?? pathKind);
      const reportError = transientErrors ? showLinkError : showError;
      if (kind === "folder") {
        reportError(`Unable to find ${path}`);
        return;
      }
      const title = node?.name ?? path.split("/").slice(-1)[0] ?? path;
      const generation = vaultGeneration.current;
      setStatus(`Opening ${title}…`);
      let workspaceOperationStarted = false;
      try {
        await beginFileOpenOperation(replacePath);
        workspaceOperationStarted = true;
        if (!openRequestCurrent(paneId, request)) {
          return;
        }
        const tab = await readEditorTab(path, kind, title);
        if (
          generation !== vaultGeneration.current ||
          !openRequestCurrent(paneId, request)
        ) {
          releaseEditorTabPdf(tab);
          return;
        }
        setHeadingNavigation(
          anchor ? { path, anchor } : null,
        );
        const latestPane = paneStateRef.current.panes.find(
          (pane) => pane.id === paneId,
        );
        const replacedTab = latestPane?.tabs.find(
          (candidate) => candidate.path === replacePath,
        );
        const placementAddsTab =
          replacedTab === undefined || tabHasUnsavedChanges(replacedTab);
        if (
          placementAddsTab &&
          tabsRef.current.length >= MAX_TAB_SESSION_TABS
        ) {
          releaseEditorTabPdf(tab);
          reportError(
            `Close a tab before opening ${title}; the ${MAX_TAB_SESSION_TABS}-tab limit is reached.`,
          );
          return;
        }
        const shouldCancelReplacedPath =
          replacedTab !== undefined && !tabHasUnsavedChanges(replacedTab);
        commitPaneState((current) => ({
          ...current,
          focusedPaneId: paneId,
          panes: updatePane(current.panes, paneId, (pane) => ({
            ...pane,
            tabs: placeOpenedTab(pane.tabs.map((entry) => {
              const position = codeCursorPositions.current.get(entry.path);
              return entry.path === replacePath && position ? recordTabCursor(entry, position) : entry;
            }), replacePath, tab),
            activePath: path,
          })),
        }));
        if (shouldCancelReplacedPath) {
          releaseEditorTabPdf(replacedTab);
        }
        dispatchErrors({
          type: "retain-markdown-paths",
          paths: tabReferencedPaths(tabsRef.current),
        });
        if (replacePath && shouldCancelReplacedPath) {
          cancelPendingPath(replacePath);
        }
        setSelectedPath(path);
        setStatus(`Opened ${title}`);
        setWorkspace((current) =>
          current
            ? withRecentlyOpened(
                current,
                path,
                title,
                tab.stats?.lastOpenedAt ?? null,
              )
            : current,
        );
        searchIndex.current.recordOpen(
          path,
          tab.stats?.lastOpenedAt ?? null,
        );
        setSearchDocumentBatch((current) => current?.generation === vaultGeneration.current
          ? { generation: current.generation, batch: searchDocuments.current.recordOpen(path, tab.stats?.lastOpenedAt ?? null) }
          : current);
      } catch (caught) {
        if (generation === vaultGeneration.current) {
          const snapshot = await refreshAndReindex();
          if (snapshot && !findNode(snapshot.tree, path)) {
            setStatus(`${title} is no longer in this vault. Refreshed files.`);
          } else {
            reportError(caught);
          }
        }
      } finally {
        if (workspaceOperationStarted) {
          setWorkspaceLock(false);
        }
      }
    },
    [
      activateTab,
      beginFileOpenOperation,
      cancelPendingPath,
      commitPaneState,
      openRequestCurrent,
      readEditorTab,
      refreshAndReindex,
      setWorkspaceLock,
      showError,
      showLinkError,
      workspace,
    ],
  );

  const openFileInPane = useCallback(
    (
      path: string,
      paneId: string,
      anchor?: string | null,
      transientErrors = false,
    ): Promise<void> => {
      const request = nextOpenRequest(paneId);
      const operation = openFileQueue.current.then(() =>
        openFileNow(path, anchor, paneId, request, transientErrors),
      );
      openFileQueue.current = operation;
      return operation;
    },
    [nextOpenRequest, openFileNow],
  );

  const openFile = useCallback(
    (
      path: string,
      anchor?: string | null,
      transientErrors = false,
    ): Promise<void> =>
      openFileInPane(
        path,
        paneStateRef.current.focusedPaneId,
        anchor,
        transientErrors,
      ),
    [openFileInPane],
  );

  const openCodeLocation = useCallback(async (location: PluginCodeLocation) => {
    if (!workspace || !isCodePath(location.path, false) || !isCodeRange(location.range)) {
      throw new Error("Code navigation requires a safe vault-relative file and source position.");
    }
    const generation = vaultGeneration.current;
    const originPane = focusedPaneOf(paneStateRef.current);
    const origin = originPane.tabs.find((tab) => tab.path === originPane.activePath);
    const captured = origin ? recordTabCursor(origin,
      codeCursorPositions.current.get(origin.path) ?? origin.cursorPosition ?? { line: 0, character: 0 }) : null;
    await openFile(location.path);
    if (generation !== vaultGeneration.current || activePathRef.current !== location.path) {
      throw new Error("Code navigation was cancelled or the target file could not be opened.");
    }
    const position = location.range.start;
    commitPaneState((state) => ({
      ...state, panes: state.panes.map((pane) => ({
        ...pane, tabs: pane.tabs.map((tab) => {
          if (tab.path !== location.path) return tab;
          if (!captured || captured.placeholder || captured.transient) return recordTabCursor(tab, position);
          if (captured.path === tab.path) return pushTabLocation({
            ...tab, navigationHistory: captured.navigationHistory, navigationIndex: captured.navigationIndex,
            navigationPositions: captured.navigationPositions, cursorPosition: captured.cursorPosition,
          }, position);
          const inherited = placeOpenedTab([captured], captured.path, tab, false)[0];
          return recordTabCursor({ ...inherited, groupId: tab.groupId }, position);
        }),
      })),
    }));
    setSourceNavigation({ path: location.path, request: ++sourceNavigationSequence.current,
      line: position.line + 1, column: position.character + 1 });
  }, [workspace, openFile, commitPaneState]);

  const openSearchResult = useCallback(
    async (result: SearchResult) => {
      await openFile(result.document.path);
      if (
        activePathRef.current !== result.document.path ||
        result.match === null
      ) {
        setSearchNavigation(null);
        return;
      }
      setSearchNavigation({
        path: result.document.path,
        request: ++searchNavigationRequest.current,
        from: result.match.from,
        to: result.match.to,
        text: result.document.content.slice(result.match.from, result.match.to),
      });
    },
    [openFile],
  );

  const openFileInNewTab = useCallback(
    async (path: string) => {
      const existing = tabsRef.current.find((tab) => tab.path === path);
      if (existing) {
        activateTab(path);
        setStatus(`${existing.title} is already open`);
        return;
      }
      createNewTab();
      await openFile(path);
    },
    [activateTab, createNewTab, openFile],
  );

  const focusTabControl = useCallback((path: string) => {
    window.setTimeout(() => {
      document
        .querySelector<HTMLButtonElement>(
          `[data-tab-path="${CSS.escape(path)}"]`,
        )
        ?.focus();
    }, 0);
  }, []);

  const openNoteGraphInTab = useCallback(
    (
      provider: PluginNoteGraphContribution,
      notePath: string | null,
    ) => {
      const path = noteGraphTabPath(provider.pluginId, provider.id);
      const current = paneStateRef.current;
      const existingPane = findPaneByPath(current.panes, path);
      if (existingPane) {
        nextOpenRequest(existingPane.id);
        commitPaneState((state) => ({
          ...state,
          focusedPaneId: existingPane.id,
          panes: updatePane(state.panes, existingPane.id, (pane) => ({
            ...pane,
            tabs: pane.tabs.map((tab) =>
              tab.path === path && tab.noteGraph
                ? {
                    ...tab,
                    noteGraph: {
                      ...tab.noteGraph,
                      notePath: notePath ?? tab.noteGraph.notePath,
                    },
                  }
                : tab,
            ),
            activePath: path,
          })),
        }));
      } else {
        const targetPane = focusedPaneOf(current);
        const active = targetPane.tabs.find(
          (tab) => tab.path === targetPane.activePath,
        );
        const replacePlaceholder = active?.placeholder === true;
        if (
          !replacePlaceholder &&
          tabsRef.current.length >= MAX_TAB_SESSION_TABS
        ) {
          showError(
            `Close a tab before opening ${provider.title}; the ${MAX_TAB_SESSION_TABS}-tab limit is reached.`,
          );
          return;
        }
        const tab: EditorTab = {
          path,
          title: provider.title,
          kind: "text",
          content: "",
          savedContent: "",
          encoding: "utf8",
          lineEnding: "lf",
          placeholder: false,
          groupId: null,
          navigationHistory: [path],
          navigationIndex: 0,
          rawEditing: false,
          readOnly: true,
          editorRevision: 0,
          editRecorded: false,
          saveState: "saved",
          transient: "note-graph",
          noteGraph: {
            pluginId: provider.pluginId,
            providerId: provider.id,
            notePath,
          },
        };
        nextOpenRequest(targetPane.id);
        commitPaneState((state) => ({
          ...state,
          focusedPaneId: targetPane.id,
          panes: updatePane(state.panes, targetPane.id, (pane) => ({
            ...pane,
            tabs: replacePlaceholder
              ? pane.tabs.map((candidate) =>
                  candidate.path === pane.activePath ? tab : candidate,
                )
              : [...pane.tabs, tab],
            activePath: path,
          })),
        }));
      }
      showSidebarView("files");
      setSelectedPath(null);
      setStatus(`Opened ${provider.title} in a tab`);
      focusTabControl(path);
    },
    [
      commitPaneState,
      focusTabControl,
      nextOpenRequest,
      showError,
      showSidebarView,
    ],
  );

  const openNoteFromGraphTab = useCallback(
    async (graphPath: string, notePath: string) => {
      const existing = tabsRef.current.find((tab) => tab.path === notePath);
      if (
        !existing &&
        tabsRef.current.length >= MAX_TAB_SESSION_TABS
      ) {
        showError(
          `Close a tab before opening ${notePath}; the ${MAX_TAB_SESSION_TABS}-tab limit is reached.`,
        );
        return;
      }
      commitPaneState((state) => ({
        ...state,
        panes: state.panes.map((pane) => ({
          ...pane,
          tabs: pane.tabs.map((tab) =>
            tab.path === graphPath && tab.noteGraph
              ? {
                  ...tab,
                  noteGraph: {
                    ...tab.noteGraph,
                    notePath,
                  },
                }
              : tab,
          ),
        })),
      }));
      await openFileInNewTab(notePath);
      focusTabControl(notePath);
    },
    [
      commitPaneState,
      focusTabControl,
      openFileInNewTab,
      showError,
    ],
  );

  const showNoteGraph = useCallback(
    (pluginId: string, providerId: string) => {
      const path = noteGraphTabPath(pluginId, providerId);
      if (findPaneByPath(paneStateRef.current.panes, path)) {
        showSidebarView("files");
        activateTab(path);
        focusTabControl(path);
        return;
      }
      setActivePluginSidebar(null);
      setActiveSourceControlProvider(null);
      setActiveCalendar(null);
      setActiveTaskList(null);
      setActiveReminder(null);
      setActiveTimeTracking(null);
      setActiveNoteGraph({ pluginId, providerId });
    },
    [activateTab, focusTabControl, showSidebarView],
  );

  const showCalendar = useCallback((pluginId: string, providerId: string) => {
    setActivePluginSidebar(null);
    setActiveSourceControlProvider(null);
    setActiveNoteGraph(null);
    setActiveTaskList(null);
    setActiveReminder(null);
    setActiveTimeTracking(null);
    setActiveCalendar({ pluginId, providerId });
  }, []);

  const showTaskList = useCallback((pluginId: string, providerId: string) => {
    setActivePluginSidebar(null);
    setActiveSourceControlProvider(null);
    setActiveNoteGraph(null);
    setActiveCalendar(null);
    setActiveReminder(null);
    setActiveTimeTracking(null);
    setActiveTaskList({ pluginId, providerId });
  }, []);

  const showReminder = useCallback((pluginId: string, providerId: string) => {
    setActivePluginSidebar(null);
    setActiveSourceControlProvider(null);
    setActiveNoteGraph(null);
    setActiveCalendar(null);
    setActiveTaskList(null);
    setActiveTimeTracking(null);
    setActiveReminder({ pluginId, providerId });
  }, []);

  const showTimeTracking = useCallback((pluginId: string, providerId: string, mode?: PluginClockMode) => {
    showSidebarView("files");
    const notes = timeTrackersRef.current.find((provider) => provider.pluginId === pluginId);
    setActiveTimeTracking({ pluginId, providerId: notes?.id ?? providerId });
    const selected = mode ?? clockModeRef.current;
    setClockMode(selected === "notes" && !notes ? "timer" : selected);
  }, [showSidebarView]);

  const navigateTabHistory = useCallback(
    (direction: -1 | 1): Promise<void> => {
      const paneId = paneStateRef.current.focusedPaneId;
      const request = nextOpenRequest(paneId);
      const operation = openFileQueue.current.then(async () => {
        if (!workspace || workspaceLockedRef.current) {
          return;
        }
        const pane = paneStateRef.current.panes.find(
          (candidate) => candidate.id === paneId,
        );
        const currentTab = pane?.tabs.find(
          (tab) => tab.path === pane.activePath,
        );
        const position = currentTab ? codeCursorPositions.current.get(currentTab.path) : undefined;
        const current = currentTab && position ? recordTabCursor(currentTab, position) : currentTab;
        if (!pane || !current || current.placeholder) {
          return;
        }
        if (
          tabHasUnsavedChanges(current) ||
          current.diskState !== undefined ||
          pendingAttachmentInsertions.current.has(current.path)
        ) {
          setStatus(
            current.diskState
              ? "Settle the current file before navigating"
              : "Wait for the current file to finish saving before navigating",
          );
          return;
        }
        const target = tabHistoryTarget(current, direction);
        if (!target || !openRequestCurrent(paneId, request)) {
          return;
        }
        const otherPane = findPaneByPath(
          paneStateRef.current.panes,
          target.path,
        );
        if (otherPane && otherPane.id !== paneId) {
          commitPaneState((state) => ({
            ...state,
            panes: state.panes.map((entry) => entry.id === otherPane.id ? {
              ...entry, tabs: entry.tabs.map((tab) => tab.path === target.path ?
                { ...restoreTabHistoryTarget(current, tab, target.index), groupId: tab.groupId } : tab),
            } : entry),
          }));
          activateTab(target.path);
          if (target.position) setSourceNavigation({ path: target.path, request: ++sourceNavigationSequence.current,
            line: target.position.line + 1, column: target.position.character + 1 });
          return;
        }
        if (target.path === current.path) {
          commitPaneState((state) => ({
            ...state, panes: updatePane(state.panes, paneId, (entry) => ({
              ...entry, tabs: entry.tabs.map((tab) => tab.path === current.path ? restoreTabHistoryTarget(current, tab, target.index) : tab),
            })),
          }));
          if (target.position) setSourceNavigation({ path: target.path, request: ++sourceNavigationSequence.current,
            line: target.position.line + 1, column: target.position.character + 1 });
          return;
        }
        const node = findNode(workspace.tree, target.path);
        const pathKind = kindFromPath(target.path);
        const kind =
          pathKind === "pdf" ? pathKind : (node?.kind ?? pathKind);
        if (kind === "folder") {
          return;
        }
        const title =
          node?.name ??
          target.path.split("/").slice(-1)[0] ??
          target.path;
        const generation = vaultGeneration.current;
        let workspaceOperationStarted = false;
        try {
          await beginFileOpenOperation(current.path);
          workspaceOperationStarted = true;
          if (!openRequestCurrent(paneId, request)) {
            return;
          }
          const latestPane = paneStateRef.current.panes.find(
            (candidate) => candidate.id === paneId,
          );
          const latestCurrent = latestPane?.tabs.find(
            (tab) => tab.path === current.path,
          );
          if (!latestPane || !latestCurrent) {
            return;
          }
          if (tabHasUnsavedChanges(latestCurrent)) {
            setStatus("Wait for the current file to finish saving before navigating");
            return;
          }
          const existing = latestPane.tabs.find(
            (tab) => tab.path === target.path,
          );
          const loaded =
            existing ?? (await readEditorTab(target.path, kind, title));
          const opened = restoreTabHistoryTarget(
            position ? recordTabCursor(latestCurrent, position) : latestCurrent,
            loaded,
            target.index,
          );
          if (
            generation !== vaultGeneration.current ||
            !openRequestCurrent(paneId, request)
          ) {
            if (!existing) {
              releaseEditorTabPdf(loaded);
            }
            return;
          }
          const displaced = existing
            ? placeOpenedTab(
                [existing],
                existing.path,
                latestCurrent,
                false,
              )[0]
            : null;
          commitPaneState((state) => ({
            ...state,
            focusedPaneId: paneId,
            panes: updatePane(state.panes, paneId, (candidate) => ({
              ...candidate,
              tabs: tabsInVisualOrder(
                candidate.tabs.map((tab) =>
                  tab.path === current.path
                    ? opened
                    : displaced && existing && tab.path === existing.path
                      ? displaced
                      : tab,
                ),
              ),
              activePath: target.path,
            })),
          }));
          if (!existing) {
            releaseEditorTabPdf(latestCurrent);
            cancelPendingPath(current.path);
          }
          setSelectedPath(target.path);
          if (target.position) setSourceNavigation({ path: target.path, request: ++sourceNavigationSequence.current,
            line: target.position.line + 1, column: target.position.character + 1 });
          setStatus(`Opened ${title}`);
          setWorkspace((value) =>
            value
              ? withRecentlyOpened(
                  value,
                  target.path,
                  title,
                  opened.stats?.lastOpenedAt ?? null,
                )
              : value,
          );
          searchIndex.current.recordOpen(
            target.path,
            opened.stats?.lastOpenedAt ?? null,
          );
          setSearchDocumentBatch((current) => current?.generation === vaultGeneration.current
            ? { generation: current.generation, batch: searchDocuments.current.recordOpen(target.path, opened.stats?.lastOpenedAt ?? null) }
            : current);
        } catch (caught) {
          if (generation === vaultGeneration.current) {
            showError(caught);
          }
        } finally {
          if (workspaceOperationStarted) {
            setWorkspaceLock(false);
          }
        }
      });
      openFileQueue.current = operation;
      return operation;
    },
    [
      activateTab,
      beginFileOpenOperation,
      cancelPendingPath,
      commitPaneState,
      nextOpenRequest,
      openRequestCurrent,
      readEditorTab,
      setWorkspaceLock,
      showError,
      workspace,
    ],
  );

  useEffect(() => {
    const session = pendingTabSession.current;
    if (
      !session ||
      !workspace ||
      workspaceLocked ||
      (workspace.encryption.enabled && !workspace.encryption.unlocked)
    ) {
      return;
    }
    pendingTabSession.current = null;
    const generation = vaultGeneration.current;
    const upgraded = upgradeTabSession(session);
    const requests = new Map(
      upgraded.panes.map((pane) => [pane.id, nextOpenRequest(pane.id)]),
    );
    const stale = () =>
      generation !== vaultGeneration.current ||
      [...requests].some(([paneId, request]) => !openRequestCurrent(paneId, request));
    void (async () => {
      await acquireWorkspaceLock();
      try {
        const restored: EditorTab[] = [];
        const seen = new Set<string>();
        for (const saved of upgraded.panes.flatMap((pane) => pane.tabs)) {
          if (stale()) {
            for (const tab of restored) {
              releaseEditorTabPdf(tab);
            }
            return;
          }
          if (seen.has(saved.path)) {
            continue;
          }
          seen.add(saved.path);
          const node = findNode(workspace.tree, saved.path);
          const pathKind = kindFromPath(saved.path);
          const kind =
            pathKind === "pdf" ? pathKind : (node?.kind ?? pathKind);
          if (kind === "folder") {
            continue;
          }
          const title =
            node?.name ?? saved.path.split("/").slice(-1)[0] ?? saved.path;
          try {
            restored.push(await readEditorTab(saved.path, kind, title));
          } catch (caught) {
            console.warn(`Unable to restore ${saved.path}:`, caught);
          }
        }
        if (stale()) {
          for (const tab of restored) {
            releaseEditorTabPdf(tab);
          }
          return;
        }
        const restoredState = applyPaneSessionState(restored, session);
        commitPaneState(() => restoredState);
        const activePath = focusedPaneOf(restoredState).activePath;
        setSelectedPath(activePath);
        setStatus(
          `Restored ${restored.length} tab${restored.length === 1 ? "" : "s"}` +
            (restoredState.panes.length > 1
              ? ` in ${restoredState.panes.length} panes`
              : ""),
        );
      } catch (caught) {
        showError(caught);
      } finally {
        restoringTabSession.current = false;
        setWorkspaceLock(false);
      }
    })();
  }, [
    acquireWorkspaceLock,
    commitPaneState,
    nextOpenRequest,
    openRequestCurrent,
    readEditorTab,
    setWorkspaceLock,
    showError,
    workspace,
    workspaceLocked,
  ]);

  const openKnownVaultFile = useCallback(
    async (file: KnownVaultFile) => {
      if (file.current && workspace) {
        if (workspace.encryption.enabled && !workspace.encryption.unlocked) {
          pendingWorkspaceFile.current = {
            vaultPath: workspace.vaultPath,
            path: file.path,
          };
          return;
        }
        await openFile(file.path);
        return;
      }
      await switchKnownVault(file.vaultId, file.path);
    },
    [openFile, switchKnownVault, workspace],
  );

  const openAppLink = useCallback(
    async (uri: string) => {
      const resolution = await api.resolveAppLink(uri);
      if (resolution.status === "known") {
        if (workspace?.vaultPath === resolution.vaultPath) {
          if (
            workspace.encryption.enabled &&
            !workspace.encryption.unlocked
          ) {
            pendingWorkspaceFile.current = {
              vaultPath: resolution.vaultPath,
              path: resolution.path,
            };
            setStatus("Unlock this vault to open the linked file");
            return;
          }
          await openFile(resolution.path);
          return;
        }
        await switchKnownVault(resolution.vaultId, resolution.path);
        return;
      }

      if (!await confirmTerminalShutdown("Switch vaults")) return;
      setInitializing(true);
      try {
        if (!(await beginWorkspaceOperationRef.current())) {
          setStatus("App link cancelled because a note could not be saved");
          return;
        }
        const imported = await api.importAppLinkVault(uri);
        if (!imported) {
          setStatus("App link cancelled; no vault folder was selected");
          return;
        }
        const pendingFile = {
          vaultPath: imported.snapshot.vaultPath,
          path: imported.path,
        };
        pendingWorkspaceFile.current = pendingFile;
        vaultGeneration.current += 1;
        try {
          await loadWorkspace(imported.snapshot, true);
        } catch (caught) {
          if (pendingWorkspaceFile.current === pendingFile) {
            pendingWorkspaceFile.current = null;
          }
          throw caught;
        }
      } finally {
        setInitializing(false);
        setWorkspaceLock(false);
      }
    },
    [loadWorkspace, openFile, setWorkspaceLock, switchKnownVault, workspace, confirmTerminalShutdown],
  );
  appLinkHandlerRef.current = openAppLink;

  useEffect(() => {
    if (!appLinksReady) {
      return;
    }
    let disposed = false;
    let stopListening: (() => void) | undefined;
    void listenForAppLinks(
      (uri) => appLinkHandlerRef.current(uri),
      showError,
    )
      .then((stop) => {
        if (disposed) {
          stop();
        } else {
          stopListening = stop;
        }
      })
      .catch(showError);
    return () => {
      disposed = true;
      stopListening?.();
    };
  }, [appLinksReady, showError]);

  useEffect(() => {
    const pendingFile = pendingWorkspaceFile.current;
    if (
      pendingFile &&
      workspace &&
      !workspaceLocked &&
      pendingFile.vaultPath === workspace.vaultPath &&
      (!workspace.encryption.enabled || workspace.encryption.unlocked)
    ) {
      pendingWorkspaceFile.current = null;
      void openFile(pendingFile.path);
      return;
    }
    const welcomePath = pendingWelcomePage.current;
    if (
      !welcomePath ||
      !workspace ||
      (workspace.encryption.enabled && !workspace.encryption.unlocked)
    ) {
      return;
    }
    pendingWelcomePage.current = null;
    void openFile(welcomePath);
  }, [openFile, workspace, workspaceLocked]);

  const changeTabContent = useCallback(
    (path: string, content: string) => {
      const currentTab = tabsRef.current.find(
        (candidate) => candidate.path === path,
      );
      if (
        !currentTab ||
        currentTab.readOnly ||
        (currentTab.kind === "image" && !currentTab.rawEditing)
      ) {
        return;
      }
      const pendingInsertions = pendingAttachmentInsertions.current.get(path);
      if (workspaceLockedRef.current && !pendingInsertions) {
        return;
      }
      const shouldRecordEdit =
        content !== currentTab.savedContent && !currentTab.editRecorded;
      commitTabs((current) =>
        current.map((tab) =>
          tab.path === path
            ? {
                ...tab,
                content,
                sanitizeAttempt: undefined,
                saveState:
                  content === tab.savedContent ? "saved" : ("dirty" as const),
                editRecorded:
                  content === tab.savedContent
                    ? false
                    : tab.editRecorded || shouldRecordEdit,
              }
            : tab,
        ),
      );
      if (shouldRecordEdit) {
        const editTask = api
          .recordEdit(path)
          .then((stats) => {
            commitTabs((current) =>
              current.map((tab) =>
                tab.path === path ? { ...tab, stats } : tab,
              ),
            );
            return true;
          })
          .catch((caught) => {
            // Statistics do not matter while the file itself is in question.
            if (!tabsRef.current.some((tab) => tab.path === path && tab.diskState)) {
              showError(caught);
            }
            return false;
          });
        editQueues.current.set(path, editTask);
        void editTask.finally(() => {
          if (editQueues.current.get(path) === editTask) {
            editQueues.current.delete(path);
          }
        });
      }
      for (const insertion of [...(pendingInsertions ?? [])]) {
        if (insertion.source && content.includes(insertion.source)) {
          insertion.settle(true);
        }
      }
      const existingTimer = saveTimers.current.get(path);
      if (existingTimer) {
        window.clearTimeout(existingTimer);
      }
      if (content === currentTab.savedContent) {
        saveTimers.current.delete(path);
        void drafts.forget(path);
        return;
      }
      const timer = window.setTimeout(() => {
        saveTimers.current.delete(path);
        void saveTab(path, content);
      }, 800);
      saveTimers.current.set(path, timer);
    },
    [commitTabs, drafts, saveTab, showError],
  );

  /** Rewrites one Markdown note through its open tab, or on disk when it is closed. */
  const updateNoteSource = useCallback(
    ({ path, reason, assertCurrent, update, savedStatus, prepare }: {
      path: string;
      reason: string;
      assertCurrent: () => void;
      update: (source: string) => string | Promise<string>;
      savedStatus: string;
      prepare?: () => Promise<void>;
    }): Promise<void> => {
      const openTab = () =>
        tabsRef.current.find((candidate) => candidate.path === path) ?? null;
      const previous = saveQueues.current.get(path) ?? Promise.resolve(true);
      const operation = previous.then(async (settled) => {
        if (!settled) {
          throw new Error(`Save ${path} before changing it here.`);
        }
        assertCurrent();
        await prepare?.();
        assertCurrent();
        const tab = openTab();
        if (tab && (tab.kind !== "markdown" || tab.encoding !== "utf8" || tab.readOnly)) {
          throw new Error(`${path} is not an editable UTF-8 Markdown note.`);
        }
        const document = tab ? null : await api.readNote(path);
        assertCurrent();
        const source = openTab()?.content ?? document?.content;
        if (source === undefined) {
          throw new Error(`Unable to read ${path}.`);
        }
        const next = await update(source);
        assertCurrent();
        const current = openTab();
        if (current) {
          if (current.content !== source) {
            throw new Error(`${path} changed in the meantime. Try again.`);
          }
          changeTabContent(path, next);
          if (openTab()?.content !== next) {
            throw new Error(`${path} could not be changed right now. Try again.`);
          }
          return;
        }
        if (!document) {
          throw new Error(`${path} closed in the meantime. Try again.`);
        }
        if (next === source) return;
        const outcome = await api.saveNote(
          path,
          next,
          document.encoding,
          document.lineEnding,
          reason,
          document.contentHash,
        );
        assertCurrent();
        setStatus(outcome.changed ? savedStatus : "No changes");
        scheduleIndexRebuild([path]);
      });
      const queue = operation.then(
        () => true,
        () => false,
      );
      saveQueues.current.set(path, queue);
      void queue.finally(() => {
        if (saveQueues.current.get(path) === queue) {
          saveQueues.current.delete(path);
        }
      });
      return operation;
    },
    [changeTabContent, scheduleIndexRebuild],
  );

  const toggleTaskListItem = useCallback(
    (
      provider: PluginTaskListContribution,
      task: PluginTaskListItem,
      checked: boolean,
    ): Promise<void> => {
      if (!workspace) {
        return Promise.reject(new Error("No vault is open."));
      }
      const expectedVaultPath = workspace.vaultPath;
      const expectedGeneration = vaultGeneration.current;
      const providerAvailable = () =>
        taskListsRef.current.some(
          (candidate) =>
            candidate.pluginId === provider.pluginId &&
            candidate.id === provider.id,
        );
      const assertCurrent = () => {
        if (
          vaultGeneration.current !== expectedGeneration ||
          workspaceVaultPathRef.current !== expectedVaultPath ||
          workspaceLockedRef.current ||
          !providerAvailable()
        ) {
          throw new Error(
            "The task action expired after a vault or plugin change.",
          );
        }
      };
      return updateNoteSource({
        path: task.path,
        reason: "task toggle",
        assertCurrent,
        update: async (source) => {
          const result = await pluginController.toggleTaskListItem(
            provider.pluginId,
            provider.id,
            { path: task.path, source, locator: task.locator, checked },
          );
          assertCurrent();
          if (result.status === "conflict") {
            throw taskToggleConflict(task.path, result.reason);
          }
          if (!verifyTaskToggleDelta(source, result.source, task.locator, checked)) {
            throw new Error(
              "The task plugin proposed more than one checkbox-marker change. No file was changed.",
            );
          }
          return result.source;
        },
        savedStatus: "Task updated",
      });
    },
    [pluginController.toggleTaskListItem, updateNoteSource, workspace],
  );

  const updateTabLanguageOverride = useCallback(
    (path: string, languageOverride: SourceLanguageOverride) => {
      commitTabs((current) =>
        current.map((tab) =>
          tab.path === path ? { ...tab, languageOverride } : tab,
        ),
      );
    },
    [commitTabs],
  );

  const updatePdfViewState = useCallback(
    (path: string, pdfViewState: PdfViewState) => {
      commitTabs((current) =>
        current.map((tab) =>
          tab.path === path && tab.kind === "pdf"
            ? { ...tab, pdfViewState }
            : tab,
        ),
      );
    },
    [commitTabs],
  );

  const updateStructuredViewState = useCallback(
    (
      path: string,
      pluginId: string,
      viewerId: string,
      expandedNodeIds: string[],
    ) => {
      commitTabs((current) =>
        current.map((tab) =>
          tab.path === path
            ? {
                ...tab,
                structuredViewState: {
                  pluginId,
                  viewerId,
                  expandedNodeIds,
                },
              }
            : tab,
        ),
      );
    },
    [commitTabs],
  );

  const closeTabs = useCallback(
    async (paths: string[]) => {
      const closing = new Set(paths);
      if (closing.size === 0 || workspaceLockedRef.current) {
        return;
      }
      invalidateOpenRequests();
      try {
        if (!(await beginWorkspaceOperation())) {
          return;
        }
        const closingTabs = tabsRef.current.filter((tab) =>
          closing.has(tab.path),
        );
        const unsaved = closingTabs.filter(tabHasUnsavedChanges);
        if (
          unsaved.length > 0 &&
          !(await requestConfirmation({
            title: unsaved.length === 1 ? "Discard draft" : "Discard drafts",
            message: `${unsaved.map((tab) => tab.path).join(", ")} could not be saved. Closing discards what you typed there since the last save.`,
            confirmLabel: "Discard",
            dangerous: true,
          }))
        ) {
          return;
        }
        for (const tab of unsaved) {
          await drafts.forget(tab.path);
        }
        const closedActivePath =
          activePathRef.current && closing.has(activePathRef.current)
            ? activePathRef.current
            : null;
        commitPaneState((current) => ({
          ...current,
          panes: removePaneTabs(
            current.panes,
            (path) => closing.has(path),
            false,
          ).panes,
        }));
        for (const tab of closingTabs) {
          releaseEditorTabPdf(tab);
        }
        dispatchErrors({
          type: "retain-markdown-paths",
          paths: tabReferencedPaths(tabsRef.current),
        });
        for (const path of closing) {
          cancelPendingPath(path);
        }
        if (closedActivePath) {
          const nextPath = activePathRef.current;
          setSelectedPath(
            tabsRef.current.find((tab) => tab.path === nextPath)?.placeholder
              ? null
              : nextPath,
          );
          window.setTimeout(() => {
            if (nextPath) {
              document
                .querySelector<HTMLButtonElement>(
                  `[data-tab-path="${CSS.escape(nextPath)}"]`,
                )
                ?.focus();
            } else {
              document
                .querySelector<HTMLButtonElement>(".file-tree__row")
                ?.focus();
            }
          }, 0);
        }
      } catch (caught) {
        showError(caught);
      } finally {
        setWorkspaceLock(false);
      }
    },
    [
      beginWorkspaceOperation,
      cancelPendingPath,
      commitPaneState,
      drafts,
      invalidateOpenRequests,
      requestConfirmation,
      setWorkspaceLock,
      showError,
    ],
  );

  const closeTab = useCallback(
    async (path: string) => {
      const tab = tabsRef.current.find((candidate) => candidate.path === path);
      const detail = tab?.sourceControlDiff;
      if (!detail) {
        await closeTabs([path]);
        return;
      }
      commitPaneState((current) => ({
        ...current,
        panes: removePaneTabs(
          current.panes,
          (candidate) => candidate === path,
          false,
        ).panes,
      }));
      setSelectedPath(null);
      try {
        await runPluginSourceControlAction(
          detail.pluginId,
          detail.providerId,
          {
            id: detail.source.kind === "commit" ? "close-commit" : "close-diff",
          },
          workspace?.vaultPath ?? "",
        );
      } catch (caught) {
        showError(caught);
      }
    },
    [
      closeTabs,
      commitPaneState,
      pluginController,
      showError,
      workspace?.vaultPath,
    ],
  );

  const moveTabToPane = useCallback(
    (path: string, paneId: string, beforePath: string | null = null) => {
      const current = paneStateRef.current;
      const source = findPaneByPath(current.panes, path);
      const targetIndex = current.panes.findIndex(
        (pane) => pane.id === paneId,
      );
      if (!source || targetIndex < 0 || source.id === paneId) {
        return;
      }
      nextOpenRequest(source.id);
      nextOpenRequest(paneId);
      commitPaneState((state) => ({
        ...state,
        focusedPaneId: paneId,
        panes: movePaneTab(state.panes, path, paneId, beforePath),
      }));
      const title =
        tabsRef.current.find((tab) => tab.path === path)?.title ?? path;
      setStatus(`Moved ${title} to pane ${targetIndex + 1}`);
      window.setTimeout(() => {
        document
          .querySelector<HTMLButtonElement>(
            `[data-tab-path="${CSS.escape(path)}"]`,
          )
          ?.focus();
      }, 0);
    },
    [commitPaneState, nextOpenRequest],
  );

  const dockTabAtTarget = useCallback(
    (path: string, target: PaneDockTarget) => {
      const current = paneStateRef.current;
      const source = findPaneByPath(current.panes, path);
      if (!source) {
        return;
      }
      const next = dockTab(current, path, target.paneId, target.position);
      if (next === current) {
        if (
          target.position !== "center" &&
          source.tabs.length > 1 &&
          current.panes.length >= MAX_PANES
        ) {
          showError(`Denote supports up to ${MAX_PANES} panes.`);
        }
        return;
      }
      const title =
        tabsRef.current.find((tab) => tab.path === path)?.title ?? path;
      nextOpenRequest(source.id);
      nextOpenRequest(target.paneId);
      commitPaneState(() => next);
      const paneNumber =
        next.panes.findIndex((pane) => pane.id === next.focusedPaneId) + 1;
      setStatus(
        target.position === "center" || target.position === "tab-strip"
          ? `Moved ${title} to pane ${paneNumber}`
          : `Docked ${title} ${DOCK_POSITION_LABELS[target.position]} as pane ${paneNumber}`,
      );
      window.setTimeout(() => {
        document
          .querySelector<HTMLButtonElement>(
            `[data-tab-path="${CSS.escape(path)}"]`,
          )
          ?.focus();
      }, 0);
    },
    [commitPaneState, nextOpenRequest, showError],
  );

  const handleTabDragStart = useCallback(() => {
    setDockTarget(null);
  }, []);

  const handleTabDragMove = useCallback(
    (_path: string, clientX: number, clientY: number) => {
      const next = paneDockTargetFromPoint(clientX, clientY);
      setDockTarget((current) =>
        sameDockTarget(current, next) ? current : next,
      );
    },
    [],
  );

  const handleTabDragEnd = useCallback(
    (path: string, clientX: number, clientY: number) => {
      const target = paneDockTargetFromPoint(clientX, clientY);
      setDockTarget(null);
      if (!target) {
        return false;
      }
      dockTabAtTarget(path, target);
      return true;
    },
    [dockTabAtTarget],
  );

  const handleTabDragCancel = useCallback(() => {
    setDockTarget(null);
  }, []);

  const reorderTabs = useCallback(
    (sourcePath: string, targetPath: string) => {
      const panes = paneStateRef.current.panes;
      const source = findPaneByPath(panes, sourcePath);
      const target = findPaneByPath(panes, targetPath);
      if (!source || !target) {
        return;
      }
      if (source.id !== target.id) {
        moveTabToPane(sourcePath, target.id, targetPath);
        return;
      }
      const sourceGroupId =
        source.tabs.find((tab) => tab.path === sourcePath)?.groupId ?? null;
      const targetGroupId =
        source.tabs.find((tab) => tab.path === targetPath)?.groupId ?? null;
      commitPanes((current) =>
        updatePane(current, source.id, (pane) => ({
          ...pane,
          tabs: moveTabInLayout(pane.tabs, sourcePath, targetPath),
          groups: pane.groups.map((group) =>
            sourceGroupId !== targetGroupId && group.id === targetGroupId
              ? { ...group, collapsed: false }
              : group,
          ),
        })),
      );
      setStatus("Reordered tabs");
    },
    [commitPanes, moveTabToPane],
  );

  const toggleTabGroup = useCallback(
    (groupId: string) => {
      const pane = findPaneByGroup(paneStateRef.current.panes, groupId);
      if (!pane) {
        return;
      }
      commitPanes((current) =>
        updatePane(current, pane.id, (candidate) => ({
          ...candidate,
          groups: candidate.groups.map((group) =>
            group.id === groupId
              ? { ...group, collapsed: !group.collapsed }
              : group,
          ),
        })),
      );
    },
    [commitPanes],
  );

  const moveTabToGroup = useCallback(
    (path: string, groupId: string | null) => {
      const pane = findPaneByPath(paneStateRef.current.panes, path);
      if (!pane) {
        return;
      }
      commitPanes((current) =>
        updatePane(current, pane.id, (candidate) => ({
          ...candidate,
          tabs: placeTabInGroup(candidate.tabs, path, groupId),
          groups: candidate.groups.map((group) =>
            group.id === groupId ? { ...group, collapsed: false } : group,
          ),
        })),
      );
    },
    [commitPanes],
  );

  const createTabGroup = useCallback(
    async (path: string) => {
      if (tabGroupsRef.current.length >= MAX_TAB_SESSION_GROUPS) {
        showError(
          `A vault can have up to ${MAX_TAB_SESSION_GROUPS} tab groups.`,
        );
        return;
      }
      const name = await requestText({
        title: "Create tab group",
        message: "Choose a name for the new tab group.",
        initialValue: "Group",
        confirmLabel: "Create",
      });
      if (!name) {
        return;
      }
      if ([...name].length > 64) {
        showError("Tab group names must be 64 characters or fewer.");
        return;
      }
      const pane = findPaneByPath(paneStateRef.current.panes, path);
      if (!pane) {
        return;
      }
      const groupId = `group-${Date.now()}-${++tabGroupSequence.current}`;
      commitPanes((current) =>
        updatePane(current, pane.id, (candidate) => ({
          ...candidate,
          tabs: placeTabInGroup(candidate.tabs, path, groupId),
          groups: [...candidate.groups, { id: groupId, name, collapsed: false }],
        })),
      );
      window.setTimeout(() => {
        document
          .querySelector<HTMLButtonElement>(
            `[data-tab-path="${CSS.escape(path)}"]`,
          )
          ?.focus();
      }, 0);
    },
    [commitPanes, requestText, showError],
  );

  const renameTabGroup = useCallback(
    async (groupId: string) => {
      const group = tabGroupsRef.current.find(
        (candidate) => candidate.id === groupId,
      );
      if (!group) {
        return;
      }
      const name = await requestText({
        title: "Rename tab group",
        message: "Choose a new name for this tab group.",
        initialValue: group.name,
        confirmLabel: "Rename",
      });
      if (!name) {
        return;
      }
      if ([...name].length > 64) {
        showError("Tab group names must be 64 characters or fewer.");
        return;
      }
      commitPanes((current) =>
        current.map((pane) => ({
          ...pane,
          groups: pane.groups.map((candidate) =>
            candidate.id === groupId ? { ...candidate, name } : candidate,
          ),
        })),
      );
    },
    [commitPanes, requestText, showError],
  );

  const persistTabSession = useCallback((): Promise<boolean> => {
    if (
      !workspace ||
      restoringTabSession.current ||
      (workspace.encryption.enabled && !workspace.encryption.unlocked)
    ) {
      return Promise.resolve(true);
    }
    const generation = vaultGeneration.current;
    const vaultPath = workspace.vaultPath;
    const session = buildPaneSessionState(paneStateRef.current);
    const write = tabSessionWrite.current
      .then(() => api.saveTabSession(session))
      .then(() => true)
      .catch((caught) => {
        if (
          generation === vaultGeneration.current &&
          workspace.vaultPath === vaultPath
        ) {
          showError(caught);
        } else {
          console.error(`Unable to save the tab session for ${vaultPath}:`, caught);
        }
        return false;
      });
    tabSessionWrite.current = write;
    return write;
  }, [showError, workspace]);
  persistTabSessionRef.current = persistTabSession;

  const tabLayoutKey = useMemo(
    () =>
      JSON.stringify({
        panes: panes.map((pane) => ({
          id: pane.id,
          tabs: pane.tabs.map(({ path, placeholder, groupId }) => ({
            path,
            placeholder,
            groupId,
          })),
          groups: pane.groups,
          activePath: pane.activePath,
        })),
        layout: paneLayout,
        focusedPaneId,
      }),
    [focusedPaneId, paneLayout, panes],
  );

  useEffect(() => {
    if (!workspace || restoringTabSession.current) {
      return;
    }
    if (tabSessionTimer.current) {
      window.clearTimeout(tabSessionTimer.current);
    }
    tabSessionTimer.current = window.setTimeout(() => {
      tabSessionTimer.current = null;
      void persistTabSession();
    }, 400);
    return () => {
      if (tabSessionTimer.current) {
        window.clearTimeout(tabSessionTimer.current);
        tabSessionTimer.current = null;
      }
    };
  }, [persistTabSession, tabLayoutKey, workspace]);

  /**
   * Puts open tabs back in step with the files on disk.
   *
   * A tab with unsaved changes never reloads. If its file differs, saving it
   * again stores the draft and marks the tab so the user can decide. Pane
   * layout, tab order, groups, and each tab's language and view choices stay
   * unchanged.
   */
  const reloadOpenTabsFromDisk = useCallback(
    async (
      snapshot: WorkspaceSnapshot | null,
      reason: "source-control" | "external" = "source-control",
      only?: ReadonlySet<string>,
    ): Promise<void> => {
      // A placeholder tab has a synthetic path rather than a vault path, so
      // there is nothing on disk to reload and nothing that can disappear.
      const open = tabsRef.current.filter(
        (tab) =>
          !tab.placeholder && !tab.transient && (!only || only.has(tab.path)),
      );
      if (open.length === 0) {
        return;
      }
      const external = reason === "external";
      const generation = vaultGeneration.current;
      const inspect = external ? inspectSettledPaths : inspectPaths;
      let statuses: Map<string, DiskPathStatus>;
      try {
        statuses = await inspect(
          open.map((tab) => tab.path),
          open.filter((tab) => tab.kind !== "pdf").map((tab) => tab.path),
        );
      } catch (caught) {
        showError(caught);
        return;
      }
      const reloaded = new Map<string, EditorTab>();
      const disappeared = new Set<string>();
      const unreadable = new Set<string>();
      const unsettled: string[] = [];
      for (const tab of open) {
        const { path } = tab;
        const status = statuses.get(path);
        if (tabHasUnsavedChanges(tab)) {
          if (tab.diskState || diskDifference(status, tab.savedHash)) {
            unsettled.push(path);
          }
          continue;
        }
        if (
          status?.state === "missing" ||
          (!external && snapshot && !findNode(snapshot.tree, path))
        ) {
          disappeared.add(path);
          continue;
        }
        if (status && status.state !== "file") {
          unreadable.add(path);
          continue;
        }
        if (
          external &&
          tab.kind !== "pdf" &&
          !tab.diskState &&
          !diskDifference(status, tab.savedHash)
        ) {
          continue;
        }
        if (!external) {
          cancelPendingPath(path);
        }
        try {
          reloaded.set(
            path,
            await readEditorTab(path, tab.kind, tab.title, api.rereadNote),
          );
        } catch (caught) {
          if (external) {
            console.error(`Unable to refresh open file ${path}:`, caught);
          } else {
            disappeared.add(path);
          }
        }
      }
      if (generation !== vaultGeneration.current) {
        for (const tab of reloaded.values()) {
          releaseEditorTabPdf(tab);
        }
        return;
      }
      const startedFrom = new Map(open.map((tab) => [tab.path, tab.savedHash]));
      // A tab edited or saved while the files were read is newer than they are.
      const untouched = (tab: EditorTab) =>
        startedFrom.has(tab.path) &&
        !tabHasUnsavedChanges(tab) &&
        tab.savedHash === startedFrom.get(tab.path);
      let removedPaths: string[] = [];
      commitPaneState((current) => {
        const shown = new Set(current.panes.map((pane) => pane.activePath));
        const removable = new Set(
          current.panes
            .flatMap((pane) => pane.tabs)
            .filter(
              (tab) =>
                disappeared.has(tab.path) &&
                untouched(tab) &&
                // The visible tab may hold the last copy of the note.
                !(
                  external &&
                  shown.has(tab.path) &&
                  tab.kind !== "pdf" &&
                  tab.kind !== "image"
                ),
            )
            .map((tab) => tab.path),
        );
        const removal = removePaneTabs(current.panes, (path) =>
          removable.has(path),
        );
        removedPaths = removal.removedPaths;
        return {
          ...current,
          panes: removal.panes.map((pane) => ({
            ...pane,
            tabs: pane.tabs.map((tab) => {
              if (!untouched(tab)) {
                return tab;
              }
              const missing = disappeared.has(tab.path);
              if (missing || unreadable.has(tab.path)) {
                return {
                  ...tab,
                  diskState: missing
                    ? ("missing" as const)
                    : ("unreadable" as const),
                  gitRestorable: statuses.get(tab.path)?.inGitRepository,
                };
              }
              const fresh = reloaded.get(tab.path);
              return fresh ? reloadedTab(tab, fresh) : tab;
            }),
          })),
        };
      });
      for (const tab of [...open, ...reloaded.values()]) {
        const shown = tabsRef.current.find(
          (candidate) => candidate.path === tab.path,
        );
        if (tab.pdfData && shown?.pdfData !== tab.pdfData) {
          releaseEditorTabPdf(tab);
        }
      }
      for (const path of removedPaths) {
        cancelPendingPath(path);
        dispatchErrors({ type: "remove-markdown-prefix", path });
      }
      if (removedPaths.length > 0) {
        const removed = new Set(removedPaths);
        setSelectedPath((current) =>
          current !== null && removed.has(current) ? null : current,
        );
        setStatus(
          `Closed ${removedPaths.length} tab${
            removedPaths.length === 1 ? "" : "s"
          } whose file is ${
            external ? "no longer in this vault" : "not on this branch"
          }: ${removedPaths.join(", ")}`,
        );
      }
      await Promise.all(
        unsettled.map((path) => {
          const tab = tabsRef.current.find(
            (candidate) => candidate.path === path,
          );
          return tab && tabHasUnsavedChanges(tab)
            ? saveTab(path, tab.content)
            : true;
        }),
      );
    },
    [cancelPendingPath, commitPaneState, readEditorTab, saveTab, showError],
  );

  const runSourceControlAction = useCallback(
    async (
      pluginId: string,
      providerId: string,
      action: PluginSourceControlAction,
      repositoryLabel = "",
      hostOptions?: SourceControlActionHostOptions,
    ) => {
      if (!workspace) {
        return false;
      }
      const actionGeneration = vaultGeneration.current;
      if (action.id === "clone" && (!hostOptions?.gitCloneDestinationToken || !hostOptions.gitCloneDestinationPath)) {
        showError(new Error("Choose an empty destination folder before cloning."));
        return false;
      }
      const confirmation = sourceControlConfirmation(
        action, repositoryLabel, hostOptions?.gitCloneDestinationPath,
      );
      if (confirmation && !(await requestConfirmation(confirmation))) {
        return false;
      }
      const mutatesWorkspace = WORKSPACE_MUTATING_SOURCE_CONTROL_ACTIONS.has(
        action.id,
      );
      let workspaceOperationStarted = false;
      try {
        if (mutatesWorkspace) {
          if (!(await beginWorkspaceOperation())) {
            if (action.id === "clone") {
              throw new Error("The current vault could not be prepared for cloning. Save your open notes and try again; the clone has not started.");
            }
            return false;
          }
          workspaceOperationStarted = true;
        }
        if (hostOptions) {
          await runPluginSourceControlAction(
            pluginId,
            providerId,
            action,
            workspace.vaultPath,
            hostOptions,
          );
        } else {
          await runPluginSourceControlAction(
            pluginId,
            providerId,
            action,
            workspace.vaultPath,
          );
        }
        // Only a failed clone inside this vault can change its existing tree.
        const affectsCurrentVault = action.id !== "clone" || hostOptions?.gitCloneDestinationWithinVault;
        if (mutatesWorkspace && affectsCurrentVault && actionGeneration === vaultGeneration.current) {
          const snapshot = await refreshAndReindex();
          if (WORKTREE_CHANGING_SOURCE_CONTROL_ACTIONS.has(action.id)) {
            await reloadOpenTabsFromDisk(snapshot);
            await refreshIgnoredStatus(
              vaultGeneration.current,
              workspace.vaultPath,
              [],
            );
          }
        }
        return true;
      } catch (caught) {
        if (action.id === "clone") throw caught;
        showError(caught);
        return false;
      } finally {
        if (workspaceOperationStarted) {
          setWorkspaceLock(false);
        }
      }
    },
    [
      beginWorkspaceOperation,
      runPluginSourceControlAction,
      refreshAndReindex,
      refreshIgnoredStatus,
      reloadOpenTabsFromDisk,
      requestConfirmation,
      setWorkspaceLock,
      showError,
      workspace,
    ],
  );

  /**
   * Opens one file a source control surface named, in the editor.
   *
   * This never goes through the provider: the path is repository-relative, so
   * the host resolves it inside the repository the provider is scoped to, and
   * then opens it with the ordinary file-open flow. Nothing absolute is built
   * or shown, a path that tries to leave the vault is refused, and a file that
   * is not in the vault any more is reported instead of silently doing
   * nothing.
   */
  const openSourceControlFile = useCallback(
    (repositoryPath: string, repositoryId: string) => {
      if (!workspace) {
        return;
      }
      const repositoryRoot =
        repositoryId === "vault"
          ? ""
          : (workspace.projectRoots.find(
              (project) => `project:${project.id}` === repositoryId,
            )?.rootPath ??
            activeProject?.rootPath ??
            "");
      const vaultPath =
        repositoryRoot === null
          ? null
          : vaultRelativePath(repositoryRoot, repositoryPath);
      if (!vaultPath) {
        showError(
          `Denote cannot open ${repositoryPath} because it is not inside this vault.`,
        );
        return;
      }
      const node = findNode(workspace.tree, vaultPath);
      if (!node || node.kind === "folder") {
        showError(
          `Denote could not open ${vaultPath} because it is no longer in this vault. Refresh the repository to read it again.`,
        );
        return;
      }
      void openFile(vaultPath);
    },
    [activeProject?.rootPath, openFile, showError, workspace],
  );

  const openSourceControlDiff = useCallback(
    (
      pluginId: string,
      providerId: string,
      repositoryId: string,
      repositoryLabel: string,
      repositoryPath: string,
      files: PluginSourceControlDiffFile[],
      source: PluginSourceControlDiffSource,
    ) => {
      if (files.length === 0) {
        return;
      }
      const title = sourceControlDiffTitle(repositoryPath, source.kind);
      const path = sourceControlDiffPath(repositoryId, title, source);
      const content = sourceControlPatch(files);
      const tab: EditorTab = {
        path,
        title,
        kind: "text",
        content,
        savedContent: content,
        encoding: "utf8",
        lineEnding: "lf",
        placeholder: false,
        groupId: null,
        navigationHistory: [path],
        navigationIndex: 0,
        rawEditing: false,
        readOnly: true,
        editorRevision: 0,
        editRecorded: false,
        saveState: "saved",
        transient: "diff",
        sourceControlDiff: {
          pluginId,
          providerId,
          repositoryId,
          repositoryLabel,
          repositoryPath,
          files,
          source,
        },
      };
      commitPaneState((current) => {
        const existingPane = findPaneByPath(current.panes, path);
        const targetPane = existingPane ?? focusedPaneOf(current);
        return {
          ...current,
          focusedPaneId: targetPane.id,
          panes: updatePane(current.panes, targetPane.id, (pane) => {
            const existing = pane.tabs.find(
              (candidate) => candidate.path === path,
            );
            return {
              ...pane,
              tabs: existing
                ? pane.tabs.map((candidate) =>
                    candidate.path === path
                      ? {
                          ...candidate,
                          ...tab,
                          groupId: candidate.groupId,
                          navigationHistory: candidate.navigationHistory,
                          navigationIndex: candidate.navigationIndex,
                          editorRevision: candidate.editorRevision + 1,
                        }
                      : candidate,
                  )
                : placeOpenedTab(pane.tabs, pane.activePath, tab),
              activePath: path,
            };
          }),
        };
      });
      setSelectedPath(null);
      setStatus(`Opened ${title}`);
    },
    [commitPaneState],
  );

  useEffect(() => {
    if (!workspace) {
      return;
    }
    for (const provider of pluginController.sourceControlProviders) {
      const model = provider.model;
      if (
        model.selectedView.kind === "diff" &&
        model.diffSource &&
        model.diffFiles.length > 0
      ) {
        openSourceControlDiff(
          provider.pluginId,
          provider.id,
          model.repository.repositoryId,
          model.repository.label,
          model.selectedView.path,
          model.diffFiles,
          model.diffSource,
        );
        continue;
      }
      if (model.commitDetail && model.commitDetail.files.length > 0) {
        openSourceControlDiff(
          provider.pluginId,
          provider.id,
          model.repository.repositoryId,
          model.repository.label,
          model.commitDetail.commit.shortId,
          model.commitDetail.files,
          {
            kind: "commit",
            commitId: model.commitDetail.commit.id,
          },
        );
      }
    }
  }, [
    openSourceControlDiff,
    pluginController.sourceControlProviders,
    workspace?.vaultPath,
  ]);

  /**
   * Opens a cloned repository as the active vault.
   *
   * The clone action already holds the workspace lock, so nothing is flushed
   * again here. An encrypted clone arrives locked, and `loadWorkspace` shows
   * the password and recovery screen before any content, so no note from
   * either vault is ever displayed for a vault that is not unlocked.
   */
  const openClonedVault = useCallback(
    async (snapshot: WorkspaceSnapshot) => {
      setVaultSwitcherOpen(false);
      vaultGeneration.current += 1;
      await loadWorkspace(snapshot, true);
      setStatus(
        snapshot.encryption.enabled && !snapshot.encryption.unlocked
          ? "Cloned repository opened; unlock the vault to see its notes"
          : "Cloned repository opened as the active vault",
      );
    },
    [loadWorkspace],
  );
  clonedVaultHandler.current = openClonedVault;

  const updateCommitNewFiles = useCallback(
    async (enabled: boolean) => {
      if (
        enabled &&
        !(await requestConfirmation({
          title: "Commit new files automatically?",
          message:
            "Every new file in your vault or project joins the next automatic commit without a review. With Push automatic commits on, it is also uploaded, and anyone who can read the remote can see it. Removing a file later does not remove it from Git history. Ignored, excluded and hidden files are left out.",
          confirmLabel: "Commit new files",
          dangerous: true,
        }))
      ) {
        return;
      }
      commitNewFilesRef.current = enabled;
      setCommitNewFiles(enabled);
      gitCommitNewFiles.save(enabled);
    },
    [requestConfirmation],
  );

  const runAutomaticLocalCommit = useCallback(
    async (schedule: PluginAutomaticLocalCommitContribution) => {
      if (!workspace) {
        return;
      }
      const vaultPath = workspace.vaultPath;
      const projectId = activeProject?.id ?? null;
      // Saves, uploads, and preference writes are drained first, so the commit
      // sees the same tree the user is looking at rather than a half-written
      // one. The lock is always released, whatever the outcome is.
      if (!(await beginWorkspaceOperation())) {
        setStatus("Automatic commit skipped because a note could not be saved");
        return;
      }
      try {
        const outcome = await api.pluginAutomaticCommit(
          schedule.pluginId,
          {
            scheduleId: schedule.id,
            message: resolveCommitMessage(schedule.message, schedule.message),
            includePatterns: schedule.includePatterns,
            excludePatterns: schedule.excludePatterns,
            authorName: schedule.authorName,
            authorEmail: schedule.authorEmail,
            pushAfterCommit: schedule.pushAfterCommit,
            includeNewFiles: commitNewFilesRef.current,
          },
          vaultPath,
          projectId,
          crypto.randomUUID(),
        );
        if (outcome.status === "committed") {
          await refreshAndReindex();
          const commitStatus = outcome.commitId
            ? `Automatic commit ${outcome.commitId.slice(0, 7)}`
            : "Automatic commit created";
          if (outcome.push?.status === "pushed") {
            setStatus(`${commitStatus} pushed`);
          } else if (outcome.push?.status === "skipped") {
            setStatus(`${commitStatus}; push skipped: ${outcome.push.message}`);
          } else if (outcome.push?.status === "failed") {
            setStatus(`${commitStatus}; push failed`);
            showError(
              new Error(
                `${commitStatus} was created, but automatic push failed: ${outcome.push.message}`,
              ),
            );
          } else {
            setStatus(commitStatus);
          }
        } else if (outcome.status === "skipped") {
          setStatus(`Automatic commit skipped: ${outcome.message}`);
        }
      } catch (caught) {
        showError(caught);
      } finally {
        setWorkspaceLock(false);
      }
    },
    [
      activeProject?.id,
      beginWorkspaceOperation,
      refreshAndReindex,
      setWorkspaceLock,
      showError,
      workspace,
    ],
  );

  useAutomaticLocalCommits({
    schedules: pluginController.automaticLocalCommits,
    // A locked or maintaining vault holds no timer at all, so unlocking starts
    // a fresh interval instead of firing a backlog.
    enabled:
      workspace !== null &&
      (!workspace.encryption.enabled || workspace.encryption.unlocked) &&
      (workspace.encryption.phase === null ||
        workspace.encryption.phase === "encrypted"),
    workspaceIdentity: workspace?.vaultPath ?? null,
    projectId: activeProject?.id ?? null,
    canRun: () => !workspaceLockedRef.current && !closingWindow.current,
    run: runAutomaticLocalCommit,
    onError: showError,
  });

  const rewriteLinksForMove = useCallback(
    async (moves: readonly EntryMove[], name: string): Promise<LinkRewriteResult> => {
      const unchanged: LinkRewriteResult = {
        updates: new Map(), skippedCount: 0, truncated: false, failedCount: 0, declinedCount: 0,
      };
      if (linkUpdateMode === "never") return unchanged;
      const batch = await api.listLinkRewriteDocuments();
      const updates = new Map<string, LinkRewriteSave>();
      const failures: string[] = [];
      const rewrites = await computeLinkRewriteUpdates(
        batch.documents,
        moves,
        batch.availablePaths,
      );
      if (
        linkUpdateMode === "ask" &&
        rewrites.length > 0 &&
        !(await requestConfirmation({
          title: "Update links?",
          message: `${rewrites.length} ${
            rewrites.length === 1 ? "file has" : "files have"
          } links affected by moving or renaming ${
            moves.length === 1 ? `“${name}”` : name
          }. Without an update, those links may stop working.`,
          confirmLabel: "Update links",
          cancelLabel: "Keep old links",
          dangerous: false,
        }))
      ) {
        return { ...unchanged, declinedCount: rewrites.length };
      }
      const documentsByPath = new Map(
        batch.documents.map((document) => [document.path, document]),
      );
      for (const rewrite of rewrites) {
        const document = documentsByPath.get(rewrite.path);
        if (!document) {
          failures.push(rewrite.path);
          continue;
        }
        try {
          const outcome = await api.saveNote(
            document.path,
            rewrite.content,
            document.encoding,
            document.lineEnding,
            "update links after move",
            document.contentHash,
          );
          updates.set(document.path, {
            content: rewrite.content,
            outcome,
            encoding: document.encoding,
            lineEnding: document.lineEnding,
          });
        } catch (caught) {
          console.error(
            `Unable to update links in ${document.path}:`,
            caught,
          );
          failures.push(document.path);
        }
      }
      return {
        updates,
        skippedCount: batch.skippedCount,
        truncated: batch.truncated,
        failedCount: failures.length,
        declinedCount: 0,
      };
    },
    [linkUpdateMode, requestConfirmation],
  );

  const rewriteMovedEntryLinks = useCallback(
    async (
      moves: readonly EntryMove[],
      rewriteToken: string | null,
      action: EntryMoveAction,
      name: string,
    ): Promise<LinkRewriteResult | null> => {
      let result: LinkRewriteResult | null = null;
      const completedAction = `${action} ${name}`;
      try {
        result = await rewriteLinksForMove(moves, name);
        if (result.failedCount > 0) {
          showError(
            `${completedAction}, but links in ${result.failedCount} file${
              result.failedCount === 1 ? "" : "s"
            } could not be updated.`,
          );
        }
      } catch (caught) {
        showError(
          `${completedAction}, but links could not be updated: ${errorMessage(caught)}`,
        );
      } finally {
        try {
          if (rewriteToken !== null) {
            await api.finishLinkRewrite(rewriteToken);
          }
        } catch (caught) {
          showError(
            `${completedAction}, but link update cleanup failed: ${errorMessage(caught)}`,
          );
        }
      }
      return result;
    },
    [rewriteLinksForMove, showError],
  );

  /** The selected folder, or the folder of the selected file. */
  const selectedFolderPath =
    selectedNode?.kind === "folder"
      ? selectedNode.path
      : parentPath(selectedPath ?? "");

  const createEntry = useCallback(
    async (
      directory: boolean,
      parentOverride?: string,
      options?: {
        /** Name already entered inline in the tree; skips the dialog. */
        name?: string;
        title?: string;
        message?: string;
        suggestedName?: string;
        requiredSuffixes?: string[];
      },
    ) => {
      if (!workspace || workspaceLockedRef.current) {
        return;
      }
      const expectedGeneration = vaultGeneration.current;
      const expectedVaultPath = workspace.vaultPath;
      const parentPath = parentOverride ?? selectedFolderPath;
      const suggested =
        options?.suggestedName ?? (directory ? "New folder" : "Untitled.md");
      const entered =
        options?.name ??
        (await requestText({
          title:
            options?.title ?? (directory ? "Create folder" : "Create file"),
          message:
            options?.message ??
            (directory
              ? "Choose a name for the new folder."
              : "Choose a filename. Files without an extension are created as Markdown."),
          initialValue: suggested,
          confirmLabel: "Create",
        }));
      if (!entered) {
        return;
      }
      if (
        expectedGeneration !== vaultGeneration.current ||
        workspace.vaultPath !== expectedVaultPath
      ) {
        return;
      }
      const requiredSuffixes = options?.requiredSuffixes ?? [];
      const name =
        !directory &&
        requiredSuffixes.length > 0 &&
        !requiredSuffixes.some((suffix) =>
          entered.toLowerCase().endsWith(suffix),
        )
          ? `${entered.replace(/\.(?:md|markdown)$/i, "")}${requiredSuffixes[0]}`
          : !directory && !/\.[^./\\]+$/.test(entered)
            ? `${entered}.md`
            : entered;
      let createdNode: FileNode | null = null;
      let mutationStarted = false;
      try {
        if (
          !(await beginEntryMutation(expectedGeneration, () => false))
        ) {
          return;
        }
        mutationStarted = true;
        createdNode = await api.createEntry(parentPath, name, directory);
        setWorkspace((current) =>
          current?.vaultPath === expectedVaultPath
            ? {
                ...current,
                tree: insertWorkspaceNode(current.tree, createdNode!),
              }
            : current,
        );
        if (directory) {
          await refreshProjectConfiguration(
            expectedGeneration,
            expectedVaultPath,
          );
        } else {
          await refreshIgnoredStatus(
            expectedGeneration,
            expectedVaultPath,
            isGitignorePath(createdNode.path)
              ? gitignoreRefreshScope(createdNode.path)
              : [createdNode.path],
          );
        }
        if (parentPath) {
          setExpandedPaths((current) => new Set(current).add(parentPath));
        }
        setSelectedPath(createdNode.path);
        setStatus(`Created ${createdNode.name}`);
      } catch (caught) {
        showError(caught);
      } finally {
        if (mutationStarted) {
          setWorkspaceLock(false);
        }
      }
      if (createdNode) {
        scheduleIndexRebuild([createdNode.path]);
        if (!directory) {
          await openFile(createdNode.path);
        }
      }
    },
    [
      beginEntryMutation,
      openFile,
      requestText,
      refreshProjectConfiguration,
      refreshIgnoredStatus,
      scheduleIndexRebuild,
      selectedFolderPath,
      setWorkspaceLock,
      showError,
      workspace,
    ],
  );

  /** Creates an empty note and its missing folders, and never replaces an entry. */
  const createEmptyNote = useCallback(async (path: string, assertCurrent: () => void) => {
    let mutationStarted = false;
    try {
      if (!(await beginEntryMutation(vaultGeneration.current, () => false))) {
        throw new Error("The vault changed before the note was created.");
      }
      mutationStarted = true;
      const segments = path.split("/");
      const name = segments.pop()!;
      let parent = "";
      for (const segment of segments) {
        const folder = parent ? `${parent}/${segment}` : segment;
        if (!findNode(workspaceRef.current?.tree ?? [], folder)) {
          await api.createEntry(parent, segment, true);
        }
        parent = folder;
      }
      await api.createEntry(parent, name, false);
      if (!(await refreshWorkspace([path]))) {
        throw new Error(`${path} was created, but the vault could not be refreshed. Refresh the vault and try again.`);
      }
    } finally {
      if (mutationStarted) setWorkspaceLock(false);
    }
    assertCurrent();
  }, [beginEntryMutation, refreshWorkspace, setWorkspaceLock]);

  const textSorterGuard = useCallback((provider: PluginTextSorterContribution) => {
    const vaultPath = workspaceVaultPathRef.current;
    const generation = vaultGeneration.current;
    return () => {
      if (
        vaultGeneration.current !== generation ||
        workspaceVaultPathRef.current !== vaultPath ||
        vaultPath === null ||
        !textSortersRef.current.includes(provider)
      ) {
        throw new Error("The text sorter action expired after a vault or plugin change.");
      }
    };
  }, []);

  const openCalendarDailyNote = useCallback(async (
    provider: PluginCalendarContribution,
    day: PluginCalendarDay,
  ) => {
    if (!workspace || workspaceLockedRef.current || !calendarsRef.current.includes(provider)) {
      throw new Error("Calendar is unavailable while the vault or plugin is changing.");
    }
    if (!isCalendarDate(day.date) || !isCalendarNotePath(day.dailyNotePath)) {
      throw new Error("Calendar returned an invalid daily-note date or path.");
    }
    const generation = vaultGeneration.current;
    const vaultPath = workspace.vaultPath;
    let mutationStarted = false;
    try {
      if (!(await beginEntryMutation(generation, () => false))) {
        throw new Error("Calendar action expired while the vault was changing.");
      }
      mutationStarted = true;
      if (workspaceVaultPathRef.current !== vaultPath || !calendarsRef.current.includes(provider)) {
        throw new Error("Calendar action expired after a vault or plugin change.");
      }
      await api.pluginCalendarOpenDailyNote(provider.pluginId, vaultPath, day.dailyNotePath, day.date);
      if (!(await refreshWorkspace([day.dailyNotePath]))) {
        throw new Error("The daily note is available, but the vault could not be refreshed. Refresh the vault before retrying.");
      }
    } finally {
      if (mutationStarted) setWorkspaceLock(false);
    }
    if (generation === vaultGeneration.current && workspaceVaultPathRef.current === vaultPath) {
      await openFile(day.dailyNotePath);
    }
  }, [beginEntryMutation, openFile, refreshWorkspace, setWorkspaceLock, workspace]);

  const sortTextInbox = useCallback(async (
    provider: PluginTextSorterContribution,
    edit: PluginTextSorterEdit | null,
  ): Promise<PluginTextSorterResult> => {
    const assertCurrent = textSorterGuard(provider);
    const path = provider.notePath;
    const exists = () => findNode(workspaceRef.current?.tree ?? [], path) !== null;
    const sort = (source: string) => {
      if (new TextEncoder().encode(source).byteLength > MAX_PLUGIN_TEXT_SORTER_SOURCE_BYTES) {
        throw new Error(`${path} is larger than 1 MiB. File or remove some texts first.`);
      }
      return pluginController.sortText(provider.pluginId, provider.id, {
        source,
        ...textSorterVault(flattenNodes(workspaceRef.current?.tree ?? []), noteBatchRef.current),
        edit,
      });
    };
    assertCurrent();
    if (!edit) {
      const source = tabsRef.current.find((tab) => tab.path === path)?.content ??
        (exists() ? (await api.readNote(path)).content : "");
      assertCurrent();
      return sort(source);
    }
    let result: PluginTextSorterResult | null = null;
    await updateNoteSource({
      path,
      reason: "text sorter",
      savedStatus: "Text inbox updated",
      assertCurrent,
      prepare: async () => {
        if (!exists()) await createEmptyNote(path, assertCurrent);
      },
      update: async (source) => {
        result = await sort(source);
        if (!verifyTextSorterEdit(source, result.source, edit)) {
          throw new Error("The text sorter proposed a change that would lose or alter text. No file was changed.");
        }
        return result.source;
      },
    });
    return result!;
  }, [createEmptyNote, pluginController.sortText, textSorterGuard, updateNoteSource]);

  const fileSortedText = useCallback(async (
    provider: PluginTextSorterContribution,
    blurb: PluginTextSorterBlurb,
  ): Promise<PluginTextSorterResult> => {
    const assertCurrent = textSorterGuard(provider);
    const current = (await sortTextInbox(provider, null)).blurbs.find(({ id }) => id === blurb.id);
    if (!current?.target || !blurb.target || !sameTextSorterDestination(blurb.target, current.target)) {
      throw new Error("This text or its destination changed. Check it and try again.");
    }
    const { path, create } = current.target;
    await updateNoteSource({
      path,
      reason: "text sorter",
      savedStatus: `Filed into ${path}`,
      assertCurrent,
      prepare: async () => {
        if (create) await createEmptyNote(path, assertCurrent);
      },
      update: (source) => appendText(source, current.text),
    });
    try {
      return await sortTextInbox(provider, { type: "remove", blurbId: current.id });
    } catch (caught) {
      throw new Error(`The text is in ${path}, but also still in ${provider.notePath}. ${errorMessage(caught)}`);
    }
  }, [createEmptyNote, sortTextInbox, textSorterGuard, updateNoteSource]);

  const openTodayDailyNote = useCallback(async (provider: PluginCalendarContribution) => {
    if (
      !workspace || workspaceLockedRef.current ||
      workspaceVaultPathRef.current !== workspace.vaultPath ||
      !calendarsRef.current.includes(provider)
    ) {
      throw new Error("Calendar is unavailable while the vault or plugin is changing.");
    }
    const generation = vaultGeneration.current;
    const date = calendarToday();
    const model = await pluginController.queryCalendar(provider.pluginId, provider.id, {
      ...buildCalendarSnapshot(), startDate: date, endDate: date,
    });
    if (generation !== vaultGeneration.current || !calendarsRef.current.includes(provider)) {
      throw new Error("Calendar action expired after a vault or plugin change.");
    }
    await openCalendarDailyNote(provider, model.days[0]);
  }, [buildCalendarSnapshot, openCalendarDailyNote, pluginController.queryCalendar, workspace]);

  const renameNode = useCallback(async (node: FileNode, requestedName?: string) => {
    if (!workspace || workspaceLockedRef.current) {
      return;
    }
    const newName = requestedName ?? await requestText({
      title: "Rename item",
      message: `Choose a new name for ${node.name}.`,
      initialValue: node.name,
      confirmLabel: "Rename",
    });
    if (!newName || newName === node.name) {
      return;
    }
    invalidateOpenRequests();
    try {
      if (!(await beginWorkspaceOperation())) {
        return;
      }
      const affectedTabs = tabsRef.current.filter(
        (tab) =>
          !tab.placeholder &&
          (tab.path === node.path || tab.path.startsWith(`${node.path}/`)),
      );
      for (const tab of affectedTabs) {
        if (!(await flushTab(tab.path))) {
          setStatus("Rename cancelled because a note could not be saved");
          return;
        }
      }
      const movedEntry = await api.renameEntry(node.path, newName);
      const newPath = movedEntry.path;
      const oldPath = node.path;
      const moves = [{ oldPath, newPath }];
      const replacePrefix = (path: string) => rekeyMovedPath(path, moves);
      const initialErrorSequence = errorSequence.current;
      const rewritten = await rewriteMovedEntryLinks(
        moves,
        movedEntry.rewriteToken,
        "Renamed",
        node.name,
      );
      const linkUpdates = rewritten?.updates ?? new Map<string, LinkRewriteSave>();
      const loadedPdfs = new Map<
        string,
        {
          data: Uint8Array;
          contentHash: string;
          stats: EditorTab["stats"];
        }
      >();
      for (const tab of affectedTabs) {
        const path = replacePrefix(tab.path);
        if (tab.kind !== "pdf" && kindFromPath(path) === "pdf") {
          try {
            const document = await api.readPdf(path);
            loadedPdfs.set(path, {
              data: decodeBase64Bytes(document.dataBase64),
              contentHash: document.contentHash,
              stats: document.stats,
            });
          } catch (caught) {
            showError(caught);
          }
        }
      }
      commitTabs((current) =>
        current.map((tab) => {
          if (tab.transient) {
            return rekeyNoteGraphTab(tab, replacePrefix);
          }
          if (tab.placeholder) {
            return tab;
          }
          const path = replacePrefix(tab.path);
          const renamedKind = kindFromPath(path);
          const update = isParked(tab) ? undefined : linkUpdates.get(path);
          const loadedPdf = loadedPdfs.get(path);
          const moved = rekeyTabNavigation(tab, replacePrefix);
          const changedFromPdf = tab.kind === "pdf" && renamedKind !== "pdf";
          const changedToPdf = tab.kind !== "pdf" && renamedKind === "pdf";
          const convertedPdfContent = changedFromPdf
            ? bytesToBase64(tab.pdfData ?? new Uint8Array())
            : null;
          return {
            ...moved,
            path,
            title: path.split("/").slice(-1)[0] ?? path,
            kind: renamedKind,
            content:
              renamedKind === "pdf"
                ? ""
                : (convertedPdfContent ?? update?.content ?? moved.content),
            savedContent:
              renamedKind === "pdf"
                ? ""
                : (convertedPdfContent ??
                  update?.content ??
                  moved.savedContent),
            savedHash:
              loadedPdf?.contentHash ??
              update?.outcome.contentHash ??
              moved.savedHash,
            encoding:
              renamedKind === "pdf" || changedFromPdf
                ? "base64"
                : (update?.encoding ?? moved.encoding),
            lineEnding:
              renamedKind === "pdf" || changedFromPdf
                ? "lf"
                : (update?.lineEnding ?? moved.lineEnding),
            stats:
              loadedPdf?.stats ?? update?.outcome.stats ?? moved.stats,
            editorRevision:
              moved.editorRevision +
              (update || changedFromPdf || changedToPdf ? 1 : 0),
            editRecorded: update ? false : moved.editRecorded,
            saveState: update ? "saved" : moved.saveState,
            readOnly:
              renamedKind === "pdf"
                ? true
                : changedFromPdf
                  ? false
                  : moved.readOnly,
            rawEditing:
              renamedKind === "image" && tab.kind === "image"
                ? tab.rawEditing
                : false,
            imageDataUrl:
              renamedKind === "image" ? tab.imageDataUrl : undefined,
            pdfData:
              renamedKind === "pdf"
                ? (loadedPdf?.data ?? moved.pdfData)
                : undefined,
            pdfViewState:
              renamedKind === "pdf"
                ? (moved.pdfViewState ?? defaultPdfViewState())
                : undefined,
          };
        }),
      );
      for (const tab of affectedTabs) {
        if (tab.kind === "pdf" && kindFromPath(replacePrefix(tab.path)) !== "pdf") {
          releaseEditorTabPdf(tab);
        }
      }
      dispatchErrors({
        type: "rekey-markdown-prefix",
        oldPath,
        newPath,
      });
      for (const tab of affectedTabs) {
        const path = replacePrefix(tab.path);
        if (kindFromPath(path) === "image") {
          try {
            const imageDataUrl = await api.readImageDataUrl(path);
            commitTabs((current) =>
              current.map((candidate) =>
                candidate.path === path
                  ? { ...candidate, imageDataUrl }
                  : candidate,
              ),
            );
          } catch (caught) {
            commitTabs((current) =>
              current.map((candidate) =>
                candidate.path === path
                  ? { ...candidate, rawEditing: true }
                  : candidate,
              ),
            );
            showError(caught);
          }
        }
      }
      commitPanes((current) =>
        current.map((pane) => ({
          ...pane,
          activePath: pane.activePath ? replacePrefix(pane.activePath) : null,
        })),
      );
      setSelectedPath(newPath);
      for (const tab of affectedTabs) {
        cancelPendingPath(tab.path);
      }
      const refreshed = await refreshAndReindex([node.path, newPath, ...linkUpdates.keys()]);
      if (errorSequence.current !== initialErrorSequence) {
        setStatus("Action failed");
      } else if (refreshed && rewritten) {
        setStatus(entryMoveStatus("Renamed", node.name, rewritten));
      }
    } catch (caught) {
      showError(caught);
    } finally {
      setWorkspaceLock(false);
    }
  }, [
    cancelPendingPath,
    beginWorkspaceOperation,
    commitPanes,
    commitTabs,
    flushTab,
    invalidateOpenRequests,
    refreshAndReindex,
    requestText,
    rewriteMovedEntryLinks,
    setWorkspaceLock,
    showError,
    workspace,
  ]);

  const renameSelected = useCallback(async () => {
    if (selectedNode) {
      await renameNode(selectedNode);
    }
  }, [renameNode, selectedNode]);

  const moveNodes = useCallback(
    async (nodes: readonly FileNode[], targetParentPath: string) => {
      if (!workspace || workspaceLockedRef.current) {
        return;
      }
      const entries = nodes.filter(
        (node) => parentPath(node.path) !== targetParentPath,
      );
      if (entries.length === 0) {
        return;
      }
      try {
        invalidateOpenRequests();
        if (!(await beginWorkspaceOperation())) {
          return;
        }
        const affectedTabs = tabsRef.current.filter(
          (tab) =>
            !tab.placeholder &&
            entries.some((node) => workspacePathMatches(tab.path, node.path)),
        );
        for (const tab of affectedTabs) {
          if (!(await flushTab(tab.path))) {
            setStatus("Move cancelled because a file could not be saved");
            return;
          }
        }
        const moves: EntryMove[] = [];
        const movedNodes: FileNode[] = [];
        const failures: EntryFailure[] = [];
        let rewriteToken: string | null = null;
        for (const node of entries) {
          try {
            // The next move waits for this lock, so only the last one is kept
            // for the link rewrite that covers the whole batch.
            if (rewriteToken !== null) {
              const finished = rewriteToken;
              rewriteToken = null;
              await api.finishLinkRewrite(finished);
            }
            const movedEntry = await api.moveEntry(node.path, targetParentPath);
            rewriteToken = movedEntry.rewriteToken;
            moves.push({ oldPath: node.path, newPath: movedEntry.path });
            movedNodes.push(node);
          } catch (caught) {
            failures.push({ node, error: caught });
          }
        }
        if (moves.length === 0) {
          showError(entryFailureMessage("move", failures));
          return;
        }
        const replacePrefix = (path: string) => rekeyMovedPath(path, moves);
        const movedPaths = moves.flatMap(({ oldPath, newPath }) => [oldPath, newPath]);
        const movedLabel =
          movedNodes.length === 1 ? movedNodes[0].name : entriesLabel(movedNodes);
        const initialErrorSequence = errorSequence.current;
        const rewritten = await rewriteMovedEntryLinks(
          moves,
          rewriteToken,
          "Moved",
          movedLabel,
        );
        const linkUpdates = rewritten?.updates ?? new Map<string, LinkRewriteSave>();
        commitTabs((current) =>
          current.map((tab) => {
            if (tab.transient) {
              return rekeyNoteGraphTab(tab, replacePrefix);
            }
            if (tab.placeholder) {
              return tab;
            }
            const path = replacePrefix(tab.path);
            const movedKind = kindFromPath(path);
            const update = isParked(tab) ? undefined : linkUpdates.get(path);
            const moved = rekeyTabNavigation(tab, replacePrefix);
            return {
              ...moved,
              path,
              title: path.split("/").slice(-1)[0] ?? path,
              kind: movedKind,
              content: update?.content ?? moved.content,
              savedContent: update?.content ?? moved.savedContent,
              savedHash: update?.outcome.contentHash ?? moved.savedHash,
              encoding: update?.encoding ?? moved.encoding,
              lineEnding: update?.lineEnding ?? moved.lineEnding,
              stats: update?.outcome.stats ?? moved.stats,
              editorRevision:
                moved.editorRevision + (update ? 1 : 0),
              editRecorded: update ? false : moved.editRecorded,
              saveState: update ? "saved" : moved.saveState,
              rawEditing:
                movedKind === "image" && tab.kind === "image"
                  ? tab.rawEditing
                  : false,
              imageDataUrl:
                movedKind === "image" ? tab.imageDataUrl : undefined,
            };
          }),
        );
        for (const move of moves) {
          dispatchErrors({ type: "rekey-markdown-prefix", ...move });
        }
        for (const tab of affectedTabs) {
          const path = replacePrefix(tab.path);
          if (kindFromPath(path) === "image") {
            try {
              const imageDataUrl = await api.readImageDataUrl(path);
              commitTabs((current) =>
                current.map((candidate) =>
                  candidate.path === path
                    ? { ...candidate, imageDataUrl }
                    : candidate,
                ),
              );
            } catch (caught) {
              commitTabs((current) =>
                current.map((candidate) =>
                  candidate.path === path
                    ? { ...candidate, rawEditing: true }
                    : candidate,
                ),
              );
              showError(caught);
            }
          }
        }
        commitPanes((current) =>
          current.map((pane) => ({
            ...pane,
            activePath: pane.activePath ? replacePrefix(pane.activePath) : null,
          })),
        );
        setSelectedPath((current) =>
          nodes.length === 1
            ? moves[0].newPath
            : current && replacePrefix(current),
        );
        setTreeSelection(new Set(failures.map(({ node }) => node.path)));
        for (const tab of affectedTabs) {
          cancelPendingPath(tab.path);
        }
        if (targetParentPath) {
          setExpandedPaths((current) => new Set(current).add(targetParentPath));
        }
        const refreshed = await refreshAndReindex([...movedPaths, ...linkUpdates.keys()]);
        if (errorSequence.current !== initialErrorSequence) {
          setStatus("Action failed");
        } else if (refreshed && rewritten) {
          setStatus(entryMoveStatus("Moved", movedLabel, rewritten));
        }
        if (failures.length > 0) {
          showError(`Moved ${movedLabel}. ${entryFailureMessage("move", failures)}`);
        }
      } catch (caught) {
        showError(caught);
      } finally {
        setWorkspaceLock(false);
      }
    },
    [
      beginWorkspaceOperation,
      cancelPendingPath,
      commitPanes,
      commitTabs,
      flushTab,
      invalidateOpenRequests,
      refreshAndReindex,
      rewriteMovedEntryLinks,
      setWorkspaceLock,
      showError,
      workspace,
    ],
  );

  const assistantNotePath = activeFileTab && activeFileTab.encoding === "utf8" && !activeFileTab.transient &&
    /\.(md|markdown)$/i.test(activeFileTab.path) ? activeFileTab.path : null;
  const assistantSession = useAssistantSession(
    assistantTool?.pluginId ?? null,
    workspace && !workspaceLocked ? workspace.vaultPath : null,
  );
  const readEditorSelection = useEditorSelection(assistantTool !== null);
  const [assistantRequest, setAssistantRequest] = useState<AssistantRequest | null>(null);
  const openAssistant = useCallback((scope: AssistantRequest["scope"], mode: AssistantRequest["mode"]) => {
    if (!assistantTool) return;
    setAssistantRequest((current) => ({ id: (current?.id ?? 0) + 1, scope, mode }));
    showPluginSidebar(assistantTool.id);
  }, [assistantTool?.id, showPluginSidebar]);
  const assistantEntries = useMemo(
    () => assistantTool ? allFiles.filter((file) => file.kind === "folder" || file.kind === "markdown")
      .map((file) => file.kind === "folder" ? `${file.path}/` : file.path) : [],
    [allFiles, assistantTool !== null],
  );
  const readAssistantSelection = useCallback(() => {
    const pane = focusedPaneOf(paneStateRef.current);
    const tab = pane.tabs.find((candidate) => candidate.path === pane.activePath);
    return tab && tab.encoding === "utf8" && !tab.transient && /\.(md|markdown)$/i.test(tab.path)
      ? readEditorSelection(pane.id, tab.path, tab.content) : null;
  }, [readEditorSelection]);
  const openAssistantSource = useCallback(async (source: AssistantSource) => {
    const position = { line: source.startLine - 1, character: 0 };
    await openCodeLocation({ path: source.path, range: { start: position, end: position } });
  }, [openCodeLocation]);
  const writeAssistantChange = useCallback(async (change: ApprovedChange) => {
    if (!assistantTool || !workspace) throw new Error("The assistant is no longer available.");
    const generation = vaultGeneration.current;
    const path = await api.assistantApplyChange(assistantTool.pluginId, workspace.vaultPath, change);
    if (generation !== vaultGeneration.current) return path;
    await refreshWorkspace([path]);
    await reloadOpenTabsFromDisk(null, "external", new Set([path]));
    return path;
  }, [assistantTool?.pluginId, workspace?.vaultPath, refreshWorkspace, reloadOpenTabsFromDisk]);
  const applyAssistantChange = useCallback(async (change: UsableChange) => {
    if (change.type === "edit") {
      await writeAssistantChange({ type: "edit", path: change.path, after: change.after, baseHash: change.baseHash });
      return;
    }
    if (change.type === "create") {
      await writeAssistantChange({ type: "create", path: change.path, after: change.after });
      return;
    }
    const generation = vaultGeneration.current;
    const node = findNode(workspaceRef.current?.tree ?? [], change.path);
    if (!node) throw new Error(`${change.path} is no longer in this vault.`);
    if (findNode(workspaceRef.current?.tree ?? [], change.to)) throw new Error(`${change.to} already exists.`);
    const folder = parentPath(change.to);
    const name = change.to.slice(folder ? folder.length + 1 : 0);
    let parent = "";
    for (const part of folder.split("/").filter(Boolean)) {
      const next = parent ? `${parent}/${part}` : part;
      if (!findNode(workspaceRef.current?.tree ?? [], next)) await api.createEntry(parent, part, true);
      if (generation !== vaultGeneration.current) throw new Error("The vault changed, so nothing was moved.");
      parent = next;
    }
    await moveNodes([node], folder);
    const moved = folder ? `${folder}/${node.name}` : node.name;
    if (generation === vaultGeneration.current && name !== node.name) {
      await renameNode({ ...node, path: moved }, name);
    }
    const target = (await inspectPaths([change.to], [])).get(change.to);
    if (target?.state !== "file") throw new Error(`${change.path} could not be moved completely. Check the file list.`);
  }, [writeAssistantChange, moveNodes, renameNode]);
  const saveAssistantChat = useCallback(async (title: string, markdown: string) => {
    const path = chatNotePath(title, (candidate) => findNode(workspaceRef.current?.tree ?? [], candidate) !== null);
    await writeAssistantChange({ type: "create", path, after: markdown });
    return path;
  }, [writeAssistantChange]);

  const requestMoveNodes = useCallback(
    async (nodes: readonly FileNode[]) => {
      if (nodes.length === 0) {
        return;
      }
      const currentParent = parentPath(nodes[0].path);
      const sharedParent = nodes.every(
        (node) => parentPath(node.path) === currentParent,
      );
      const entered = await requestText({
        title: "Move to folder",
        message: `${
          nodes.length === 1 ? "" : `Move ${entriesLabel(nodes)}. `
        }Enter a vault-relative folder path. Use a single period for the vault root.`,
        initialValue: (sharedParent && currentParent) || ".",
        confirmLabel: "Move",
      });
      if (!entered) {
        return;
      }
      const targetParentPath =
        entered === "." || entered === "/"
          ? ""
          : entered.replace(/^\/+|\/+$/g, "");
      await moveNodes(nodes, targetParentPath);
    },
    [moveNodes, requestText],
  );

  const trashNodes = useCallback(async (nodes: readonly FileNode[]) => {
    if (nodes.length === 0 || !workspace || workspaceLockedRef.current) {
      return;
    }
    const expectedGeneration = vaultGeneration.current;
    const expectedVaultPath = workspace.vaultPath;
    if (
      !(await requestConfirmation({
        title: "Move to trash",
        message: `Move ${entriesLabel(nodes)} to Denote Trash? ${
          nodes.length === 1 ? "It" : "They"
        } can be restored later.`,
        confirmLabel: "Move to trash",
        dangerous: true,
      }))
    ) {
      return;
    }
    if (
      expectedGeneration !== vaultGeneration.current ||
      workspace.vaultPath !== expectedVaultPath
    ) {
      return;
    }
    let mutationStarted = false;
    let trashed = false;
    try {
      invalidateOpenRequests();
      if (!(await beginEntryMutation(expectedGeneration, (path) =>
        nodes.some((node) => workspacePathMatches(path, node.path)),
      ))) {
        return;
      }
      mutationStarted = true;
      const trashItems: TrashItem[] = [];
      const trashedNodes: FileNode[] = [];
      const failures: EntryFailure[] = [];
      for (const node of nodes) {
        try {
          trashItems.unshift(await api.trashEntry(node.path));
          trashedNodes.push(node);
        } catch (caught) {
          failures.push({ node, error: caught });
        }
      }
      if (trashedNodes.length === 0) {
        showError(entryFailureMessage("move to trash", failures));
        return;
      }
      const isAffected = (path: string) =>
        trashedNodes.some((node) => workspacePathMatches(path, node.path));
      const activeWasAffected =
        activePathRef.current !== null && isAffected(activePathRef.current);
      let removedPaths: string[] = [];
      const affectedOpenTabs = tabsRef.current.filter((tab) =>
        isAffected(tab.path),
      );
      commitPaneState((current) => {
        const removal = removePaneTabs(current.panes, isAffected);
        removedPaths = removal.removedPaths;
        return { ...current, panes: removal.panes };
      });
      for (const tab of affectedOpenTabs) {
        releaseEditorTabPdf(tab);
      }
      for (const node of trashedNodes) {
        dispatchErrors({ type: "remove-markdown-prefix", path: node.path });
      }
      setTreeSelection(new Set(failures.map(({ node }) => node.path)));
      for (const path of removedPaths) {
        cancelPendingPath(path);
      }
      if (activeWasAffected) {
        const nextPath = activePathRef.current;
        setSelectedPath(
          tabsRef.current.find((tab) => tab.path === nextPath)?.placeholder
            ? null
            : nextPath,
        );
      } else if (selectedPath && isAffected(selectedPath)) {
        setSelectedPath(null);
      }
      setExpandedPaths(
        (current) =>
          new Set([...current].filter((path) => !isAffected(path))),
      );
      setWorkspace((current) =>
        current?.vaultPath === expectedVaultPath
          ? (() => {
              const tree = trashedNodes.reduce(
                (entries, node) => removeWorkspacePath(entries, node.path),
                current.tree,
              );
              const customPath =
                current.welcomePage.customPath &&
                isAffected(current.welcomePage.customPath)
                  ? null
                  : current.welcomePage.customPath;
              const projectConfiguration =
                trashedNodes.reduce(
                  (configuration, node) =>
                    removeProjectConfigurationAtOrBelow(configuration, node.path),
                  projectConfigurationFields(current),
                );
              return {
                ...current,
                tree,
                welcomePage: {
                  customPath,
                  effectivePath:
                    customPath ??
                    defaultWelcomePagePath(tree, current.default),
                },
                bookmarks: current.bookmarks.filter(
                  (item) => !isAffected(item.path),
                ),
                recent: current.recent.filter(
                  (item) => !isAffected(item.path),
                ),
                ignoredPaths: trashedNodes.reduce(
                  (ignored, node) => removeIgnoredPathsAtOrBelow(ignored, node.path),
                  current.ignoredPaths,
                ),
                ...projectConfiguration,
                trash: [
                  ...trashItems,
                  ...current.trash.filter(
                    (item) => !trashItems.some(({ id }) => id === item.id),
                  ),
                ],
              };
            })()
          : current,
      );
      projectConfigurationRevision.current += 1;
      setSearchDocumentBatch({
        generation: expectedGeneration,
        batch: searchDocuments.current.removeRegions(
          trashedNodes.map((node) => node.path),
        ),
      });
      await searchIndex.current.removePaths(isAffected);
      setSearchResults((current) =>
        current.filter((result) => !isAffected(result.document.path)),
      );
      const trashedLabel =
        trashedNodes.length === 1 ? trashedNodes[0].name : entriesLabel(trashedNodes);
      setStatus(`Moved ${trashedLabel} to Denote Trash`);
      if (failures.length > 0) {
        showError(
          `Moved ${trashedLabel} to Denote Trash. ${entryFailureMessage("move to trash", failures)}`,
        );
      }
      for (const { path } of trashedNodes) {
        if (isGitignorePath(path)) {
          await refreshIgnoredStatus(
            expectedGeneration,
            expectedVaultPath,
            gitignoreRefreshScope(path),
          );
        }
      }
      trashed = true;
    } catch (caught) {
      showError(caught);
    } finally {
      if (mutationStarted) {
        setWorkspaceLock(false);
      }
    }
    if (trashed) {
      scheduleIndexRebuild([]);
    }
  }, [
    beginEntryMutation,
    cancelPendingPath,
    commitPaneState,
    invalidateOpenRequests,
    requestConfirmation,
    refreshIgnoredStatus,
    scheduleIndexRebuild,
    selectedPath,
    setWorkspaceLock,
    showError,
    workspace,
  ]);

  const trashSelected = useCallback(async () => {
    if (selectedNode) {
      await trashNodes([selectedNode]);
    }
  }, [selectedNode, trashNodes]);

  const importIntoFolder = useCallback(
    async (parentPath: string, source: FolderImportSource) => {
      if (!workspace || workspaceLockedRef.current) {
        return;
      }
      const expectedGeneration = vaultGeneration.current;
      const expectedVaultPath = workspace.vaultPath;
      let mutationStarted = false;
      let importedPaths: string[] = [];
      try {
        if (
          !(await beginEntryMutation(
            expectedGeneration,
            (path) => path === parentPath,
          ))
        ) {
          return;
        }
        mutationStarted = true;
        const imported =
          source === "clipboard"
            ? await api.pasteFilesIntoFolder(parentPath, pastedImageName(new Date()))
            : source === "picker"
              ? await api.addFileToFolder(parentPath)
              : await api.importDroppedFiles(parentPath);
        if (imported.length === 0) {
          return;
        }
        importedPaths = imported.map((node) => node.path);
        setWorkspace((current) =>
          current?.vaultPath === expectedVaultPath
            ? {
                ...current,
                tree: imported.reduce(insertWorkspaceNode, current.tree),
              }
            : current,
        );
        await refreshIgnoredStatus(expectedGeneration, expectedVaultPath, importedPaths);
        setExpandedPaths((current) => {
          const next = new Set(current);
          for (const path of workspaceAncestorPaths(imported[0].path)) {
            next.add(path);
          }
          return next;
        });
        setSelectedPath(imported[imported.length - 1].path);
        setStatus(
          imported.length === 1
            ? `Added ${imported[0].name}`
            : `Added ${imported.length} files`,
        );
      } catch (caught) {
        importedPaths = [];
        showError(caught);
      } finally {
        if (mutationStarted) {
          setWorkspaceLock(false);
        }
      }
      if (importedPaths.length > 0) {
        scheduleIndexRebuild(importedPaths);
      }
    },
    [
      beginEntryMutation,
      refreshIgnoredStatus,
      scheduleIndexRebuild,
      setWorkspaceLock,
      showError,
      workspace,
    ],
  );

  const duplicateNode = useCallback(
    async (node: FileNode) => {
      if (
        !workspace ||
        node.kind === "folder" ||
        workspaceLockedRef.current
      ) {
        return;
      }
      const expectedGeneration = vaultGeneration.current;
      const expectedVaultPath = workspace.vaultPath;
      let mutationStarted = false;
      let duplicated = false;
      let duplicatedPath: string | null = null;
      try {
        if (
          !(await beginEntryMutation(
            expectedGeneration,
            (path) => path === node.path,
          ))
        ) {
          return;
        }
        mutationStarted = true;
        const duplicate = await api.duplicateFile(node.path);
        duplicatedPath = duplicate.path;
        setWorkspace((current) =>
          current?.vaultPath === expectedVaultPath
            ? {
                ...current,
                tree: insertWorkspaceNode(current.tree, duplicate),
              }
            : current,
        );
        await refreshIgnoredStatus(
          expectedGeneration,
          expectedVaultPath,
          isGitignorePath(duplicate.path)
            ? gitignoreRefreshScope(duplicate.path)
            : [duplicate.path],
        );
        setExpandedPaths((current) => {
          const next = new Set(current);
          for (const path of workspaceAncestorPaths(duplicate.path)) {
            next.add(path);
          }
          return next;
        });
        setSelectedPath(duplicate.path);
        setStatus(`Duplicated ${node.name} as ${duplicate.name}`);
        duplicated = true;
      } catch (caught) {
        showError(caught);
      } finally {
        if (mutationStarted) {
          setWorkspaceLock(false);
        }
      }
      if (duplicated && duplicatedPath) {
        scheduleIndexRebuild([duplicatedPath]);
      }
    },
    [
      beginEntryMutation,
      refreshIgnoredStatus,
      scheduleIndexRebuild,
      setWorkspaceLock,
      showError,
      workspace,
    ],
  );

  const toggleBookmarkForNode = useCallback(async (node: FileNode | null) => {
    if (
      !workspace ||
      !node ||
      node.kind === "folder" ||
      workspaceLockedRef.current
    ) {
      return;
    }
    try {
      await api.setBookmark(node.path, !node.bookmarked);
      await refreshWorkspace([node.path]);
    } catch (caught) {
      showError(caught);
    }
  }, [refreshWorkspace, showError, workspace]);

  const bookmarkNodes = useCallback(
    async (nodes: readonly FileNode[], bookmarked: boolean) => {
      const files = nodes.filter(
        (node) => node.kind !== "folder" && node.bookmarked !== bookmarked,
      );
      if (!workspace || files.length === 0 || workspaceLockedRef.current) {
        return;
      }
      try {
        for (const node of files) {
          await api.setBookmark(node.path, bookmarked);
        }
        setStatus(
          bookmarked
            ? `Bookmarked ${entriesLabel(files)}`
            : `Removed bookmarks from ${entriesLabel(files)}`,
        );
      } catch (caught) {
        showError(caught);
      }
      await refreshWorkspace(files.map((node) => node.path));
    },
    [refreshWorkspace, showError, workspace],
  );

  const pinNodes = useCallback(
    async (nodes: readonly FileNode[], pinned: boolean) => {
      const entries = nodes.filter((node) => node.pinned !== pinned);
      if (!workspace || entries.length === 0 || workspaceLockedRef.current) {
        return;
      }
      try {
        for (const node of entries) {
          await api.setEntryPinned(node.path, pinned);
        }
        setStatus(`${pinned ? "Pinned" : "Unpinned"} ${entriesLabel(entries)}`);
      } catch (caught) {
        showError(caught);
      }
      await refreshWorkspace();
    },
    [refreshWorkspace, showError, workspace],
  );

  const setWelcomePageForNode = useCallback(
    async (node: FileNode | null) => {
      if (
        !workspace ||
        workspaceLockedRef.current ||
        (node !== null && node.kind !== "markdown")
      ) {
        return;
      }
      const vaultPath = workspace.vaultPath;
      const generation = vaultGeneration.current;
      let workspaceOperationStarted = false;
      try {
        if (!(await beginWorkspaceOperation())) {
          return;
        }
        workspaceOperationStarted = true;
        const welcomePage = await api.setWelcomePagePath(node?.path ?? null);
        if (generation !== vaultGeneration.current) {
          return;
        }
        setWorkspace((current) =>
          current?.vaultPath === vaultPath
            ? { ...current, welcomePage }
            : current,
        );
        setStatus(
          node
            ? `${node.name} is the vault welcome page`
            : welcomePage.effectivePath
              ? `Using ${welcomePage.effectivePath} as the vault welcome page`
              : "Vault welcome page cleared",
        );
      } catch (caught) {
        showError(caught);
      } finally {
        if (workspaceOperationStarted) {
          setWorkspaceLock(false);
        }
      }
    },
    [
      beginWorkspaceOperation,
      setWorkspaceLock,
      showError,
      workspace,
    ],
  );

  const toggleBookmark = useCallback(
    async () => toggleBookmarkForNode(selectedNode),
    [selectedNode, toggleBookmarkForNode],
  );

  const togglePinnedNode = useCallback(async (node: FileNode | null) => {
    if (!workspace || !node || workspaceLockedRef.current) {
      return;
    }
    try {
      const pinned = !node.pinned;
      await api.setEntryPinned(node.path, pinned);
      await refreshWorkspace();
      setStatus(pinned ? "Pinned to top of folder" : "Unpinned from folder");
    } catch (caught) {
      showError(caught);
    }
  }, [refreshWorkspace, showError, workspace]);

  const togglePinned = useCallback(
    async () => togglePinnedNode(selectedNode),
    [selectedNode, togglePinnedNode],
  );

  const moveNodeInOrder = useCallback(
    async (node: FileNode | null, direction: -1 | 1) => {
      if (!workspace || !node || workspaceLockedRef.current) {
        return;
      }
      const siblings = findSiblings(workspace.tree, node.path);
      const index = siblings.findIndex((candidate) => candidate.path === node.path);
      const destination = index + direction;
      if (
        index < 0 ||
        destination < 0 ||
        destination >= siblings.length ||
        siblings[destination].pinned !== node.pinned
      ) {
        return;
      }
      const reordered = [...siblings];
      [reordered[index], reordered[destination]] = [
        reordered[destination],
        reordered[index],
      ];
      try {
        await api.setEntryOrder(reordered.map((node) => node.path));
        await refreshWorkspace();
        setStatus("Updated folder order");
      } catch (caught) {
        showError(caught);
      }
    },
    [refreshWorkspace, showError, workspace],
  );

  const moveSelected = useCallback(
    async (direction: -1 | 1) => moveNodeInOrder(selectedNode, direction),
    [moveNodeInOrder, selectedNode],
  );

  const restoreTrash = useCallback(
    async (itemId: number) => {
      if (!workspace || workspaceLockedRef.current) {
        return;
      }
      const expectedGeneration = vaultGeneration.current;
      const expectedVaultPath = workspace.vaultPath;
      let mutationStarted = false;
      let restored = false;
      let restoredPath: string | null = null;
      try {
        if (
          !(await beginEntryMutation(expectedGeneration, () => false))
        ) {
          return;
        }
        mutationStarted = true;
        const restoredNode = await api.restoreTrashItem(itemId);
        restoredPath = restoredNode.path;
        setWorkspace((current) =>
          current?.vaultPath === expectedVaultPath
            ? {
                ...current,
                tree: insertWorkspaceNode(current.tree, restoredNode),
                trash: current.trash.filter((item) => item.id !== itemId),
              }
            : current,
        );
        if (restoredNode.kind === "folder") {
          await refreshProjectConfiguration(
            expectedGeneration,
            expectedVaultPath,
          );
        } else {
          await refreshIgnoredStatus(
            expectedGeneration,
            expectedVaultPath,
            isGitignorePath(restoredNode.path)
              ? gitignoreRefreshScope(restoredNode.path)
              : [restoredNode.path],
          );
        }
        setExpandedPaths((current) => {
          const next = new Set(current);
          for (const path of workspaceAncestorPaths(restoredNode.path)) {
            next.add(path);
          }
          return next;
        });
        showSidebarView("files");
        setSelectedPath(restoredNode.path);
        setStatus(`Restored ${restoredNode.name}`);
        restored = true;
      } catch (caught) {
        showError(caught);
      } finally {
        if (mutationStarted) {
          setWorkspaceLock(false);
        }
      }
      if (restored && restoredPath) {
        scheduleIndexRebuild([restoredPath]);
      }
    },
    [
      beginEntryMutation,
      refreshProjectConfiguration,
      refreshIgnoredStatus,
      scheduleIndexRebuild,
      setWorkspaceLock,
      showError,
      workspace,
    ],
  );

  const emptyTrash = useCallback(async () => {
    if (
      !workspace ||
      workspace.trash.length === 0 ||
      workspaceLockedRef.current
    ) {
      return;
    }
    if (
      !(await requestConfirmation({
        title: "Empty trash permanently",
        message:
          "Permanently delete every item in Denote Trash? This cannot be undone.",
        confirmLabel: "Empty trash",
        dangerous: true,
      }))
    ) {
      return;
    }
    try {
      if (!(await beginWorkspaceOperation())) {
        return;
      }
      const removed = await api.emptyTrash();
      // The trash is never indexed, so no note has to be read again.
      await refreshWorkspace();
      setStatus(`Permanently deleted ${removed} trash item${removed === 1 ? "" : "s"}`);
    } catch (caught) {
      showError(caught);
    } finally {
      setWorkspaceLock(false);
    }
  }, [
    beginWorkspaceOperation,
    refreshWorkspace,
    requestConfirmation,
    setWorkspaceLock,
    showError,
    workspace,
  ]);

  const openHistoryForNode = useCallback(async (node: FileNode | null) => {
    if (!workspace || !node || node.kind === "folder" || node.kind === "pdf") {
      return;
    }
    if (workspaceLockedRef.current) {
      return;
    }
    setHistoryTarget({ path: node.path, title: node.name });
    setHistoryOpen(true);
    setHistoryLoading(true);
    try {
      setHistoryRevisions(await api.listHistory(node.path));
    } catch (caught) {
      showError(caught);
    } finally {
      setHistoryLoading(false);
    }
  }, [showError, workspace]);

  const openHistory = useCallback(
    async () => openHistoryForNode(activeNode),
    [activeNode, openHistoryForNode],
  );

  const previewReplace = useCallback(
    async (
      request: ReplaceRequest,
      only?: number,
    ): Promise<ReplacePreview[]> => {
      if (!workspace) {
        throw new Error("Open a vault before previewing replacements.");
      }
      const includesPath =
        request.scope === "files" ? pathMatcher(request.pathPattern) : () => true;
      if (!(await beginWorkspaceOperation())) {
        throw new Error("Unable to save open notes before building the preview.");
      }
      try {
        let sources: ReplaceSource[];
        if (request.scope === "current") {
          const tab = tabsRef.current.find(
            (candidate) => candidate.path === activePathRef.current,
          );
          if (!tab || !hasReplaceableText(tab)) {
            throw new Error(
              "Open an editable note before previewing replacements.",
            );
          }
          sources = [{ ...tab, contentHash: tab.savedHash }];
        } else {
          const batch = await api.listEditableDocuments();
          if (batch.truncated) {
            throw new Error(
              "Vault-wide replace exceeds the 256 MB preview limit. Use current-file replace or a smaller vault.",
            );
          }
          if (batch.skippedCount > 0) {
            throw new Error(
              `Vault-wide replace could not read ${batch.skippedCount} file${
                batch.skippedCount === 1 ? "" : "s"
              }. Fix access or file-size issues before replacing.`,
            );
          }
          sources = batch.documents.filter(({ path }) => includesPath(path));
        }
        await probeRegex(sources.map(({ content }) => content), request);
        return previewReplacements(sources, request, only);
      } finally {
        setWorkspaceLock(false);
      }
    },
    [beginWorkspaceOperation, setWorkspaceLock, workspace],
  );

  /** Saves each text over the exact version it was made from. */
  const writeReplacements = useCallback(
    async (
      replacements: Replacement[],
      reason: string,
    ): Promise<ReplaceApplySummary> => {
      const summary: ReplaceApplySummary = {
        appliedFiles: 0,
        failedFiles: 0,
        replacedOccurrences: 0,
        addedCharacters: 0,
        undo: [],
      };
      if (!workspace || replacements.length === 0) {
        return summary;
      }
      let resolveCriticalOperation: () => void = () => {};
      const criticalOperation = new Promise<void>((resolve) => {
        resolveCriticalOperation = resolve;
      });
      criticalOperations.current.add(criticalOperation);
      const applied = new Map<
        string,
        {
          content: string;
          contentHash: string;
          stats: EditorTab["stats"];
        }
      >();
      try {
        if (!(await beginWorkspaceOperation())) {
          return { ...summary, failedFiles: replacements.length };
        }
        for (const replacement of replacements) {
          const { path, before, after, encoding, lineEnding, occurrences } = replacement;
          try {
            const outcome = await api.saveNote(
              path,
              after,
              encoding,
              lineEnding,
              reason,
              replacement.contentHash,
            );
            let stats = outcome.stats;
            try {
              stats = await api.recordEdit(path);
            } catch (caught) {
              showError(caught);
            }
            applied.set(path, {
              content: after,
              contentHash: outcome.contentHash,
              stats,
            });
            summary.appliedFiles += 1;
            summary.replacedOccurrences += occurrences;
            if (before !== undefined) {
              summary.addedCharacters += after.length - before.length;
              summary.undo.push({
                path,
                occurrences,
                content: before,
                contentHash: outcome.contentHash,
                encoding,
                lineEnding,
              });
            }
          } catch (caught) {
            summary.failedFiles += 1;
            showError(caught);
          }
        }

        // An editor that can show the new text as it is keeps its place and undo.
        const updated = new Set(
          paneStateRef.current.panes.flatMap(({ activePath, tabs }) => {
            const tab = tabs.find(({ path }) => path === activePath);
            const replacement = tab && !isParked(tab) && applied.get(tab.path);
            if (!replacement) return [];
            try {
              return sourceUpdates.current.get(tab.path)?.(replacement.content) ? [tab.path] : [];
            } catch (caught) {
              console.error("Unable to update the open editor", caught);
              return [];
            }
          }),
        );
        commitTabs((current) =>
          current.map((tab) => {
            const replacement = isParked(tab) ? undefined : applied.get(tab.path);
            return replacement
              ? {
                  ...tab,
                  content: replacement.content,
                  savedContent: replacement.content,
                  savedHash: replacement.contentHash,
                  stats: replacement.stats,
                  editorRevision: tab.editorRevision + (updated.has(tab.path) ? 0 : 1),
                  editRecorded: false,
                  saveState: "saved",
                }
              : tab;
          }),
        );
        if (applied.size > 0) {
          setSearchNavigation(null);
        }
        for (const tab of tabsRef.current) {
          if (tab.kind === "image" && applied.has(tab.path)) {
            try {
              const imageDataUrl = await api.readImageDataUrl(tab.path);
              commitTabs((current) =>
                current.map((candidate) =>
                  candidate.path === tab.path
                    ? { ...candidate, imageDataUrl }
                    : candidate,
                ),
              );
            } catch (caught) {
              showError(caught);
            }
          }
        }
        const paths = replacements.map(({ path }) => path);
        // Like a save, this only changes known files. The vault is read again
        // when one of them was not as expected or decides which files to ignore.
        if (summary.failedFiles > 0 || paths.some(isGitignorePath)) {
          await refreshAndReindex(paths);
        } else {
          scheduleIndexRebuild(paths);
        }
        return summary;
      } finally {
        setWorkspaceLock(false);
        criticalOperations.current.delete(criticalOperation);
        resolveCriticalOperation();
      }
    },
    [
      beginWorkspaceOperation,
      commitTabs,
      refreshAndReindex,
      scheduleIndexRebuild,
      setWorkspaceLock,
      showError,
      workspace,
    ],
  );

  const applyReplace = useCallback(
    async (
      request: ReplaceRequest,
      { previews, only }: { previews?: ReplacePreview[]; only?: number },
    ): Promise<ReplaceApplySummary> => {
      const selected = previews ?? (await previewReplace(request, only));
      const summary = await writeReplacements(
        selected.map(({ originalContent, replacedContent, ...preview }) => ({
          ...preview,
          before: originalContent,
          after: replacedContent,
        })),
        request.scope === "current" ? "replace in note" : "replace across vault",
      );
      if (summary.appliedFiles > 0) {
        setStatus(
          `Replaced ${summary.replacedOccurrences} occurrence${
            summary.replacedOccurrences === 1 ? "" : "s"
          } in ${summary.appliedFiles} file${summary.appliedFiles === 1 ? "" : "s"}`,
        );
      }
      return summary;
    },
    [previewReplace, writeReplacements],
  );

  const undoReplace = useCallback(
    async (entries: ReplaceUndo[]): Promise<ReplaceApplySummary> => {
      const summary = await writeReplacements(
        entries.map(({ content, ...entry }) => ({ ...entry, after: content })),
        "undo replace",
      );
      if (summary.appliedFiles > 0) {
        setStatus("Replace undone");
      }
      return summary;
    },
    [writeReplacements],
  );

  const reloadTab = useCallback(async (path: string) => {
    const target = tabsRef.current.find((tab) => tab.path === path);
    if (!target || workspaceLockedRef.current) {
      return;
    }
    if (
      tabHasUnsavedChanges(target) &&
      !(await requestConfirmation({
        title: "Reload from disk",
        message:
          "Discard the unsaved editor content and reload the current file from disk?",
        confirmLabel: "Reload",
        dangerous: true,
      }))
    ) {
      return;
    }
    await acquireWorkspaceLock();
    try {
      const timer = saveTimers.current.get(path);
      if (timer) {
        window.clearTimeout(timer);
        saveTimers.current.delete(path);
      }
      await saveQueues.current.get(path);
      cancelPendingPath(path);
      const fresh = await readEditorTab(path, target.kind, target.title);
      commitTabs((current) =>
        current.map((tab) =>
          tab.path === path
            ? { ...reloadedTab(tab, fresh), editorRevision: tab.editorRevision + 1 }
            : tab,
        ),
      );
      releasePdfBytes(target.pdfData);
      await drafts.forget(path);
      setStatus("Reloaded from disk");
      scheduleIndexRebuild([path]);
    } catch (caught) {
      showError(caught);
    } finally {
      setWorkspaceLock(false);
    }
  }, [
    acquireWorkspaceLock,
    cancelPendingPath,
    commitTabs,
    drafts,
    readEditorTab,
    requestConfirmation,
    scheduleIndexRebuild,
    setWorkspaceLock,
    showError,
  ]);

  const externalChanges = useExternalChanges({
    workspace,
    workspaceLocked,
    workspaceRef,
    workspaceLockedRef,
    vaultGeneration,
    closingWindow,
    restoringTabSession,
    pendingDraftRestore,
    tabsRef,
    saveQueues,
    drafts,
    findNode,
    commitTabs,
    commitPaneState,
    acquireWorkspaceLock,
    setWorkspaceLock,
    cancelPendingPath,
    saveTab,
    readEditorTab,
    reloadTab,
    reloadOpenTabsFromDisk,
    closeTabs,
    refreshAndReindex,
    scheduleIndexRebuild,
    setStatus,
    showError,
  });
  refreshExternalWorkspaceRef.current = externalChanges.refreshAll;
  const copyActiveFilePath = useCallback(async () => {
    if (!activeFileTab || workspaceLockedRef.current) {
      return;
    }
    try {
      await api.copyFilePath(activeFileTab.path);
      setStatus("Copied file path");
    } catch (caught) {
      showError(caught);
    }
  }, [activeFileTab, showError]);

  const copyNodePath = useCallback(
    async (node: FileNode) => {
      if (node.kind === "folder" || workspaceLockedRef.current) {
        return;
      }
      try {
        await api.copyFilePath(node.path);
        setStatus("Copied file path");
      } catch (caught) {
        showError(caught);
      }
    },
    [showError],
  );

  const revealNode = useCallback(
    async (node: FileNode) => {
      if (node.kind === "folder" || workspaceLockedRef.current) {
        return;
      }
      try {
        const absolutePath = await api.resolveFilePath(node.path);
        await revealItemInDir(absolutePath);
        setStatus(`Revealed ${node.name}`);
      } catch (caught) {
        showError(caught);
      }
    },
    [showError],
  );

  const copyActiveFileContent = useCallback(async () => {
    if (
      !activeFileTab ||
      activeFileTab.kind === "pdf" ||
      workspaceLockedRef.current
    ) {
      return;
    }
    try {
      await api.copyFileContent(activeFileTab.content);
      setStatus("Copied file content");
    } catch (caught) {
      showError(caught);
    }
  }, [activeFileTab, showError]);

  const copyActiveFileForAttachment = useCallback(async () => {
    if (!activeFileTab || workspaceLockedRef.current) {
      return;
    }
    try {
      await api.copyFileForAttachment(
        activeFileTab.path,
        activeFileTab.kind === "pdf"
          ? bytesToBase64(activeFileTab.pdfData ?? new Uint8Array())
          : activeFileTab.content,
        activeFileTab.kind === "pdf"
          ? "base64"
          : activeFileTab.encoding,
        activeFileTab.lineEnding,
      );
      setStatus(
        workspace?.encryption.enabled
          ? "Copied temporary plaintext file for attachment"
          : "Copied file for attachment",
      );
    } catch (caught) {
      showError(caught);
    }
  }, [activeFileTab, showError, workspace?.encryption.enabled]);

  const commitSidebarWidth = useCallback(
    (width: number) => {
      try {
        setSidebarWidth(saveSidebarWidth(width));
      } catch (caught) {
        showError(caught);
      }
    },
    [showError],
  );

  const commitOutlineWidth = useCallback(
    (width: number) => {
      try {
        setOutlineWidth(saveOutlineWidth(width));
      } catch (caught) {
        showError(caught);
      }
    },
    [showError],
  );

  const setActiveRawEditing = useCallback((rawEditing: boolean) => {
    if (!activePathRef.current) {
      return;
    }
    commitTabs((current) =>
      current.map((tab) =>
        tab.path === activePathRef.current &&
        (tab.kind === "image" ||
          (tab.encoding === "utf8" &&
            (structuredViewerForPath(structuredViewers, tab.path) ||
              kanbanBoardForPath(kanbanBoards, tab.path, tab.content))))
          ? { ...tab, rawEditing }
          : tab,
      ),
    );
    setStatus(
      rawEditing
        ? "Markdown source view"
        : activeKanbanBoard
          ? "Board view"
          : "Structured view",
    );
  }, [activeKanbanBoard, commitTabs, kanbanBoards, structuredViewers]);

  const toggleReadMode = useCallback(() => {
    const path = activePathRef.current;
    if (!path) {
      return;
    }
    const active = tabsRef.current.find((tab) => tab.path === path);
    if (active?.kind === "pdf") {
      setStatus("PDF files are always read-only");
      return;
    }
    commitTabs((current) =>
      current.map((tab) =>
        tab.path === path ? { ...tab, readOnly: !tab.readOnly } : tab,
      ),
    );
    const nextReadOnly =
      tabsRef.current.find((tab) => tab.path === path)?.readOnly ?? false;
    setStatus(nextReadOnly ? "Read mode" : "Write mode");
  }, [commitTabs]);

  const restoreRevision = useCallback(
    async (revisionId: number) => {
      if (!workspace || !historyTarget) {
        return;
      }
      if (workspaceLockedRef.current) {
        return;
      }
      const restorePath = historyTarget.path;
      try {
        if (!(await beginWorkspaceOperation())) {
          return;
        }
        if (!(await flushTab(restorePath))) {
          setStatus("Restore cancelled because the note could not be saved");
          return;
        }
        const document = await api.restoreRevision(restorePath, revisionId);
        commitTabs((current) =>
          current.map((tab) =>
            tab.path === restorePath
              ? {
                  ...tab,
                  content: document.content,
                  savedContent: document.content,
                  savedHash: document.contentHash,
                  encoding: document.encoding,
                  lineEnding: document.lineEnding,
                  stats: document.stats,
                  editorRevision: tab.editorRevision + 1,
                  editRecorded: false,
                  saveState: "saved",
                }
              : tab,
          ),
        );
        if (findNode(workspace.tree, restorePath)?.kind === "image") {
          const imageDataUrl = await api.readImageDataUrl(restorePath);
          commitTabs((current) =>
            current.map((tab) =>
              tab.path === restorePath ? { ...tab, imageDataUrl } : tab,
            ),
          );
        }
        setHistoryOpen(false);
        setHistoryTarget(null);
        setStatus("Revision restored");
        scheduleIndexRebuild([restorePath]);
      } catch (caught) {
        showError(caught);
      } finally {
        setWorkspaceLock(false);
      }
    },
    [
      beginWorkspaceOperation,
      commitTabs,
      flushTab,
      historyTarget,
      scheduleIndexRebuild,
      setWorkspaceLock,
      showError,
      workspace,
    ],
  );

  const openWebLinksWithPolicy = useCallback(
    async (
      urls: string[],
      policy: ExternalDomainPolicy,
      progress = { opened: 0, failed: 0 },
      sensitive = false,
    ) => {
      let { opened, failed } = progress;
      for (let index = 0; index < urls.length; index += 1) {
        const url = externalLinkTarget(urls[index]);
        const domain = externalDomain(url);
        if (!domain) {
          failed += 1;
          continue;
        }
        if (!isExternalDomainAllowed(policy, domain)) {
          setPendingExternalLink({
            url,
            kind: "domain",
            subject: domain,
            remainingUrls: urls.slice(index + 1),
            opened,
            failed,
            sensitive,
          });
          return;
        }
        try {
          await api.openExternalUri(url);
          opened += 1;
        } catch (caught) {
          failed += 1;
          if (sensitive) console.error("Unable to open the credential service link.");
          else console.error(`Unable to open ${url}:`, caught);
        }
      }
      if (failed > 0) {
        showLinkError(
          `Opened ${opened} external link${
            opened === 1 ? "" : "s"
          }; ${failed} failed.`,
        );
      } else if (opened > 0) {
        setStatus(
          `Opened ${opened} external link${opened === 1 ? "" : "s"}`,
        );
      }
    },
    [showLinkError],
  );

  const allowPendingExternalLink = useCallback(
    async (allowAll: boolean) => {
      const pending = pendingExternalLink;
      if (!pending) {
        return;
      }
      let policy = externalDomainPolicy;
      if (pending.sensitive) {
        policy = allowExternalDomain(externalDomainPolicy, pending.subject);
      } else if (pending.kind === "domain") {
        const nextPolicy = allowAll
          ? { ...externalDomainPolicy, allowAll: true }
          : allowExternalDomain(externalDomainPolicy, pending.subject);
        const saved = persistExternalDomainPolicy(nextPolicy);
        if (!saved) {
          return;
        }
        policy = saved;
      }
      setPendingExternalLink(null);
      if (pending.kind === "domain") {
        await openWebLinksWithPolicy(
          [pending.url, ...pending.remainingUrls],
          policy,
          { opened: pending.opened, failed: pending.failed },
          pending.sensitive,
        );
        return;
      }
      try {
        await api.openExternalUri(pending.url);
      } catch (caught) {
        showLinkError(caught);
      }
    },
    [
      externalDomainPolicy,
      pendingExternalLink,
      openWebLinksWithPolicy,
      persistExternalDomainPolicy,
      showLinkError,
    ],
  );

  const reportBug = useCallback(
    (currentError: AppError | null) => {
      try {
        const url = buildBugReportUrl({
          buildInfo: BUILD_INFO,
          runtimeInfo: updateRuntimeInfo,
          currentError,
          diagnostics: recentDiagnostics.current,
          privateNames: privateWorkspaceNames(workspace),
        });
        void openWebLinksWithPolicy([url], externalDomainPolicy);
      } catch (caught) {
        showError(caught);
      }
    },
    [
      externalDomainPolicy,
      openWebLinksWithPolicy,
      updateRuntimeInfo,
      showError,
    ],
  );

  const openLinkFromTab = useCallback(
    async (sourceTab: EditorTab | null, href: string, linkText = "") => {
      if (!sourceTab || !href) {
        return;
      }
      const sourcePane = findPaneByPath(
        paneStateRef.current.panes,
        sourceTab.path,
      );
      try {
        const target =
          recoverMarkdownLinkTarget(sourceTab.content, linkText, href) ?? href;
        const normalizedTarget = externalLinkTarget(target);
        if (/^file:/i.test(normalizedTarget)) {
          if (!isLocalFileUrl(normalizedTarget)) {
            showLinkError("Remote file URLs are not allowed.");
            return;
          }
          await openPath(fileUrlToPath(normalizedTarget));
          return;
        }
        if (isWebLink(normalizedTarget)) {
          const domain = externalDomain(normalizedTarget);
          if (!domain) {
            showLinkError(`Invalid external link: ${target}`);
            return;
          }
          if (!isExternalDomainAllowed(externalDomainPolicy, domain)) {
            setPendingExternalLink({
              url: normalizedTarget,
              kind: "domain",
              subject: domain,
              remainingUrls: [],
              opened: 0,
              failed: 0,
            });
            return;
          }
          await openWebLinksWithPolicy(
            [normalizedTarget],
            externalDomainPolicy,
          );
          return;
        }
        if (hasUriScheme(normalizedTarget)) {
          if (isBlockedExternalScheme(normalizedTarget)) {
            showLinkError(
              `External protocol is not allowed: ${
                normalizedTarget.split(":", 1)[0]
              }`,
            );
            return;
          }
          const scheme = normalizedTarget.split(":", 1)[0];
          if (scheme === "mailto" || scheme === "tel") {
            await api.openExternalUri(normalizedTarget);
          } else {
            setPendingExternalLink({
              url: normalizedTarget,
              kind: "protocol",
              subject: scheme,
              remainingUrls: [],
              opened: 0,
              failed: 0,
            });
          }
          return;
        }
        const resolved = resolveInternalLink(
          sourceTab.path,
          normalizedTarget,
          allFiles
            .filter((node) => node.kind !== "folder")
            .map((node) => node.path),
        );
        if (!resolved) {
          const implicitExternalTarget =
            implicitHttpsTarget(normalizedTarget);
          if (implicitExternalTarget) {
            await openWebLinksWithPolicy(
              [implicitExternalTarget],
              externalDomainPolicy,
            );
            return;
          }
          showLinkError(`Link target not found: ${normalizedTarget}`);
          return;
        }
        await openFileInPane(
          resolved.path,
          sourcePane?.id ?? paneStateRef.current.focusedPaneId,
          resolved.anchor,
          true,
        );
      } catch (caught) {
        showLinkError(caught);
      }
    },
    [
      allFiles,
      externalDomainPolicy,
      openFileInPane,
      openWebLinksWithPolicy,
      showLinkError,
    ],
  );

  const revealHeading = useCallback(
    (anchor: string): boolean => {
      const slug = slugifyHeading(anchor);
      const sourceEditorElement = document.querySelector<HTMLElement>(
        `.workspace-pane[data-focused="true"] ${VISIBLE_SURFACE} .mdxeditor-source-editor .cm-editor`,
      );
      const sourceView = sourceEditorElement
        ? EditorView.findFromDOM(sourceEditorElement)
        : null;
      if (
        sourceView &&
        activeFileTab?.kind === "markdown" &&
        activeFileTab.encoding === "utf8"
      ) {
        const range = sourceHeadingRange(sourceView, slug) ??
          namedAnchorRange(sourceView.state.doc.toString(), anchor);
        if (!range) {
          return false;
        }
        sourceView.dispatch({
          selection: { anchor: range.from, head: range.to },
          effects: EditorView.scrollIntoView(range.from, { y: "center" }),
        });
        sourceView.focus();
        return true;
      }
      const focusedPaneSelector = `.workspace-pane[data-focused="true"] ${VISIBLE_SURFACE}`;
      const candidates = document.querySelectorAll<HTMLElement>(
        [1, 2, 3, 4, 5, 6]
          .map(
            (depth) =>
              `${focusedPaneSelector} .denote-editor-content h${depth}`,
          )
          .join(", "),
      );
      const target = [...candidates].find(
        (element) =>
          element.closest<HTMLElement>(".mdxeditor-rich-text-editor")?.style
            .display !== "none" &&
          (element.id === slug ||
            slugifyHeading(element.textContent ?? "") === slug),
      ) ?? [...document.querySelectorAll<HTMLElement>(
        `${focusedPaneSelector} .denote-editor-content [data-denote-anchor]`,
      )].find(({ dataset }) => dataset.denoteAnchor?.split(" ").includes(anchor));
      if (target) {
        for (let details = target.closest("details"); details; details = details.parentElement?.closest("details") ?? null) {
          details.open = true;
        }
        const previousTabIndex = target.getAttribute("tabindex");
        target.tabIndex = -1;
        target.classList.add("denote-heading-target");
        target.scrollIntoView({ behavior: "smooth", block: "start" });
        target.focus({ preventScroll: true });
        window.setTimeout(() => {
          target.classList.remove("denote-heading-target");
          if (previousTabIndex === null) {
            target.removeAttribute("tabindex");
          } else {
            target.setAttribute("tabindex", previousTabIndex);
          }
        }, 1_600);
        return true;
      }
      return false;
    },
    [activeFileTab],
  );

  const navigateToHeading = useCallback((heading: HeadingItem) => {
    if (activePath) {
      setHeadingNavigation({ path: activePath, anchor: heading.slug });
    }
  }, [activePath]);

  const navigateToSourceLine = useCallback(
    (line: number) => {
      if (activePath) {
        setSourceNavigation({
          path: activePath,
          request: ++sourceNavigationSequence.current,
          line,
        });
      }
    },
    [activePath],
  );

  const navigateToSourceProgress = useCallback(
    (progress: number) => {
      if (activePath) {
        setSourceNavigation({
          path: activePath,
          request: ++sourceNavigationSequence.current,
          progress,
        });
      }
    },
    [activePath],
  );

  const focusVaultSearch = useCallback(() => {
    setSearchLocation("*");
    showSidebarView("search");
    setSearchQueryFocusRequest((current) => current + 1);
  }, [showSidebarView]);

  const openFindBar = useCallback((replace: boolean) => {
    setFindBar({ id: ++findBarSequence.current, replace });
  }, []);

  const closeFindBar = useCallback(() => {
    setFindBar(null);
    setSearchNavigation((current) => (current?.find ? null : current));
  }, []);

  const navigateToFindMatch = useCallback(
    (match: SearchMatch, query: FindQuery, explicit: boolean) => {
      const tab = tabsRef.current.find(
        (candidate) => candidate.path === activePathRef.current,
      );
      if (!tab) {
        return;
      }
      setSearchNavigation({
        ...match,
        path: tab.path,
        request: ++searchNavigationRequest.current,
        text: tab.content.slice(match.from, match.to),
        find: { query, explicit, range: documentRange(tab.content, match) },
      });
    },
    [],
  );

  const findInFolder = useCallback(
    (path: string) => {
      setSearchLocation(`${path.replace(/\/+$/, "")}/`);
      showSidebarView("search");
      setSearchQueryFocusRequest((current) => current + 1);
    },
    [showSidebarView],
  );

  const findFile = useMemo(
    () =>
      activeFileTab && hasReplaceableText(activeFileTab)
        ? {
            path: activeFileTab.path,
            content: activeFileTab.content,
            readOnly: Boolean(activeFileTab.readOnly || activeFileTab.sanitizeAttempt),
          }
        : null,
    [activeFileTab],
  );

  const focusCurrentDocumentSearch = useCallback(() => {
    if (activeFileTab?.kind !== "pdf") {
      if (findFile) {
        openFindBar(false);
      } else {
        focusVaultSearch();
      }
      return;
    }
    const request = ++pdfSearchSequence.current;
    setPdfSearchFocus({
      path: activeFileTab.path,
      request,
    });
    window.setTimeout(() => {
      setPdfSearchFocus((current) =>
        current?.request === request ? null : current,
      );
    }, 0);
  }, [activeFileTab?.kind, activeFileTab?.path, findFile, focusVaultSearch, openFindBar]);

  const navigateToEditorError = useCallback(() => {
    if (activePath) {
      dispatchErrors({ type: "navigate-markdown", path: activePath });
    }
  }, [activePath]);

  useEffect(() => {
    if (!headingNavigation) {
      return;
    }
    if (activePath !== headingNavigation.path) {
      setHeadingNavigation(null);
      return;
    }
    let attempt = 0;
    let timer = 0;
    const navigate = () => {
      if (revealHeading(headingNavigation.anchor)) {
        setHeadingNavigation((current) =>
          current === headingNavigation ? null : current,
        );
        return;
      }
      if (attempt >= 200) {
        setHeadingNavigation((current) =>
          current === headingNavigation ? null : current,
        );
        showLinkError(`Heading not found: #${headingNavigation.anchor}`);
        return;
      }
      attempt += 1;
      timer = window.setTimeout(navigate, 50);
    };
    timer = window.setTimeout(navigate, 0);
    return () => window.clearTimeout(timer);
  }, [activePath, headingNavigation, revealHeading, showLinkError]);

  const modalOpen =
    emojiPickerOpen ||
    encryptionOpen ||
    editorSettingsOpen ||
    vaultSwitcherOpen ||
    commandPaletteOpen ||
    aboutOpen ||
    pendingExternalLink !== null ||
    actionDialog !== null ||
    historyOpen;
  modalOpenRef.current = modalOpen;

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (document.querySelector(".authoring-dialog[open]")) return;
      if (
        event.target instanceof Element &&
        event.target.closest(".pdf-reader__password-dialog")
      ) {
        return;
      }
      const zoom = editorZoomShortcut(event, navigator.platform);
      const paletteShortcut = isCommandPaletteShortcut(
        event,
        navigator.platform,
      );
      const settingsShortcut = isSettingsShortcut(event, navigator.platform);
      if (zoom) {
        event.preventDefault();
        event.stopPropagation();
        if (activeFileTab?.kind === "pdf") {
          const request = ++pdfCommandSequence.current;
          setPdfCommand({
            path: activeFileTab.path,
            request,
            action:
              zoom === "in"
                ? "zoom-in"
                : zoom === "out"
                  ? "zoom-out"
                  : "zoom-reset",
          });
          window.setTimeout(() => {
            setPdfCommand((current) =>
              current?.request === request ? null : current,
            );
          }, 0);
        } else {
          updateEditorFontSize(
            zoom === "in"
              ? editorDisplaySettings.fontSize + 1
              : zoom === "out"
                ? editorDisplaySettings.fontSize - 1
                : DEFAULT_EDITOR_FONT_SIZE,
          );
        }
        return;
      }
      if (paletteShortcut) {
        event.preventDefault();
        event.stopPropagation();
        if (!workspaceLockedRef.current && !modalOpen) {
          setCommandPaletteOpen(true);
        }
        return;
      }
      if (settingsShortcut) {
        event.preventDefault();
        event.stopPropagation();
        if (
          !workspaceLockedRef.current &&
          !modalOpen
        ) {
          setEditorSettingsOpen(true);
        }
        return;
      }
      if (
        workspaceLockedRef.current ||
        modalOpen
      ) {
        return;
      }
      if (event.key === "Escape" && (document.querySelector("[data-speech-capture]") ||
          event.target instanceof Element && event.target.closest(".sensitive-tool-panel, .find-bar"))) return;
      if (isDictationShortcut(event, speechShortcut) && speechTool && !event.repeat && !event.isComposing && !event.getModifierState("AltGraph") &&
          activeFileTab?.encoding === "utf8" && /\.(md|markdown)$/i.test(activeFileTab.path) &&
          !activeFileTab.transient && !activeFileTab.readOnly && isDictationTarget(event.target) && event.target instanceof Element &&
          !event.target.closest(".presentation-editor, .presentation-stage-shell") &&
          !event.defaultPrevented) {
        event.preventDefault();
        event.stopPropagation();
        openSpeech(true);
        return;
      }
      if (isEmojiPickerShortcut(event, navigator.platform) && emojiPickers.length > 0) {
        event.preventDefault();
        event.stopPropagation();
        emojiHost.open(emojiPickers[0]);
        return;
      }
      const modifier = event.metaKey || event.ctrlKey;
      const paneShortcut = paneFocusShortcut(event, navigator.platform);
      if (
        modifier &&
        event.shiftKey &&
        event.key.toLocaleLowerCase() === "o"
      ) {
        event.preventDefault();
        event.stopPropagation();
        setVaultSwitcherOpen(true);
      } else if (isSplitPaneShortcut(event, navigator.platform)) {
        event.preventDefault();
        event.stopPropagation();
        addWorkspacePane();
      } else if (isClosePaneShortcut(event, navigator.platform)) {
        event.preventDefault();
        event.stopPropagation();
        closeWorkspacePane(paneStateRef.current.focusedPaneId);
      } else if (paneShortcut) {
        const canRunPaneShortcut =
          paneShortcut.kind === "index"
            ? paneShortcut.index < paneStateRef.current.panes.length
            : paneStateRef.current.panes.length > 1;
        if (!canRunPaneShortcut) {
          return;
        }
        event.preventDefault();
        event.stopPropagation();
        if (paneShortcut.kind === "index") {
          focusPaneAtIndex(paneShortcut.index);
        } else {
          stepFocusedPane(paneShortcut.direction);
        }
      } else if (isNewTabShortcut(event, navigator.platform)) {
        event.preventDefault();
        event.stopPropagation();
        if (!workspace) {
          showError("Open a vault before creating a tab.");
        } else if (
          workspace.encryption.enabled &&
          !workspace.encryption.unlocked
        ) {
          showError("Unlock the vault before creating a tab.");
        } else {
          createNewTab();
        }
      } else if (isNewFileShortcut(event, navigator.platform)) {
        event.preventDefault();
        event.stopPropagation();
        if (!workspace) {
          showError("Open a vault before creating a file.");
        } else if (workspace.encryption.enabled && !workspace.encryption.unlocked) {
          showError("Unlock the vault before creating a file.");
        } else {
          void createEntry(false);
        }
      } else if (isFindShortcut(event, navigator.platform)) {
        event.preventDefault();
        event.stopPropagation();
        focusCurrentDocumentSearch();
      } else if (isVaultSearchShortcut(event, navigator.platform)) {
        event.preventDefault();
        event.stopPropagation();
        focusVaultSearch();
      } else if (isReplaceShortcut(event, navigator.platform)) {
        event.preventDefault();
        event.stopPropagation();
        openFindBar(true);
      } else if (
        modifier &&
        event.key.toLocaleLowerCase() === "s" &&
        activeFileTab
      ) {
        event.preventDefault();
        event.stopPropagation();
        if (
          activeFileTab.kind !== "pdf" &&
          (activeFileTab.kind !== "image" || activeFileTab.rawEditing)
        ) {
          void saveTab(activeFileTab.path, activeFileTab.content, "manual save");
        }
      } else if (modifier && event.key.toLocaleLowerCase() === "w" && activePath) {
        event.preventDefault();
        event.stopPropagation();
        void closeTab(activePath);
      } else if (event.ctrlKey && event.key === "Tab" && tabs.length > 1) {
        event.preventDefault();
        event.stopPropagation();
        const index = tabs.findIndex((tab) => tab.path === activePath);
        const direction = event.shiftKey ? -1 : 1;
        activateTab(tabs[(index + direction + tabs.length) % tabs.length].path);
      } else if (event.key === "Escape" && showOutline && !emojiHost.getSnapshot().suggestion) {
        setShowOutline(false);
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [
    activePath,
    activeFileTab,
    activateTab,
    addWorkspacePane,
    closeTab,
    closeWorkspacePane,
    createNewTab,
    focusPaneAtIndex,
    stepFocusedPane,
    createEntry,
    editorDisplaySettings.fontSize,
    emojiHost,
    emojiPickers,
    focusCurrentDocumentSearch,
    focusVaultSearch,
    openFindBar,
    modalOpen,
    speechTool,
    speechShortcut,
    openSpeech,
    saveTab,
    showError,
    showOutline,
    tabs,
    updateEditorFontSize,
    workspace,
  ]);

  const macOS = /Mac|iPhone|iPad|iPod/i.test(navigator.platform);
  const commandKey = macOS ? "⌘" : "Ctrl+";
  const workspaceReady =
    workspace !== null &&
    (!workspace.encryption.enabled || workspace.encryption.unlocked);
  const orderedTabs = tabsInVisualOrder(tabs);
  const activeTabIndex = orderedTabs.findIndex(
    (tab) => tab.path === activePath,
  );
  const backHistoryTarget = activeTab ? tabHistoryTarget(activeTab, -1) : null;
  const forwardHistoryTarget = activeTab
    ? tabHistoryTarget(activeTab, 1)
    : null;
  const activeGroup = activeTab?.groupId
    ? tabGroups.find((group) => group.id === activeTab.groupId) ?? null
    : null;
  const activeSiblings =
    workspace && activeNode ? findSiblings(workspace.tree, activeNode.path) : [];
  const activeNodeIndex = activeNode
    ? activeSiblings.findIndex((node) => node.path === activeNode.path)
    : -1;
  const canMoveActiveUp =
    activeNodeIndex > 0 &&
    activeSiblings[activeNodeIndex - 1]?.pinned === activeNode?.pinned;
  const canMoveActiveDown =
    activeNodeIndex >= 0 &&
    activeNodeIndex < activeSiblings.length - 1 &&
    activeSiblings[activeNodeIndex + 1]?.pinned === activeNode?.pinned;
  const activeFileEditable =
    activeFileTab !== null &&
    !activeFileTab.readOnly &&
    (activeFileTab.kind !== "image" || activeFileTab.rawEditing);
  const focusedPaneIndex = panes.findIndex(
    (pane) => pane.id === focusedPaneId,
  );
  const paneAreaList = paneAreas(paneLayout.kind, panes.length);
  const paneSeparatorList = paneSeparators(paneLayout.kind, panes.length);
  const paneTracks = paneLayoutTracks(
    paneLayout,
    panes.length,
    "var(--pane-gap)",
  );
  const splitPaneShortcut = macOS ? "⌘\\" : "Ctrl+\\";
  const selectedDirectory =
    selectedNode?.kind === "folder" ? selectedNode : null;
  const projectCommands = buildProjectCommands({
    workspaceReady,
    workspaceLocked,
    projectRoots: workspace?.projectRoots ?? [],
    projectWorkspaces: workspace?.projectWorkspaces ?? [],
    selectedDirectoryPath: selectedDirectory?.path ?? null,
    onMarkProject: markProject,
    onUnmarkProject: unmarkProject,
    onUnmarkAllProjects: unmarkAllProjects,
    onMarkWorkspace: markWorkspace,
    onUnmarkWorkspace: unmarkWorkspace,
    onUnmarkAllWorkspaces: unmarkAllWorkspaces,
  });
  const fileActionHandlers: FileActionHandlers = {
    welcomePage: workspace?.welcomePage ?? {
      customPath: null,
      effectivePath: null,
    },
    onDuplicate: (node) => void duplicateNode(node),
    onBookmark: (node) => void toggleBookmarkForNode(node),
    onCopyPath: (node) => void copyNodePath(node),
    onOpenHistory: (node) => void openHistoryForNode(node),
    onOpenInNewTab: (node) => void openFileInNewTab(node.path),
    onReveal: (node) => void revealNode(node),
    onSetWelcomePage: (node) => void setWelcomePageForNode(node),
    onRename: (node) => void renameNode(node),
    onMove: (node) => void requestMoveNodes([node]),
    onDelete: (node) => void trashNodes([node]),
  };
  const selectionActions: SelectionActionHandlers = {
    onBookmark: (nodes, bookmarked) => void bookmarkNodes(nodes, bookmarked),
    onPin: (nodes, pinned) => void pinNodes(nodes, pinned),
    onMove: (nodes) => void requestMoveNodes(nodes),
    onDelete: (nodes) => void trashNodes(nodes),
  };
  const primaryKanbanBoard = kanbanBoards[0] ?? null;
  const primaryNoteGraph = noteGraphs[0] ?? null;
  const primaryTaskList = taskLists[0] ?? null;
  const primaryCalendar = calendars[0] ?? null;
  const primaryTextSorter = textSorters[0] ?? null;
  const primaryTimeTracker = timeTrackers[0] ?? null;
  const primaryClock = clocks[0] ?? null;
  const primaryClockModel = primaryClock ? clockController.stateFor(primaryClock).model : null;
  const primaryTimeTrackingState = primaryTimeTracker ? timeTracking.stateFor(primaryTimeTracker) : null;
  const primaryTimer = primaryTimeTrackingState?.model?.sessions.find(
    (session) => session.id === primaryTimeTrackingState.model?.activeSessionId,
  ) ?? null;
  const commandPaletteCommands: CommandPaletteCommand[] = [
    {
      id: "file.find",
      title: "Find file across vaults",
      description: "Search known vaults by filename.",
      category: "Navigation",
      shortcut: `${commandKey}P`,
      kind: "file-search",
      keywords: ["open", "quick"],
    },
    {
      id: "navigation.back",
      title: "Go back in current tab",
      description: "Open the previous file visited in this tab.",
      category: "Navigation",
      disabled: backHistoryTarget === null,
      run: () => navigateTabHistory(-1),
    },
    {
      id: "navigation.forward",
      title: "Go forward in current tab",
      description: "Open the next file visited in this tab.",
      category: "Navigation",
      disabled: forwardHistoryTarget === null,
      run: () => navigateTabHistory(1),
    },
    {
      id: "editor.find",
      title:
        activeFileTab?.kind === "pdf" ? "Find in current PDF" : "Find in current file",
      description: "Search the text of the open file.",
      category: "Editor",
      shortcut: `${commandKey}F`,
      disabled: !workspaceReady,
      run: focusCurrentDocumentSearch,
    },
    {
      id: "vault.search",
      title: "Search vault",
      description: "Search the text of every file.",
      category: "Navigation",
      shortcut: macOS ? "⇧⌘F" : "Ctrl+Shift+F",
      disabled: !workspaceReady,
      run: focusVaultSearch,
    },
    {
      id: "vault.switch",
      title: "Switch vault",
      description: "Choose from known vaults.",
      category: "Vault",
      shortcut: macOS ? "⇧⌘O" : "Ctrl+Shift+O",
      run: () => setVaultSwitcherOpen(true),
    },
    {
      id: "vault.open",
      title: "Open vault folder",
      description: "Add or open a local folder as a vault.",
      category: "Vault",
      run: chooseVault,
    },
    {
      id: "vault.refresh",
      title: "Refresh current vault",
      description: "Rescan files, reload open tabs, and rebuild search.",
      category: "Vault",
      disabled: !workspaceReady || workspaceLocked,
      run: externalChanges.refreshNow,
    },
    ...projectCommands,
    ...(primaryClock ? (["timer", "countdowns", "alarm"] as const).map((mode) => ({
      id: `clocks.${mode}`,
      title: mode === "timer" ? "Show timer" : mode === "countdowns" ? "Show countdowns" : "Show alarm",
      description: mode === "timer" ? "Use a standalone elapsed timer without an open note."
        : mode === "countdowns" ? "Create and control local countdowns." : "Set, snooze, and dismiss local alarms.",
      category: "View",
      keywords: ["clocks", "stopwatch", "time"],
      disabled: !workspaceReady,
      run: () => showTimeTracking(primaryClock.pluginId, primaryClock.id, mode),
    })) satisfies CommandPaletteCommand[] : []),
    ...(primaryTimeTracker ? [
      {
        id: "time-tracking.open", title: "Show time tracking", category: "View",
        description: "Review local sessions and daily or weekly totals.",
        keywords: ["timer", "sessions", "productivity"], disabled: !workspaceReady,
        run: () => showTimeTracking(primaryTimeTracker.pluginId, primaryTimeTracker.id),
      },
      {
        id: "time-tracking.start", title: "Note tracking: Start timer", category: "Plugins",
        description: "Track time for the active Markdown note.",
        disabled: !workspaceReady || !timeTrackingTarget || !primaryTimeTrackingState?.model ||
          primaryTimer !== null || primaryTimeTrackingState.model.activeElsewhere,
        run: async () => {
          if (!timeTrackingTarget) throw new Error("Open a Markdown note before starting a timer.");
          await timeTracking.mutate(primaryTimeTracker, {
            type: "start", id: crypto.randomUUID(), target: timeTrackingTarget, description: "",
          });
          showTimeTracking(primaryTimeTracker.pluginId, primaryTimeTracker.id, "notes");
        },
      },
      ...(["pause", "resume", "stop"] as const).map((type) => ({
        id: `time-tracking.${type}`,
        title: `Note tracking: ${type === "pause" ? "Pause" : type === "resume" ? "Resume" : "Stop"} timer`,
        category: "Plugins",
        description: type === "pause" ? "Keep the current session without counting paused time."
          : type === "resume" ? "Continue the paused session." : "Finish and save the current session.",
        disabled: !workspaceReady || !primaryTimer ||
          (type === "pause" && primaryTimer.status !== "running") ||
          (type === "resume" && primaryTimer.status !== "paused"),
        run: async () => {
          if (!primaryTimer) throw new Error("No timer is active in this vault.");
          await timeTracking.mutate(primaryTimeTracker, { type, id: primaryTimer.id });
          showTimeTracking(primaryTimeTracker.pluginId, primaryTimeTracker.id, "notes");
        },
      })),
    ] satisfies CommandPaletteCommand[] : []),
    ...(primaryCalendar ? [
      {
        id: "calendar.open",
        title: "Show calendar",
        description: "Browse month and agenda views of dated Markdown notes.",
        category: "View",
        keywords: ["daily", "journal", "date", "agenda"],
        disabled: !workspaceReady,
        run: () => showCalendar(primaryCalendar.pluginId, primaryCalendar.id),
      },
      {
        id: "calendar.today",
        title: "Open today's daily note",
        description: "Create or open today's Markdown note without replacing existing content.",
        category: "File",
        keywords: ["calendar", "journal", "date"],
        disabled: !workspaceReady,
        run: () => openTodayDailyNote(primaryCalendar).catch(showError),
      },
    ] satisfies CommandPaletteCommand[] : []),
    ...(primaryTextSorter ? [{
      id: "text-sorter.open",
      title: "Show text sorter",
      description: "Add text to the inbox note and see it sorted by topic.",
      category: "View",
      keywords: ["dump", "inbox", "capture", "sort", "topic"],
      disabled: !workspaceReady,
      run: () => showPluginSidebar(primaryTextSorter.id),
    }] satisfies CommandPaletteCommand[] : []),
    ...(primaryTaskList
      ? [
          {
            id: "task-list.open",
            title: "Show advanced task lists",
            description:
              "Query and safely update Markdown checkboxes across the vault.",
            category: "View",
            keywords: ["tasks", "checkbox", "todo", "due"],
            disabled: !workspaceReady,
            run: () =>
              showTaskList(primaryTaskList.pluginId, primaryTaskList.id),
          } satisfies CommandPaletteCommand,
        ]
      : []),
    {
      id: "view.files",
      title: "Show files",
      description: "Open the file-tree sidebar.",
      category: "View",
      disabled: !workspaceReady,
      run: () => showSidebarView("files"),
    },
    {
      id: "view.search",
      title: "Show vault search",
      description: "Open and focus the search sidebar.",
      category: "View",
      disabled: !workspaceReady,
      run: () => showSidebarView("search"),
    },
    {
      id: "view.bookmarks",
      title: "Show bookmarks",
      description: "Open bookmarked files.",
      category: "View",
      disabled: !workspaceReady,
      run: () => showSidebarView("bookmarks"),
    },
    {
      id: "view.recent",
      title: "Show recent files",
      description: "Open recently viewed files.",
      category: "View",
      disabled: !workspaceReady,
      run: () => showSidebarView("recent"),
    },
    {
      id: "view.trash",
      title: "Show trash",
      description: "Open deleted files that can be restored.",
      category: "View",
      disabled: !workspaceReady,
      run: () => showSidebarView("trash"),
    },
    ...(primaryNoteGraph
      ? [
          {
            id: "note-graph.open-tab",
            title: "Open Note graph in tab",
            description:
              "Open the vault graph as a full editor tab without replacing a note.",
            category: "View",
            keywords: ["graph", "links", "connections", "local"],
            disabled: !workspaceReady,
            run: () =>
              openNoteGraphInTab(
                primaryNoteGraph,
                activeFileTab?.kind === "markdown"
                  ? activeFileTab.path
                  : null,
              ),
          } satisfies CommandPaletteCommand,
        ]
      : []),
    ...(primaryKanbanBoard
      ? [
          {
            id: "kanban.new",
            title: "Create Kanban board",
            description:
              "Create an empty portable Markdown board beside the current selection.",
            category: "File",
            keywords: ["board", "columns", "cards"],
            disabled: !workspaceReady,
            run: () =>
              createEntry(false, undefined, {
                title: "Create Kanban board",
                message:
                  "Choose a filename ending in .kanban.md or .kanban.markdown.",
                suggestedName: primaryKanbanBoard.defaultFileName,
                requiredSuffixes: primaryKanbanBoard.fileSuffixes,
              }),
          } satisfies CommandPaletteCommand,
        ]
      : []),
    {
      id: "file.new",
      title: "Create new file",
      description: "Create a file beside the current selection.",
      category: "File",
      shortcut: `${commandKey}N`,
      disabled: !workspaceReady,
      run: () => createEntry(false),
    },
    {
      id: "folder.new",
      title: "Create new folder",
      description: "Create a folder beside the current selection.",
      category: "File",
      disabled: !workspaceReady,
      run: () => createEntry(true),
    },
    {
      id: "tab.new",
      title: "Create blank tab",
      description: "Open an empty slot for the next file.",
      category: "Tab",
      shortcut: `${commandKey}T`,
      disabled: !workspaceReady,
      run: () => createNewTab(),
    },
    {
      id: "tab.close",
      title: "Close current tab",
      description: "Save and close the active tab.",
      category: "Tab",
      shortcut: `${commandKey}W`,
      disabled: activePath === null,
      run: () => (activePath ? closeTab(activePath) : undefined),
    },
    {
      id: "tab.next",
      title: "Switch to next tab",
      description: "Activate the next open tab.",
      category: "Tab",
      shortcut: "Ctrl+Tab",
      disabled: activeTabIndex < 0 || orderedTabs.length < 2,
      run: () => {
        if (activeTabIndex >= 0 && orderedTabs.length > 1) {
          activateTab(orderedTabs[(activeTabIndex + 1) % orderedTabs.length].path);
        }
      },
    },
    {
      id: "tab.previous",
      title: "Switch to previous tab",
      description: "Activate the previous open tab.",
      category: "Tab",
      shortcut: "Ctrl+Shift+Tab",
      disabled: activeTabIndex < 0 || orderedTabs.length < 2,
      run: () => {
        if (activeTabIndex >= 0 && orderedTabs.length > 1) {
          activateTab(
            orderedTabs[
              (activeTabIndex - 1 + orderedTabs.length) % orderedTabs.length
            ].path,
          );
        }
      },
    },
    {
      id: "tab.move-left",
      title: "Move current tab left",
      description: "Reorder the active tab one position left.",
      category: "Tab",
      shortcut: macOS ? "⌥⇧←" : "Alt+Shift+Left",
      disabled: activeTabIndex <= 0,
      run: () => {
        if (activePath && activeTabIndex > 0) {
          reorderTabs(activePath, orderedTabs[activeTabIndex - 1].path);
        }
      },
    },
    {
      id: "tab.move-right",
      title: "Move current tab right",
      description: "Reorder the active tab one position right.",
      category: "Tab",
      shortcut: macOS ? "⌥⇧→" : "Alt+Shift+Right",
      disabled:
        activeTabIndex < 0 || activeTabIndex >= orderedTabs.length - 1,
      run: () => {
        if (
          activePath &&
          activeTabIndex >= 0 &&
          activeTabIndex < orderedTabs.length - 1
        ) {
          reorderTabs(activePath, orderedTabs[activeTabIndex + 1].path);
        }
      },
    },
    {
      id: "tab.close-others",
      title: "Close other tabs",
      description: "Keep only the active tab.",
      category: "Tab",
      disabled: activePath === null || tabs.length < 2,
      run: () =>
        closeTabs(
          orderedTabs
            .filter((tab) => tab.path !== activePath)
            .map((tab) => tab.path),
        ),
    },
    {
      id: "tab.close-left",
      title: "Close tabs to the left",
      description: "Close every tab before the active tab.",
      category: "Tab",
      disabled: activeTabIndex <= 0,
      run: () =>
        closeTabs(
          orderedTabs.slice(0, Math.max(activeTabIndex, 0)).map((tab) => tab.path),
        ),
    },
    {
      id: "tab.close-right",
      title: "Close tabs to the right",
      description: "Close every tab after the active tab.",
      category: "Tab",
      disabled:
        activeTabIndex < 0 || activeTabIndex >= orderedTabs.length - 1,
      run: () =>
        closeTabs(orderedTabs.slice(activeTabIndex + 1).map((tab) => tab.path)),
    },
    {
      id: "tab.close-all",
      title: "Close all tabs",
      description: "Save and close every open tab.",
      category: "Tab",
      disabled: tabs.length === 0,
      run: () => closeTabs(orderedTabs.map((tab) => tab.path)),
    },
    {
      id: "tab.group-create",
      title: "Create group for current tab",
      description: "Create and name a collapsible tab group.",
      category: "Tab",
      disabled:
        activePath === null ||
        activeGroup !== null ||
        tabGroups.length >= MAX_TAB_SESSION_GROUPS,
      run: () => (activePath ? createTabGroup(activePath) : undefined),
    },
    {
      id: "tab.group-rename",
      title: "Rename current tab group",
      description: "Change the active tab group's name.",
      category: "Tab",
      disabled: activeGroup === null,
      run: () =>
        activeGroup ? renameTabGroup(activeGroup.id) : undefined,
    },
    {
      id: "tab.group-remove",
      title: "Remove current tab from group",
      description: "Keep the tab open outside its group.",
      category: "Tab",
      disabled: activePath === null || activeGroup === null,
      run: () => {
        if (activePath) {
          moveTabToGroup(activePath, null);
        }
      },
    },
    {
      id: "pane.split",
      title: "Split editor into a new pane",
      description: "Open another pane beside the focused pane.",
      category: "Pane",
      shortcut: splitPaneShortcut,
      disabled: !workspaceReady || panes.length >= MAX_PANES,
      run: addWorkspacePane,
    },
    {
      id: "pane.close",
      title: "Close focused pane",
      description: "Keep its tabs by moving them into a neighbouring pane.",
      category: "Pane",
      shortcut: macOS ? "⇧⌘\\" : "Ctrl+Shift+\\",
      disabled: panes.length < 2,
      run: () => closeWorkspacePane(focusedPaneId),
    },
    {
      id: "pane.focus-next",
      title: "Focus next pane",
      description: "Move keyboard focus to the next editor pane.",
      category: "Pane",
      shortcut: "F6",
      disabled: panes.length < 2,
      run: () => stepFocusedPane(1),
    },
    {
      id: "pane.focus-previous",
      title: "Focus previous pane",
      description: "Move keyboard focus to the previous editor pane.",
      category: "Pane",
      shortcut: "Shift+F6",
      disabled: panes.length < 2,
      run: () => stepFocusedPane(-1),
    },
    {
      id: "pane.move-tab",
      title: "Move current tab to the next pane",
      description: "Keep unsaved edits and continue in another pane.",
      category: "Pane",
      disabled: activePath === null || panes.length < 2,
      run: () => {
        const target = panes[(focusedPaneIndex + 1) % panes.length];
        if (activePath && target) {
          moveTabToPane(activePath, target.id);
        }
      },
    },
    ...layoutsForPaneCount(panes.length)
      .filter((kind) => kind !== paneLayout.kind)
      .map((kind) => ({
        id: `pane.layout.${kind}`,
        title: `Use the ${PANE_LAYOUT_LABELS[kind].toLocaleLowerCase()} layout`,
        description: `Arrange ${panes.length} panes as ${PANE_LAYOUT_LABELS[kind].toLocaleLowerCase()}.`,
        category: "Pane",
        run: () => changePaneLayout(kind),
      })),
    {
      id: "file.save",
      title: "Save current file",
      description: "Save active editor content immediately.",
      category: "File",
      shortcut: `${commandKey}S`,
      disabled: !activeFileEditable,
      run: () =>
        activeFileTab
          ? saveTab(activeFileTab.path, activeFileTab.content, "manual save")
          : undefined,
    },
    {
      id: "file.open-new-tab",
      title: "Open current file in a new tab",
      description: "Keep the current tab and open this file separately.",
      category: "File",
      disabled: activeFileTab === null || activeFileTab.kind === "pdf",
      run: () =>
        activeFileTab ? openFileInNewTab(activeFileTab.path) : undefined,
    },
    {
      id: "file.duplicate",
      title: "Duplicate current file",
      description: "Create a non-conflicting copy beside the current file.",
      category: "File",
      disabled: activeNode === null || activeNode.kind === "folder",
      run: () => (activeNode ? duplicateNode(activeNode) : undefined),
    },
    {
      id: "file.rename",
      title: "Rename current file",
      description: "Rename the active file in its folder.",
      category: "File",
      disabled: activeNode === null,
      run: () => (activeNode ? renameNode(activeNode) : undefined),
    },
    {
      id: "file.move",
      title: "Move current file to folder",
      description: "Move the active file elsewhere in this vault.",
      category: "File",
      disabled: activeNode === null,
      run: () => (activeNode ? requestMoveNodes([activeNode]) : undefined),
    },
    {
      id: "file.move-up",
      title: "Move current file up",
      description: "Change its custom order among sibling files.",
      category: "File",
      disabled: !canMoveActiveUp,
      run: () => moveNodeInOrder(activeNode, -1),
    },
    {
      id: "file.move-down",
      title: "Move current file down",
      description: "Change its custom order among sibling files.",
      category: "File",
      disabled: !canMoveActiveDown,
      run: () => moveNodeInOrder(activeNode, 1),
    },
    {
      id: "file.pin",
      title: activeNode?.pinned ? "Unpin current file" : "Pin current file",
      description: "Change whether the active file stays above its siblings.",
      category: "File",
      disabled: activeNode === null,
      run: () => togglePinnedNode(activeNode),
    },
    {
      id: "file.bookmark",
      title: activeNode?.bookmarked
        ? "Remove current file bookmark"
        : "Bookmark current file",
      description: "Change the active file's bookmark.",
      category: "File",
      disabled: activeNode === null || activeNode.kind === "folder",
      run: () => toggleBookmarkForNode(activeNode),
    },
    {
      id: "file.trash",
      title: "Move current file to trash",
      description: "Move the active file to Denote Trash.",
      category: "File",
      disabled: activeNode === null,
      run: () => (activeNode ? trashNodes([activeNode]) : undefined),
    },
    {
      id: "file.reveal",
      title: "Reveal current file in folder",
      description: "Show the current file in the operating system file manager.",
      category: "File",
      disabled: activeNode === null || activeNode.kind === "folder",
      run: () => (activeNode ? revealNode(activeNode) : undefined),
    },
    {
      id: "file.reload",
      title: "Reload current file from disk",
      description: "Discard editor state after confirmation if needed.",
      category: "File",
      disabled: activeFileTab === null,
      run: () => activeFileTab ? reloadTab(activeFileTab.path) : undefined,
    },
    {
      id: "file.copy-content",
      title: "Copy current file content",
      description: "Copy the in-memory content to the clipboard.",
      category: "Clipboard",
      disabled: activeFileTab === null || activeFileTab.kind === "pdf",
      run: copyActiveFileContent,
    },
    {
      id: "file.copy-attachment",
      title: "Copy current file for attachment",
      description: "Copy a native attachment-ready file.",
      category: "Clipboard",
      disabled: activeFileTab === null,
      run: copyActiveFileForAttachment,
    },
    {
      id: "file.copy-path",
      title: "Copy current file path",
      description: "Copy the absolute path to the clipboard.",
      category: "Clipboard",
      disabled: activeFileTab === null,
      run: copyActiveFilePath,
    },
    {
      id: "links.open-all",
      title: "Open all external links",
      description: "Open every unique web link in the current file.",
      category: "Navigation",
      disabled: activeWebLinks.length === 0,
      run: () =>
        openWebLinksWithPolicy(activeWebLinks, externalDomainPolicy),
    },
    {
      id: "file.history",
      title: "Open current file history",
      description: "View and restore saved revisions.",
      category: "File",
      disabled: activeFileTab === null,
      run: openHistory,
    },
    {
      id: "editor.replace",
      title: "Find and replace",
      description: "Replace text in the current file or vault.",
      category: "Editor",
      shortcut: macOS ? "⌘H" : "Ctrl+H",
      disabled: !workspaceReady,
      run: () => openFindBar(true),
    },
    {
      id: "editor.read-mode",
      title:
        activeFileTab?.kind === "pdf"
          ? "PDF is read-only"
          : activeFileTab?.readOnly
            ? "Switch to write mode"
            : "Switch to read mode",
      description: activeFileTab?.readOnly
        ? "Enable editing for the current file."
        : "Prevent edits in the current file.",
      category: "Editor",
      disabled: activeFileTab === null || activeFileTab.kind === "pdf",
      run: toggleReadMode,
    },
    {
      id: "editor.image-mode",
      title: activeFileTab?.rawEditing
        ? "Preview current image"
        : "Edit current image as raw file",
      description: "Switch between image preview and Base64 editing.",
      category: "Editor",
      disabled: activeFileTab?.kind !== "image",
      run: () =>
        setActiveRawEditing(!(activeFileTab?.rawEditing ?? false)),
    },
    {
      id: "editor.outline",
      title: showOutline ? "Hide document outline" : "Show document outline",
      description: "Toggle headings, source symbols, and document navigation.",
      category: "View",
      disabled: !effectiveOutlineAvailable,
      run: () => setShowOutline((current) => !current),
    },
    {
      id: "editor.settings",
      title: "Open settings",
      description: "Change appearance, editor guides, plugins, and app lock.",
      category: "Editor",
      shortcut: `${commandKey},`,
      disabled: workspaceLocked || initializing,
      run: () => setEditorSettingsOpen(true),
    },
    {
      id: "app.about",
      title: "About Denote",
      description: "Show build, platform, support, and update information.",
      category: "Application",
      run: () => setAboutOpen(true),
    },
    {
      id: "app.lock",
      title: "Lock app",
      description: "Save files, stop native tools, and hide the entire workspace.",
      category: "Application",
      disabled: !appLock.status.enabled || workspaceLocked,
      run: () => lockApplication(),
    },
    {
      id: "app.report-bug",
      title: "Report a bug",
      description: "Open a privacy-redacted draft issue on GitHub.",
      category: "Application",
      run: () => reportBug(visibleError),
    },
    {
      id: "app.check-updates",
      title: "Check for updates",
      description: "Check the configured signed stable release channel.",
      category: "Application",
      disabled:
        !runtimeInfo?.updaterConfigured ||
        updateState.status === "checking" ||
        updateState.status === "downloading" ||
        updateState.status === "installing",
      run: checkAndDownloadUpdate,
    },
    {
      id: "editor.zoom-in",
      title: "Increase editor text size",
      description: "Increase the persistent editor font size.",
      category: "Editor",
      shortcut: `${commandKey}+`,
      disabled: editorDisplaySettings.fontSize >= MAX_EDITOR_FONT_SIZE,
      run: () => updateEditorFontSize(editorDisplaySettings.fontSize + 1),
    },
    {
      id: "editor.zoom-out",
      title: "Decrease editor text size",
      description: "Decrease the persistent editor font size.",
      category: "Editor",
      shortcut: `${commandKey}−`,
      disabled: editorDisplaySettings.fontSize <= MIN_EDITOR_FONT_SIZE,
      run: () => updateEditorFontSize(editorDisplaySettings.fontSize - 1),
    },
    {
      id: "editor.zoom-reset",
      title: "Reset editor text size",
      description: `Return to ${DEFAULT_EDITOR_FONT_SIZE}px.`,
      category: "Editor",
      shortcut: `${commandKey}0`,
      disabled: editorDisplaySettings.fontSize === DEFAULT_EDITOR_FONT_SIZE,
      run: () => updateEditorFontSize(DEFAULT_EDITOR_FONT_SIZE),
    },
    {
      id: "vault.encryption",
      title: "Manage vault encryption",
      description: "Enable, lock, or change encryption settings.",
      category: "Vault",
      disabled: !workspaceReady,
      run: () => setEncryptionOpen(true),
    },
    {
      id: "vault.lock",
      title: "Lock encrypted vault",
      description: "Save, encrypt, and close the current vault content.",
      category: "Vault",
      disabled:
        workspace === null ||
        !workspace.encryption.enabled ||
        !workspace.encryption.unlocked,
      run: lockEncryptedVault,
    },
    {
      id: "trash.empty",
      title: "Empty trash permanently",
      description: "Permanently delete every item in Denote Trash.",
      category: "Vault",
      disabled: !workspaceReady || (workspace?.trash.length ?? 0) === 0,
      run: emptyTrash,
    },
    {
      id: "appearance.theme",
      title: `Switch to ${theme === "dark" ? "light" : "dark"} mode`,
      description: "Change the application color theme.",
      category: "Appearance",
      run: toggleTheme,
    },
  ];
  commandPaletteCommands.push(
    ...(syncTool ? [{
      id: "host.sensitive.sync", title: "Sync",
      description: "Set up, run, or review end-to-end encrypted sync of all vaults and preferences.", category: "Application",
      run: openSync,
    }] : []),
    ...(credentialTool ? [{
      id: "host.sensitive.credential-store", title: "Credential store",
      description: "Open the independently encrypted credential store.", category: "Vault",
      disabled: !workspaceReady, run: () => showPluginSidebar(credentialTool.id),
    }] : []),
    ...(assistantTool ? [{
      id: "host.sensitive.assistant-note", title: "Ask about this note",
      description: "Ask the assistant about the open Markdown note.", category: "Assistant",
      disabled: !workspaceReady || !assistantNotePath, run: () => openAssistant("note", "answer"),
    }, {
      id: "host.sensitive.assistant-vault", title: "Ask the vault",
      description: "Ask the assistant a question about all notes in this vault.", category: "Assistant",
      disabled: !workspaceReady, run: () => openAssistant("vault", "answer"),
    }, {
      id: "host.sensitive.assistant-rewrite", title: "Rewrite selection",
      description: "Ask the assistant to change the selected text. You review the result before it is written.", category: "Assistant",
      disabled: !workspaceReady || !assistantNotePath || Boolean(activeFileTab?.readOnly),
      run: () => openAssistant("selection", "changes"),
    }] : []),
    ...(speechTool ? [{
      id: "host.sensitive.speech", title: "Speech",
      description: "Read this note, record audio, or review a local transcript.", category: "Editor",
      disabled: !workspaceReady || !activeFileTab || activeFileTab.encoding !== "utf8" ||
        !/\.(md|markdown)$/i.test(activeFileTab.path) || Boolean(activeFileTab.transient),
      run: () => openSpeech(),
    }, {
      id: "host.sensitive.dictation", title: "Start dictation",
      description: "Start local dictation in this note.", category: "Editor", shortcut: speechShortcutLabel,
      disabled: !workspaceReady || !activeFileTab || activeFileTab.encoding !== "utf8" ||
        !/\.(md|markdown)$/i.test(activeFileTab.path) || Boolean(activeFileTab.transient) || Boolean(activeFileTab.readOnly),
      run: () => openSpeech(true),
    }] : []),
    ...(["text-styling", "note-comments", "presentation"] as const).filter((feature) =>
      authoringProviders.some((provider) => provider.feature === feature)).map((feature) => ({
      id: `host.authoring.${feature}`,
      title: feature === "text-styling" ? "Text style" : feature === "note-comments" ? "Comments" : "Open as presentation",
      description: feature === "text-styling" ? "Highlight or color selected Markdown text." :
        feature === "note-comments" ? "Read and edit local note comments." : "Author and present this Markdown deck.",
      category: "Editor",
      shortcut: feature === "text-styling" ? macOS ? "⇧⌘H" : "Ctrl+Shift+H" :
        feature === "note-comments" ? macOS ? "⌥⌘M" : "Ctrl+Alt+M" : macOS ? "⌥⌘P" : "Ctrl+Alt+P",
      disabled: !workspaceReady || !activeFileTab || activeFileTab.encoding !== "utf8" ||
        !/\.(md|markdown)$/i.test(activeFileTab.path) || Boolean(activeFileTab.transient) ||
        (feature === "text-styling" && Boolean(activeFileTab.readOnly)),
      run: () => {
        if (feature === "note-comments") { openNoteComments(); return; }
        const { focusedPaneId, panes } = paneStateRef.current;
        const focused = panes.find((pane) => pane.id === focusedPaneId);
        const opener = authoringOpeners.current.get(`${focusedPaneId}\u0000${feature}`);
        if (!opener || opener.path !== focused?.activePath || opener.vault !== workspaceVaultPathRef.current ||
            workspaceLockedRef.current) {
          throw new Error("Return to an available Markdown note before using this authoring action.");
        }
        opener.open();
      },
    })),
    ...(codeProvider ? [
      {
        id: "code.tools", title: "Code: Open code intelligence", description: "Configure local language servers, navigation and optional debuggers.",
        category: "Code", run: showCodeTools,
      },
      ...(["definition", "declaration", "implementation", "type-definition", "references", "hover", "signature"] as const).map((feature) => ({
        id: `code.${feature}`, title: `Code: ${feature === "type-definition" ? "Type definition" : feature.charAt(0).toUpperCase() + feature.slice(1)}`,
        description: "Use the approved language server for the focused source file.", category: "Code",
        disabled: !activeFileTab || !codeLanguageForPath(activeFileTab.path) || workspace?.encryption.enabled,
        run: async () => {
          if (!activeFileTab) return;
          const result = await codeHost.query(activeFileTab.path, feature, codeHost.cursor(activeFileTab.path));
          if (!result) { showCodeTools(); throw new Error("Start a language server that supports this action in Code intelligence."); }
          if (result.locations?.length === 1) await openCodeLocation(result.locations[0]);
          else showCodeTools();
        },
      })),
      { id: "code.symbols", title: "Code: Search symbols", description: "Search file, project or vault symbols.", category: "Code", run: showCodeTools },
      { id: "code.jump", title: "Code: Jump to file, line and column", description: "Open an exact source location.", category: "Code", run: showCodeTools },
      { id: "code.format", title: "Code: Format document", description: "Apply version-checked formatting from the approved server.", category: "Code",
        disabled: !activeFileTab || !codeHost.canEdit(activeFileTab.path), run: () => activeFileTab ? codeHost.format(activeFileTab.path) : undefined },
    ] : []),
    ...emojiPickers.map((picker) => ({
      id: `host.emoji.${picker.pluginId}.${picker.id}`,
      title: picker.title,
      description: "Insert Unicode emoji in the focused Markdown editor.",
      category: "Editor",
      shortcut: macOS ? "⇧⌘E" : "Ctrl+Shift+E",
      keywords: ["emoji", "picker", "insert"],
      disabled: !activePath || !emojiHost.allowed(emojiScope(focusedPaneId, activePath)),
      run: () => emojiHost.open(picker),
    })),
    ...pluginController.commands.map((command) => ({
      id: command.id,
      title: command.title,
      description: `Run command from ${command.pluginId}.`,
      category: "Plugins",
      disabled: workspace === null,
      run: () =>
        pluginController.runCommand(
          command.pluginId,
          command.id,
          workspace?.vaultPath ?? "",
        ),
    })),
  );
  commandPaletteCommandsRef.current = commandPaletteCommands;

  useEffect(() => {
    let disposed = false;
    let unlistenMenu: (() => void) | undefined;
    void listen<string>("denote://menu-command", (event) => {
      if (event.payload === "window.close") {
        void getCurrentWindow().close().catch(showError);
        return;
      }
      if (workspaceLockedRef.current || modalOpenRef.current || document.querySelector(".authoring-dialog[open]")) {
        return;
      }
      if (event.payload === "command-palette.open") {
        setCommandPaletteOpen(true);
        return;
      }
      const command = commandPaletteCommandsRef.current.find(
        (candidate) => candidate.id === event.payload,
      );
      if (!command?.run || command.disabled) {
        return;
      }
      try {
        void Promise.resolve(command.run()).catch(showError);
      } catch (caught) {
        showError(caught);
      }
    })
      .then((cleanup) => {
        if (disposed) {
          cleanup();
        } else {
          unlistenMenu = cleanup;
        }
      })
      .catch((caught) => {
        if (!disposed) {
          showError(caught);
        }
      });
    return () => {
      disposed = true;
      unlistenMenu?.();
    };
  }, [showError]);

  const gitSourceControlContribution =
    pluginController.sourceControlProviders.find(
      (provider) => provider.model.remoteAccess.cloneAvailable,
    ) ?? null;
  const gitRefreshVaultPath = useRef<string | null>(null);
  const currentVaultPath = workspace?.vaultPath ?? null;
  useEffect(() => {
    gitRefreshVaultPath.current = currentVaultPath;
  }, [currentVaultPath]);
  const gitVaultRefreshReady =
    workspace !== null &&
    workspace.gitRepositoryRoot === true &&
    (!workspace.encryption.enabled || workspace.encryption.unlocked) &&
    !workspaceLocked &&
    gitSourceControlContribution !== null &&
    !gitSourceControlContribution.model.repository.busy;
  useEffect(() => {
    if (
      !gitVaultRefreshReady ||
      !gitSourceControlContribution ||
      currentVaultPath === null ||
      gitRefreshVaultPath.current !== currentVaultPath
    ) {
      return;
    }
    gitRefreshVaultPath.current = null;
    void runSourceControlAction(
      gitSourceControlContribution.pluginId,
      gitSourceControlContribution.id,
      { id: "refresh" },
    );
  }, [
    currentVaultPath,
    gitSourceControlContribution?.id,
    gitSourceControlContribution?.pluginId,
    gitVaultRefreshReady,
    runSourceControlAction,
  ]);
  const vaultSwitcherDialog = (
    <VaultSwitcherDialog
      open={vaultSwitcherOpen}
      onLoad={api.listKnownVaults}
      onSwitch={switchKnownVault}
      onDelete={deleteKnownVault}
      onChooseFolder={() => void chooseVault()}
      clone={
        workspace && gitSourceControlContribution
          ? {
              contextKey: `${workspace.vaultPath}:${gitSourceControlContribution.pluginId}:${gitSourceControlContribution.id}`,
              remoteAccess: gitSourceControlContribution.model.remoteAccess,
              busy: workspaceLocked || gitSourceControlContribution.model.repository.busy,
              busyMessage: gitSourceControlContribution.model.repository.busyMessage,
              activeOperationId: gitSourceControlContribution.model.repository.activeOperationId,
              recovery: gitSourceControlContribution.model.recovery,
              onChooseDestination: () => api.choosePluginGitCloneDestination(
                gitSourceControlContribution.pluginId, workspace.vaultPath,
              ),
              onReleaseDestination: (token) => api.releasePluginGitCloneDestination(
                gitSourceControlContribution.pluginId, token,
              ),
              onError: showError,
              onAction: (action, hostOptions) => {
                return runSourceControlAction(
                  gitSourceControlContribution.pluginId,
                  gitSourceControlContribution.id,
                  action,
                  "",
                  hostOptions,
                );
              },
            }
          : undefined
      }
      onClose={() => setVaultSwitcherOpen(false)}
    />
  );
  const commandPalette = (
    <CommandPalette
      open={commandPaletteOpen}
      commands={commandPaletteCommands}
      onLoadFiles={api.listKnownVaultFiles}
      onOpenFile={openKnownVaultFile}
      onCommandError={showError}
      onClose={() => setCommandPaletteOpen(false)}
    />
  );
  const aboutDialog = (
    <AboutDialog
      open={aboutOpen}
      buildInfo={BUILD_INFO}
      runtimeInfo={updateRuntimeInfo}
      updateState={updateState}
      updateChannel={updateChannel.channel}
      onUpdateChannelChange={(channel) => {
        updateChannel.update(channel);
        if (updateState.status === "current" || updateState.status === "error") {
          setUpdateState({ status: "idle" });
        }
      }}
      onCheckForUpdates={() => void checkAndDownloadUpdate()}
      onRestartUpdate={(update) => void restartWithUpdate(update)}
      onReportBug={() => reportBug(null)}
      onClose={() => setAboutOpen(false)}
    />
  );
  const errorBanner = (
    <ErrorBanner
      key={visibleErrorId ?? "empty"}
      message={visibleError?.message ?? null}
      transient={visibleError?.kind === "link"}
      onDismiss={dismissVisibleError}
      onReport={
        visibleError?.kind === "link" ? undefined : () => reportBug(visibleError)
      }
      onNavigate={
        visibleError?.kind === "markdown" &&
        visibleError.location &&
        visibleError.path === activePath
          ? navigateToEditorError
          : undefined
      }
    />
  );
  const reminderBanners = (
    <ReminderBanners
      bumps={reminderScheduler.bumps}
      onOpen={(bump) => {
        showReminder(bump.provider.pluginId, bump.provider.id);
        reminderScheduler.clearBumpsFor(bump.provider);
      }}
      onDismiss={reminderScheduler.dismissBump}
    />
  );
  const clockBanners = (
    <ClockBanners controller={clockController}
      canOpen={workspace !== null && !workspaceLocked}
      onOpen={(alert) => showTimeTracking(alert.provider.pluginId, alert.provider.id, alert.kind === "alarm" ? "alarm" : "countdowns")}
      onError={showError} />
  );
  const activePluginSidebarView =
    pluginController.sidebarViews.find(
      (view) => view.id === activePluginSidebar,
    ) ?? null;
  const activeSourceControlContribution =
    pluginController.sourceControlProviders.find(
      (provider) =>
        provider.pluginId === activeSourceControlProvider?.pluginId &&
        provider.id === activeSourceControlProvider.providerId,
    ) ?? null;
  const activeNoteGraphContribution =
    noteGraphs.find(
      (graph) =>
        graph.pluginId === activeNoteGraph?.pluginId &&
        graph.id === activeNoteGraph.providerId,
    ) ?? null;
  const activeTaskListContribution =
    taskLists.find(
      (taskList) =>
        taskList.pluginId === activeTaskList?.pluginId &&
        taskList.id === activeTaskList.providerId,
    ) ?? null;
  const activeCalendarContribution = calendars.find((calendar) =>
    calendar.pluginId === activeCalendar?.pluginId && calendar.id === activeCalendar.providerId) ?? null;
  const activeReminderContribution =
    reminders.find(
      (reminder) =>
        reminder.pluginId === activeReminder?.pluginId &&
        reminder.id === activeReminder.providerId,
    ) ?? null;
  const activeTimeTrackingContribution = timeTrackers.find((provider) =>
    provider.pluginId === activeTimeTracking?.pluginId && provider.id === activeTimeTracking.providerId) ?? null;
  const activeClockContribution = clocks.find((provider) => provider.pluginId === activeTimeTracking?.pluginId) ?? null;
  const activeSourceControlAction = useCallback(
    (
      action: PluginSourceControlAction,
      hostOptions?: SourceControlActionHostOptions,
    ) => {
      if (!activeSourceControlContribution) {
        return;
      }
      void runSourceControlAction(
        activeSourceControlContribution.pluginId,
        activeSourceControlContribution.id,
        action,
        activeSourceControlContribution.model.repository.label,
        hostOptions,
      );
    },
    [
      activeSourceControlContribution?.id,
      activeSourceControlContribution?.model.repository.label,
      activeSourceControlContribution?.pluginId,
      runSourceControlAction,
    ],
  );
  const activeSourceControlFileOpen = useCallback(
    (path: string) => {
      if (!activeSourceControlContribution) {
        return;
      }
      openSourceControlFile(
        path,
        activeSourceControlContribution.model.repository.repositoryId,
      );
    },
    [
      activeSourceControlContribution?.model.repository.repositoryId,
      openSourceControlFile,
    ],
  );

  useEffect(() => {
    if (activeSourceControlProvider && !activeSourceControlContribution) {
      setActiveSourceControlProvider(null);
      setActivePluginSidebar(null);
      setActiveNoteGraph(null);
      setActiveTaskList(null);
      setActiveReminder(null);
      setActiveTimeTracking(null);
      setSidebarView("files");
    }
  }, [activeSourceControlContribution, activeSourceControlProvider]);

  useEffect(() => {
    if (activeNoteGraph && !activeNoteGraphContribution) {
      setActiveNoteGraph(null);
      setActiveSourceControlProvider(null);
      setActivePluginSidebar(null);
      setActiveTaskList(null);
      setActiveReminder(null);
      setActiveTimeTracking(null);
      setSidebarView("files");
    }
  }, [activeNoteGraph, activeNoteGraphContribution]);

  useEffect(() => {
    if (activeCalendar && !activeCalendarContribution) showSidebarView("files");
  }, [activeCalendar, activeCalendarContribution, showSidebarView]);

  useEffect(() => {
    if (activeTaskList && !activeTaskListContribution) {
      showSidebarView("files");
    }
  }, [activeTaskList, activeTaskListContribution, showSidebarView]);

  useEffect(() => {
    if (activeReminder && !activeReminderContribution) {
      showSidebarView("files");
    }
  }, [activeReminder, activeReminderContribution, showSidebarView]);
  useEffect(() => {
    if (activeTimeTracking && !activeTimeTrackingContribution && !activeClockContribution) showSidebarView("files");
  }, [activeTimeTracking, activeTimeTrackingContribution, activeClockContribution, showSidebarView]);

  const editorSettingsDialog = (
    <EditorSettingsDialog
      open={editorSettingsOpen}
      disabled={workspaceLocked}
      appLock={{ ...appLock, lock: () => lockApplication(), disabled: workspaceLocked }}
      settings={editorDisplaySettings}
      themePreference={themePreference}
      restoreTabs={workspace?.restoreTabs ?? false}
      restoreTabsAvailable={workspace !== null}
      externalDomains={externalDomainPolicy.domains}
      allowAllExternalDomains={externalDomainPolicy.allowAll}
      remoteImagesAllowed={remoteImages.allowed}
      onRemoteImagesAllowedChange={remoteImages.update}
      plugins={pluginController.plugins}
      pluginBundles={pluginController.bundles}
      pluginDevelopmentSupported={pluginController.developmentSupported}
      pluginDevelopmentLoading={pluginController.developmentLoading}
      pluginSafeMode={pluginController.safeMode}
      activeProject={activeProject}
      pluginsLoading={pluginController.loading}
      busyPluginIds={pluginController.busyPluginIds}
      onChange={updateEditorDisplaySettings}
      onThemePreferenceChange={updateThemePreference}
      onRestoreTabsChange={updateRestoreTabs}
      showDotfiles={globalShowDotfiles}
      vaultShowDotfiles={workspace ? (vaultShowDotfiles ?? null) : undefined}
      onShowDotfilesChange={updateGlobalDotfiles}
      onVaultShowDotfilesChange={updateVaultDotfiles}
      kanbanCardLimit={kanbanCardLimit}
      onKanbanCardLimitChange={updateKanbanCardLimit}
      linkUpdateMode={linkUpdateMode}
      onLinkUpdateModeChange={updateLinkUpdateMode}
      onRemoveExternalDomain={removeExternalDomain}
      onClearExternalDomains={clearExternalDomains}
      onEnablePlugin={pluginController.enable}
      onDisablePlugin={pluginController.disable}
      onDisableAllPlugins={pluginController.disableAll}
      onUpdateAllPlugins={pluginController.updateAll}
      pluginAutoUpdateEnabled={pluginController.autoUpdateEnabled}
      onSetPluginAutoUpdateEnabled={pluginController.setAutoUpdateEnabled}
      gitCommitNewFiles={commitNewFiles}
      onSetGitCommitNewFiles={(enabled) => void updateCommitNewFiles(enabled)}
      onLoadDevelopmentPlugin={pluginController.loadDevelopmentPlugin}
      onClearPluginData={pluginController.clearData}
      onClearPluginCredentials={pluginController.clearCredentials}
      onUpdatePluginSettings={pluginController.updateSettings}
      onImportPluginSettings={pluginController.importSettings}
      onReadPluginGuide={api.readPluginGuide}
      onOpenLink={(url) => void openWebLinksWithPolicy([url], externalDomainPolicy)}
      onInspectPluginTools={api.getPluginToolStatuses}
      gitSigningActions={{
        contextKey: `${workspace?.vaultPath ?? ""}:${activeProject?.id ?? ""}`,
        onInspect: () => api.getGitSigningStatus(workspace?.vaultPath ?? null, activeProject?.id ?? null),
        onSave: async (credentialId, passphrase) => {
          const status = await api.saveGitSigningPassphrase(
            credentialId, passphrase, workspace?.vaultPath ?? null, activeProject?.id ?? null,
          );
          void pluginController.refresh().catch(showError);
          return status;
        },
        onDelete: async (credentialId) => {
          await api.deleteGitSigningPassphrase(credentialId);
          void pluginController.refresh().catch(showError);
        },
      }}
      onPickPluginExecutable={api.choosePluginExecutable}
      onPluginError={showError}
      requestedSection={settingsSection}
      requestedPluginId={settingsPluginId}
      onClose={() => {
        setEditorSettingsOpen(false);
        setSettingsSection(undefined);
        setSettingsPluginId(null);
      }}
    />
  );
  const syncDialog = syncTool && syncDialogOpen ? (
    <Suspense fallback={null}>
      <SyncDialog open pluginId={syncTool.pluginId} onClose={() => setSyncDialogOpen(false)}
        onOpenPluginSettings={openPluginSettings} />
    </Suspense>
  ) : null;

  if (!workspace) {
    recentEditors.clear();
    return (
      <>
        <span
          hidden
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: DESIGN_CONTRACT }}
        />
        {errorBanner}
        {reminderBanners}
        {clockBanners}
        <Welcome
          loading={initializing}
          onChooseVault={chooseVault}
          onShowRecentVaults={() => setVaultSwitcherOpen(true)}
          onOpenSync={syncTool ? openSync : undefined}
        />
        {syncDialog}
        {vaultSwitcherDialog}
        {commandPalette}
        {aboutDialog}
        {editorSettingsDialog}
      </>
    );
  }

  if (workspace.encryption.enabled && !workspace.encryption.unlocked) {
    recentEditors.clear();
    return (
      <>
        <span
          hidden
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: DESIGN_CONTRACT }}
        />
        {errorBanner}
        {reminderBanners}
        {clockBanners}
        <VaultUnlockScreen
          vaultName={workspace.vaultName}
          theme={theme}
          onThemeToggle={toggleTheme}
          onShowVaults={() => setVaultSwitcherOpen(true)}
          onSettings={() => setEditorSettingsOpen(true)}
          onUnlockWithPassword={(password) =>
            unlockEncryptedVault(password, false)
          }
          onUnlockWithRecoveryCode={(recoveryCode) =>
            unlockEncryptedVault(recoveryCode, true)
          }
          onOpenSync={syncTool ? openSync : undefined}
        />
        {syncDialog}
        {vaultSwitcherDialog}
        {commandPalette}
        {aboutDialog}
        {editorSettingsDialog}
      </>
    );
  }

  const renderPaneSurface = (
    pane: WorkspacePane,
    path: string | null,
    paneProject: ProjectRoot | null,
    visible: boolean,
  ) => {
    const paneTab = pane.tabs.find((tab) => tab.path === path) ?? null;
    const paneFocused = visible && pane.id === focusedPaneId;
    if (paneTab?.placeholder) {
      return (
        <div className="editor-empty">
          <div className="editor-empty__mark">+</div>
          <h2>New tab</h2>
          <p>Choose a file from the sidebar to open it in this tab.</p>
        </div>
      );
    }
    if (paneTab?.transient === "note-graph" && paneTab.noteGraph) {
      const detail = paneTab.noteGraph;
      const provider =
        noteGraphs.find(
          (candidate) =>
            candidate.pluginId === detail.pluginId &&
            candidate.id === detail.providerId,
        ) ?? null;
      if (!provider) {
        return (
          <div className="editor-empty">
            <Network aria-hidden="true" size={28} />
            <h2>Note graph is unavailable.</h2>
            <p>Enable the graph plugin to restore this temporary tab.</p>
          </div>
        );
      }
      return (
        <NoteGraphPanel
          key={`${provider.pluginId}:${provider.id}:${workspace.vaultPath}:${paneTab.path}`}
          provider={provider}
          snapshot={noteGraphSnapshot}
          activePath={detail.notePath}
          indexNoteGraph={pluginController.indexNoteGraph}
          queryNoteGraph={pluginController.queryNoteGraph}
          onOpenFile={(path) =>
            void openNoteFromGraphTab(paneTab.path, path)
          }
          onError={showError}
          surface="tab"
          coordinator={noteGraphCoordinator}
        />
      );
    }
    if (paneTab?.transient === "diff" && paneTab.sourceControlDiff) {
      const detail = paneTab.sourceControlDiff;
      const provider =
        pluginController.sourceControlProviders.find(
          (candidate) =>
            candidate.pluginId === detail.pluginId &&
            candidate.id === detail.providerId,
        ) ?? null;
      const providerSource = provider?.model.diffSource ?? null;
      const actionsAvailable =
        provider?.model.repository.repositoryId === detail.repositoryId &&
        detail.source.kind !== "commit" &&
        providerSource?.kind === detail.source.kind;
      return (
        <SourceControlDiffEditor
          tab={paneTab}
          theme={theme}
          actionsAvailable={actionsAvailable}
          onAction={(action) => {
            if (!provider) {
              return;
            }
            void runSourceControlAction(
              provider.pluginId,
              provider.id,
              action,
              detail.repositoryLabel,
            );
          }}
          onOpenFile={(path) =>
            openSourceControlFile(path, detail.repositoryId)
          }
        />
      );
    }
    if (!paneTab) {
      return (
        <div className="editor-empty">
          <div className="editor-empty__mark">D</div>
          <h2>
            {panes.length > 1 ? "This pane is empty." : "Your vault is ready."}
          </h2>
          <p>
            Open a note from the sidebar or press{" "}
            <kbd>{macOS ? "⌘" : "Ctrl"}F</kbd> to search.
          </p>
        </div>
      );
    }
    const paneReadOnly = workspaceLocked || (paneTab.readOnly ?? false);
    const paneDisplaySettings =
      paneProject ? projectDisplaySettings : editorDisplaySettings;
    const paneKanbanBoard =
      paneTab.encoding === "utf8" && !paneTab.transient
        ? kanbanBoardForPath(kanbanBoards, paneTab.path, paneTab.content)
        : null;
    const paneUsesRichMarkdown =
      usesRichMarkdownEditor(paneTab, paneProject) &&
      !(paneKanbanBoard && paneTab.rawEditing);
    const paneMarkdownError =
      paneUsesRichMarkdown && errors.markdownByPath[paneTab.path]
        ? markdownAppErrorForPath(
            errors,
            paneTab.path,
            markdownErrorSourceIdentity(markdownEditorSource(paneTab.content)),
          )
        : null;
    const paneUsesMarkdownSource =
      usesMarkdownSourceEditor(paneTab, paneProject);
    const paneCodeContext = paneProject !== null || vaultIsWorkspace;
    const paneStructuredViewer =
      paneTab.encoding === "utf8" && !paneTab.transient
        ? structuredViewerForPath(structuredViewers, paneTab.path)
        : null;
    const paneSourceOutlineAvailable =
      paneCodeContext &&
      paneTab.encoding === "utf8" &&
      paneTab.kind !== "markdown" &&
      paneTab.kind !== "image" &&
      paneTab.kind !== "pdf" &&
      (!paneStructuredViewer || paneTab.rawEditing) &&
      (!paneKanbanBoard || paneTab.rawEditing);
    const paneSourceLanguage =
      paneTab.encoding === "utf8"
        ? resolveSourceLanguage(
            paneTab.path,
            paneTab.languageOverride ?? null,
          ).language
        : null;
    const renderFileEditor = (authoring?: AuthoringEditorBinding, authoringNavigation?: EditorSearchNavigation) => (
      <>
        {paneTab.encoding === "utf8" &&
        /\.(md|markdown)$/i.test(paneTab.path) &&
        !paneTab.transient &&
        !paneUsesRichMarkdown &&
        (!paneKanbanBoard || paneTab.rawEditing) ? (
          <EmojiToolbar host={emojiHost} pickers={emojiPickers} disabled={paneReadOnly} scope={emojiScope(pane.id, paneTab.path)} />
        ) : null}
        {paneTab.kind === "pdf" ? (
          <PdfReader
            title={paneTab.title}
            data={paneTab.pdfData ?? new Uint8Array()}
            viewState={paneTab.pdfViewState ?? defaultPdfViewState()}
            searchFocusRequest={
              paneFocused &&
              pdfSearchFocus?.path === paneTab.path
                ? pdfSearchFocus.request
                : 0
            }
            command={
              paneFocused && pdfCommand?.path === paneTab.path
                ? pdfCommand
                : undefined
            }
            onViewStateChange={(pdfViewState) =>
              updatePdfViewState(paneTab.path, pdfViewState)
            }
          />
        ) : paneTab.kind === "image" && !paneTab.rawEditing ? (
          <figure className="image-viewer">
            <img src={paneTab.imageDataUrl} alt={paneTab.title} />
            <figcaption>{paneTab.path}</figcaption>
          </figure>
        ) : paneKanbanBoard && !paneTab.rawEditing ? (
          <KanbanBoardEditor
            key={`${paneKanbanBoard.pluginId}:${paneKanbanBoard.id}:${paneTab.path}`}
            title={paneKanbanBoard.title}
            path={paneTab.path}
            source={paneTab.content}
            boardKey={`${workspace?.vaultPath ?? ""}\u0000${paneTab.path}`}
            cardLimit={kanbanCardLimit}
            readOnly={paneReadOnly}
            parse={(request) =>
              pluginController.parseKanbanBoard(
                paneKanbanBoard.pluginId,
                paneKanbanBoard.id,
                request,
              )
            }
            edit={(request) =>
              pluginController.editKanbanBoard(
                paneKanbanBoard.pluginId,
                paneKanbanBoard.id,
                request,
              )
            }
            onChange={(content) => changeTabContent(paneTab.path, content)}
            onLinkOpen={(href, label) =>
              void openLinkFromTab(paneTab, href, label)
            }
            onError={showError}
          />
        ) : paneStructuredViewer && !paneTab.rawEditing ? (
          <StructuredDataViewer
            key={`${paneStructuredViewer.viewer.pluginId}:${paneStructuredViewer.viewer.id}:${paneTab.path}`}
            title={paneStructuredViewer.viewer.title}
            path={paneTab.path}
            format={paneStructuredViewer.format}
            source={paneTab.content}
            parse={(request) =>
              pluginController.parseStructuredView(
                paneStructuredViewer.viewer.pluginId,
                paneStructuredViewer.viewer.id,
                request,
              )
            }
            expandedNodeIds={
              paneTab.structuredViewState?.pluginId ===
                paneStructuredViewer.viewer.pluginId &&
              paneTab.structuredViewState.viewerId ===
                paneStructuredViewer.viewer.id
                ? paneTab.structuredViewState.expandedNodeIds
                : undefined
            }
            onExpandedNodeIdsChange={(expandedNodeIds) =>
              updateStructuredViewState(
                paneTab.path,
                paneStructuredViewer.viewer.pluginId,
                paneStructuredViewer.viewer.id,
                expandedNodeIds,
              )
            }
          />
        ) : paneUsesRichMarkdown ? (
          <MarkdownEditor
            key={`${paneTab.path}:${paneTab.editorRevision}:${editorDisplayKey}:${pluginDecorationKey}:${diagramRendererKey}`}
            notePath={paneTab.path}
            markdown={paneTab.content}
            lineEnding={paneTab.lineEnding}
            displaySettings={paneDisplaySettings}
            pluginDecorations={editorPlugins.decorations}
            emoji={emojiPickers.length ? { host: emojiHost, scope: emojiScope(pane.id, paneTab.path) } : undefined}
            emojiPickers={emojiPickers}
            diagrams={
              editorPlugins.diagrams.length > 0
                ? {
                    scopeId: `${pane.id}:${paneTab.path}`,
                    renderers: editorPlugins.diagrams,
                    renderDiagram: pluginController.renderDiagram,
                    releaseScope: pluginController.releaseDiagramScope,
                    exportSvg: api.exportDiagramSvg,
                  }
                : undefined
            }
            authoring={authoring}
            audio={editorSpeechTool ? {
              read: (href) => api.readSpeechAudio(editorSpeechTool.pluginId, workspace.vaultPath, paneTab.path, href),
              export: (href) => api.exportSpeechAudio(editorSpeechTool.pluginId, workspace.vaultPath, paneTab.path, href, true),
            } : undefined}
            preferredViewMode={markdownViewMode}
            readOnly={paneReadOnly}
            errorLocation={paneMarkdownError?.location}
            errorNavigationRequest={paneMarkdownError?.navigationRequest ?? 0}
            searchNavigation={authoringNavigation ?? (
              paneFocused &&
              searchNavigation?.path === paneTab.path
                ? searchNavigation
                : undefined
            )}
            tagColors={tagColorMap}
            onChange={(content) => changeTabContent(paneTab.path, content)}
            onError={showError}
            onMarkdownError={(diagnostic) =>
              showMarkdownError(paneTab.path, diagnostic)
            }
            onMarkdownErrorCleared={() => clearMarkdownError(paneTab.path)}
            onLinkOpen={(href, text) =>
              void openLinkFromTab(paneTab, href, text)
            }
            onViewModeChange={updateMarkdownViewMode}
            onImageUpload={uploadAttachment}
            onImageDiscard={discardAttachment}
            onImageRestore={restoreAttachment}
            registerSourceUpdate={registerSourceUpdate}
            onSanitize={
              paneTab.sanitizeAttempt
                ? undefined
                : () => void sanitizer.sanitize(paneTab.path)
            }
            onImported={(error) => sanitizer.imported(paneTab.path, error)}
          />
        ) : (
          <>
            {paneProject && paneUsesMarkdownSource ? (
              <div className="code-workspace-source-notice" role="note">
                Code workspace source mode. Markdown syntax is edited exactly as
                stored on disk.
              </div>
            ) : null}
            {paneTab.encoding === "base64" ? (
              <div className="binary-editor-notice" role="note">
                Binary file shown as reversible Base64. Invalid Base64 will not
                be saved.
              </div>
            ) : null}
            <PlainTextEditor
              key={`${paneTab.path}:${paneTab.editorRevision}`}
              ariaLabel={`${paneTab.readOnly ? "Read" : "Edit"} ${paneTab.title}`}
              value={paneTab.content}
              readOnly={paneReadOnly}
              spellCheck={
                paneTab.encoding === "utf8" &&
                paneSourceLanguage === null
              }
              binary={paneTab.encoding === "base64"}
              filePath={paneTab.encoding === "utf8" ? paneTab.path : null}
              lineEnding={paneTab.lineEnding}
              displaySettings={paneDisplaySettings}
              languageOverride={paneTab.languageOverride}
              projectMode={paneCodeContext}
              markdownSource={
                paneUsesMarkdownSource ||
                Boolean(paneKanbanBoard && paneTab.rawEditing)
              }
              emoji={emojiPickers.length ? { host: emojiHost, scope: emojiScope(pane.id, paneTab.path) } : undefined}
              errorLocation={
                paneUsesMarkdownSource
                  ? paneMarkdownError?.location
                  : undefined
              }
              errorNavigationRequest={
                paneUsesMarkdownSource
                  ? (paneMarkdownError?.navigationRequest ?? 0)
                  : 0
              }
              pluginDecorations={editorPlugins.decorations}
              searchNavigation={authoringNavigation ?? (
                paneFocused &&
                searchNavigation?.path === paneTab.path
                  ? searchNavigation
                  : undefined
              )}
              sourceNavigation={
                paneFocused &&
                sourceNavigation?.path === paneTab.path
                  ? sourceNavigation
                  : undefined
              }
              code={!workspace.encryption.enabled && paneTab.encoding === "utf8" &&
                ((codeProvider && codeLanguageForPath(paneTab.path)) || projectToolProviders.length > 0) ? {
                host: codeHost, tooling: projectToolProviders.length ? toolingHost : undefined,
                path: paneTab.path, projectId: paneProject?.id ?? null,
                onNavigate: openCodeLocation, onResults: showCodeTools, onError: showError,
              } : undefined}
              onCursorChange={(position) => codeCursorPositions.current.set(paneTab.path, position)}
              onChange={(content) => changeTabContent(paneTab.path, content)}
              onViewportChange={
                paneFocused &&
                paneSourceOutlineAvailable &&
                effectiveOutlineVisible
                  ? (viewport) => {
                      const key = sourceViewportCacheKey(
                        workspace.vaultPath,
                        pane.id,
                        paneTab.path,
                      );
                      setSourceViewports((current) => {
                        const existing = current[key];
                        if (
                          existing?.firstLine === viewport.firstLine &&
                          existing.lastLine === viewport.lastLine &&
                          existing.totalLines === viewport.totalLines &&
                          existing.progress === viewport.progress
                        ) {
                          return current;
                        }
                        return { ...current, [key]: viewport };
                      });
                    }
                  : undefined
              }
              onError={showError}
              registerSourceUpdate={registerSourceUpdate}
            />
          </>
        )}
        {paneFocused && tags.length > 0 ? (
          <div className="document-tags" aria-label="Document tags">
            {tags.map((tag) => (
              <TagChip
                tag={tag}
                color={resolveTagColor(tag, tagColorMap)}
                editable
                key={tag}
                onActivate={() => {
                  showSidebarView("search");
                  setSearchLocation("*");
                  setSearchQuery("");
                  setSearchFilters({
                    ...createEmptySearchFilters(),
                    tags: [tag],
                  });
                }}
                onColorChange={(changedTag, color) =>
                  void updateTagColor(changedTag, color)
                }
              />
            ))}
          </div>
        ) : null}
      </>
    );
    if ((editorPlugins.authoring.length || editorSpeechTool) && paneTab.encoding === "utf8" && /\.(md|markdown)$/i.test(paneTab.path) &&
        !paneTab.transient && !paneKanbanBoard && !paneStructuredViewer) {
      return <AdvancedAuthoring key={`${workspace.vaultPath}:${pane.id}:${paneTab.path}:${paneTab.editorRevision}`}
        path={paneTab.path} source={paneTab.content} readOnly={paneReadOnly} active={paneFocused && !workspaceLocked} hidden={!visible}
        providers={editorPlugins.authoring} lineEnding={paneTab.lineEnding} displaySettings={paneDisplaySettings}
        nativeFullscreen={nativeFullscreenHost.enter}
        speech={editorSpeechTool ? {
          pluginId: editorSpeechTool.pluginId, workspaceScope: workspace.vaultPath,
          shortcutLabel: speechShortcutLabel, onShortcutChange: updateSpeechShortcut,
          container: speechContainer, open: activeSensitiveTool?.id === editorSpeechTool.id, suspended: modalOpen,
          onOpen: () => showPluginSidebar(editorSpeechTool.id),
          onClose: () => showSidebarView("files"),
          saveVoiceNote: async (bytes, from, to) => {
            const generation = vaultGeneration.current;
            const original = paneTab.content;
            const encoded = speechBase64(bytes);
            const operation = (async () => {
              const assertCurrent = () => {
                const current = tabsRef.current.find((tab) => tab.path === paneTab.path);
                if (generation !== vaultGeneration.current || !current || current.readOnly || current.content !== original) {
                  throw new Error("The note changed before saving the voice note. No source was overwritten.");
                }
                return current;
              };
              assertCurrent();
              if (!await flushTab(paneTab.path)) throw new Error("Save the note successfully before attaching audio.");
              const current = assertCurrent();
              if (!current.savedHash) throw new Error("The saved note version is unavailable. Reload it before attaching audio.");
              const document = await api.saveVoiceNote(editorSpeechTool.pluginId, workspace.vaultPath, paneTab.path, current.savedHash, from, to, encoded);
              if (generation !== vaultGeneration.current) throw new Error("The voice note was saved in its original vault. Reopen it to review the link.");
              commitPaneState((state) => ({ ...state, panes: state.panes.map((pane) => ({ ...pane, tabs: pane.tabs.map((tab) =>
                tab.path !== paneTab.path ? tab : {
                  ...tab, content: tab.content === original ? document.content : tab.content,
                  savedContent: document.content, savedHash: document.contentHash, encoding: document.encoding,
                  lineEnding: document.lineEnding, stats: document.stats, editRecorded: false,
                  saveState: tab.content === original ? "saved" as const : "dirty" as const,
                  editorRevision: tab.content === original ? tab.editorRevision + 1 : tab.editorRevision,
                }) })) }));
              await refreshWorkspace([paneTab.path]);
              setStatus("Voice note saved");
            })();
            const tracked = operation.then(() => true, () => false);
            attachmentUploads.current.add(tracked);
            try { await operation; }
            finally { attachmentUploads.current.delete(tracked); }
          },
        } : undefined}
        registerSpeechAction={(open) => {
          const entry = { vault: workspace.vaultPath, path: paneTab.path, open };
          speechOpeners.current.set(pane.id, entry);
          return () => { if (speechOpeners.current.get(pane.id) === entry) speechOpeners.current.delete(pane.id); };
        }}
        registerCommentsAction={(open) => {
          const entry = { vault: workspace.vaultPath, path: paneTab.path, open };
          commentOpeners.current.set(pane.id, entry);
          return () => { if (commentOpeners.current.get(pane.id) === entry) commentOpeners.current.delete(pane.id); };
        }}
        registerAuthoringAction={(feature, open) => {
          const key = `${pane.id}\u0000${feature}`;
          const entry = { vault: workspace.vaultPath, path: paneTab.path, open };
          authoringOpeners.current.set(key, entry);
          return () => { if (authoringOpeners.current.get(key) === entry) authoringOpeners.current.delete(key); };
        }}
        request={pluginController.requestAuthoring}
        loadComments={async (pluginId) => {
          const result = await readComments(pluginId, workspace.vaultPath);
          commentCount.update(workspace.vaultPath, pluginId, result);
          return result;
        }}
        saveComments={async (pluginId, hash, document, source) => {
          const generation = vaultGeneration.current;
          const assertCurrent = () => {
            const tab = tabsRef.current.find((tab) => tab.path === paneTab.path);
            if (generation !== vaultGeneration.current || workspaceLockedRef.current || !tab || tab.readOnly || tab.content !== source) {
              throw new Error("The note changed or became unavailable. No comments were overwritten.");
            }
            return tab;
          };
          assertCurrent();
          if (!(await flushTab(paneTab.path))) throw new Error("Save the note successfully before saving comments.");
          const tab = assertCurrent();
          if (!tab.savedHash) throw new Error("The saved note version is unavailable. Reload the note before saving comments.");
          const result = await api.saveNoteComments(pluginId, workspace.vaultPath, paneTab.path, tab.savedHash, hash, document);
          if (generation !== vaultGeneration.current) throw new Error("Comments were saved in their original vault. Reopen it to review them.");
          commentCount.update(workspace.vaultPath, pluginId, result);
          return result;
        }}
        renderEditor={(binding, navigation) => renderFileEditor(binding, navigation)}
        renderPreview={(markdown, index, binding) => <MarkdownEditor
          notePath={paneTab.path} markdown={markdown} lineEnding={paneTab.lineEnding}
          displaySettings={{ ...paneDisplaySettings, showLineNumbers: false, showWhitespace: false, showLineEndings: false, highlightTrailingWhitespace: false }}
          preferredViewMode="rich-text" readOnly authoring={binding}
          audio={editorSpeechTool ? {
            read: (href) => api.readSpeechAudio(editorSpeechTool.pluginId, workspace.vaultPath, paneTab.path, href),
            export: (href) => api.exportSpeechAudio(editorSpeechTool.pluginId, workspace.vaultPath, paneTab.path, href, true),
          } : undefined}
          diagrams={editorPlugins.diagrams.length ? {
            scopeId: `${pane.id}:${paneTab.path}:presentation:${index}`, renderers: editorPlugins.diagrams,
            renderDiagram: pluginController.renderDiagram, releaseScope: pluginController.releaseDiagramScope, exportSvg: api.exportDiagramSvg,
          } : undefined}
          onChange={() => {}} onError={showError} onViewModeChange={() => {}}
          onLinkOpen={(href, text) => void openLinkFromTab(paneTab, href, text)} onImageUpload={uploadAttachment} />}
        onChange={(content) => changeTabContent(paneTab.path, content)} />;
    }
    return renderFileEditor();
  };

  const paneSurfaces = recentEditors.update(
    panes,
    `${workspace.vaultPath}\u0000${vaultGeneration.current}`,
    (tab) =>
      tab.encoding === "utf8" && !tab.placeholder && !tab.transient &&
      (tab.rawEditing ||
        (tab.kind !== "image" && tab.kind !== "pdf" &&
          !kanbanBoardForPath(kanbanBoards, tab.path, tab.content) &&
          !structuredViewerForPath(structuredViewers, tab.path))),
  );

  const noteTrackingPanel = activeTimeTrackingContribution ? (
    <TimeTrackingPanel
      key={`${activeTimeTrackingContribution.pluginId}:${activeTimeTrackingContribution.id}:${workspace.pluginScopeId}`}
      provider={activeTimeTrackingContribution}
      target={timeTrackingTarget}
      controller={timeTracking}
      encrypted={workspace.encryption.enabled}
      disabled={workspaceLocked}
      embedded={activeClockContribution !== null}
      onOpenFile={async (path) => {
        if (workspaceLockedRef.current || workspaceVaultPathRef.current !== workspace.vaultPath) throw new Error("The time-tracking vault changed.");
        await openFile(path);
      }}
      onExport={(format, content) => api.exportTimeTracking(activeTimeTrackingContribution.pluginId, workspace.vaultPath, format, content)}
      onError={showError}
    />
  ) : undefined;

  return (
    <RemoteImagesAllowedContext.Provider value={remoteImages.allowed}>
    <div
      className="app-shell"
      style={
        {
          "--sidebar-width": `${sidebarWidth}px`,
          "--outline-width": `${outlineWidth}px`,
          "--editor-font-size": `${editorDisplaySettings.fontSize}px`,
        } as CSSProperties
      }
    >
      <span
        hidden
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: DESIGN_CONTRACT }}
      />
      <a className="skip-link" href="#editor-workspace">
        Skip to editor
      </a>
      <ActivityRail
        calendars={calendars}
        activeCalendar={activeCalendar}
        onCalendarChange={showCalendar}
        activeView={sidebarView}
        activePluginView={activeSensitiveTool?.id ?? activePluginSidebarView?.id ?? activeTextSorter?.id ?? null}
        activeSourceControlProvider={activeSourceControlProvider}
        activeNoteGraph={activeNoteGraph}
        activeTaskList={activeTaskList}
        activeReminder={activeReminder}
        activeTimeTracking={activeTimeTracking ? {
          ...activeTimeTracking,
          providerId: timeViews.find((provider) => provider.pluginId === activeTimeTracking.pluginId)?.id ?? activeTimeTracking.providerId,
        } : null}
        pluginViews={pluginController.sidebarViews}
        toolProviders={pluginController.toolProviders}
        codeProviders={pluginController.codeProviders}
        sensitiveTools={sensitiveTools}
        sourceControlProviders={pluginController.sourceControlProviders}
        noteGraphs={noteGraphs}
        taskLists={taskLists}
        textSorters={textSorters}
        reminders={reminders}
        timeTrackers={timeViews}
        clockAlertCounts={clockAlertCounts}
        reminderDueCounts={reminderDueCounts}
        comments={noteCommentsProvider ? {
          provider: noteCommentsProvider, count: commentCount.count,
          disabled: !commentsPath || workspaceLocked, onOpen: openNoteComments,
        } : undefined}
        theme={theme}
        onViewChange={(view) => {
          showSidebarView(view);
        }}
        onPluginViewChange={(viewId) => {
          if (viewId === speechTool?.id) openSpeech();
          else showPluginSidebar(viewId);
        }}
        onSourceControlProviderChange={(pluginId, providerId) => {
          setActivePluginSidebar(null);
          setActiveNoteGraph(null);
          setActiveCalendar(null);
          setActiveTaskList(null);
          setActiveReminder(null);
          setActiveTimeTracking(null);
          setActiveSourceControlProvider({ pluginId, providerId });
          void runSourceControlAction(pluginId, providerId, {
            id: "refresh",
          });
        }}
        onNoteGraphChange={showNoteGraph}
        onTaskListChange={showTaskList}
        onReminderChange={showReminder}
        onTimeTrackingChange={showTimeTracking}
        onOpenPluginSettings={openPluginSettings}
        onReloadPlugin={(pluginId) => void pluginController.reloadPlugin(pluginId).catch(showError)}
        onAbout={() => setAboutOpen(true)}
        onLockApp={appLock.status.enabled ? () => void lockApplication().catch(showError) : undefined}
        lockAppDisabled={workspaceLocked}
        onThemeToggle={toggleTheme}
      />
      <CodeTooltips host={codeHost} />
      <aside className="workspace-sidebar" aria-label="Vault sidebar">
        <header className="sidebar-header">
          <div>
            <span>Vault</span>
            <h1>{workspace.vaultName}</h1>
          </div>
          <div className="sidebar-header__actions">
            <button
              type="button"
              className="icon-button"
              title="Refresh vault"
              aria-label="Refresh vault"
              disabled={workspaceLocked}
              onClick={() => void externalChanges.refreshNow()}
            >
              <RefreshCw aria-hidden="true" size={17} />
            </button>
            <button
              type="button"
              className="icon-button"
              title="Vault encryption"
              aria-label="Manage vault encryption"
              onClick={() => setEncryptionOpen(true)}
            >
              <ShieldCheck aria-hidden="true" size={17} />
            </button>
            <button
              type="button"
              className="icon-button"
              title={`Switch vault (${
                navigator.platform.includes("Mac") ? "⇧⌘O" : "Ctrl+Shift+O"
              })`}
              aria-label="Switch vault"
              aria-haspopup="dialog"
              aria-expanded={vaultSwitcherOpen}
              onClick={() => setVaultSwitcherOpen(true)}
            >
              <ChevronsUpDown aria-hidden="true" size={17} />
            </button>
          </div>
        </header>
        {terminalProviders.map((provider) => <div key={`${workspace.vaultPath}:${provider.id}`}
          className="terminal-slot" hidden={activeTerminalProvider?.id !== provider.id}>
          <Suspense fallback={<p role="status">Loading terminal…</p>}>
            <TerminalPanel provider={provider} host={terminalHost} projectId={activeProject?.id ?? null}
              workspaceScope={workspace.vaultPath} encrypted={workspace.encryption.enabled}
              active={activeTerminalProvider?.id === provider.id}
              files={allFiles.filter((file) => file.kind !== "folder").map((file) => file.path)}
              confirmAction={requestConfirmation} onNavigate={openCodeLocation}
              onOpenExternal={(url) => openWebLinksWithPolicy([url], externalDomainPolicy, undefined, true)} />
          </Suspense>
        </div>)}
        {activeTerminalProvider ? null : activeSensitiveTool?.feature === "credential-store" && !workspaceLocked ? (
          <Suspense fallback={<p role="status">Opening credential store…</p>}>
            <CredentialStorePanel key={`${workspace.vaultPath}:${activeSensitiveTool.pluginId}`} pluginId={activeSensitiveTool.pluginId}
              workspaceScope={workspace.vaultPath} onClose={() => showSidebarView("files")}
              onLock={clearCredentialLink}
              onOpenService={(url) => openWebLinksWithPolicy([url], externalDomainPolicy, undefined, true)} />
          </Suspense>
        ) : activeSensitiveTool?.feature === "assistant" && !workspaceLocked && assistantSession ? (
          <Suspense fallback={<p role="status">Opening assistant…</p>}>
            <AssistantPanel key={`${workspace.vaultPath}:${activeSensitiveTool.pluginId}`} session={assistantSession}
              request={assistantRequest} notePath={assistantNotePath} entries={assistantEntries}
              readSelection={readAssistantSelection} saveNotes={saveAllFiles} onOpenSource={openAssistantSource}
              onApplyChange={applyAssistantChange} onSaveAsNote={saveAssistantChat}
              onClose={() => showSidebarView("files")} />
          </Suspense>
        ) : activeSensitiveTool?.feature === "sync" ? (
          <Suspense fallback={<p role="status">Opening sync…</p>}>
            <SyncPanel key={activeSensitiveTool.pluginId} pluginId={activeSensitiveTool.pluginId}
              onClose={() => showSidebarView("files")} onOpenPluginSettings={openPluginSettings} />
          </Suspense>
        ) : activeSensitiveTool?.feature === "speech" && !workspaceLocked ? (
          <div className="sidebar-view" ref={setSpeechContainer}>
            {!activeFileTab || activeFileTab.encoding !== "utf8" || !/\.(md|markdown)$/i.test(activeFileTab.path) || activeFileTab.transient ?
              <p className="authoring-muted">Open a Markdown note to use Speech.</p> : null}
          </div>
        ) : activeClockContribution ? (
          <ClockPanel
            key={`${activeClockContribution.pluginId}:${activeClockContribution.id}:${workspace.pluginScopeId}`}
            provider={activeClockContribution} controller={clockController}
            mode={clockMode} onModeChange={setClockMode}
            noteTracking={noteTrackingPanel}
            disabled={workspaceLocked || pluginController.busyPluginIds.has(activeClockContribution.pluginId)}
            confirmAction={requestConfirmation} onError={showError}
          />
        ) : noteTrackingPanel ? noteTrackingPanel : activeReminderContribution ? (
          <ReminderPanel
            key={`${activeReminderContribution.pluginId}:${activeReminderContribution.id}:${workspace.pluginScopeId}`}
            provider={activeReminderContribution}
            document={reminderDocument}
            parseTargets={pluginController.parseReminderTargets}
            scheduler={reminderScheduler}
            encrypted={workspace.encryption.enabled}
            disabled={workspaceLocked}
            onOpenFile={async (path) => {
              if (
                !remindersRef.current.some(
                  (candidate) =>
                    candidate.pluginId ===
                      activeReminderContribution.pluginId &&
                    candidate.id === activeReminderContribution.id,
                )
              ) {
                throw new Error("Reminders is no longer available.");
              }
              await openFile(path);
            }}
            onError={showError}
          />
        ) : activeCalendarContribution && calendarSnapshot ? (
          <CalendarPanel
            key={`${activeCalendarContribution.pluginId}:${activeCalendarContribution.id}:${workspace.vaultPath}`}
            provider={activeCalendarContribution}
            snapshot={calendarSnapshot}
            queryCalendar={pluginController.queryCalendar}
            disabled={workspaceLocked}
            onOpenDailyNote={(day) => openCalendarDailyNote(activeCalendarContribution, day)}
            onOpenFile={async (path) => {
              if (!calendarsRef.current.includes(activeCalendarContribution)) {
                throw new Error("Calendar is no longer available.");
              }
              await openFile(path);
            }}
            onError={showError}
          />
        ) : activeTextSorter ? (
          <TextSorterPanel
            key={`${activeTextSorter.id}:${workspace.vaultPath}`}
            provider={activeTextSorter}
            revision={textSorterRevision}
            draft={textSorterDraft}
            sortText={sortTextInbox}
            fileText={fileSortedText}
            onOpenFile={async (path) => { await openFile(path); }}
            onError={showError}
          />
        ) : activeTaskListContribution ? (
          <TaskListPanel
            key={`${activeTaskListContribution.pluginId}:${activeTaskListContribution.id}:${workspace.vaultPath}`}
            provider={activeTaskListContribution}
            snapshot={taskListSnapshot}
            indexTaskList={pluginController.indexTaskList}
            queryTaskList={pluginController.queryTaskList}
            onToggle={(task, checked) =>
              toggleTaskListItem(
                activeTaskListContribution,
                task,
                checked,
              )
            }
            onOpenFile={async (path) => {
              if (
                !taskListsRef.current.some(
                  (candidate) =>
                    candidate.pluginId ===
                      activeTaskListContribution.pluginId &&
                    candidate.id === activeTaskListContribution.id,
                )
              ) {
                throw new Error("Advanced task lists is no longer available.");
              }
              await openFile(path);
            }}
            onError={showError}
            coordinator={taskListCoordinator}
          />
        ) : activeNoteGraphContribution ? (
          <NoteGraphPanel
            key={`${activeNoteGraphContribution.pluginId}:${activeNoteGraphContribution.id}:${workspace.vaultPath}`}
            provider={activeNoteGraphContribution}
            snapshot={noteGraphSnapshot}
            activePath={activePath}
            indexNoteGraph={pluginController.indexNoteGraph}
            queryNoteGraph={pluginController.queryNoteGraph}
            onOpenFile={(path) => void openFile(path)}
            onError={showError}
            coordinator={noteGraphCoordinator}
            onOpenInTab={() =>
              openNoteGraphInTab(
                activeNoteGraphContribution,
                activeFileTab?.kind === "markdown"
                  ? activeFileTab.path
                  : null,
              )
            }
          />
        ) : activeSourceControlContribution ? (
          <SourceControlPanel
            key={`${activeSourceControlContribution.pluginId}:${activeSourceControlContribution.id}`}
            title={activeSourceControlContribution.title}
            model={activeSourceControlContribution.model}
            onAction={activeSourceControlAction}
            onOpenFile={activeSourceControlFileOpen}
          />
        ) : activeCodeProvider ? (
          <Suspense fallback={<p role="status">Loading code tools…</p>}>
            <CodeToolPanel provider={activeCodeProvider} host={codeHost} projectId={activeProject?.id ?? null}
              documentPath={activeFileTab?.path ?? null} files={allFiles.filter((file) => file.kind !== "folder").map((file) => file.path)}
              encrypted={workspace.encryption.enabled} onNavigate={openCodeLocation} />
          </Suspense>
        ) : activeProjectTool ? (
          <Suspense fallback={<p role="status">Loading project tools…</p>}>
            <ProjectToolPanel provider={activeProjectTool} host={toolingHost} projectId={activeProject?.id ?? null}
              documentPath={activeFileTab?.path ?? null} encrypted={workspace.encryption.enabled}
              onSaveAll={saveAllFiles} onNavigate={openCodeLocation} />
          </Suspense>
        ) : activePluginSidebarView ? (
          <div className="sidebar-view plugin-sidebar-view">
            <div className="sidebar-view__title">
              <h2>{activePluginSidebarView.title}</h2>
            </div>
            <div className="plugin-sidebar-view__content">
              {activePluginSidebarView.content}
            </div>
          </div>
        ) : sidebarView === "files" ? (
          <>
            {liveTreeSelection.size > 0 ? (
              <SelectionToolbar
                nodes={selectedNodes}
                count={liveTreeSelection.size}
                handlers={selectionActions}
                onClear={() => {
                  setTreeSelection(NO_SELECTION);
                  document.querySelector<HTMLElement>(".file-tree")?.focus();
                }}
              />
            ) : null}
            <div
              className="sidebar-toolbar"
              aria-label="File actions"
              hidden={liveTreeSelection.size > 0}
            >
              <button
                type="button"
                className="icon-button"
                title="New file"
                aria-label="New file"
                onClick={() => void createEntry(false)}
              >
                <FilePlus2 aria-hidden="true" size={16} />
              </button>
              <button
                type="button"
                className="icon-button"
                title="New folder"
                aria-label="New folder"
                onClick={() => void createEntry(true)}
              >
                <FolderPlus aria-hidden="true" size={16} />
              </button>
              <button
                type="button"
                className="icon-button"
                title={
                  folderBulkAction.action === "collapse"
                    ? "Collapse all folders"
                    : "Expand all folders"
                }
                aria-label={
                  folderBulkAction.action === "collapse"
                    ? "Collapse all folders"
                    : "Expand all folders"
                }
                disabled={folderBulkAction.disabled}
                onClick={() =>
                  setExpandedPaths((current) =>
                    applyWorkspaceBulkAction(folderExpansion, current),
                  )
                }
              >
                {folderBulkAction.action === "collapse" ? (
                  <Folder aria-hidden="true" size={16} />
                ) : (
                  <FolderOpen aria-hidden="true" size={16} />
                )}
              </button>
              <button
                type="button"
                className="icon-button"
                title={
                  projectPaths.includes("")
                    ? "Code projects always show dotfiles and folders"
                    : showDotfiles
                      ? "Hide dotfiles and folders"
                      : "Show dotfiles and folders"
                }
                aria-label="Show dotfiles and folders"
                aria-pressed={showDotfiles || projectPaths.includes("")}
                disabled={projectPaths.includes("")}
                onClick={toggleDotfileVisibility}
              >
                {showDotfiles || projectPaths.includes("") ? (
                  <Eye aria-hidden="true" size={16} />
                ) : (
                  <EyeOff aria-hidden="true" size={16} />
                )}
              </button>
              <span className="toolbar-spacer" />
              <button
                type="button"
                className="icon-button"
                title="Rename selected item"
                aria-label="Rename selected item"
                disabled={!selectedNode}
                onClick={() => void renameSelected()}
              >
                <Pencil aria-hidden="true" size={15} />
              </button>
              <button
                type="button"
                className="icon-button"
                title="Move selected item up"
                aria-label="Move selected item up"
                disabled={!selectedMoveAvailability.up}
                onClick={() => void moveSelected(-1)}
              >
                <ArrowUp aria-hidden="true" size={15} />
              </button>
              <button
                type="button"
                className="icon-button"
                title="Move selected item down"
                aria-label="Move selected item down"
                disabled={!selectedMoveAvailability.down}
                onClick={() => void moveSelected(1)}
              >
                <ArrowDown aria-hidden="true" size={15} />
              </button>
              <button
                type="button"
                className="icon-button"
                title={
                  selectedNode?.pinned
                    ? "Unpin selected item"
                    : "Pin selected item to top of folder"
                }
                aria-label={
                  selectedNode?.pinned
                    ? "Unpin selected item"
                    : "Pin selected item to top of folder"
                }
                aria-pressed={selectedNode?.pinned ?? false}
                disabled={!selectedNode}
                onClick={() => void togglePinned()}
              >
                {selectedNode?.pinned ? (
                  <PinOff aria-hidden="true" size={15} />
                ) : (
                  <Pin aria-hidden="true" size={15} />
                )}
              </button>
              <button
                type="button"
                className="icon-button"
                title={
                  selectedNode?.bookmarked ? "Remove bookmark" : "Add bookmark"
                }
                aria-label={
                  selectedNode?.bookmarked ? "Remove bookmark" : "Add bookmark"
                }
                disabled={!selectedNode || selectedNode.kind === "folder"}
                onClick={() => void toggleBookmark()}
              >
                {selectedNode?.bookmarked ? (
                  <BookmarkCheck aria-hidden="true" size={15} />
                ) : (
                  <Bookmark aria-hidden="true" size={15} />
                )}
              </button>
              <button
                type="button"
                className="icon-button icon-button--danger"
                title="Move selected item to trash"
                aria-label="Move selected item to trash"
                disabled={!selectedNode}
                onClick={() => void trashSelected()}
              >
                <Trash2 aria-hidden="true" size={15} />
              </button>
            </div>
            <FileTree
              nodes={workspace.tree}
              selectedPath={selectedPath}
              selection={liveTreeSelection}
              selectedNodes={selectedNodes}
              onSelectionChange={setTreeSelection}
              selectionActions={selectionActions}
              onMoveSelection={(targetParentPath) =>
                void moveNodes(selectedNodes, targetParentPath)
              }
              expandedPaths={expandedPaths}
              showDotfiles={showDotfiles}
              projectPaths={projectPaths}
              ignoredPaths={ignoredPaths}
              onSelect={(node) => {
                setSelectedPath(node.path);
                if (node.kind !== "folder") {
                  void openFile(node.path);
                }
              }}
              onToggleFolder={(path) =>
                setExpandedPaths((current) => {
                  const next = new Set(current);
                  if (next.has(path)) {
                    next.delete(path);
                  } else {
                    next.add(path);
                  }
                  return next;
                })
              }
              onCreate={(parentPath, directory, name) =>
                void createEntry(directory, parentPath, { name })
              }
              onRename={(node) => void renameNode(node)}
              onDelete={(node) => void trashNodes([node])}
              onMove={(node, targetParentPath) =>
                void moveNodes([node], targetParentPath)
              }
              onRequestMove={(node) => void requestMoveNodes([node])}
              onFindInFolder={findInFolder}
              importFolderPath={selectedFolderPath}
              onPasteFiles={(parentPath) =>
                void importIntoFolder(parentPath, "clipboard")
              }
              onAddFile={(parentPath) => void importIntoFolder(parentPath, "picker")}
              onDropFiles={(parentPath) =>
                void importIntoFolder(parentPath, "drop")
              }
              subscribeExternalDrops={subscribeExternalFileDrops}
              fileActions={fileActionHandlers}
              projectRoots={workspace.projectRoots}
              projectWorkspaces={workspace.projectWorkspaces}
              onMarkProject={(path) => void markProject(path)}
              onUnmarkProject={(projectRoot) => void unmarkProject(projectRoot)}
              onMarkWorkspace={(path) => void markWorkspace(path)}
              onUnmarkWorkspace={(projectWorkspace) =>
                void unmarkWorkspace(projectWorkspace)
              }
            />
          </>
        ) : sidebarView === "search" ? (
          <SearchPanel
            query={searchQuery}
            location={searchLocation}
            filters={searchFilters}
            focusQueryRequest={searchQueryFocusRequest}
            results={searchResults}
            searching={indexing || Boolean(searchFilters.highlights && highlightIndex.loading)}
            highlightsAvailable={textStylingProvider !== null}
            highlightNotice={textStylingProvider ? highlightIndex.loading ? "Indexing highlighted excerpts…" : highlightIndex.notice : ""}
            highlightError={highlightIndex.error}
            tagColors={tagColorMap}
            onQueryChange={setSearchQuery}
            onLocationChange={setSearchLocation}
            onFiltersChange={setSearchFilters}
            onOpenResult={(result) => void openSearchResult(result)}
          />
        ) : sidebarView === "bookmarks" ? (
          <SidebarNoteList
            title="Bookmarks"
            empty="Bookmark a note to keep it close."
            items={workspace.bookmarks}
            onOpen={(path) => void openFile(path)}
          />
        ) : sidebarView === "recent" ? (
          <SidebarNoteList
            title="Recently opened"
            empty="Opened notes appear here."
            items={workspace.recent}
            onOpen={(path) => void openFile(path)}
          />
        ) : (
          <div className="sidebar-view">
            <div className="sidebar-view__title">
              <h2>Trash</h2>
              <div className="sidebar-view__actions">
                <button
                  type="button"
                  className="icon-button icon-button--danger"
                  aria-label="Empty trash permanently"
                  title="Empty trash permanently"
                  disabled={workspace.trash.length === 0}
                  onClick={() => void emptyTrash()}
                >
                  <Trash2 aria-hidden="true" size={15} />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Refresh trash"
                  onClick={() => void refreshWorkspace()}
                >
                  <RefreshCw aria-hidden="true" size={15} />
                </button>
              </div>
            </div>
            <div className="sidebar-list">
              {workspace.trash.length > 0 ? (
                workspace.trash.map((item) => (
                  <div className="trash-item" key={item.id}>
                    <div>
                      <strong>
                        {item.originalPath.split("/").slice(-1)[0]}
                      </strong>
                      <span>{item.originalPath}</span>
                    </div>
                    <button
                      type="button"
                      className="icon-button"
                      aria-label={`Restore ${item.originalPath}`}
                      title="Restore"
                      onClick={() => void restoreTrash(item.id)}
                    >
                      <RotateCcw aria-hidden="true" size={15} />
                    </button>
                  </div>
                ))
              ) : (
                <p className="sidebar-empty">Trash is empty.</p>
              )}
            </div>
          </div>
        )}
      </aside>
      <SidebarResizer
        width={sidebarWidth}
        onChange={setSidebarWidth}
        onCommit={commitSidebarWidth}
      />
      <main
        className="workspace-main"
        id="editor-workspace"
        tabIndex={-1}
        data-locked={workspaceLocked}
        aria-busy={workspaceLocked}
      >
        <header className="workspace-topbar">
          <span className="workspace-topbar__spacer" />
          <div className="workspace-actions">
            <button
              type="button"
              className="icon-button"
              aria-label="Go back in current tab"
              title="Go back in current tab"
              disabled={backHistoryTarget === null || workspaceLocked}
              onClick={() => void navigateTabHistory(-1)}
            >
              <ArrowLeft aria-hidden="true" size={16} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Go forward in current tab"
              title="Go forward in current tab"
              disabled={forwardHistoryTarget === null || workspaceLocked}
              onClick={() => void navigateTabHistory(1)}
            >
              <ArrowRight aria-hidden="true" size={16} />
            </button>
            {activeKanbanBoard ? (
              <div
                className="structured-view-toggle"
                role="group"
                aria-label={`${activeKanbanBoard.title} view`}
              >
                <button
                  type="button"
                  aria-pressed={!(activeFileTab?.rawEditing ?? false)}
                  disabled={workspaceLocked}
                  onClick={() => setActiveRawEditing(false)}
                >
                  Board
                </button>
                <button
                  type="button"
                  aria-pressed={activeFileTab?.rawEditing ?? false}
                  disabled={workspaceLocked}
                  onClick={() => setActiveRawEditing(true)}
                >
                  Markdown
                </button>
              </div>
            ) : activeStructuredViewer ? (
              <div
                className="structured-view-toggle"
                role="group"
                aria-label={`${activeStructuredViewer.viewer.title} view`}
              >
                <button
                  type="button"
                  aria-pressed={!(activeFileTab?.rawEditing ?? false)}
                  disabled={workspaceLocked}
                  onClick={() => setActiveRawEditing(false)}
                >
                  Structured
                </button>
                <button
                  type="button"
                  aria-pressed={activeFileTab?.rawEditing ?? false}
                  disabled={workspaceLocked}
                  onClick={() => setActiveRawEditing(true)}
                >
                  Raw
                </button>
              </div>
            ) : activeFileTab?.kind === "image" ? (
              <button
                type="button"
                className="icon-button"
                aria-label={
                  activeFileTab.rawEditing
                    ? "Preview image"
                    : "Edit image as raw file"
                }
                title={
                  activeFileTab.rawEditing
                    ? "Preview image"
                    : "Edit image as raw file"
                }
                aria-pressed={activeFileTab.rawEditing}
                disabled={workspaceLocked}
                onClick={() =>
                  setActiveRawEditing(!activeFileTab.rawEditing)
                }
              >
                {activeFileTab.rawEditing ? (
                  <ImageIcon aria-hidden="true" size={16} />
                ) : (
                  <FileCode2 aria-hidden="true" size={16} />
                )}
              </button>
            ) : null}
            <button
              type="button"
              className="icon-button"
              aria-label="Copy active file content"
              title="Copy active file content"
              disabled={
                !activeFileTab ||
                activeFileTab.kind === "pdf" ||
                workspaceLocked
              }
              onClick={() => void copyActiveFileContent()}
            >
              <ClipboardCopy aria-hidden="true" size={16} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Copy active file for attachment"
              title={
                workspace.encryption.enabled
                  ? "Copy file for attachment using a temporary plaintext copy"
                  : "Copy active file for attachment"
              }
              disabled={
                !activeFileTab || workspaceLocked
              }
              onClick={() => void copyActiveFileForAttachment()}
            >
              <Paperclip aria-hidden="true" size={16} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Find and replace"
              title={`Find and replace (${
                navigator.platform.includes("Mac") ? "⌘H" : "Ctrl+H"
              })`}
              disabled={workspaceLocked}
              onClick={() => openFindBar(true)}
            >
              <ReplaceIcon aria-hidden="true" size={16} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Copy active file path"
              title="Copy active file path"
              disabled={!activeFileTab || workspaceLocked}
              onClick={() => void copyActiveFilePath()}
            >
              <Copy aria-hidden="true" size={16} />
            </button>
            {activeWebLinks.length > 0 ? (
              <button
                type="button"
                className="icon-button"
                aria-label="Open all external links"
                title={`Open all ${activeWebLinks.length} external link${
                  activeWebLinks.length === 1 ? "" : "s"
                }`}
                disabled={workspaceLocked}
                onClick={() =>
                  void openWebLinksWithPolicy(
                    activeWebLinks,
                    externalDomainPolicy,
                  )
                }
              >
                <ExternalLinkIcon aria-hidden="true" size={16} />
              </button>
            ) : null}
            <button
              type="button"
              className="icon-button"
              aria-label="Reload active file from disk"
              title="Reload active file from disk"
              disabled={!activeFileTab || workspaceLocked}
              onClick={() => activeFileTab && void reloadTab(activeFileTab.path)}
            >
              <RefreshCw aria-hidden="true" size={16} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Open note history"
              title="History"
              disabled={!activeFileTab || activeFileTab.kind === "pdf"}
              onClick={() => void openHistory()}
            >
              <History aria-hidden="true" size={16} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={
                activeFileTab?.kind === "pdf"
                  ? "PDF is read-only"
                  : activeFileTab?.readOnly
                    ? "Switch to write mode"
                    : "Switch to read mode"
              }
              title={
                activeFileTab?.kind === "pdf"
                  ? "PDF is read-only"
                  : activeFileTab?.readOnly
                    ? "Switch to write mode"
                    : "Switch to read mode"
              }
              aria-pressed={activeFileTab?.readOnly ?? false}
              disabled={!activeFileTab || workspaceLocked}
              onClick={toggleReadMode}
            >
              {activeFileTab?.readOnly ? (
                <Pencil aria-hidden="true" size={16} />
              ) : (
                <BookOpen aria-hidden="true" size={16} />
              )}
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label="Open settings"
              title="Settings"
              aria-haspopup="dialog"
              aria-expanded={editorSettingsOpen}
              disabled={workspaceLocked}
              onClick={() => setEditorSettingsOpen(true)}
            >
              <Settings2 aria-hidden="true" size={16} />
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={`${effectiveOutlineVisible ? "Hide" : "Show"} outline`}
              title={`${effectiveOutlineVisible ? "Hide" : "Show"} outline`}
              aria-pressed={effectiveOutlineVisible}
              disabled={!effectiveOutlineAvailable}
              onClick={() => setShowOutline((current) => !current)}
            >
              <ListTree aria-hidden="true" size={16} />
            </button>
            <FileActionsDropdown
              node={activeNode}
              disabled={workspaceLocked}
              handlers={fileActionHandlers}
            />
          </div>
        </header>
        {errorBanner}
        {reminderBanners}
        {clockBanners}
        {workspace.suggestGitProject && !workspaceLocked ? (
          <GitProjectSuggestion
            onAccept={() => markProject("")}
            onDecline={dismissGitProjectSuggestion}
          />
        ) : null}
        <div className="editor-layout">
          <div
            className="pane-grid"
            data-layout={paneLayout.kind}
            data-pane-count={panes.length}
            style={{
              gridTemplateColumns: paneTracks.columns,
              gridTemplateRows: paneTracks.rows,
            }}
          >
            {panes.map((pane, index) => {
              const area = paneAreaList[index];
              const focused = pane.id === focusedPaneId;
              const paneActiveTab =
                pane.tabs.find((tab) => tab.path === pane.activePath) ?? null;
              const paneProject = closestAvailableProjectRoot(
                workspace.projectRoots,
                paneActiveTab?.placeholder ? null : (paneActiveTab?.path ?? null),
              );
              return (
                <section
                  key={pane.id}
                  className="workspace-pane"
                  role="group"
                  aria-label={paneAccessibleLabel(panes, pane.id)}
                  data-pane-id={pane.id}
                  data-focused={focused}
                  style={{
                    gridColumn: `${area.columnStart} / ${area.columnEnd}`,
                    gridRow: `${area.rowStart} / ${area.rowEnd}`,
                  }}
                  onFocusCapture={() => focusPane(pane.id)}
                  onPointerDownCapture={() => focusPane(pane.id)}
                >
                  <div className="workspace-pane__header">
                    <Tabs
                      tabs={pane.tabs}
                      groups={pane.groups}
                      activePath={pane.activePath}
                      disabled={workspaceLocked}
                      label={`Open files in pane ${index + 1}`}
                      paneTargets={panes
                        .filter((candidate) => candidate.id !== pane.id)
                        .map((candidate) => ({
                          id: candidate.id,
                          label: `pane ${
                            panes.findIndex(
                              (entry) => entry.id === candidate.id,
                            ) + 1
                          }`,
                        }))}
                      onActivate={activateTab}
                      onClose={(path) => void closeTab(path)}
                      onCloseMany={(paths) => void closeTabs(paths)}
                      onReorder={reorderTabs}
                      onNewTab={() => createNewTab(pane.id)}
                      onToggleGroup={toggleTabGroup}
                      onCreateGroup={(path) => void createTabGroup(path)}
                      onRenameGroup={(groupId) => void renameTabGroup(groupId)}
                      onMoveToGroup={moveTabToGroup}
                      onMoveToPane={moveTabToPane}
                      onDragStart={handleTabDragStart}
                      onDragMove={handleTabDragMove}
                      onDragEnd={handleTabDragEnd}
                      onDragCancel={handleTabDragCancel}
                    />
                    {panes.length > 1 ? (
                      <button
                        type="button"
                        className="icon-button pane-close"
                        aria-label={`Close pane ${index + 1}`}
                        title={`Close pane ${index + 1}`}
                        disabled={workspaceLocked}
                        onClick={() => closeWorkspacePane(pane.id)}
                      >
                        <X aria-hidden="true" size={14} />
                      </button>
                    ) : null}
                  </div>
                  <div className="editor-pane">
                    {paneActiveTab?.diskState ? (
                      <DiskConflictBanner
                        tab={paneActiveTab}
                        disabled={workspaceLocked}
                        onAction={(action) =>
                          void externalChanges.resolve(paneActiveTab.path, action)
                        }
                      />
                    ) : null}
                    {paneActiveTab?.sanitizeAttempt ? (
                      <SanitizeBanner
                        tab={paneActiveTab}
                        disabled={workspaceLocked}
                        onKeep={() => sanitizer.keep(paneActiveTab.path)}
                        onReset={() => sanitizer.reset(paneActiveTab.path)}
                      />
                    ) : null}
                    {(paneSurfaces.get(pane.id) ?? []).map(({ key, path, visible }) => (
                      <PaneSurface
                        key={key}
                        visible={visible}
                        render={(shown) => (
                          <ErrorBoundary
                            onError={() => {
                              MarkdownEditor.retry();
                              if (path) recentEditors.forget(pane.id, path);
                            }}
                            fallback={(error) => (
                              <div className="editor-empty" role="alert">
                                <p>Unable to load this editor. Your open tabs are still available.</p>
                                <p>{error.message}</p>
                              </div>
                            )}
                          >
                            <Suspense
                              fallback={
                                <div className="editor-empty" role="status">
                                  Loading editor...
                                </div>
                              }
                            >
                              {renderPaneSurface(
                                pane,
                                path,
                                shown
                                  ? focused ? activeProject : paneProject
                                  : closestAvailableProjectRoot(workspace.projectRoots, path),
                                shown,
                              )}
                            </Suspense>
                          </ErrorBoundary>
                        )}
                      />
                    ))}
                    {dockTarget?.paneId === pane.id ? (
                      <PaneDockOverlay position={dockTarget.position} />
                    ) : null}
                  </div>
                </section>
              );
            })}
            {paneSeparatorList.map((separator) => (
              <PaneResizer
                key={`${separator.groupIndex}:${separator.index}:${separator.axis}`}
                label={`Resize panes ${
                  separator.axis === "x" ? "horizontally" : "vertically"
                } (${separator.index + 1})`}
                orientation={
                  separator.axis === "x" ? "vertical" : "horizontal"
                }
                value={
                  paneLayout.sizes[
                    paneGroupOffset(
                      paneLayout.kind,
                      panes.length,
                      separator.groupIndex,
                    ) + separator.index
                  ] ?? 0.5
                }
                disabled={workspaceLocked}
                style={{
                  gridColumn: `${separator.columnStart} / ${separator.columnEnd}`,
                  gridRow: `${separator.rowStart} / ${separator.rowEnd}`,
                }}
                onResize={(delta) =>
                  resizePane(separator.groupIndex, separator.index, delta)
                }
                onResizeEnd={finishPaneResize}
              />
            ))}
          </div>
          {effectiveOutlineVisible ? (
            <OutlineResizer
              width={outlineWidth}
              disabled={workspaceLocked}
              onChange={setOutlineWidth}
              onCommit={commitOutlineWidth}
            />
          ) : null}
          {effectiveOutlineVisible && activeFileTab?.kind === "markdown" ? (
            <TableOfContents
              headings={headings}
              loading={outlineLoading}
              onNavigate={navigateToHeading}
            />
          ) : effectiveOutlineVisible && activeSourceOutlineAvailable ? (
            <SourceOutline
              symbols={sourceSymbols}
              minimap={sourceMinimap}
              loading={outlineLoading}
              viewport={
                activeFileTab
                  ? (sourceViewports[
                      sourceViewportCacheKey(
                        workspace.vaultPath,
                        focusedPaneId,
                        activeFileTab.path,
                      )
                    ] ?? null)
                  : null
              }
              onNavigateLine={navigateToSourceLine}
              onNavigateProgress={navigateToSourceProgress}
            />
          ) : null}
        </div>
        <footer className="status-bar">
          <span>
            {activeFileTab?.path ??
              activeTab?.title ??
              systemPathForDisplay(workspace.vaultPath)}
          </span>
          <span className="status-bar__spacer" />
          {pluginController.safeMode ? (
            <span title="Plugins are paused until Denote restarts without --safe-mode.">
              Safe mode
            </span>
          ) : null}
          {primaryTimeTracker && (primaryTimer || primaryTimeTrackingState?.model?.activeElsewhere) ? (
            <button className="secondary-button status-bar__timer" type="button"
              onClick={() => showTimeTracking(primaryTimeTracker.pluginId, primaryTimeTracker.id, "notes")}>
              {primaryTimer ? primaryTimer.status === "running" ? "Timer running" : "Timer paused" : "Timer in another vault"}
            </button>
          ) : null}
          {primaryClock && primaryClockModel?.stopwatch.status === "running" ? (
            <button className="secondary-button status-bar__timer" type="button"
              onClick={() => showTimeTracking(primaryClock.pluginId, primaryClock.id, "timer")}>Standalone timer running</button>
          ) : null}
          {activeProject ? (
            <span
              className="status-bar__project"
              title={`Active project: ${
                activeProject.rootPath || "Vault root"
              }`}
              aria-label={`Active project: ${
                activeProject.rootPath || "Vault root"
              }`}
            >
              Project: {projectRootLabel(activeProject)}
            </span>
          ) : null}
          {activeFileTab &&
          activeFileTab.encoding === "utf8" &&
          activeFileTab.kind !== "image" &&
          activeFileTab.kind !== "pdf" &&
          (!activeStructuredViewer || activeFileTab.rawEditing) &&
          (!activeKanbanBoard || activeFileTab.rawEditing) &&
          !usesRichMarkdownEditor(activeFileTab, activeProject) ? (
            <SourceLanguageStatus
              path={activeFileTab.path}
              override={activeFileTab.languageOverride ?? null}
              onChange={(languageOverride) =>
                updateTabLanguageOverride(activeFileTab.path, languageOverride)
              }
            />
          ) : null}
          {panes.length > 1 ? (
            <span>{`Pane ${focusedPaneIndex + 1} of ${panes.length}`}</span>
          ) : null}
          {activeFileTab ? (
            <>
              <span>
                {activeFileTab.kind === "pdf"
                  ? "PDF"
                  : activeFileTab.encoding === "utf8"
                    ? activeWordCount
                    : "Base64"}
              </span>
              <span>
                {activeFileTab.kind === "pdf"
                  ? `${activeFileTab.pdfData?.byteLength ?? 0} bytes`
                  : `${activeFileTab.content.length} characters`}
              </span>
              <span>
                {activeFileTab.stats
                  ? `${activeFileTab.stats.openCount} opens · ${activeFileTab.stats.editCount} edits · ${activeFileTab.stats.saveCount} saves`
                  : "UTF-8"}
              </span>
              <span data-save-state={activeFileTab.saveState}>
                {activeFileTab.saveState === "error" && activeFileTab.diskState
                  ? "draft kept"
                  : activeFileTab.saveState}
              </span>
            </>
          ) : null}
          {pluginController.statusItems.map((item) => (
            <span key={item.id} title={item.pluginId}>
              {item.text}
            </span>
          ))}
          <span>{status}</span>
        </footer>
        <span className="sr-only" role="status" aria-live="polite">
          {status}
        </span>
      </main>
      <DiskVersionDialog
        state={externalChanges.dialog}
        onClose={externalChanges.closeDialog}
      />
      <HistoryDialog
        open={historyOpen}
        title={historyTarget?.title ?? "Note"}
        revisions={historyRevisions}
        loading={historyLoading}
        onClose={() => {
          setHistoryOpen(false);
          setHistoryTarget(null);
        }}
        onRestore={(revisionId) => void restoreRevision(revisionId)}
      />
      <FindReplaceBar
        key={`${workspace.vaultPath}:${workspace.encryption.unlocked}`}
        request={findBar}
        paneId={focusedPaneId}
        file={findFile}
        onClose={closeFindBar}
        onNavigate={navigateToFindMatch}
        onPreview={previewReplace}
        onApply={applyReplace}
        onUndo={undoReplace}
      />
      {editorSettingsDialog}
      <ExternalLinkDialog
        open={pendingExternalLink !== null}
        kind={pendingExternalLink?.kind ?? "domain"}
        subject={pendingExternalLink?.subject ?? ""}
        url={pendingExternalLink?.url ?? ""}
        oneTime={pendingExternalLink?.sensitive}
        onAllow={() => void allowPendingExternalLink(false)}
        onAllowAll={() => void allowPendingExternalLink(true)}
        onCancel={() => setPendingExternalLink(null)}
      />
      {vaultSwitcherDialog}
      {commandPalette}
      <EmojiHostSurface host={emojiHost} />
      {aboutDialog}
      <EncryptionDialog
        open={encryptionOpen}
        encryption={workspace.encryption}
        onClose={() => setEncryptionOpen(false)}
        onEnable={enableVaultEncryption}
        onLock={lockEncryptedVault}
        onChangePassword={changeVaultPassword}
        onRegenerateRecoveryCodes={regenerateRecoveryCodes}
        onDisable={disableVaultEncryption}
      />
      <ActionDialog
        open={actionDialog !== null}
        mode={actionDialog?.mode ?? "confirm"}
        title={actionDialog?.title ?? ""}
        message={actionDialog?.message ?? ""}
        initialValue={actionDialog?.initialValue ?? ""}
        confirmLabel={actionDialog?.confirmLabel ?? "Continue"}
        cancelLabel={actionDialog?.cancelLabel}
        dangerous={actionDialog?.dangerous ?? false}
        onConfirm={(value) => finishActionDialog(value)}
        onCancel={() => finishActionDialog(null)}
      />
    </div>
    </RemoteImagesAllowedContext.Provider>
  );
}

function upsertTagColor(colors: TagColor[], next: TagColor): TagColor[] {
  return [...colors.filter(({ tag }) => tag !== next.tag), next].sort(
    (left, right) => left.tag.localeCompare(right.tag),
  );
}

function taskToggleConflict(
  path: string,
  reason: "missing" | "ambiguous" | "changed",
): Error {
  if (reason === "ambiguous") {
    return new Error(
      `${path} now has a different number of identical tasks under that heading. Refresh the task list and try again.`,
    );
  }
  if (reason === "changed") {
    return new Error(
      `${path} changed since this task was indexed. Refresh the task list and try again.`,
    );
  }
  return new Error(
    `The indexed task no longer exists in ${path}. Refresh the task list and try again.`,
  );
}

function withRecentlyOpened(
  workspace: WorkspaceSnapshot,
  path: string,
  title: string,
  lastOpenedAt: string | null,
): WorkspaceSnapshot {
  return {
    ...workspace,
    recent: [
      {
        path,
        title,
        lastOpenedAt,
        bookmarked: findNode(workspace.tree, path)?.bookmarked ?? false,
      },
      ...workspace.recent.filter((item) => item.path !== path),
    ].slice(0, 50),
  };
}

interface SidebarNoteListProps {
  title: string;
  empty: string;
  items: WorkspaceSnapshot["recent"];
  onOpen: (path: string) => void;
}

function SidebarNoteList({
  title,
  empty,
  items,
  onOpen,
}: SidebarNoteListProps) {
  return (
    <div className="sidebar-view">
      <div className="sidebar-view__title">
        <h2>{title}</h2>
      </div>
      <div className="sidebar-list">
        {items.length > 0 ? (
          items.map((item) => (
            <button
              type="button"
              className="sidebar-note"
              key={item.path}
              onClick={() => onOpen(item.path)}
            >
              <strong>{item.title}</strong>
              <span>{item.path}</span>
              {item.lastOpenedAt ? (
                <time dateTime={item.lastOpenedAt}>
                  {formatRelativeDate(item.lastOpenedAt)}
                </time>
              ) : null}
            </button>
          ))
        ) : (
          <p className="sidebar-empty">{empty}</p>
        )}
      </div>
    </div>
  );
}

function flattenNodes(nodes: FileNode[]): FileNode[] {
  const flattened: FileNode[] = [];
  const stack = [...nodes].reverse();
  while (stack.length > 0) {
    const node = stack.pop()!;
    flattened.push(node);
    if (node.kind === "folder") {
      const children = node.children;
      for (let index = children.length - 1; index >= 0; index -= 1) {
        stack.push(children[index]);
      }
    }
  }
  return flattened;
}

/**
 * Resolves one repository-relative path to a vault-relative one.
 *
 * A vault-scoped repository is the vault itself, and a project-scoped one is a
 * folder inside it, so the project's own root is the only prefix that is ever
 * added. Anything absolute, anything with a drive letter, and any `..` segment
 * is refused rather than normalized, so a path a provider supplies can only
 * ever name something inside the open vault.
 */
function vaultRelativePath(
  projectRoot: string,
  repositoryPath: string,
): string | null {
  const trimmed = repositoryPath.trim();
  if (
    !trimmed ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("\\") ||
    /^[A-Za-z]:/.test(trimmed)
  ) {
    return null;
  }
  const segments = trimmed.split(/[\\/]/);
  if (segments.some((segment) => segment === "." || segment === "..")) {
    return null;
  }
  const path = segments.filter(Boolean).join("/");
  if (!path) {
    return null;
  }
  const root = projectRoot.split(/[\\/]/).filter(Boolean).join("/");
  return root ? `${root}/${path}` : path;
}

function findNode(nodes: FileNode[], path: string | null): FileNode | null {  if (!path) {
    return null;
  }
  const stack = [...nodes].reverse();
  while (stack.length > 0) {
    const node = stack.pop()!;
    if (node.path === path) {
      return node;
    }
    if (node.kind === "folder") {
      const children = node.children;
      for (let index = children.length - 1; index >= 0; index -= 1) {
        stack.push(children[index]);
      }
    }
  }
  return null;
}

function defaultWelcomePagePath(
  tree: FileNode[],
  defaultVault: boolean,
): string | null {
  if (findNode(tree, ".denote.md")?.kind === "markdown") {
    return ".denote.md";
  }
  if (defaultVault && findNode(tree, "Welcome.md")?.kind === "markdown") {
    return "Welcome.md";
  }
  return null;
}

function findSiblings(nodes: FileNode[], path: string): FileNode[] {
  if (nodes.some((node) => node.path === path)) {
    return nodes;
  }
  for (const node of nodes) {
    if (node.kind === "folder") {
      const nested = findSiblings(node.children, path);
      if (nested.length > 0) {
        return nested;
      }
    }
  }
  return [];
}

function fileUrlToPath(value: string): string {
  const url = new URL(value);
  let path = decodeURIComponent(
    url.host ? `//${url.host}${url.pathname}` : url.pathname,
  );
  if (/^\/[a-z]:\//i.test(path)) {
    path = path.slice(1);
  }
  return path;
}

function formatRelativeDate(value: string): string {
  const timestamp = new Date(value).getTime();
  const difference = Date.now() - timestamp;
  if (difference < 60_000) {
    return "Just now";
  }
  if (difference < 3_600_000) {
    return `${Math.floor(difference / 60_000)}m ago`;
  }
  if (difference < 86_400_000) {
    return `${Math.floor(difference / 3_600_000)}h ago`;
  }
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(
    timestamp,
  );
}

export default App;

function sourceHeadingRange(
  view: EditorView,
  targetSlug: string,
): { from: number; to: number } | null {
  forceParsing(view, view.state.doc.length, 20);
  const ranges: Array<{ from: number; to: number }> = [];
  syntaxTree(view.state).iterate({
    enter(node) {
      if (/^(?:ATXHeading|SetextHeading)/.test(node.name)) {
        ranges.push({ from: node.from, to: node.to });
        return false;
      }
    },
  });
  const usedSlugs = new Set<string>();
  for (const range of ranges) {
    const heading = extractHeadings(
      view.state.doc.sliceString(range.from, range.to),
    )[0];
    if (
      heading &&
      nextHeadingSlug(heading.text, usedSlugs) === targetSlug
    ) {
      return range;
    }
  }
  return null;
}
