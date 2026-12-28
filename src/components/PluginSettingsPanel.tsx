import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  FolderOpen,
  Info,
  Plug,
  Power,
  Search,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  PLUGIN_CATEGORIES,
  type PluginCategory,
  type PluginPermissionRequest,
  type PluginSettingDefinition,
} from "@denote/plugin-sdk";
import type {
  PluginBundleMetadata,
  PluginView,
  PluginToolStatus,
  ProjectRoot,
} from "../types";
import { systemPathForDisplay } from "../lib/systemPath";
import { reviewPermissions } from "../plugins/permissionReview";
import { GitSigningSettings, type GitSigningActions } from "./GitSigningSettings";
import { InstalledPluginGuide } from "./PluginGuide";

const CATEGORY_LABELS: Record<PluginCategory, string> = {
  code: "Code",
  productivity: "Productivity",
  "knowledge-management": "Knowledge management",
  "editor-writing": "Editor and writing",
  "diagrams-visualization": "Diagrams and visualization",
  collaboration: "Collaboration",
  accessibility: "Accessibility",
  "security-privacy": "Security and privacy",
  other: "Other",
};

const PERMISSION_LABELS: Record<string, string> = {
  commands: "Register commands",
  sidebar: "Add sidebar views",
  status: "Add status bar items",
  "editor-decoration": "Decorate editor content",
  "emoji-picker": "Offer local emoji insertion and save picker preferences",
  "structured-viewer": "Render bounded structured views for matching source files",
  "kanban-board": "Edit matching Markdown boards through host-rendered controls",
  "task-list": "Index Markdown checkboxes and update one verified task marker after an explicit action",
  "text-sorter": "Read one inbox note, folder names, and the start of Markdown notes to sort text; change the inbox or file a text only after an explicit action",
  "text-styling": "Read bounded Markdown for accessible text styles and highlight search; format only explicitly selected text",
  "note-comments": "Anchor local comments to bounded note text; the host owns encrypted vault sidecars",
  presentation: "Parse bounded Markdown decks and reorder slides only after an explicit action",
  speech: "Open local speech controls; microphone, model downloads, attachments, and transcript insertion require separate explicit actions",
  "credential-store": "Open the independently encrypted credential store; plugin code never receives passwords, entries, or keys",
  "note-graph": "Index and visualize bounded local note connections",
  calendar: "Read filesystem dates and bounded frontmatter; create daily Markdown after an explicit action, without overwriting existing notes",
  reminders: "Store local reminder metadata and schedule host-owned reminder delivery",
  "time-tracking": "Track the active note, tags, and project with a continuous clock; store local sessions and export them after an explicit action",
  clocks: "Run a standalone timer, countdowns, and alarms, including while a vault is locked; store clock data locally",
  "diagram-renderer": "Render bounded diagrams in an isolated local sandbox",
  "note-events": "Observe note lifecycle events",
  "project-context": "Observe the focused project root",
  "code-intelligence": "Read versioned source and use explicitly approved native language servers and debuggers",
  tooling: "Run approved local linters or build tools, read versioned diagnostics, and preview source fixes before applying",
  terminal: "Open interactive shells with ordinary operating-system access after explicit executable approval",
  "source-control": "Provide source control status and actions",
  "automatic-local-commit": "Allow automatic local commits",
  "automatic-git-push": "Push new automatic commits to an existing upstream",
  git: "Run reviewed Git operations in this vault or project",
  "workspace-read": "Read vault content",
  "workspace-write": "Change vault content after an explicit action",
  network: "Connect to declared network hosts",
  "clipboard-read": "Read the clipboard",
  "clipboard-write": "Write to the clipboard after an explicit action",
  notifications: "Show system notifications",
  process: "Run external processes after an explicit action",
  "secure-storage": "Use an isolated operating-system keychain namespace",
  sync: "Sync: replicate all vaults, preferences, history and plugin data through storage you choose, end-to-end encrypted. Plugin code never sees the data.",
  assistant: "Open the AI assistant; Denote asks before any note goes to a remote provider and before any change is written. Plugin code never sees notes, chats, or keys.",
};

interface PluginSettingsPanelProps {
  /** Plugin to open and scroll to, such as one picked in the activity rail. */
  requestedPluginId?: string | null;
  safeMode?: boolean;
  plugins: PluginView[];
  bundles: PluginBundleMetadata[];
  developmentSupported?: boolean;
  developmentLoading?: boolean;
  activeProject: ProjectRoot | null;
  loading: boolean;
  busyPluginIds: ReadonlySet<string>;
  onEnable: (
    pluginId: string,
    permissions: PluginPermissionRequest[],
  ) => Promise<void>;
  onDisable: (pluginId: string) => Promise<void>;
  onDisableAll: () => Promise<void>;
  onUpdateAll: () => Promise<void>;
  autoUpdateEnabled: boolean;
  onSetAutoUpdateEnabled: (enabled: boolean) => void;
  /** Host-owned Git option, so it applies at once instead of on Save settings. */
  gitCommitNewFiles: boolean;
  onSetGitCommitNewFiles: (enabled: boolean) => void;
  onLoadDevelopment?: () => Promise<void>;
  onClearData: (pluginId: string) => Promise<void>;
  onClearCredentials: (pluginId: string) => Promise<void>;
  onUpdateSettings: (
    pluginId: string,
    settings: Record<string, unknown>,
  ) => Promise<void>;
  onImportSettings: (
    pluginId: string,
    sourceVersion: number,
    settings: Record<string, unknown>,
  ) => Promise<void>;
  /** Reads the guide of the package on disk, or null when there is none. */
  onReadGuide: (pluginId: string) => Promise<string | null>;
  onOpenLink: (url: string) => void;
  onInspectTools?: (pluginId: string) => Promise<PluginToolStatus[]>;
  onPickExecutable?: (tool: "git" | "github-cli") => Promise<string | null>;
  gitSigningActions?: GitSigningActions;
  onError: (error: unknown) => void;
}

