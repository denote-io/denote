import { Channel, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AppLinkResolution,
  AppLockConfigurationRequest,
  AppLockStatus,
  AvailableUpdate,
  DiskPathStatus,
  DocumentBatch,
  EncryptionSetupResult,
  FileEncoding,
  FileLineEnding,
  FileNode,
  GitignoreStatusUpdate,
  GitNotePreview,
  GitRestoreSource,
  GitSigningStatus,
  HistoryRevision,
  ImportedAppLink,
  InstalledPlugin,
  KnownVault,
  KnownVaultFileBatch,
  LinkRewriteBatch,
  MoveEntryResult,
  NoteDocument,
  NoteDraft,
  NoteStats,
  PdfDocument,
  PluginAutomaticCommitOutcome,
  PluginAutomaticCommitRequest,
  PluginBundleMetadata,
  PluginCloneDestination,
  PluginCloneVaultResponse,
  PluginToolStatus,
  PluginView,
  ProjectConfiguration,
  RecoveryCodesResult,
  RecreatedNote,
  RuntimeInfo,
  SaveOutcome,
  TabSessionState,
  TagColor,
  TrashItem,
  UpdateProgress,
  VaultChangedEvent,
  WelcomePagePreference,
  WorkspaceSnapshot,
} from "../types";
import type { MarkdownViewMode } from "./markdownView";
import type {
  PluginGitCloneCleanupResult,
  PluginGitCloneVaultRequest,
  PluginGitHubRepository,
  PluginGitRequest,
  PluginGitResult,
  PluginNetworkRequest,
  PluginNetworkResponse,
  PluginPermissionRequest,
  PluginProcessRequest,
  PluginProcessResult,
  PluginTextDocument,
  PluginTimeTrackingClock,
} from "@denote/plugin-sdk";
import { systemPathForDisplay } from "./systemPath";
import type { NoteCommentsDocument, NoteCommentsSnapshot } from "./noteComments";
import type { CodeProtocolInvocation, CodeToolConfiguration, CodeToolEnvironment, CodeWorkspaceContext } from "./codeTools";
import type { ToolConfiguration, ToolContext, ToolEnvironment, ToolStartRequest, ToolRun, ToolPoll } from "./projectTools";
import type { PluginToolDocument } from "@denote/plugin-sdk";
import type { CredentialRequest, CredentialResult } from "./credentials";
import type { SpeechEngineStatus, SpeechProgress, SpeechTranscript } from "./speech";
import type {
  ApprovedChange, AskEvent, AssistantAnswer, AssistantChange, AssistantChat, AssistantChatSummary, AssistantHealth,
  AssistantIndexStatus, AssistantMessage, AssistantPreview, AssistantProvider, AssistantQuestion, AssistantReply,
  AssistantState, AssistantVaultSettings,
} from "./assistant";
import type { UpdateChannel } from "./updateChannel";
import {
  SYNC_APPLIED_EVENT, SYNC_STATUS_EVENT, isSyncAppliedEvent, isSyncStatusView,
  type SyncAppliedEvent, type SyncGoogleConnection, type SyncOptions, type SyncPairingCode,
  type SyncSetupRequest, type SyncStatusView,
  type SyncVaultRequest,
} from "./sync";

function assistantChannel(onEvent: (event: AskEvent) => void): Channel<AskEvent> {
  const channel = new Channel<AskEvent>();
  channel.onmessage = onEvent;
  return channel;
}

