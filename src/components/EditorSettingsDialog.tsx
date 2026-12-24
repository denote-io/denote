import { RotateCcw, Settings2, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import {
  DEFAULT_EDITOR_DISPLAY_SETTINGS,
  MAX_EDITOR_FONT_SIZE,
  MIN_EDITOR_FONT_SIZE,
  normalizeEditorFontSize,
  type EditorDisplaySettings,
} from "../lib/editorDisplay";
import {
  MAX_KANBAN_CARD_LIMIT,
  MIN_KANBAN_CARD_LIMIT,
} from "../lib/kanbanSettings";
import { LINK_UPDATE_MODES, type LinkUpdateMode } from "../lib/linkUpdates";
import type {
  PluginBundleMetadata,
  PluginToolStatus,
  PluginView,
  ProjectRoot,
} from "../types";
import type { PluginPermissionRequest } from "@denote/plugin-sdk";
import { PluginSettingsPanel } from "./PluginSettingsPanel";
import type { GitSigningActions } from "./GitSigningSettings";
import type { ThemePreference } from "../lib/theme";
import { AppLockSettings } from "./AppLockSettings";
import type { AppLockActions } from "./AppLockBoundary";

interface EditorSettingsDialogProps {
  appLock?: AppLockActions & { disabled: boolean };
  open: boolean;
  disabled: boolean;
  settings: EditorDisplaySettings;
  themePreference: ThemePreference;
  restoreTabs: boolean;
  restoreTabsAvailable?: boolean;
  showDotfiles: boolean;
  /** The open vault's own choice, null when it follows the global one, undefined without a vault. */
  vaultShowDotfiles?: boolean | null;
  onShowDotfilesChange: (show: boolean) => void;
  onVaultShowDotfilesChange: (show: boolean | null) => void;
  linkUpdateMode: LinkUpdateMode;
  onLinkUpdateModeChange: (mode: LinkUpdateMode) => void;
  kanbanCardLimit: number;
  onKanbanCardLimitChange: (limit: number) => void;
  externalDomains: string[];
  allowAllExternalDomains: boolean;
  remoteImagesAllowed: boolean;
  onRemoteImagesAllowedChange: (enabled: boolean) => void;
  plugins: PluginView[];
  pluginBundles: PluginBundleMetadata[];
  pluginDevelopmentSupported?: boolean;
  pluginDevelopmentLoading?: boolean;
  pluginSafeMode?: boolean;
  activeProject: ProjectRoot | null;
  pluginsLoading: boolean;
  busyPluginIds: ReadonlySet<string>;
  onChange: (settings: EditorDisplaySettings) => void;
  onThemePreferenceChange: (preference: ThemePreference) => void;
  onRestoreTabsChange: (enabled: boolean) => void;
  onRemoveExternalDomain: (domain: string) => void;
  onClearExternalDomains: () => void;
  onEnablePlugin: (
    pluginId: string,
    permissions: PluginPermissionRequest[],
  ) => Promise<void>;
  onDisablePlugin: (pluginId: string) => Promise<void>;
  onDisableAllPlugins: () => Promise<void>;
  onUpdateAllPlugins: () => Promise<void>;
  pluginAutoUpdateEnabled: boolean;
  onSetPluginAutoUpdateEnabled: (enabled: boolean) => void;
  gitCommitNewFiles: boolean;
  onSetGitCommitNewFiles: (enabled: boolean) => void;
  onLoadDevelopmentPlugin?: () => Promise<void>;
  onClearPluginData: (pluginId: string) => Promise<void>;
  onClearPluginCredentials: (pluginId: string) => Promise<void>;
  onUpdatePluginSettings: (
    pluginId: string,
    settings: Record<string, unknown>,
  ) => Promise<void>;
  onImportPluginSettings: (
    pluginId: string,
    sourceVersion: number,
    settings: Record<string, unknown>,
  ) => Promise<void>;
  onReadPluginGuide: (pluginId: string) => Promise<string | null>;
  onOpenLink: (url: string) => void;
  onInspectPluginTools?: (pluginId: string) => Promise<PluginToolStatus[]>;
  gitSigningActions?: GitSigningActions;
  onPickPluginExecutable?: (
    tool: "git" | "github-cli",
  ) => Promise<string | null>;
  onPluginError: (error: unknown) => void;
  /** Section to show when the dialog opens, for example plugins from the Sync panel. */
  requestedSection?: "editor" | "plugins" | "security";
  /** Plugin whose settings the plugins section opens and scrolls to. */
  requestedPluginId?: string | null;
  onClose: () => void;
}

export function EditorSettingsDialog({
  appLock,
  open,
  disabled,
  settings,
  themePreference,
  restoreTabs,
  restoreTabsAvailable = true,
  showDotfiles,
  vaultShowDotfiles,
  onShowDotfilesChange,
  onVaultShowDotfilesChange,
  linkUpdateMode,
  onLinkUpdateModeChange,
  kanbanCardLimit,
  onKanbanCardLimitChange,
  externalDomains,
  allowAllExternalDomains,
  remoteImagesAllowed,
  onRemoteImagesAllowedChange,
  plugins,
  pluginBundles,
  pluginDevelopmentSupported = false,
  pluginDevelopmentLoading = false,
  pluginSafeMode = false,
  activeProject,
  pluginsLoading,
  busyPluginIds,
  onChange,
  onThemePreferenceChange,
  onRestoreTabsChange,
  onRemoveExternalDomain,
  onClearExternalDomains,
  onEnablePlugin,
  onDisablePlugin,
  onDisableAllPlugins,
  onUpdateAllPlugins,
  pluginAutoUpdateEnabled,
  onSetPluginAutoUpdateEnabled,
  gitCommitNewFiles,
  onSetGitCommitNewFiles,
  onLoadDevelopmentPlugin = async () => {},
  onClearPluginData,
  onClearPluginCredentials,
  onUpdatePluginSettings,
  onImportPluginSettings,
  onReadPluginGuide,
  onOpenLink,
  onInspectPluginTools,
  gitSigningActions,
  onPickPluginExecutable,
  onPluginError,
  requestedSection,
  requestedPluginId = null,
  onClose,
}: EditorSettingsDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const firstControlRef = useRef<HTMLButtonElement>(null);
  const [section, setSection] = useState<"editor" | "plugins" | "security">("editor");

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }
    if (open && !dialog.open) {
      if (requestedSection) setSection(requestedSection);
      dialog.showModal();
      // The plugins section moves focus to the requested plugin itself.
      if (!requestedPluginId) {
        window.setTimeout(() => firstControlRef.current?.focus(), 0);
      }
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open, requestedPluginId, requestedSection]);

  const updateGuide = (
    key: Exclude<keyof EditorDisplaySettings, "fontSize" | "tabSize">,
    enabled: boolean,
  ) => {
    onChange({ ...settings, [key]: enabled });
  };
  const updateFontSize = (fontSize: number) => {
    onChange({
      ...settings,
      fontSize: normalizeEditorFontSize(fontSize),
    });
  };
  const atDefaults =
    settings.showLineNumbers ===
      DEFAULT_EDITOR_DISPLAY_SETTINGS.showLineNumbers &&
    settings.showWhitespace ===
      DEFAULT_EDITOR_DISPLAY_SETTINGS.showWhitespace &&
    settings.showLineEndings ===
      DEFAULT_EDITOR_DISPLAY_SETTINGS.showLineEndings &&
    settings.highlightTrailingWhitespace ===
      DEFAULT_EDITOR_DISPLAY_SETTINGS.highlightTrailingWhitespace &&
    settings.fontSize === DEFAULT_EDITOR_DISPLAY_SETTINGS.fontSize &&
    settings.tabSize === DEFAULT_EDITOR_DISPLAY_SETTINGS.tabSize;

  return (
    <dialog
      ref={dialogRef}
      className="app-dialog editor-settings-dialog"
      aria-labelledby="editor-settings-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClose={(event) => {
        if (open && !event.currentTarget.open) {
          onClose();
        }
      }}
    >
      <header className="dialog-header">
        <div>
          <span className="dialog-kicker">
            <Settings2 aria-hidden="true" size={15} />
            Denote
          </span>
          <h2 id="editor-settings-title">Settings</h2>
        </div>
        <button
          type="button"
          className="icon-button"
          aria-label="Close settings"
          onClick={onClose}
        >
          <X aria-hidden="true" size={18} />
        </button>
      </header>

      <nav className="editor-settings-dialog__sections" aria-label="Settings sections">
        <button
          ref={firstControlRef}
          type="button"
          aria-pressed={section === "editor"}
          onClick={() => setSection("editor")}
        >
          Editor
        </button>
        <button
          type="button"
          aria-pressed={section === "plugins"}
          onClick={() => setSection("plugins")}
        >
          Plugins
        </button>
        {appLock ? (
          <button type="button" aria-pressed={section === "security"} onClick={() => setSection("security")}>
            Security
          </button>
        ) : null}
      </nav>

      {section === "editor" ? (
        <div className="editor-settings-dialog__body">
          <fieldset className="editor-tab-setting" disabled={disabled}>
            <legend>Appearance</legend>
            <p>
              Choose a fixed theme or follow the operating-system appearance.
            </p>
            <div>
              {(["light", "dark", "system"] as const).map((preference) => (
                <label key={preference}>
                  <input
                    type="radio"
                    name="appearance-preference"
                    value={preference}
                    checked={themePreference === preference}
                    onChange={() => onThemePreferenceChange(preference)}
                  />
                  {preference[0].toUpperCase() + preference.slice(1)}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="editor-font-setting">
          <label htmlFor="editor-font-size">
            <strong>Editor font size</strong>
            <small>Applies to rich text and source editors.</small>
          </label>
          <div className="editor-font-setting__controls">
            <button
              type="button"
              className="icon-button"
              aria-label="Decrease editor font size"
              disabled={disabled || settings.fontSize <= MIN_EDITOR_FONT_SIZE}
              onClick={() => updateFontSize(settings.fontSize - 1)}
            >
              −
            </button>
            <input
              id="editor-font-size"
              type="range"
              min={MIN_EDITOR_FONT_SIZE}
              max={MAX_EDITOR_FONT_SIZE}
              step={1}
              value={settings.fontSize}
              disabled={disabled}
              aria-label="Editor font size"
              onChange={(event) =>
                updateFontSize(Number(event.currentTarget.value))
              }
            />
            <output htmlFor="editor-font-size" aria-live="polite">
              {settings.fontSize}px
            </output>
            <button
              type="button"
              className="icon-button"
              aria-label="Increase editor font size"
              disabled={disabled || settings.fontSize >= MAX_EDITOR_FONT_SIZE}
              onClick={() => updateFontSize(settings.fontSize + 1)}
            >
              +
            </button>
          </div>
          <fieldset className="editor-tab-setting" disabled={disabled}>
            <legend>Tab indentation</legend>
            <p>Choose how many spaces Tab inserts in source and code editors.</p>
            <div>
              {([2, 4] as const).map((size) => (
                <label key={size}>
                  <input
                    type="radio"
                    name="editor-tab-size"
                    value={size}
                    checked={settings.tabSize === size}
                    onChange={() =>
                      onChange({
                        ...settings,
                        tabSize: size,
                      })
                    }
                  />
                  {size} spaces
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <p>
          Display guides are visual only and never change saved content.
          Markdown uses source mode while any guide is enabled.
        </p>
        <div className="editor-settings-list">
          <SettingCheckbox
            checked={settings.showLineNumbers}
            label="Show line numbers"
            description="Display a numbered gutter beside each source line."
            disabled={disabled}
            onChange={(enabled) => updateGuide("showLineNumbers", enabled)}
          />
          <SettingCheckbox
            checked={settings.showWhitespace}
            label="Show spaces and tabs"
            description="Render spaces as dots and tabs as arrows."
            disabled={disabled}
            onChange={(enabled) => updateGuide("showWhitespace", enabled)}
          />
          <SettingCheckbox
            checked={settings.showLineEndings}
            label="Show line endings"
            description="Mark each displayed newline with LF, CRLF, or CR."
            disabled={disabled}
            onChange={(enabled) => updateGuide("showLineEndings", enabled)}
          />
          <SettingCheckbox
            checked={settings.highlightTrailingWhitespace}
            label="Highlight trailing whitespace"
            description="Emphasize spaces or tabs immediately before a line ending."
            disabled={disabled}
            onChange={(enabled) =>
              updateGuide("highlightTrailingWhitespace", enabled)
            }
          />
          <SettingCheckbox
            checked={restoreTabs}
            label="Reopen tabs from the last session"
            description="Restore this vault's open files, order, groups, collapsed state, and active file."
            disabled={disabled || !restoreTabsAvailable}
            onChange={onRestoreTabsChange}
          />
        </div>
          <section className="external-domain-settings" aria-labelledby="file-settings-title">
            <div>
              <h3 id="file-settings-title">Files and links</h3>
              <p>
                Code projects always show dotfiles. Search leaves them out
                unless its dotfile filter is on.
              </p>
            </div>
            <SettingCheckbox
              checked={showDotfiles}
              label="Show dotfiles and folders"
              description="Applies to every vault without its own choice."
              disabled={disabled}
              onChange={onShowDotfilesChange}
            />
            <fieldset
              className="editor-tab-setting"
              disabled={disabled || vaultShowDotfiles === undefined}
            >
              <legend>Dotfiles in this vault</legend>
              <div>
                {([[null, "Same as above"], [true, "Show"], [false, "Hide"]] as const).map(
                  ([value, label]) => (
                    <label key={label}>
                      <input
                        type="radio"
                        name="vault-dotfiles"
                        checked={vaultShowDotfiles === value}
                        onChange={() => onVaultShowDotfilesChange(value)}
                      />
                      {label}
                    </label>
                  ),
                )}
              </div>
            </fieldset>
            <fieldset className="editor-tab-setting" disabled={disabled}>
              <legend>Update links after a move or rename</legend>
              <div>
                {LINK_UPDATE_MODES.map((mode) => (
                  <label key={mode}>
                    <input
                      type="radio"
                      name="link-updates"
                      value={mode}
                      checked={linkUpdateMode === mode}
                      onChange={() => onLinkUpdateModeChange(mode)}
                    />
                    {mode[0].toUpperCase() + mode.slice(1)}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="editor-tab-setting" disabled={disabled}>
              <legend>Kanban boards</legend>
              <label>
                Cards shown per column
                <select
                  value={kanbanCardLimit}
                  onChange={(event) =>
                    onKanbanCardLimitChange(Number(event.currentTarget.value))
                  }
                >
                  {Array.from(
                    { length: MAX_KANBAN_CARD_LIMIT - MIN_KANBAN_CARD_LIMIT + 1 },
                    (_, index) => MIN_KANBAN_CARD_LIMIT + index,
                  ).map((limit) => (
                    <option key={limit} value={limit}>{limit}</option>
                  ))}
                </select>
              </label>
            </fieldset>
          </section>
          <section className="external-domain-settings" aria-labelledby="remote-image-privacy-title">
            <div>
              <h3 id="remote-image-privacy-title">Remote images</h3>
            </div>
            <SettingCheckbox
              checked={remoteImagesAllowed}
              label="Load remote images"
              description="Allow HTTP and HTTPS images in notes and presentations. Image hosts receive requests; link-domain permissions are separate."
              onChange={onRemoteImagesAllowedChange}
            />
          </section>
          <section
          className="external-domain-settings"
          aria-labelledby="external-domain-settings-title"
        >
          <div>
            <h3 id="external-domain-settings-title">
              Allowed external domains
            </h3>
            <p>
              Unknown HTTP and HTTPS domains require confirmation before Denote
              opens them.
            </p>
          </div>
          {allowAllExternalDomains ? (
            <div className="external-domain-setting">
              <code>*</code>
              <span>All external domains</span>
              <button
                type="button"
                className="icon-button"
                aria-label="Remove all-domain permission"
                disabled={disabled}
                onClick={() => onRemoveExternalDomain("*")}
              >
                <Trash2 aria-hidden="true" size={14} />
              </button>
            </div>
          ) : externalDomains.length > 0 ? (
            <div className="external-domain-settings__list">
              {externalDomains.map((domain) => (
                <div className="external-domain-setting" key={domain}>
                  <code>{domain}</code>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Remove external domain ${domain}`}
                    disabled={disabled}
                    onClick={() => onRemoveExternalDomain(domain)}
                  >
                    <Trash2 aria-hidden="true" size={14} />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="external-domain-settings__empty">
              No external domains are allowed yet.
            </p>
          )}
          {(allowAllExternalDomains || externalDomains.length > 0) ? (
            <button
              type="button"
              className="secondary-button"
              disabled={disabled}
              onClick={onClearExternalDomains}
            >
              Clear external domain permissions
            </button>
          ) : null}
          </section>
        </div>
      ) : section === "security" && appLock ? (
        <AppLockSettings status={appLock.status} active={open} disabled={appLock.disabled}
          onConfigure={appLock.configure} onLock={appLock.lock} />
      ) : (
        <PluginSettingsPanel
          requestedPluginId={requestedPluginId}
          safeMode={pluginSafeMode}
          plugins={plugins}
          bundles={pluginBundles}
          developmentSupported={pluginDevelopmentSupported}
          developmentLoading={pluginDevelopmentLoading}
          activeProject={activeProject}
          loading={pluginsLoading}
          busyPluginIds={busyPluginIds}
          onEnable={onEnablePlugin}
          onDisable={onDisablePlugin}
          onDisableAll={onDisableAllPlugins}
          onUpdateAll={onUpdateAllPlugins}
          autoUpdateEnabled={pluginAutoUpdateEnabled}
          onSetAutoUpdateEnabled={onSetPluginAutoUpdateEnabled}
          gitCommitNewFiles={gitCommitNewFiles}
          onSetGitCommitNewFiles={onSetGitCommitNewFiles}
          onLoadDevelopment={onLoadDevelopmentPlugin}
          onClearData={onClearPluginData}
          onClearCredentials={onClearPluginCredentials}
          onUpdateSettings={onUpdatePluginSettings}
          onImportSettings={onImportPluginSettings}
          onReadGuide={onReadPluginGuide}
          onOpenLink={onOpenLink}
          onInspectTools={onInspectPluginTools}
          gitSigningActions={gitSigningActions}
          onPickExecutable={onPickPluginExecutable}
          onError={onPluginError}
        />
      )}

      <footer className="editor-settings-dialog__actions">
        {section === "editor" ? (
          <button
            type="button"
            className="secondary-button"
            disabled={disabled || atDefaults}
            onClick={() =>
              onChange({ ...DEFAULT_EDITOR_DISPLAY_SETTINGS })
            }
          >
            <RotateCcw aria-hidden="true" size={14} />
            Reset editor
          </button>
        ) : (
          <span />
        )}
        <button type="button" className={section === "security" ? "secondary-button" : "primary-button"} onClick={onClose}>
          Done
        </button>
      </footer>
    </dialog>
  );
}

interface SettingCheckboxProps {
  inputRef?: RefObject<HTMLInputElement | null>;
  checked: boolean;
  label: string;
  description: string;
  disabled?: boolean;
  onChange: (enabled: boolean) => void;
}

function SettingCheckbox({
  inputRef,
  checked,
  label,
  description,
  disabled = false,
  onChange,
}: SettingCheckboxProps) {
  return (
    <label className="editor-setting">
      <input
        ref={inputRef}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span>
        <strong>{label}</strong>
        <small>{description}</small>
      </span>
    </label>
  );
}