export function PluginSettingsPanel({
  requestedPluginId = null,
  safeMode = false,
  plugins,
  bundles,
  developmentSupported = false,
  developmentLoading = false,
  activeProject,
  loading,
  busyPluginIds,
  onEnable,
  onDisable,
  onDisableAll,
  onUpdateAll,
  autoUpdateEnabled,
  onSetAutoUpdateEnabled,
  gitCommitNewFiles,
  onSetGitCommitNewFiles,
  onLoadDevelopment = async () => {},
  onClearData,
  onClearCredentials,
  onUpdateSettings,
  onImportSettings,
  onReadGuide,
  onOpenLink,
  onInspectTools = async () => [],
  onPickExecutable = async () => null,
  gitSigningActions,
  onError,
}: PluginSettingsPanelProps) {
  const panelRef = useRef<HTMLElement>(null);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<PluginCategory | "all">("all");
  const [stateFilter, setStateFilter] = useState<
    "all" | "enabled" | "disabled"
  >("all");
  const [pendingEnable, setPendingEnable] = useState<string | null>(null);
  const [pendingUpdateAll, setPendingUpdateAll] = useState(false);
  const [pendingCleanup, setPendingCleanup] = useState<{
    pluginId: string;
    kind: "data" | "credentials";
  } | null>(null);
  const [drafts, setDrafts] = useState<
    Record<string, Record<string, unknown>>
  >({});
  const [dirtyPluginIds, setDirtyPluginIds] = useState<Set<string>>(
    new Set(),
  );
  const [settingsJson, setSettingsJson] = useState<Record<string, string>>({});
  const [openGuideIds, setOpenGuideIds] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [toolStatuses, setToolStatuses] = useState<
    Record<string, PluginToolStatus[]>
  >({});

  useEffect(() => {
    setDrafts((current) => {
      const next = { ...current };
      for (const plugin of plugins) {
        if (!dirtyPluginIds.has(plugin.catalog.manifest.id)) {
          next[plugin.catalog.manifest.id] = { ...plugin.settings };
        }
      }
      return next;
    });
    setSettingsJson((current) => {
      const next = { ...current };
      for (const plugin of plugins) {
        if (!dirtyPluginIds.has(plugin.catalog.manifest.id)) {
          next[plugin.catalog.manifest.id] = JSON.stringify(
            {
              schemaVersion: plugin.catalog.manifest.settings?.version ?? 0,
              settings: plugin.settings,
            },
            null,
            2,
          );
        }
      }
      return next;
    });
  }, [dirtyPluginIds, plugins]);

  useEffect(() => {
    if (safeMode) {
      return;
    }
    const gitPlugin = plugins.find(
      (plugin) => plugin.catalog.manifest.id === "denote.git",
    );
    if (!gitPlugin) {
      return;
    }
    let cancelled = false;
    void onInspectTools("denote.git")
      .then((statuses) => {
        if (!cancelled) {
          setToolStatuses((current) => ({
            ...current,
            "denote.git": statuses,
          }));
        }
      })
      .catch(onError);
    return () => {
      cancelled = true;
    };
  }, [onError, onInspectTools, plugins, safeMode]);

  useEffect(() => {
    if (!requestedPluginId || loading) {
      return;
    }
    // Filters left from an earlier visit could hide the requested plugin.
    setQuery("");
    setCategory("all");
    setStateFilter("all");
    // Waits for the cleared filters to render and the dialog to be shown.
    const timer = window.setTimeout(() => {
      if (panelRef.current) {
        revealPlugin(panelRef.current, requestedPluginId);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loading, requestedPluginId]);

  const filtered = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    return plugins.filter((plugin) => {
      const manifest = plugin.catalog.manifest;
      const pluginCategory = normalizedCategory(manifest.category);
      if (category !== "all" && pluginCategory !== category) {
        return false;
      }
      if (stateFilter === "enabled" && !plugin.enabled) {
        return false;
      }
      if (stateFilter === "disabled" && plugin.enabled) {
        return false;
      }
      return (
        !normalized ||
        [
          manifest.name,
          manifest.description,
          manifest.id,
          manifest.publisher.name,
          CATEGORY_LABELS[pluginCategory],
        ]
          .join(" ")
          .toLocaleLowerCase()
          .includes(normalized)
      );
    });
  }, [category, plugins, query, stateFilter]);

  const grouped = useMemo(() => {
    const groups = new Map<PluginCategory, PluginView[]>();
    for (const plugin of filtered) {
      const pluginCategory = normalizedCategory(
        plugin.catalog.manifest.category,
      );
      const entries = groups.get(pluginCategory) ?? [];
      entries.push(plugin);
      groups.set(pluginCategory, entries);
    }
    return PLUGIN_CATEGORIES.flatMap((pluginCategory) => {
      const entries = groups.get(pluginCategory);
      return entries ? [[pluginCategory, entries] as const] : [];
    });
  }, [filtered]);
  const approvedUpdates = plugins.filter(
    (plugin) =>
      plugin.enabled &&
      plugin.status === "update-available" &&
      plugin.previouslyApproved === true,
  );

  const saveSettings = async (pluginId: string, settings: Record<string, unknown>) => {
    await onUpdateSettings(pluginId, settings);
    setDirtyPluginIds((current) => {
      const next = new Set(current);
      next.delete(pluginId);
      return next;
    });
    if (pluginId === "denote.git" && !safeMode) {
      void onInspectTools(pluginId)
        .then((statuses) => setToolStatuses((current) => ({
          ...current,
          [pluginId]: statuses,
        })))
        .catch(onError);
    }
  };

  return (
    <section
      ref={panelRef}
      className="plugin-settings"
      aria-labelledby="plugin-settings-title"
      aria-busy={loading}
    >
      <header className="plugin-settings__header">
        <div>
          <h3 id="plugin-settings-title">
            <Plug aria-hidden="true" size={15} />
            Plugins
          </h3>
          <p>
            Plugin code is downloaded and executed only after you approve and
            enable it. Disabling stops the plugin and deletes its package.
          </p>
        </div>
        {developmentSupported ? (
          <button
            type="button"
            className="secondary-button"
            disabled={safeMode || developmentLoading}
            aria-busy={developmentLoading}
            onClick={() => void onLoadDevelopment().catch(onError)}
          >
            <FolderOpen aria-hidden="true" size={14} />
            {developmentLoading ? "Loading local plugin archive…" : "Load local plugin archive"}
          </button>
        ) : null}
      </header>

      {safeMode ? (
        <div className="notice-block notice-block--info" role="status">
          <Info aria-hidden="true" size={15} />
          <p>
            Plugins are paused in safe mode. Quit Denote and restart without --safe-mode
            to restore them. You can still disable packages or clear their data.
          </p>
        </div>
      ) : null}

      {developmentLoading ? (
        <p className="plugin-settings__empty" role="status">
          Choose a .tgz in the file picker. Denote verifies it before adding it to the catalog.
        </p>
      ) : null}

      <section
        className="plugin-settings__updates"
        aria-labelledby="plugin-update-settings-title"
      >
        <div>
          <h4 id="plugin-update-settings-title">Plugin updates</h4>
          <p>
            Approved permissions are kept. An update that asks for more waits
            for your review.
          </p>
        </div>
        <div className="plugin-settings__update-actions">
          <label
            className="plugin-settings__auto-update"
            htmlFor="plugin-auto-update-toggle"
          >
            <input
              id="plugin-auto-update-toggle"
              type="checkbox"
              checked={autoUpdateEnabled}
              disabled={safeMode || loading}
              onChange={(event) =>
                onSetAutoUpdateEnabled(event.currentTarget.checked)
              }
            />
            <span>Automatically update plugins</span>
          </label>
          {approvedUpdates.length > 0 ? (
            <button
              type="button"
              className="primary-button"
              aria-label={`Update all approved plugins (${approvedUpdates.length})`}
              disabled={safeMode || loading || approvedUpdates.some((plugin) =>
                busyPluginIds.has(plugin.catalog.manifest.id),
              )}
              onClick={() => setPendingUpdateAll(true)}
            >
              Update all ({approvedUpdates.length})
            </button>
          ) : null}
        </div>
      </section>

      {pendingUpdateAll ? (
        <section
          className="plugin-settings__update-all-confirm"
          aria-labelledby="plugin-update-all-title"
        >
          <h4 id="plugin-update-all-title">
            <ShieldCheck aria-hidden="true" size={15} />
            Update approved plugins?
          </h4>
          <p>
            Permissions you approved before are kept. Denote will accept the new
            permissions listed here, then download, verify, and update these
            plugins independently.
          </p>
          <ul>
            {approvedUpdates.map((plugin) => (
              <li key={plugin.catalog.manifest.id}>
                {plugin.catalog.manifest.name}
                <UpdatePermissions plugin={plugin} addedOnly />
              </li>
            ))}
          </ul>
          <div>
            <button
              type="button"
              className="secondary-button"
              onClick={() => setPendingUpdateAll(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="primary-button"
              disabled={safeMode}
              onClick={() =>
                void onUpdateAll()
                  .then(() => setPendingUpdateAll(false))
                  .catch(onError)
              }
            >
              Update all
            </button>
          </div>
        </section>
      ) : null}

      {activeProject && !loading ? (
        <CodeToolingRecommendations bundles={bundles} plugins={plugins} />
      ) : null}

      <div className="plugin-settings__filters">
        <label className="plugin-settings__search">
          <Search aria-hidden="true" size={14} />
          <span className="sr-only">Search plugins</span>
          <input
            type="search"
            value={query}
            placeholder="Search plugins"
            onChange={(event) => setQuery(event.currentTarget.value)}
          />
        </label>
        <label>
          <span>Category</span>
          <select
            value={category}
            onChange={(event) =>
              setCategory(event.currentTarget.value as PluginCategory | "all")
            }
          >
            <option value="all">All categories</option>
            {PLUGIN_CATEGORIES.map((pluginCategory) => (
              <option key={pluginCategory} value={pluginCategory}>
                {CATEGORY_LABELS[pluginCategory]}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>Status</span>
          <select
            value={stateFilter}
            onChange={(event) =>
              setStateFilter(
                event.currentTarget.value as "all" | "enabled" | "disabled",
              )
            }
          >
            <option value="all">All plugins</option>
            <option value="enabled">Enabled</option>
            <option value="disabled">Disabled</option>
          </select>
        </label>
      </div>

      <p className="sr-only" role="status" aria-live="polite">
        {loading
          ? "Loading plugins"
          : `${filtered.length} plugin${filtered.length === 1 ? "" : "s"} shown`}
      </p>

      {loading ? (
        <p className="plugin-settings__empty">Loading plugin catalog…</p>
      ) : grouped.length === 0 ? (
        <p className="plugin-settings__empty">No plugins match these filters.</p>
      ) : (
        <div className="plugin-settings__groups">
          {grouped.map(([pluginCategory, entries]) => (
            <section
              key={pluginCategory}
              aria-labelledby={`plugin-category-${pluginCategory}`}
            >
              <h4 id={`plugin-category-${pluginCategory}`}>
                {CATEGORY_LABELS[pluginCategory]}
              </h4>
              <div className="plugin-settings__list">
                {entries.map((plugin) => {
                  const manifest = plugin.catalog.manifest;
                  const runtimeManifest = plugin.runtimeManifest ?? manifest;
                  const pluginId = manifest.id;
                  const busy = busyPluginIds.has(pluginId);
                  const permissions = manifest.permissions.map(
                    (permission) => permission.capability,
                  );
                  const settingDefinitions =
                    runtimeManifest.settings?.properties ?? {};
                  const draft = drafts[pluginId] ?? plugin.settings;
                  const confirmEnable = pendingEnable === pluginId;
                  return (
                    <details
                      className="plugin-card"
                      key={pluginId}
                      data-plugin-id={pluginId}
                      data-enabled={plugin.enabled}
                      open={plugin.error ? true : undefined}
                    >
                      <summary className="plugin-card__summary">
                        <ChevronRight
                          className="plugin-card__disclosure"
                          aria-hidden="true"
                          size={14}
                        />
                        <span className="plugin-card__name">
                          {manifest.name}
                        </span>
                        <span
                          className={`plugin-status plugin-status--${safeMode && plugin.enabled ? "disabled" : plugin.status}`}
                        >
                          {safeMode && plugin.enabled ? "Paused in safe mode" : statusLabel(plugin)}
                        </span>
                      </summary>
                      <div className="plugin-card__body">
                        <p className="plugin-card__description">
                          {manifest.description}
                        </p>
                        <dl className="plugin-card__metadata">
                          <div>
                            <dt>Version</dt>
                            <dd>
                              {runtimeManifest.version !== manifest.version
                                ? `${runtimeManifest.version} installed · ${manifest.version} available`
                                : manifest.version}
                            </dd>
                          </div>
                          <div>
                            <dt>Publisher</dt>
                            <dd>{manifest.publisher.name}</dd>
                          </div>
                          <div>
                            <dt>Package</dt>
                            <dd>
                              {plugin.enabled
                                ? "Downloaded"
                                : "Not stored locally"}
                            </dd>
                          </div>
                          <div>
                            <dt>Trust</dt>
                            <dd>
                              {plugin.development
                                ? "Local development archive"
                                : plugin.catalog.provenance.trusted
                                  ? `Verified ${plugin.catalog.provenance.publisherId}`
                                  : "Untrusted"}
                            </dd>
                          </div>
                        </dl>
                        {plugin.development ? (
                          <div className="notice-block notice-block--info">
                            <Info aria-hidden="true" size={15} />
                            <p>
                              This archive is trusted only for this development
                              session. Disable the plugin before loading a
                              rebuilt archive with the same ID.
                            </p>
                          </div>
                        ) : null}
                        {plugin.error ? (
                          <p className="plugin-card__error" role="alert">
                            {systemPathForDisplay(plugin.error)}
                          </p>
                        ) : null}

                        <details
                          className="plugin-card__details"
                          open={Boolean(plugin.error) ? true : undefined}
                          onToggle={(event) => {
                            if (event.currentTarget.open) {
                              setOpenGuideIds((current) =>
                                new Set(current).add(pluginId),
                              );
                            }
                          }}
                        >
                          <summary>Permissions and guide</summary>
                          <div className="plugin-card__details-body">
                            <section>
                              <h6>Permissions</h6>
                              {permissions.length > 0 ? (
                                <PermissionList permissions={manifest.permissions} />
                              ) : (
                                <p>No additional permissions.</p>
                              )}
                            </section>
                            {openGuideIds.has(pluginId) ? (
                              <InstalledPluginGuide
                                plugin={plugin}
                                onRead={onReadGuide}
                                onOpenLink={onOpenLink}
                              />
                            ) : null}
                          </div>
                        </details>

                        {Object.keys(settingDefinitions).length > 0 ? (
                          <fieldset
                            className="plugin-card__settings"
                            disabled={safeMode || busy}
                          >
                            <legend>Settings</legend>
                            {pluginId === "denote.git" && gitSigningActions && !safeMode ? (
                              <GitSigningSettings
                                {...gitSigningActions}
                                settings={plugin.settings}
                                hasCredentials={plugin.hasCredentials}
                                disabled={busy}
                                dirty={dirtyPluginIds.has(pluginId)}
                                onSaveSettings={() => saveSettings(pluginId, draft)}
                                onError={onError}
                              />
                            ) : null}
                          {Object.entries(settingDefinitions).map(
                            ([key, definition]) =>
                              !EXECUTABLE_SETTING_KEYS.has(key) ? (
                              <PluginSetting
                                key={key}
                                id={`${pluginId}-${key}`}
                                definition={definition}
                                value={draft[key]}
                                onChange={(value) => {
                                  setDirtyPluginIds((current) =>
                                    new Set(current).add(pluginId),
                                  );
                                  setDrafts((current) => ({
                                    ...current,
                                    [pluginId]: {
                                      ...(current[pluginId] ?? plugin.settings),
                                      [key]: value,
                                    },
                                  }));
                                }}
                              />
                              ) : null,
                          )}
                          {pluginId === "denote.git" ? (
                            <PluginSetting
                              id="denote.git-commit-new-files"
                              definition={COMMIT_NEW_FILES_SETTING}
                              value={gitCommitNewFiles}
                              onChange={(value) =>
                                onSetGitCommitNewFiles(value === true)
                              }
                            />
                          ) : null}
                          {pluginId === "denote.git" ? (
                            <ExecutableSettings
                              definitions={settingDefinitions}
                              draft={draft}
                              statuses={toolStatuses[pluginId] ?? []}
                              onChange={(key, value) => {
                                setDirtyPluginIds((current) =>
                                  new Set(current).add(pluginId),
                                );
                                setDrafts((current) => ({
                                  ...current,
                                  [pluginId]: {
                                    ...(current[pluginId] ?? plugin.settings),
                                    [key]: value,
                                  },
                                }));
                              }}
                              onPick={async (tool, key) => {
                                const path = await onPickExecutable(tool);
                                if (path) {
                                  setDirtyPluginIds((current) =>
                                    new Set(current).add(pluginId),
                                  );
                                  setDrafts((current) => ({
                                    ...current,
                                    [pluginId]: {
                                      ...(current[pluginId] ?? plugin.settings),
                                      [key]: path,
                                    },
                                  }));
                                }
                              }}
                            />
                          ) : null}
                          <div className="plugin-card__settings-actions">
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() =>
                                void saveSettings(pluginId, draft)
                                  .catch(onError)
                              }
                            >
                              Save settings
                            </button>
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() => {
                                const defaults = settingDefaults(settingDefinitions);
                                void onUpdateSettings(pluginId, defaults)
                                  .then(() => {
                                    if (pluginId === "denote.git") {
                                      onSetGitCommitNewFiles(false);
                                    }
                                    setDrafts((current) => ({
                                      ...current,
                                      [pluginId]: defaults,
                                    }));
                                    setDirtyPluginIds((current) => {
                                      const next = new Set(current);
                                      next.delete(pluginId);
                                      return next;
                                    });
                                  })
                                  .catch(onError);
                              }}
                            >
                              Reset settings
                            </button>
                          </div>
                          <details className="plugin-settings-json">
                            <summary>Import or export settings JSON</summary>
                            <textarea
                              aria-label={`${manifest.name} settings JSON`}
                              value={
                                settingsJson[pluginId] ??
                                JSON.stringify(
                                  {
                                    schemaVersion:
                                      runtimeManifest.settings?.version ?? 0,
                                    settings: draft,
                                  },
                                  null,
                                  2,
                                )
                              }
                              onChange={(event) => {
                                const value = event.currentTarget.value;
                                setSettingsJson((current) => ({
                                  ...current,
                                  [pluginId]: value,
                                }));
                              }}
                            />
                            <button
                              type="button"
                              className="secondary-button"
                              onClick={() => {
                                try {
                                  const imported: unknown = JSON.parse(
                                    settingsJson[pluginId] ?? "{}",
                                  );
                                  if (
                                    !isRecord(imported) ||
                                    typeof imported.schemaVersion !== "number" ||
                                    !isRecord(imported.settings)
                                  ) {
                                    throw new Error(
                                      "Imported plugin settings must contain schemaVersion and settings.",
                                    );
                                  }
                                  const sourceVersion = imported.schemaVersion;
                                  const importedSettings = imported.settings;
                                  void onImportSettings(
                                    pluginId,
                                    sourceVersion,
                                    importedSettings,
                                  )
                                    .then(() => {
                                      setDrafts((current) => ({
                                        ...current,
                                        [pluginId]: importedSettings,
                                      }));
                                      setDirtyPluginIds((current) => {
                                        const next = new Set(current);
                                        next.delete(pluginId);
                                        return next;
                                      });
                                    })
                                    .catch(onError);
                                } catch (error) {
                                  onError(error);
                                }
                              }}
                            >
                              Import JSON
                            </button>
                          </details>
                          </fieldset>
                        ) : null}

                        {confirmEnable ? (
                          <section
                            className="plugin-card__permission-confirm"
                            aria-labelledby={`${pluginId}-permission-title`}
                          >
                            <h6 id={`${pluginId}-permission-title`}>
                              <ShieldCheck aria-hidden="true" size={14} />
                              {plugin.enabled && plugin.status === "update-available"
                                ? updateAddsPermissions(plugin)
                                  ? "Approve new permissions?"
                                  : "Update with the same permissions?"
                                : "Approve permissions?"}
                            </h6>
                            <p>
                              Denote will{" "}
                              {plugin.development
                                ? "verify"
                                : "download and verify"}{" "}
                              the package, then run it in an isolated worker. An
                              installed version remains available unless the
                              update completes successfully.
                            </p>
                            {plugin.enabled && plugin.status === "update-available" ? (
                              <UpdatePermissions plugin={plugin} />
                            ) : null}
                            {pluginId === "denote.git" ? (
                              <div className="notice-block notice-block--info">
                                <Info aria-hidden="true" size={15} />
                                <p>
                                  Git is required. Bundled is the default;
                                  System and Custom require Git installed on
                                  this machine. Bundled downloads Git only when
                                  the first Git action needs it. GitHub CLI is
                                  optional and is needed only for GitHub sign-in
                                  and repository browsing; its Bundled archive
                                  is likewise downloaded only for those actions.
                                </p>
                              </div>
                            ) : null}
                            <div>
                              <button
                                type="button"
                                className="secondary-button"
                                disabled={busy}
                                onClick={() => setPendingEnable(null)}
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                className="primary-button"
                                disabled={safeMode || busy}
                                onClick={() =>
                                  void onEnable(
                                    pluginId,
                                    manifest.permissions,
                                  )
                                    .then(() => setPendingEnable(null))
                                    .catch(onError)
                                }
                              >
                                {busy
                                  ? plugin.enabled && plugin.status === "update-available"
                                    ? "Updating…"
                                    : "Enabling…"
                                  : plugin.enabled && plugin.status === "update-available"
                                    ? updateAddsPermissions(plugin)
                                      ? "Approve and update"
                                      : "Update"
                                    : "Approve and enable"}
                              </button>
                            </div>
                          </section>
                        ) : (
                          <div className="plugin-card__actions">
                            {plugin.enabled && plugin.status === "update-available" ? (
                              <button
                                type="button"
                                className="primary-button"
                                disabled={safeMode || busy}
                                onClick={() => setPendingEnable(pluginId)}
                              >
                                Review and update
                              </button>
                            ) : !plugin.enabled ? (
                              <button
                                type="button"
                                className="primary-button"
                                disabled={
                                  safeMode || busy || plugin.status === "incompatible"
                                }
                                onClick={() => setPendingEnable(pluginId)}
                              >
                                Enable
                              </button>
                            ) : null}
                            {plugin.enabled ? (
                              <button
                                type="button"
                                className="secondary-button"
                                disabled={busy}
                                onClick={() =>
                                  void onDisable(pluginId).catch(onError)
                                }
                              >
                                {busy
                                  ? "Disabling…"
                                  : "Disable and remove code"}
                              </button>
                            ) : null}
                            {!plugin.enabled ? (
                              <>
                                <button
                                  type="button"
                                  className="secondary-button"
                                  disabled={busy}
                                  onClick={() =>
                                    setPendingCleanup({
                                      pluginId,
                                      kind: "data",
                                    })
                                  }
                                >
                                  <Trash2 aria-hidden="true" size={13} />
                                  Delete saved data
                                </button>
                                {plugin.hasCredentials ? (
                                  <button
                                    type="button"
                                    className="secondary-button"
                                    disabled={busy}
                                    onClick={() =>
                                      setPendingCleanup({
                                        pluginId,
                                        kind: "credentials",
                                      })
                                    }
                                  >
                                    <Trash2 aria-hidden="true" size={13} />
                                    Delete credentials
                                  </button>
                                ) : null}
                              </>
                            ) : null}
                          </div>
                        )}
                        {pendingCleanup?.pluginId === pluginId ? (
                          <section
                            className="plugin-card__permission-confirm"
                            aria-labelledby={`${pluginId}-cleanup-title`}
                          >
                            <h6 id={`${pluginId}-cleanup-title`}>
                              Delete plugin {pendingCleanup.kind}?
                            </h6>
                            <p>
                              This does not delete notes or other user-authored
                              vault content.
                            </p>
                            <div>
                              <button
                                type="button"
                                className="secondary-button"
                                disabled={busy}
                                onClick={() => setPendingCleanup(null)}
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                className="danger-button"
                                disabled={busy}
                                onClick={() => {
                                  const cleanup =
                                    pendingCleanup.kind === "data"
                                      ? onClearData(pluginId)
                                      : onClearCredentials(pluginId);
                                  void cleanup
                                    .then(() => {
                                      if (pendingCleanup.kind === "data") {
                                        setDrafts((current) => ({
                                          ...current,
                                          [pluginId]: {},
                                        }));
                                        setDirtyPluginIds((current) => {
                                          const next = new Set(current);
                                          next.delete(pluginId);
                                          return next;
                                        });
                                      }
                                      setPendingCleanup(null);
                                    })
                                    .catch(onError);
                                }}
                              >
                                Delete {pendingCleanup.kind}
                              </button>
                            </div>
                          </section>
                        ) : null}
                      </div>
                    </details>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {plugins.some((plugin) => plugin.enabled) ? (
        <section
          className="plugin-settings__recovery"
          aria-labelledby="plugin-recovery-title"
        >
          <div>
            <h4 id="plugin-recovery-title">Plugin recovery</h4>
            <p>
              Stop every active plugin and remove its downloaded code. Saved
              settings, data, and credentials remain.
            </p>
          </div>
          <button
            type="button"
            className="secondary-button"
            onClick={() => void onDisableAll().catch(onError)}
          >
            <Power aria-hidden="true" size={14} />
            Disable all plugins
          </button>
        </section>
      ) : null}
    </section>
  );
}

/**
 * Opens one plugin and scrolls to its settings. A plugin that is disabled or
 * has no settings scrolls to its row, where its details and actions start.
 */
function revealPlugin(panel: HTMLElement, pluginId: string) {
  const card = [
    ...panel.querySelectorAll<HTMLDetailsElement>(".plugin-card"),
  ].find((element) => element.dataset.pluginId === pluginId);
  if (!card) {
    return;
  }
  card.open = true;
  const settings =
    card.dataset.enabled === "true"
      ? card.querySelector<HTMLElement>(".plugin-card__settings")
      : null;
  const control = settings?.querySelector<HTMLElement>(
    "input:enabled, select:enabled, textarea:enabled, button:enabled",
  );
  (control ?? card.querySelector("summary"))?.focus({ preventScroll: true });
  (settings ?? card).scrollIntoView({ block: "start" });
}

function CodeToolingRecommendations({
  bundles,
  plugins,
}: {
  bundles: PluginBundleMetadata[];
  plugins: PluginView[];
}) {
  const bundle = bundles.find((candidate) => candidate.id === "code-tooling");
  if (!bundle) {
    return null;
  }
  const pluginsById = new Map(
    plugins.map((plugin) => [plugin.catalog.manifest.id, plugin]),
  );
  return (
    <section
      className="plugin-bundle"
      aria-labelledby={`plugin-bundle-${bundle.id}`}
    >
      <div className="plugin-bundle__header">
        <h4 id={`plugin-bundle-${bundle.id}`}>{bundle.name}</h4>
        <p>
          Optional recommendations for the focused project. Review and enable
          plugins individually below.
        </p>
      </div>
      <ul className="plugin-bundle__roles">
        {bundle.roles.map((role) => {
          const candidates = role.candidatePluginIds.flatMap((pluginId) => {
            const plugin = pluginsById.get(pluginId);
            return plugin ? [plugin] : [];
          });
          const state =
            candidates.length === 0
              ? "Unavailable"
              : candidates.some((candidate) => candidate.enabled)
                ? "Enabled"
                : "Disabled";
          return (
            <li key={role.id} className="plugin-bundle__role">
              <div className="plugin-bundle__role-header">
                <h5>{role.name}</h5>
                <span
                  className={`plugin-status plugin-status--${state.toLowerCase()}`}
                >
                  {state}
                </span>
              </div>
              {candidates.length === 0 ? (
                <p>No catalog plugin is currently available for this role.</p>
              ) : (
                <ul className="plugin-bundle__candidates">
                  {candidates.map((candidate) => (
                    <li key={candidate.catalog.manifest.id}>
                      <strong>{candidate.catalog.manifest.name}</strong>
                      <span>
                        {candidateStatusLabel(candidate)}
                        {candidate.error ? ` — ${candidate.error}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

const COMMIT_NEW_FILES_SETTING: PluginSettingDefinition = {
  type: "boolean",
  title: "Commit new files automatically",
  description:
    "Add new files to automatic commits, and to the push when that is on. Edits, moves and deletions are always included. Applies right away.",
  default: false,
};

const EXECUTABLE_SETTING_KEYS = new Set([
  "gitExecutableMode",
  "gitExecutablePath",
  "githubExecutableMode",
  "githubExecutablePath",
]);

function ExecutableSettings({
  definitions,
  draft,
  statuses,
  onChange,
  onPick,
}: {
  definitions: Record<string, PluginSettingDefinition>;
  draft: Record<string, unknown>;
  statuses: PluginToolStatus[];
  onChange: (key: string, value: unknown) => void;
  onPick: (
    tool: "git" | "github-cli",
    pathKey: "gitExecutablePath" | "githubExecutablePath",
  ) => Promise<void>;
}) {
  const tools = [
    {
      tool: "git" as const,
      statusName: "Git" as const,
      modeKey: "gitExecutableMode",
      pathKey: "gitExecutablePath" as const,
    },
    {
      tool: "github-cli" as const,
      statusName: "GitHub CLI" as const,
      modeKey: "githubExecutableMode",
      pathKey: "githubExecutablePath" as const,
    },
  ];
  return (
    <section
      className="plugin-tool-settings"
      aria-labelledby="denote-git-executables"
    >
      <h6 id="denote-git-executables">Executables</h6>
      {tools.map((tool) => {
        const definition = definitions[tool.modeKey];
        if (!definition || definition.type !== "select") {
          return null;
        }
        const mode =
          typeof draft[tool.modeKey] === "string"
            ? String(draft[tool.modeKey])
            : definition.default;
        const status = statuses.find(
          (candidate) => candidate.tool === tool.statusName,
        );
        return (
          <section className="plugin-tool" key={tool.tool}>
            <label className="plugin-setting">
              <span>
                <strong>{definition.title}</strong>
                {definition.description ? (
                  <small>{definition.description}</small>
                ) : null}
              </span>
              <select
                value={mode}
                onChange={(event) =>
                  onChange(tool.modeKey, event.currentTarget.value)
                }
              >
                {definition.options.map((option) => (
                  <option value={option.value} key={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            {mode === "custom" ? (
              <label className="plugin-setting">
                <span>
                  <strong>
                    {definitions[tool.pathKey]?.title ?? "Custom executable"}
                  </strong>
                  <small>Choose an absolute executable path.</small>
                </span>
                <span className="plugin-tool__path">
                  <input
                    value={
                      typeof draft[tool.pathKey] === "string"
                        ? systemPathForDisplay(String(draft[tool.pathKey]))
                        : ""
                    }
                    onChange={(event) =>
                      onChange(tool.pathKey, event.currentTarget.value)
                    }
                  />
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => void onPick(tool.tool, tool.pathKey)}
                  >
                    <FolderOpen aria-hidden="true" size={14} />
                    Choose
                  </button>
                </span>
              </label>
            ) : null}
            {status ? (
              <div
                className={`notice-block ${
                  status.validationStatus === "valid"
                    ? "notice-block--success"
                    : status.validationStatus === "invalid"
                      ? "notice-block--warning"
                      : "notice-block--info"
                }`}
                role="status"
              >
                {status.validationStatus === "valid" ? (
                  <CheckCircle2 aria-hidden="true" size={15} />
                ) : status.validationStatus === "invalid" ? (
                  <AlertTriangle aria-hidden="true" size={15} />
                ) : (
                  <Info aria-hidden="true" size={15} />
                )}
                <div>
                  <dl>
                    <div>
                      <dt>Selected source</dt>
                      <dd>{status.selectedSource}</dd>
                    </div>
                    <div>
                      <dt>Resolved path</dt>
                      <dd>
                        {status.resolvedPath
                          ? systemPathForDisplay(status.resolvedPath)
                          : "None"}
                      </dd>
                    </div>
                    <div>
                      <dt>Version</dt>
                      <dd>{status.version ?? "Not available"}</dd>
                    </div>
                    <div>
                      <dt>Validation</dt>
                      <dd>{status.validationStatus.replace("-", " ")}</dd>
                    </div>
                  </dl>
                  <p>{systemPathForDisplay(status.message)}</p>
                  <p>{systemPathForDisplay(status.guidance)}</p>
                </div>
              </div>
            ) : null}
          </section>
        );
      })}
    </section>
  );
}

function PluginSetting({
  id,
  definition,
  value,
  onChange,
}: {
  id: string;
  definition: PluginSettingDefinition;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  if (definition.type === "boolean") {
    return (
      <label className="plugin-setting plugin-setting--checkbox" htmlFor={id}>
        <input
          id={id}
          type="checkbox"
          checked={value === true}
          onChange={(event) => onChange(event.currentTarget.checked)}
        />
        <span>
          <strong>{definition.title}</strong>
          {definition.description ? <small>{definition.description}</small> : null}
        </span>
      </label>
    );
  }
  return (
    <label className="plugin-setting" htmlFor={id}>
      <span>
        <strong>{definition.title}</strong>
        {definition.description ? <small>{definition.description}</small> : null}
      </span>
      {definition.type === "select" ? (
        <select
          id={id}
          value={typeof value === "string" ? value : definition.default}
          onChange={(event) => onChange(event.currentTarget.value)}
        >
          {definition.options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={id}
          type={
            definition.type === "number"
              ? "number"
              : definition.type === "string" && definition.sensitive
                ? "password"
                : "text"
          }
          value={
            typeof value === definition.type
              ? String(value)
              : String(definition.default)
          }
          min={definition.type === "number" ? definition.minimum : undefined}
          max={definition.type === "number" ? definition.maximum : undefined}
          autoComplete={
            definition.type === "string" && definition.sensitive
              ? "off"
              : undefined
          }
          onChange={(event) =>
            onChange(
              definition.type === "number"
                ? Number(event.currentTarget.value)
                : event.currentTarget.value,
            )
          }
        />
      )}
    </label>
  );
}

function normalizedCategory(category: string): PluginCategory {
  return PLUGIN_CATEGORIES.includes(category as PluginCategory)
    ? (category as PluginCategory)
    : "other";
}

function updateReview(plugin: PluginView) {
  return reviewPermissions(plugin.approvedPermissions, plugin.catalog.manifest.permissions);
}

function updateAddsPermissions(plugin: PluginView): boolean {
  return updateReview(plugin).added.length > 0;
}

function PermissionList({ permissions }: { permissions: PluginPermissionRequest[] }) {
  return (
    <ul>
      {permissions.map((permission) => (
        <li key={permission.capability}>
          {permissionLabel(permission.capability)}
          {permissionScope(permission) ? <small>{permissionScope(permission)}</small> : null}
        </li>
      ))}
    </ul>
  );
}

function UpdatePermissions({
  plugin,
  addedOnly = false,
}: {
  plugin: PluginView;
  addedOnly?: boolean;
}) {
  const { kept, added } = updateReview(plugin);
  return (
    <>
      {added.length > 0 ? (
        <section className="plugin-update-permissions">
          <strong>New in this version</strong>
          <PermissionList permissions={added} />
        </section>
      ) : null}
      {!addedOnly && kept.length > 0 ? (
        <section className="plugin-update-permissions">
          <strong>Already approved</strong>
          <PermissionList permissions={kept} />
        </section>
      ) : null}
    </>
  );
}

function permissionLabel(permission: string): string {
  return PERMISSION_LABELS[permission] ?? permission;
}

function permissionScope(permission: PluginPermissionRequest): string | null {
  if (permission.capability === "network") {
    return `Hosts: ${permission.hosts.join(", ")}`;
  }
  if (permission.capability === "process") {
    const scopes = Object.entries(permission.executables)
      .flatMap(([platform, executables]) =>
        (executables ?? []).map(
          (executable) => `${platform}: ${executable}`,
        ),
      );
    return scopes.length > 0 ? `Executables: ${scopes.join("; ")}` : null;
  }
  return null;
}

function statusLabel(plugin: PluginView): string {
  if (plugin.enabled && plugin.status === "update-available") {
    return "Enabled · update available";
  }
  if (plugin.enabled) {
    return "Enabled";
  }
  switch (plugin.status) {
    case "downloading":
      return "Downloading";
    case "verifying":
      return "Verifying";
    case "installing":
      return "Installing";
    case "disabling":
      return "Disabling";
    case "incompatible":
      return "Incompatible";
    case "failed":
      return "Failed";
    case "not-installed":
    case "disabled":
    case "enabled":
    case "update-available":
      return "Disabled";
  }
}

function candidateStatusLabel(plugin: PluginView): string {
  if (
    plugin.status === "failed" ||
    plugin.status === "incompatible"
  ) {
    return statusLabel({ ...plugin, enabled: false });
  }
  return statusLabel(plugin);
}

function settingDefaults(
  definitions: Record<string, PluginSettingDefinition>,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(definitions).map(([key, definition]) => [
      key,
      definition.default,
    ]),
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