export const api = {
  getAppLockStatus: () => invoke<AppLockStatus>("get_app_lock_status"),
  unlockAppWithPassword: (password: string) =>
    invoke<AppLockStatus>("unlock_app_with_password", { password }),
  unlockAppWithDevice: () =>
    invoke<AppLockStatus>("unlock_app_with_device"),
  lockApp: () => invoke<AppLockStatus>("lock_app"),
  configureAppLock: (request: AppLockConfigurationRequest) =>
    invoke<AppLockStatus>("configure_app_lock", { request }),
  toolEnvironment: (pluginId: string, context: ToolContext) =>
    invoke<ToolEnvironment>("tool_environment", { pluginId, context }),
  chooseToolExecutable: (pluginId: string, kind: string) =>
    invoke<string | null>("choose_tool_executable", { pluginId, kind }),
  saveToolConfiguration: (pluginId: string, context: ToolContext, configuration: ToolConfiguration) =>
    invoke<void>("save_tool_configuration", { pluginId, context, configuration }),
  startToolSession: (pluginId: string, context: ToolContext, request: ToolStartRequest) =>
    invoke<ToolRun>("start_tool_session", { pluginId, context, request }),
  pollToolSession: (pluginId: string, context: ToolContext, runId: string) =>
    invoke<ToolPoll>("poll_tool_session", { pluginId, context, runId }),
  writeToolInput: (pluginId: string, context: ToolContext, runId: string, data: string) =>
    invoke<void>("write_tool_input", { pluginId, context, runId, data }),
  resizeToolTerminal: (pluginId: string, context: ToolContext, runId: string, rows: number, cols: number) =>
    invoke<void>("resize_tool_terminal", { pluginId, context, runId, rows, cols }),
  stopToolSession: (pluginId: string, runId: string) =>
    invoke<void>("stop_tool_session", { pluginId, runId }),
  stopToolSessions: (pluginId: string) =>
    invoke<void>("stop_tool_sessions", { pluginId }),
  validateToolDocuments: (pluginId: string, context: ToolContext, documents: PluginToolDocument[]) =>
    invoke<string[]>("validate_tool_documents", { pluginId, context, documents }),
  speechEngineStatus: (pluginId: string, workspaceScope: string) =>
    invoke<SpeechEngineStatus>("speech_engine_status", { pluginId, workspaceScope }),
  installSpeechEngine: (pluginId: string, workspaceScope: string, operationId: string, approved: boolean, onProgress: (progress: SpeechProgress) => void) => {
    const progress = new Channel<SpeechProgress>();
    progress.onmessage = onProgress;
    return invoke<void>("install_speech_engine", { pluginId, workspaceScope, operationId, approved, progress });
  },
  cancelSpeechOperation: (pluginId: string, operationId: string) =>
    invoke<void>("cancel_speech_operation", { pluginId, operationId }),
  removeSpeechEngine: (pluginId: string, workspaceScope: string, confirmed: boolean) =>
    invoke<void>("remove_speech_engine", { pluginId, workspaceScope, confirmed }),
  transcribeSpeech: (pluginId: string, workspaceScope: string, operationId: string, wav: string, locale: string) =>
    invoke<SpeechTranscript>("transcribe_speech", { pluginId, workspaceScope, operationId, wav, locale }),
  saveVoiceNote: (pluginId: string, workspaceScope: string, notePath: string, expectedHash: string, from: number, to: number, wav: string) =>
    invoke<NoteDocument>("save_voice_note", { pluginId, workspaceScope, notePath, expectedHash, from, to, wav }),
  readSpeechAudio: (pluginId: string, workspaceScope: string, notePath: string, href: string) =>
    invoke<{ base64: string; mime: string }>("read_speech_audio", { pluginId, workspaceScope, notePath, href }),
  keepUnfinishedSpeechAudio: (pluginId: string, workspaceScope: string, confirmed: boolean) =>
    invoke<void>("keep_unfinished_speech_audio", { pluginId, workspaceScope, confirmed }),
  exportSpeechAudio: (pluginId: string, workspaceScope: string, notePath: string, href: string, confirmed: boolean) =>
    invoke<boolean>("export_speech_audio", { pluginId, workspaceScope, notePath, href, confirmed }),
  credentialStore: (pluginId: string, workspaceScope: string, request: CredentialRequest) =>
    invoke<CredentialResult>("credential_store", { pluginId, workspaceScope, request }),
  credentialTransfer: (pluginId: string, workspaceScope: string, kind: "backup" | "import" | "export", sessionId: string | null) =>
    invoke<CredentialResult>("credential_transfer", { pluginId, workspaceScope, kind, sessionId }),
  stopSensitiveTools: (pluginId: string) => invoke<void>("stop_sensitive_tools", { pluginId }),
  assistantState: (pluginId: string, workspaceScope: string) =>
    invoke<AssistantState>("assistant_state", { pluginId, workspaceScope }),
  /** An empty key removes the saved one; `null` keeps it. */
  assistantSaveProvider: (pluginId: string, workspaceScope: string, provider: AssistantProvider, apiKey: string | null) =>
    invoke<AssistantState>("assistant_save_provider", { pluginId, workspaceScope, provider, apiKey }),
  assistantRemoveProvider: (pluginId: string, workspaceScope: string, providerId: string) =>
    invoke<AssistantState>("assistant_remove_provider", { pluginId, workspaceScope, providerId }),
  assistantSaveSettings: (pluginId: string, workspaceScope: string, settings: AssistantVaultSettings) =>
    invoke<AssistantState>("assistant_save_settings", { pluginId, workspaceScope, settings }),
  assistantCheckProvider: (pluginId: string, workspaceScope: string, providerId: string) =>
    invoke<AssistantReply<AssistantHealth>>("assistant_check_provider", { pluginId, workspaceScope, providerId }),
  assistantPreview: (pluginId: string, workspaceScope: string, runId: string, question: AssistantQuestion, onEvent: (event: AskEvent) => void) =>
    invoke<AssistantReply<AssistantPreview>>("assistant_preview", { pluginId, workspaceScope, runId, question, onEvent: assistantChannel(onEvent) }),
  assistantSetConsent: (pluginId: string, workspaceScope: string, providerId: string, endpoint: string | null) =>
    invoke<AssistantState>("assistant_set_consent", { pluginId, workspaceScope, providerId, endpoint }),
  assistantAsk: (pluginId: string, workspaceScope: string, runId: string, question: AssistantQuestion, onEvent: (event: AskEvent) => void) =>
    invoke<AssistantReply<AssistantAnswer>>("assistant_ask", { pluginId, workspaceScope, runId, question, onEvent: assistantChannel(onEvent) }),
  assistantCancel: (pluginId: string, runId: string) => invoke<void>("assistant_cancel", { pluginId, runId }),
  assistantUpdateIndex: (pluginId: string, workspaceScope: string, runId: string, onEvent: (event: AskEvent) => void) =>
    invoke<AssistantReply<AssistantIndexStatus>>("assistant_update_index", { pluginId, workspaceScope, runId, onEvent: assistantChannel(onEvent) }),
  assistantClearIndex: (pluginId: string, workspaceScope: string) =>
    invoke<void>("assistant_clear_index", { pluginId, workspaceScope }),
  assistantChats: (pluginId: string, workspaceScope: string) =>
    invoke<AssistantChatSummary[]>("assistant_chats", { pluginId, workspaceScope }),
  assistantLoadChat: (pluginId: string, workspaceScope: string, chatId: string) =>
    invoke<AssistantChat>("assistant_load_chat", { pluginId, workspaceScope, chatId }),
  assistantSaveChat: (pluginId: string, workspaceScope: string, chatId: string, title: string, messages: AssistantMessage[]) =>
    invoke<AssistantChatSummary>("assistant_save_chat", { pluginId, workspaceScope, chatId, title, messages }),
  /** Deletes every chat of the vault when `chatId` is `null`. */
  assistantDeleteChats: (pluginId: string, workspaceScope: string, chatId: string | null) =>
    invoke<void>("assistant_delete_chats", { pluginId, workspaceScope, chatId }),
  assistantReviewChanges: (pluginId: string, workspaceScope: string, answer: string, sourcePaths: string[]) =>
    invoke<AssistantChange[]>("assistant_review_changes", { pluginId, workspaceScope, answer, sourcePaths }),
  assistantApplyChange: (pluginId: string, workspaceScope: string, change: ApprovedChange) =>
    invoke<string>("assistant_apply_change", { pluginId, workspaceScope, change }),
  syncStatus: (pluginId: string) => invoke<SyncStatusView>("sync_status", { pluginId }),
  syncConfigure: (pluginId: string, request: SyncSetupRequest) =>
    invoke<SyncStatusView>("sync_configure", { pluginId, request }),
  syncConnectGoogle: (pluginId: string, clientId: string | null) =>
    invoke<SyncGoogleConnection>("sync_connect_google", { pluginId, clientId }),
  syncUnlock: (pluginId: string, passphrase: string, remember: boolean) =>
    invoke<SyncStatusView>("sync_unlock", { pluginId, passphrase, remember }),
  syncRun: (pluginId: string) => invoke<SyncStatusView>("sync_run", { pluginId }),
  syncCancel: (pluginId: string) => invoke<void>("sync_cancel", { pluginId }),
  syncSetOptions: (pluginId: string, options: SyncOptions) =>
    invoke<SyncStatusView>("sync_set_options", { pluginId, options }),
  syncMapVault: (pluginId: string, request: SyncVaultRequest) =>
    invoke<SyncStatusView>("sync_map_vault", { pluginId, request }),
  syncResolve: (pluginId: string, conflictId: string, choice: "local" | "remote") =>
    invoke<SyncStatusView>("sync_resolve", { pluginId, conflictId, choice }),
  syncPutPreferences: (pluginId: string, preferences: Record<string, string | null>) =>
    invoke<void>("sync_put_preferences", { pluginId, preferences }),
  syncRetireDevice: (pluginId: string, writerId: string) =>
    invoke<SyncStatusView>("sync_retire_device", { pluginId, writerId }),
  syncRejoin: (pluginId: string) => invoke<SyncStatusView>("sync_rejoin", { pluginId }),
  syncChangePassphrase: (pluginId: string, current: string, next: string) =>
    invoke<SyncStatusView>("sync_change_passphrase", { pluginId, current, next }),
  syncStartPairing: (pluginId: string) => invoke<SyncPairingCode>("sync_start_pairing", { pluginId }),
  syncStopPairing: (pluginId: string) => invoke<SyncStatusView>("sync_stop_pairing", { pluginId }),
  syncDisconnect: (pluginId: string) => invoke<SyncStatusView>("sync_disconnect", { pluginId }),
  /** Opens the host folder chooser for a folder backend or a new vault mapping; null when cancelled. */
  syncChooseFolder: (pluginId: string, purpose: "backend" | "vault") =>
    invoke<string | null>("sync_choose_folder", { pluginId, purpose }),
  /** Malformed payloads are dropped rather than rendered. */
  onSyncStatus: (handler: (status: SyncStatusView) => void): Promise<UnlistenFn> =>
    listen<unknown>(SYNC_STATUS_EVENT, (event) => {
      if (isSyncStatusView(event.payload)) handler(event.payload);
    }),
  onSyncApplied: (handler: (applied: SyncAppliedEvent) => void): Promise<UnlistenFn> =>
    listen<unknown>(SYNC_APPLIED_EVENT, (event) => {
      if (isSyncAppliedEvent(event.payload)) handler(event.payload);
    }),
  readNoteComments: (pluginId: string, workspaceScope: string) =>
    invoke<NoteCommentsSnapshot>("read_note_comments", { pluginId, workspaceScope }),
  saveNoteComments: (
    pluginId: string, workspaceScope: string, notePath: string,
    expectedNoteHash: string, expectedHash: string, document: NoteCommentsDocument,
  ) => invoke<NoteCommentsSnapshot>("save_note_comments", {
    pluginId, workspaceScope, notePath, expectedNoteHash, expectedHash, document,
  }),
  pluginTimeTrackingClock: (pluginId: string) =>
    invoke<PluginTimeTrackingClock>("plugin_time_tracking_clock", { pluginId }),
  pluginClockSample: (pluginId: string) =>
    invoke<PluginTimeTrackingClock>("plugin_clock_sample", { pluginId }),
  exportTimeTracking: (
    pluginId: string, workspaceScope: string, format: "csv" | "json", content: string,
  ) => invoke<boolean>("export_time_tracking", { pluginId, workspaceScope, format, content }),
  codeToolEnvironment: (pluginId: string, context: CodeWorkspaceContext) =>
    invoke<CodeToolEnvironment>("code_tool_environment", { pluginId, context }),
  chooseCodeToolExecutable: (pluginId: string) =>
    invoke<string | null>("choose_code_tool_executable", { pluginId }),
  saveCodeToolConfiguration: (pluginId: string, context: CodeWorkspaceContext, kind: "lsp" | "dap", configuration: CodeToolConfiguration) =>
    invoke<void>("save_code_tool_configuration", { pluginId, context, kind, configuration }),
  startCodeSession: (pluginId: string, context: CodeWorkspaceContext, kind: "lsp" | "dap") =>
    invoke<{ sessionId: string; rootPath: string }>("start_code_session", { pluginId, context, kind }),
  codeProtocol: (pluginId: string, request: CodeProtocolInvocation) =>
    invoke<unknown>("code_protocol", { pluginId, request }),
  stopCodeSessions: (pluginId: string) =>
    invoke<void>("stop_code_sessions", { pluginId }),
  getGitSigningStatus: (workspaceScope: string | null, projectId: string | null) =>
    invoke<GitSigningStatus>("get_git_signing_status", { workspaceScope, projectId }),
  saveGitSigningPassphrase: (credentialId: string, passphrase: string, workspaceScope: string | null, projectId: string | null) =>
    invoke<GitSigningStatus>("save_git_signing_passphrase", { credentialId, passphrase, workspaceScope, projectId }),
  deleteGitSigningPassphrase: (credentialId: string) =>
    invoke<void>("delete_git_signing_passphrase", { credentialId }),
  getRuntimeInfo: () => invoke<RuntimeInfo>("get_runtime_info"),
  checkForUpdate: (channel: UpdateChannel) =>
    invoke<AvailableUpdate | null>("check_for_update", { channel }),
  downloadUpdate: (
    channel: UpdateChannel,
    expectedVersion: string,
    onProgress: (progress: UpdateProgress) => void,
  ) => {
    const progress = new Channel<UpdateProgress>();
    progress.onmessage = onProgress;
    return invoke<AvailableUpdate>("download_update", {
      channel,
      expectedVersion,
      progress,
    });
  },
  discardPreparedUpdate: () => invoke<void>("discard_prepared_update"),
  installPreparedUpdate: (expectedVersion: string) =>
    invoke<void>("install_prepared_update", { expectedVersion }),
  getLastVault: () => invoke<WorkspaceSnapshot | null>("get_last_vault"),
  listKnownVaults: () => invoke<KnownVault[]>("list_known_vaults"),
  listKnownVaultFiles: () =>
    invoke<KnownVaultFileBatch>("list_known_vault_files"),
  resolveAppLink: (uri: string) =>
    invoke<AppLinkResolution>("resolve_app_link", { uri }),
  importAppLinkVault: (uri: string) =>
    invoke<ImportedAppLink | null>("import_app_link_vault", { uri }),
  openKnownVault: (vaultId: number) =>
    invoke<WorkspaceSnapshot>("open_known_vault", { vaultId }),
  deleteKnownVault: (vaultId: number, trashFiles: boolean) =>
    invoke<void>("delete_known_vault", { vaultId, trashFiles }),
  chooseVault: () => invoke<WorkspaceSnapshot | null>("choose_vault"),
  refreshVault: () => invoke<WorkspaceSnapshot>("refresh_vault"),
  markProjectRoot: (expectedVaultPath: string, path: string) =>
    invoke<ProjectConfiguration>("mark_project_root", {
      expectedVaultPath,
      path,
    }),
  unmarkProjectRoot: (expectedVaultPath: string, projectRootId: string) =>
    invoke<ProjectConfiguration>("unmark_project_root", {
      expectedVaultPath,
      projectRootId,
    }),
  markProjectWorkspace: (expectedVaultPath: string, path: string) =>
    invoke<ProjectConfiguration>("mark_project_workspace", {
      expectedVaultPath,
      path,
    }),
  unmarkProjectWorkspace: (
    expectedVaultPath: string,
    projectWorkspaceId: string,
  ) =>
    invoke<ProjectConfiguration>("unmark_project_workspace", {
      expectedVaultPath,
      projectWorkspaceId,
    }),
  dismissGitProjectSuggestion: (expectedVaultPath: string) =>
    invoke<ProjectConfiguration>("dismiss_git_project_suggestion", {
      expectedVaultPath,
    }),
  refreshProjectConfiguration: (expectedVaultPath: string) =>
    invoke<ProjectConfiguration>("refresh_project_configuration", {
      expectedVaultPath,
    }),
  refreshGitignoreStatus: (
    expectedVaultPath: string,
    scopePaths: string[],
  ) =>
    invoke<GitignoreStatusUpdate>("refresh_gitignore_status", {
      expectedVaultPath,
      scopePaths,
    }),
  enableVaultEncryption: (password: string) =>
    invoke<EncryptionSetupResult>("enable_vault_encryption", { password }),
  unlockVaultWithPassword: (password: string) =>
    invoke<WorkspaceSnapshot>("unlock_vault_with_password", { password }),
  unlockVaultWithRecoveryCode: (recoveryCode: string) =>
    invoke<WorkspaceSnapshot>("unlock_vault_with_recovery_code", {
      recoveryCode,
    }),
  lockVault: () => invoke<WorkspaceSnapshot>("lock_vault"),
  changeVaultPassword: (password: string) =>
    invoke<void>("change_vault_password", { password }),
  regenerateVaultRecoveryCodes: () =>
    invoke<RecoveryCodesResult>("regenerate_vault_recovery_codes"),
  disableVaultEncryption: () =>
    invoke<WorkspaceSnapshot>("disable_vault_encryption"),
  copyFilePath: (path: string) => invoke<void>("copy_file_path", { path }),
  pasteFilesIntoFolder: (parentPath: string, imageName: string) =>
    invoke<FileNode[]>("paste_files_into_folder", { parentPath, imageName }),
  addFileToFolder: (parentPath: string) =>
    invoke<FileNode[]>("add_file_to_folder", { parentPath }),
  importDroppedFiles: (parentPath: string) =>
    invoke<FileNode[]>("import_dropped_files", { parentPath }),
  resolveFilePath: (path: string) =>
    invoke<string>("resolve_file_path", { path }),
  readClipboardText: () => invoke<string>("read_clipboard_text"),
  copyFileContent: (content: string) =>
    invoke<void>("copy_file_content", { content }),
  openExternalUri: (uri: string) =>
    invoke<void>("open_external_uri", { uri }),
  copyFileForAttachment: (
    path: string,
    content: string,
    encoding: FileEncoding,
    lineEnding: FileLineEnding,
  ) =>
    invoke<void>("copy_file_for_attachment", {
      path,
      content,
      encoding,
      lineEnding,
    }),
  readNote: (path: string) => invoke<NoteDocument>("read_note", { path }),
  /** Reads an already open note again without counting another open. */
  rereadNote: (path: string) =>
    invoke<NoteDocument>("read_note", { path, recordOpen: false }),
  watchVault: () => invoke<void>("watch_vault"),
  onVaultChanged: (
    handler: (event: VaultChangedEvent) => void,
  ): Promise<UnlistenFn> =>
    listen<VaultChangedEvent>("denote://vault-changed", (event) =>
      handler(event.payload),
    ),
  inspectVaultPaths: (paths: string[], hashedPaths: string[]) =>
    invoke<DiskPathStatus[]>("inspect_vault_paths", { paths, hashedPaths }),
  saveNoteDraft: (
    path: string,
    content: string,
    encoding: FileEncoding,
    lineEnding: FileLineEnding,
    baseHash?: string,
  ) =>
    invoke<void>("save_note_draft", {
      path,
      content,
      encoding,
      lineEnding,
      baseHash: baseHash ?? null,
    }),
  listNoteDrafts: () => invoke<NoteDraft[]>("list_note_drafts"),
  discardNoteDraft: (path: string) =>
    invoke<void>("discard_note_draft", { path }),
  recreateNote: (
    path: string,
    content: string,
    encoding: FileEncoding,
    lineEnding: FileLineEnding,
  ) =>
    invoke<RecreatedNote>("recreate_note", {
      path,
      content,
      encoding,
      lineEnding,
    }),
  saveNoteDraftCopy: (
    path: string,
    content: string,
    encoding: FileEncoding,
    lineEnding: FileLineEnding,
  ) =>
    invoke<string>("save_note_draft_copy", {
      path,
      content,
      encoding,
      lineEnding,
    }),
  previewNoteFromGit: (path: string, source: GitRestoreSource) =>
    invoke<GitNotePreview | null>("preview_note_from_git", { path, source }),
  readPdf: (path: string) => invoke<PdfDocument>("read_pdf", { path }),
  saveNote: (
    path: string,
    content: string,
    encoding: FileEncoding,
    lineEnding: FileLineEnding,
    reason = "autosave",
    expectedHash?: string,
  ) =>
    invoke<SaveOutcome>("save_note", {
      path,
      content,
      encoding,
      lineEnding,
      reason,
      expectedHash: expectedHash ?? null,
    }),
  createEntry: (
    parentPath: string,
    name: string,
    directory: boolean,
  ) =>
    invoke<FileNode>("create_entry", {
      parentPath,
      name,
      directory,
    }),
  duplicateFile: (path: string) =>
    invoke<FileNode>("duplicate_file", { path }),
  renameEntry: (path: string, newName: string) =>
    invoke<MoveEntryResult>("rename_entry", { path, newName }),
  moveEntry: (path: string, targetParentPath: string) =>
    invoke<MoveEntryResult>("move_entry", { path, targetParentPath }),
  finishLinkRewrite: (rewriteToken: string) =>
    invoke<void>("finish_link_rewrite", { rewriteToken }),
  trashEntry: (path: string) => invoke<TrashItem>("trash_entry", { path }),
  restoreTrashItem: (itemId: number) =>
    invoke<FileNode>("restore_trash_item", { itemId }),
  emptyTrash: () => invoke<number>("empty_trash"),
  prepareExit: () => invoke<void>("prepare_exit"),
  completeExit: () => invoke<void>("complete_exit"),
  setBookmark: (path: string, bookmarked: boolean) =>
    invoke<void>("set_bookmark", { path, bookmarked }),
  recordEdit: (path: string) => invoke<NoteStats>("record_edit", { path }),
  setEntryOrder: (paths: string[]) =>
    invoke<void>("set_entry_order", { paths }),
  setEntryPinned: (path: string, pinned: boolean) =>
    invoke<void>("set_entry_pinned", { path, pinned }),
  setTagColor: (tag: string, color: string) =>
    invoke<TagColor>("set_tag_color", { tag, color }),
  setVaultMarkdownViewMode: (mode: MarkdownViewMode) =>
    invoke<void>("set_vault_markdown_view_mode", { mode }),
  setRestoreTabs: (enabled: boolean) =>
    invoke<void>("set_restore_tabs", { enabled }),
  setWelcomePagePath: (path: string | null) =>
    invoke<WelcomePagePreference>("set_welcome_page_path", { path }),
  saveTabSession: (session: TabSessionState) =>
    invoke<void>("save_tab_session", { session }),
  listHistory: (path: string) =>
    invoke<HistoryRevision[]>("list_history", { path }),
  restoreRevision: (path: string, revisionId: number) =>
    invoke<NoteDocument>("restore_revision", {
      path,
      revisionId,
    }),
  listSearchDocuments: (
    paths?: string[],
    maxBytes?: number,
    includeHidden = false,
  ) =>
    paths
      ? invoke<DocumentBatch>("list_search_documents", {
          paths,
          maxBytes,
          includeHidden,
        })
      : invoke<DocumentBatch>("list_search_documents"),
  listEditableDocuments: () =>
    invoke<DocumentBatch>("list_editable_documents"),
  listLinkRewriteDocuments: () =>
    invoke<LinkRewriteBatch>("list_link_rewrite_documents"),
  readImageDataUrl: (imageSource: string, notePath?: string) =>
    invoke<string>("read_image_data_url", {
      notePath: notePath ?? null,
      imageSource,
    }),
  saveAttachment: async (notePath: string, file: File) => {
    const maxAttachmentBytes = 25 * 1024 * 1024;
    if (file.size > maxAttachmentBytes) {
      throw new Error("Attachment is larger than the 25 MB limit.");
    }
    const dataBase64 = await fileToBase64(file);
    return invoke<string>("save_attachment", {
      notePath,
      fileName: file.name,
      dataBase64,
    });
  },
  discardAttachment: async (notePath: string, source: string, file: File) =>
    invoke<boolean>("discard_attachment", {
      notePath,
      source,
      dataBase64: await fileToBase64(file),
    }),
  restoreAttachment: async (notePath: string, source: string, file: File) =>
    invoke<void>("restore_attachment", {
      notePath,
      source,
      dataBase64: await fileToBase64(file),
    }),
  getPluginStartupMode: () => invoke<boolean>("get_plugin_startup_mode"),
  listPlugins: () => invoke<PluginView[]>("list_plugins"),
  listPluginBundles: () =>
    invoke<PluginBundleMetadata[]>("list_plugin_bundles"),
  chooseDevelopmentPluginArchive: () =>
    invoke<string | null>("choose_development_plugin_archive"),
  preparePluginEnable: (
    pluginId: string,
    approvedPermissions: PluginPermissionRequest[],
  ) =>
    invoke<InstalledPlugin>("prepare_plugin_enable", {
      pluginId,
      approvedPermissions,
    }),
  commitPluginEnable: (transactionId: string) =>
    invoke<void>("commit_plugin_enable", { transactionId }),
  rollbackPluginEnable: (transactionId: string, error?: string) =>
    invoke<void>("rollback_plugin_enable", {
      transactionId,
      error: error ?? null,
    }),
  recoverPluginTransactions: () =>
    invoke<void>("recover_plugin_transactions"),
  disablePlugin: (
    pluginId: string,
    clearData = false,
    clearCredentials = false,
  ) =>
    invoke<void>("disable_plugin", {
      pluginId,
      clearData,
      clearCredentials,
    }),
  readPluginEntrypoint: (pluginId: string) =>
    invoke<string>("read_plugin_entrypoint", { pluginId }),
  /** The installed package's guide, or null when no package is on disk. */
  readPluginGuide: (pluginId: string) =>
    invoke<string | null>("read_plugin_guide", { pluginId }),
  readPluginDiagramRenderer: (pluginId: string) =>
    invoke<string>("read_plugin_diagram_renderer", { pluginId }),
  exportDiagramSvg: (suggestedName: string, svg: string) =>
    invoke<boolean>("export_diagram_svg", { suggestedName, svg }),
  getPluginSettings: (pluginId: string) =>
    invoke<Record<string, unknown>>("get_plugin_settings", { pluginId }),
  setPluginSettings: (
    pluginId: string,
    settings: Record<string, unknown>,
  ) =>
    invoke<Record<string, unknown>>("set_plugin_settings", {
      pluginId,
      settings,
    }),
  importPluginSettings: (
    pluginId: string,
    sourceVersion: number,
    settings: Record<string, unknown>,
  ) =>
    invoke<Record<string, unknown>>("import_plugin_settings", {
      pluginId,
      sourceVersion,
      settings,
    }),
  getPluginToolStatuses: (pluginId: string) =>
    invoke<PluginToolStatus[]>("get_plugin_tool_statuses", { pluginId }),
  choosePluginExecutable: (tool: "git" | "github-cli") =>
    invoke<string | null>("choose_plugin_executable", { tool }),
  pluginStorageGet: (pluginId: string, key: string) =>
    invoke<unknown | null>("plugin_storage_get", { pluginId, key }),
  pluginStorageSet: (pluginId: string, key: string, value: unknown) =>
    invoke<void>("plugin_storage_set", { pluginId, key, value }),
  pluginStorageDelete: (pluginId: string, key: string) =>
    invoke<void>("plugin_storage_delete", { pluginId, key }),
  pluginStorageClear: (pluginId: string) =>
    invoke<void>("plugin_storage_clear", { pluginId }),
  pluginSecretGet: (pluginId: string, key: string) =>
    invoke<string | null>("plugin_secret_get", { pluginId, key }),
  pluginSecretSet: (pluginId: string, key: string, value: string) =>
    invoke<void>("plugin_secret_set", { pluginId, key, value }),
  pluginSecretDelete: (pluginId: string, key: string) =>
    invoke<void>("plugin_secret_delete", { pluginId, key }),
  authorizePluginCapability: (
    pluginId: string,
    capability: string,
    workspaceScope?: string,
  ) =>
    invoke<void>("authorize_plugin_capability", {
      pluginId,
      capability,
      workspaceScope: workspaceScope ?? null,
    }),
  pluginWorkspaceRead: (
    pluginId: string,
    workspaceScope: string,
    path: string,
    writePermission = false,
  ) =>
    invoke<PluginTextDocument>("plugin_workspace_read", {
      pluginId,
      workspaceScope,
      path,
      writePermission,
    }),
  pluginCalendarOpenDailyNote: (
    pluginId: string,
    workspaceScope: string,
    path: string,
    date: string,
  ) => invoke<FileNode>("plugin_calendar_open_daily_note", {
    pluginId, workspaceScope, path, date,
  }),
  pluginWorkspaceWrite: (
    pluginId: string,
    workspaceScope: string,
    path: string,
    content: string,
    version: string,
  ) =>
    invoke<void>("plugin_workspace_write", {
      pluginId,
      workspaceScope,
      path,
      content,
      version,
    }),
  pluginNetworkRequest: (pluginId: string, request: PluginNetworkRequest) =>
    invoke<PluginNetworkResponse>("plugin_network_request", {
      pluginId,
      request,
    }),
  pluginClipboardRead: (pluginId: string) =>
    invoke<string>("plugin_clipboard_read", { pluginId }),
  pluginClipboardWrite: (pluginId: string, text: string) =>
    invoke<void>("plugin_clipboard_write", { pluginId, text }),
  pluginShowNotification: (
    pluginId: string,
    title: string,
    body?: string,
    sound?: boolean,
  ) =>
    invoke<void>("plugin_show_notification", {
      pluginId,
      title,
      body: body ?? null,
      sound: sound ?? false,
    }),
  pluginProcessRequest: (
    pluginId: string,
    request: PluginProcessRequest,
    projectId: string | null,
  ) =>
    invoke<PluginProcessResult>("plugin_process_request", {
      pluginId,
      request,
      projectId,
    }),
  pluginGitRequest: (
    pluginId: string,
    request: PluginGitRequest,
    workspaceScope: string,
    projectId: string | null,
    operationId: string,
    signingPassphrase?: string,
    signingOverride?: boolean,
  ) =>
    invoke<PluginGitResult>("plugin_git_request", {
      pluginId,
      request,
      workspaceScope,
      projectId,
      operationId,
      signingPassphrase,
      signingOverride,
    }),
  pluginGithubListRepositories: (
    pluginId: string,
    limit: number,
    workspaceScope: string,
    operationId: string,
  ) =>
    invoke<PluginGitHubRepository[]>("plugin_github_list_repositories", {
      pluginId,
      limit,
      workspaceScope,
      operationId,
    }),
  /**
   * Clones into the previously selected host-owned destination. The workspace
   * snapshot in the response is for the host renderer only; the plugin runtime
   * strips it before answering the plugin.
   */
  pluginGitCloneVault: (
    pluginId: string,
    request: PluginGitCloneVaultRequest,
    workspaceScope: string,
    operationId: string,
    destinationToken: string,
  ) =>
    invoke<PluginCloneVaultResponse>("plugin_git_clone_vault", {
      pluginId,
      request,
      workspaceScope,
      operationId,
      destinationToken,
    }),
  choosePluginGitCloneDestination: (pluginId: string, workspaceScope: string) =>
    invoke<PluginCloneDestination | null>("choose_plugin_git_clone_destination", {
      pluginId, workspaceScope,
    }),
  releasePluginGitCloneDestination: (pluginId: string, token: string) =>
    invoke<void>("release_plugin_git_clone_destination", { pluginId, token }),
  pluginGitCleanFailedClone: (
    pluginId: string,
    cleanupToken: string,
    workspaceScope: string,
  ) =>
    invoke<PluginGitCloneCleanupResult>("plugin_git_clean_failed_clone", {
      pluginId,
      cleanupToken,
      workspaceScope,
    }),
  pluginAutomaticCommit: (
    pluginId: string,
    request: PluginAutomaticCommitRequest,
    workspaceScope: string,
    projectId: string | null,
    operationId: string,
  ) =>
    invoke<PluginAutomaticCommitOutcome>("plugin_automatic_commit", {
      pluginId,
      request,
      workspaceScope,
      projectId,
      operationId,
    }),
};

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () =>
      reject(reader.error ?? new Error(`Unable to read ${file.name}.`));
    reader.onload = () => {
      const result = reader.result;
      if (typeof result !== "string") {
        reject(new Error(`Unable to encode ${file.name}.`));
        return;
      }
      resolve(result.slice(result.indexOf(",") + 1));
    };
    reader.readAsDataURL(file);
  });
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    return systemPathForDisplay(error.message);
  }
  if (typeof error === "string") {
    return systemPathForDisplay(error);
  }
  return "An unexpected error occurred.";
}
