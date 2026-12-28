import {
  ArrowDown,
  ArrowUp,
  Bell,
  BookOpen,
  Bookmark,
  Braces,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  Clock3,
  CircuitBoard,
  Eye,
  EyeOff,
  Files,
  FileSearch2,
  FolderTree,
  GitBranch,
  GripVertical,
  Info,
  ListChecks,
  ListFilter,
  LockKeyhole,
  MessageSquare,
  Mic,
  Moon,
  Network,
  RefreshCw,
  Sparkles,
  Search,
  Settings2,
  KeyRound,
  Sun,
  SquareTerminal,
  Trash2,
  Timer,
} from "lucide-react";
import {
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import { createPortal } from "react-dom";
import { moveMenuFocus } from "../lib/menuFocus";
import type { SidebarView } from "../types";
import type { Theme } from "../lib/theme";
import { notifySyncPreferenceChanged, observeAppliedSyncPreferences } from "../lib/syncPreferences";
import type { PluginToolContribution, PluginToolKind } from "@denote/plugin-sdk";
import type { PluginCodeContribution } from "../plugins/codeIntelligence";
import type {
  PluginAuthoringContribution,
  PluginCalendarContribution,
  PluginNoteGraphContribution,
  PluginReminderContribution,
  PluginSourceControlContribution,
  PluginTaskListContribution,
  PluginTextSorterContribution,
  PluginTimeTrackingContribution,
  PluginSensitiveToolContribution,
} from "../plugins/workerRuntime";

interface ActivityRailProps {
  activeCalendar: { pluginId: string; providerId: string } | null;
  calendars: PluginCalendarContribution[];
  onCalendarChange: (pluginId: string, providerId: string) => void;
  activeView: SidebarView;
  activePluginView: string | null;
  activeSourceControlProvider: {
    pluginId: string;
    providerId: string;
  } | null;
  activeNoteGraph: {
    pluginId: string;
    providerId: string;
  } | null;
  activeTaskList: {
    pluginId: string;
    providerId: string;
  } | null;
  activeReminder?: {
    pluginId: string;
    providerId: string;
  } | null;
  activeTimeTracking?: { pluginId: string; providerId: string } | null;
  pluginViews: Array<{ pluginId: string; id: string; title: string }>;
  toolProviders?: readonly PluginToolContribution[];
  codeProviders?: readonly PluginCodeContribution[];
  sensitiveTools?: PluginSensitiveToolContribution[];
  sourceControlProviders: PluginSourceControlContribution[];
  noteGraphs: PluginNoteGraphContribution[];
  taskLists: PluginTaskListContribution[];
  textSorters?: PluginTextSorterContribution[];
  reminders?: PluginReminderContribution[];
  timeTrackers?: PluginTimeTrackingContribution[];
  clockAlertCounts?: Record<string, number>;
  reminderDueCounts?: Record<string, number>;
  comments?: {
    provider: PluginAuthoringContribution;
    count: number | null;
    disabled: boolean;
    onOpen: () => void;
  };
  theme: Theme;
  onViewChange: (view: SidebarView) => void;
  onPluginViewChange: (viewId: string) => void;
  onSourceControlProviderChange: (
    pluginId: string,
    providerId: string,
  ) => void;
  onNoteGraphChange: (pluginId: string, providerId: string) => void;
  onTaskListChange: (pluginId: string, providerId: string) => void;
  onReminderChange?: (pluginId: string, providerId: string) => void;
  onTimeTrackingChange?: (pluginId: string, providerId: string) => void;
  onOpenPluginSettings: (pluginId: string) => void;
  onReloadPlugin: (pluginId: string) => void;
  onAbout: () => void;
  onLockApp?: () => void;
  lockAppDisabled?: boolean;
  onThemeToggle: () => void;
}

interface PluginRailPreferences {
  order: string[];
  hidden: string[];
  groups: Record<string, string>;
  collapsedGroups: string[];
}

interface PluginRailItem {
  key: string;
  pluginId: string;
  title: string;
  selected: boolean;
  kind:
    | "view"
    | "source-control"
    | "note-graph"
    | "task-list"
    | "calendar"
    | "reminders"
    | "time-tracking"
    | "note-comments";
  icon: typeof Files;
  ariaLabel?: string;
  badgeCount?: number;
  disabled?: boolean;
  onSelect: () => void;
}

const PLUGIN_RAIL_STORAGE_KEY = "denote.plugin-rail.v1";
const DEFAULT_GROUP = "Plugins";
const TOOL_RAIL_ICONS: Record<PluginToolKind, typeof Files> = {
  linter: FileSearch2,
  build: CircuitBoard,
  terminal: SquareTerminal,
};

const views: Array<{
  id: SidebarView;
  label: string;
  icon: typeof Files;
}> = [
  { id: "files", label: "Files", icon: Files },
  { id: "search", label: "Search", icon: Search },
  { id: "bookmarks", label: "Bookmarks", icon: Bookmark },
  { id: "recent", label: "Recent files", icon: Clock3 },
  { id: "trash", label: "Trash", icon: Trash2 },
];

function ActivityRailComponent({
  activeCalendar,
  calendars,
  onCalendarChange,
  activeView,
  activePluginView,
  activeSourceControlProvider,
  activeNoteGraph,
  activeTaskList,
  activeReminder = null,
  activeTimeTracking = null,
  pluginViews,
  toolProviders = [],
  codeProviders = [],
  sensitiveTools = [],
  sourceControlProviders,
  noteGraphs,
  taskLists,
  textSorters = [],
  reminders = [],
  timeTrackers = [],
  clockAlertCounts = {},
  reminderDueCounts = {},
  comments,
  theme,
  onViewChange,
  onPluginViewChange,
  onSourceControlProviderChange,
  onNoteGraphChange,
  onTaskListChange,
  onReminderChange = () => {},
  onTimeTrackingChange = () => {},
  onOpenPluginSettings,
  onReloadPlugin,
  onAbout,
  onLockApp,
  lockAppDisabled = false,
  onThemeToggle,
}: ActivityRailProps) {
  const [preferences, setPreferences] = useState(loadPluginRailPreferences);
  useEffect(() => observeAppliedSyncPreferences((keys) => {
    if (keys.includes(PLUGIN_RAIL_STORAGE_KEY)) setPreferences(loadPluginRailPreferences());
  }), []);
  const [dragged, setDragged] = useState<string | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    pluginId: string;
    title: string;
    x: number;
    y: number;
  } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuOpener = useRef<HTMLElement | null>(null);
  const items = useMemo<PluginRailItem[]>(() => {
    const toolKinds = new Map(toolProviders.map((provider) => [provider.id, provider.kind]));
    const codeViews = new Set(codeProviders.map((provider) => provider.id));
    const sidebarItems = pluginViews.map((view) => {
      const toolKind = toolKinds.get(view.id);
      return {
        key: `view:${view.id}`,
        pluginId: view.pluginId,
        title: view.title,
        selected: activePluginView === view.id,
        kind: "view" as const,
        icon: toolKind ? TOOL_RAIL_ICONS[toolKind] : codeViews.has(view.id) ? Braces : BookOpen,
        onSelect: () => onPluginViewChange(view.id),
      };
    });
    const sourceItems = sourceControlProviders.map((provider) => {
      const duplicateTitle = sourceControlProviders.some(
        (candidate) =>
          candidate !== provider && candidate.title === provider.title,
      );
      const duplicateWithinPlugin = sourceControlProviders.some(
        (candidate) =>
          candidate !== provider &&
          candidate.pluginId === provider.pluginId &&
          candidate.title === provider.title,
      );
      const title = `Source control: ${provider.title}${
        duplicateWithinPlugin
          ? ` (${provider.id})`
          : duplicateTitle
            ? ` (${provider.pluginId})`
            : ""
      }`;
      return {
        key: `source:${provider.pluginId}:${provider.id}`,
        pluginId: provider.pluginId,
        title,
        selected:
          activeSourceControlProvider?.pluginId === provider.pluginId &&
          activeSourceControlProvider.providerId === provider.id,
        kind: "source-control" as const,
        icon: GitBranch,
        onSelect: () =>
          onSourceControlProviderChange(provider.pluginId, provider.id),
      };
    });
    const graphItems = noteGraphs.map((provider) => ({
      key: `graph:${provider.pluginId}:${provider.id}`,
      pluginId: provider.pluginId,
      title: provider.title,
      selected:
        activeNoteGraph?.pluginId === provider.pluginId &&
        activeNoteGraph.providerId === provider.id,
      kind: "note-graph" as const,
      icon: Network,
      onSelect: () => onNoteGraphChange(provider.pluginId, provider.id),
    }));
    const taskItems = taskLists.map((provider) => ({
      key: `tasks:${provider.pluginId}:${provider.id}`,
      pluginId: provider.pluginId,
      title: provider.title,
      selected:
        activeTaskList?.pluginId === provider.pluginId &&
        activeTaskList.providerId === provider.id,
      kind: "task-list" as const,
      icon: ListChecks,
      onSelect: () => onTaskListChange(provider.pluginId, provider.id),
    }));
    const calendarItems = calendars.map((provider) => ({
      key: `calendar:${provider.pluginId}:${provider.id}`,
      pluginId: provider.pluginId,
      title: provider.title,
      selected: activeCalendar?.pluginId === provider.pluginId && activeCalendar.providerId === provider.id,
      kind: "calendar" as const,
      icon: CalendarDays,
      onSelect: () => onCalendarChange(provider.pluginId, provider.id),
    }));
    const reminderItems = reminders.map((provider) => {
      const key = `reminders:${provider.pluginId}:${provider.id}`;
      const dueCount = reminderDueCounts[
        `${provider.pluginId}\u0000${provider.id}`
      ] ?? 0;
      return {
        key,
        pluginId: provider.pluginId,
        title: provider.title,
        ariaLabel:
          dueCount > 0
            ? `${provider.title}, ${dueCount} need attention`
            : provider.title,
        selected:
          activeReminder?.pluginId === provider.pluginId &&
          activeReminder.providerId === provider.id,
        kind: "reminders" as const,
        icon: Bell,
        badgeCount: dueCount,
        onSelect: () => onReminderChange(provider.pluginId, provider.id),
      };
    });
    const available = [
      ...sidebarItems,
      ...sensitiveTools.map((tool) => ({
        key: `sensitive:${tool.pluginId}:${tool.id}`,
        pluginId: tool.pluginId,
        title: tool.title,
        selected: activePluginView === tool.id,
        kind: "view" as const,
        icon: tool.feature === "speech" ? Mic : tool.feature === "sync" ? RefreshCw :
          tool.feature === "assistant" ? Sparkles : KeyRound,
        onSelect: () => onPluginViewChange(tool.id),
      })),
      ...textSorters.map((provider) => ({
        key: `text-sorter:${provider.pluginId}:${provider.id}`,
        pluginId: provider.pluginId,
        title: provider.title,
        selected: activePluginView === provider.id,
        kind: "view" as const,
        icon: ListFilter,
        onSelect: () => onPluginViewChange(provider.id),
      })),
      ...sourceItems,
      ...graphItems,
      ...taskItems,
      ...calendarItems,
      ...reminderItems,
      ...(comments ? [{
        key: `comments:${comments.provider.pluginId}:${comments.provider.id}`,
        pluginId: comments.provider.pluginId,
        title: comments.provider.title,
        ariaLabel: comments.count
          ? `${comments.provider.title}, ${comments.count} open comment${comments.count === 1 ? "" : "s"}`
          : comments.provider.title,
        selected: false,
        kind: "note-comments" as const,
        icon: MessageSquare,
        badgeCount: comments.count ?? 0,
        disabled: comments.disabled,
        onSelect: comments.onOpen,
      }] : []),
      ...timeTrackers.map((provider) => ({
        key: `time-tracking:${provider.pluginId}:${provider.id}`,
        pluginId: provider.pluginId,
        title: provider.title,
        ariaLabel: clockAlertCounts[provider.pluginId]
          ? `${provider.title}, ${clockAlertCounts[provider.pluginId]} clock alerts` : provider.title,
        badgeCount: clockAlertCounts[provider.pluginId] ?? 0,
        selected: activeTimeTracking?.pluginId === provider.pluginId && activeTimeTracking.providerId === provider.id,
        kind: "time-tracking" as const,
        icon: Timer,
        onSelect: () => onTimeTrackingChange(provider.pluginId, provider.id),
      })),
    ];
    const rank = new Map(
      preferences.order.map((key, index) => [key, index] as const),
    );
    return available.sort(
      (left, right) =>
        (rank.get(left.key) ?? Number.MAX_SAFE_INTEGER) -
          (rank.get(right.key) ?? Number.MAX_SAFE_INTEGER) ||
        left.title.localeCompare(right.title),
    );
  }, [
    activeCalendar,
    calendars,
    onCalendarChange,
    activePluginView,
    activeNoteGraph,
    activeReminder,
    activeTimeTracking,
    activeTaskList,
    activeSourceControlProvider,
    noteGraphs,
    reminders,
    timeTrackers,
    clockAlertCounts,
    reminderDueCounts,
    comments,
    taskLists,
    textSorters,
    onNoteGraphChange,
    onReminderChange,
    onTimeTrackingChange,
    onTaskListChange,
    onPluginViewChange,
    onSourceControlProviderChange,
    pluginViews,
    toolProviders,
    codeProviders,
    sensitiveTools,
    preferences.order,
    sourceControlProviders,
  ]);
  const hidden = new Set(preferences.hidden);
  const visibleItems = items.filter((item) => !hidden.has(item.key));
  const hiddenItems = items.filter((item) => hidden.has(item.key));
  const grouped = groupItems(visibleItems, preferences.groups);
  const collapsed = new Set(preferences.collapsedGroups);

  useEffect(() => {
    savePluginRailPreferences(preferences);
  }, [preferences]);

  useEffect(() => {
    if (!contextMenu) {
      return;
    }
    menuRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
    const close = () => setContextMenu(null);
    window.addEventListener("pointerdown", close);
    window.addEventListener("blur", close);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("blur", close);
    };
  }, [contextMenu]);

  const closeContextMenu = () => {
    setContextMenu(null);
    menuOpener.current?.focus();
  };

  const openContextMenu = (
    event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>,
    item: Pick<PluginRailItem, "pluginId" | "title">,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const opener = event.currentTarget;
    const bounds = opener.getBoundingClientRect();
    const pointer = "clientX" in event;
    menuOpener.current = opener;
    setContextMenu({
      pluginId: item.pluginId,
      title: item.title,
      x: Math.max(4, Math.min(pointer ? event.clientX : bounds.right, window.innerWidth - 224)),
      y: Math.max(4, Math.min(pointer ? event.clientY : bounds.top, window.innerHeight - 80)),
    });
  };

  const updateOrder = (source: string, target: string) => {
    if (source === target) {
      return;
    }
    setPreferences((current) => {
      const available = items.map((item) => item.key);
      const order = [
        ...current.order.filter((key) => available.includes(key)),
        ...available.filter((key) => !current.order.includes(key)),
      ];
      const sourceIndex = order.indexOf(source);
      const targetIndex = order.indexOf(target);
      if (sourceIndex === -1 || targetIndex === -1) {
        return current;
      }
      order.splice(sourceIndex, 1);
      order.splice(targetIndex, 0, source);
      return { ...current, order };
    });
  };

  return (
    <nav className="activity-rail" aria-label="Workspace views">
      <div className="activity-rail__brand" aria-label="Denote">
        D
      </div>
      <div className="activity-rail__views">
        {views.map(({ id, label, icon: Icon }) => (
          <button
            className="icon-button activity-rail__button"
            type="button"
            key={id}
            aria-label={label}
            aria-pressed={
              activePluginView === null &&
              activeSourceControlProvider === null &&
              activeNoteGraph === null &&
              activeTaskList === null &&
              activeCalendar === null &&
              activeReminder === null &&
              activeView === id
            }
            title={
              id === "search"
                ? `Search (${
                    navigator.platform.includes("Mac") ? "⇧⌘F" : "Ctrl+Shift+F"
                  })`
                : label
            }
            onClick={() => onViewChange(id)}
          >
            <Icon aria-hidden="true" size={19} strokeWidth={1.8} />
          </button>
        ))}
        {grouped.map(([group, groupItems]) => {
          const groupCollapsed = collapsed.has(group);
          return (
            <div className="activity-rail__plugin-group" key={group}>
              <button
                type="button"
                className="activity-rail__group-toggle"
                aria-label={`${groupCollapsed ? "Expand" : "Collapse"} ${group} plugin group`}
                aria-expanded={!groupCollapsed}
                title={group}
                onClick={() =>
                  setPreferences((current) => ({
                    ...current,
                    collapsedGroups: groupCollapsed
                      ? current.collapsedGroups.filter(
                          (candidate) => candidate !== group,
                        )
                      : [...current.collapsedGroups, group],
                  }))
                }
              >
                {groupCollapsed ? (
                  <ChevronRight aria-hidden="true" size={12} />
                ) : (
                  <ChevronDown aria-hidden="true" size={12} />
                )}
                <span className="sr-only">{group}</span>
              </button>
              {groupCollapsed
                ? null
                : groupItems.map(({ icon: Icon, ...item }) => (
                    <button
                      className="icon-button activity-rail__button"
                      type="button"
                      draggable
                      key={item.key}
                      aria-label={item.ariaLabel ?? item.title}
                      aria-pressed={item.kind === "note-comments" ? undefined : item.selected}
                      aria-haspopup={item.kind === "note-comments" ? "dialog" : undefined}
                      disabled={item.disabled}
                      title={`${item.title} · drag to reorder`}
                      onClick={item.onSelect}
                      onContextMenu={(event) => openContextMenu(event, item)}
                      onKeyDown={(event) => {
                        if (
                          (event.shiftKey && event.key === "F10") ||
                          event.key === "ContextMenu"
                        ) {
                          openContextMenu(event, item);
                        }
                      }}
                      onDragStart={() => setDragged(item.key)}
                      onDragEnd={() => setDragged(null)}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        event.preventDefault();
                        if (dragged) {
                          updateOrder(dragged, item.key);
                        }
                        setDragged(null);
                      }}
                    >
                      <Icon aria-hidden="true" size={19} strokeWidth={1.8} />
                      {item.badgeCount ? (
                        <span
                          className={`activity-rail__badge${item.kind === "note-comments" ? " activity-rail__badge--muted" : ""}`}
                          aria-hidden="true"
                        >
                          {item.badgeCount > 99 ? "99+" : item.badgeCount}
                        </span>
                      ) : null}
                    </button>
                  ))}
            </div>
          );
        })}
      </div>
      {items.length > 0 ? (
        <details className="activity-rail__plugin-manager">
          <summary
            className="icon-button activity-rail__button"
            aria-label="Organize plugins"
            title="Organize plugins"
          >
            <FolderTree aria-hidden="true" size={18} />
          </summary>
          <div className="activity-rail__plugin-manager-panel">
            <h2>Organize plugins</h2>
            <ul>
              {visibleItems.map(({ icon: Icon, ...item }, index) => (
                <li key={item.key}>
                  <GripVertical aria-hidden="true" size={14} />
                  <span className="activity-rail__plugin-label">
                    <Icon aria-hidden="true" size={14} strokeWidth={1.8} />
                    <span>{item.title}</span>
                  </span>
                  <input
                    aria-label={`Group for ${item.title}`}
                    value={preferences.groups[item.key] ?? ""}
                    placeholder={DEFAULT_GROUP}
                    onChange={(event) => {
                      const group = event.currentTarget.value;
                      setPreferences((current) => ({
                        ...current,
                        groups: { ...current.groups, [item.key]: group },
                      }));
                    }}
                  />
                  <button
                    type="button"
                    aria-label={`Move ${item.title} up`}
                    disabled={index === 0}
                    onClick={() =>
                      updateOrder(item.key, visibleItems[index - 1]?.key ?? item.key)
                    }
                  >
                    <ArrowUp aria-hidden="true" size={13} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${item.title} down`}
                    disabled={index === visibleItems.length - 1}
                    onClick={() =>
                      updateOrder(item.key, visibleItems[index + 1]?.key ?? item.key)
                    }
                  >
                    <ArrowDown aria-hidden="true" size={13} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Hide ${item.title}`}
                    onClick={() =>
                      setPreferences((current) => ({
                        ...current,
                        hidden: [...new Set([...current.hidden, item.key])],
                      }))
                    }
                  >
                    <EyeOff aria-hidden="true" size={14} />
                  </button>
                </li>
              ))}
            </ul>
            <details>
              <summary>Hidden plugins ({hiddenItems.length})</summary>
              {hiddenItems.length > 0 ? (
                <ul>
                  {hiddenItems.map(({ icon: Icon, ...item }) => (
                    <li key={item.key}>
                      <span className="activity-rail__plugin-label">
                        <Icon aria-hidden="true" size={14} strokeWidth={1.8} />
                        <span>{item.title}</span>
                      </span>
                      <button
                        type="button"
                        aria-label={`Show ${item.title}`}
                        onClick={() =>
                          setPreferences((current) => ({
                            ...current,
                            hidden: current.hidden.filter(
                              (key) => key !== item.key,
                            ),
                          }))
                        }
                      >
                        <Eye aria-hidden="true" size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>No hidden plugins.</p>
              )}
            </details>
          </div>
        </details>
      ) : null}
      {onLockApp ? (
        <button type="button" className="icon-button activity-rail__button" aria-label="Lock app"
          title="Lock app" disabled={lockAppDisabled} onClick={onLockApp}>
          <LockKeyhole aria-hidden="true" size={19} strokeWidth={1.8} />
        </button>
      ) : null}
      <button
        className="icon-button activity-rail__button"
        type="button"
        aria-label="About Denote"
        title="About Denote"
        onClick={onAbout}
      >
        <Info aria-hidden="true" size={19} strokeWidth={1.8} />
      </button>
      <button
        className="icon-button activity-rail__button"
        type="button"
        aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
        title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
        onClick={onThemeToggle}
      >
        {theme === "dark" ? (
          <Sun aria-hidden="true" size={19} strokeWidth={1.8} />
        ) : (
          <Moon aria-hidden="true" size={19} strokeWidth={1.8} />
        )}
      </button>
      {contextMenu
        ? createPortal(
            <div
              ref={menuRef}
              className="tab-context-menu"
              role="menu"
              aria-label={`Plugin actions for ${contextMenu.title}`}
              style={{ left: contextMenu.x, top: contextMenu.y }}
              onPointerDown={(event) => event.stopPropagation()}
              onContextMenu={(event) => event.preventDefault()}
              onKeyDown={(event) => {
                if (event.key === "Escape" || event.key === "Tab") {
                  event.preventDefault();
                  closeContextMenu();
                } else {
                  moveMenuFocus(event);
                }
              }}
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  closeContextMenu();
                  onOpenPluginSettings(contextMenu.pluginId);
                }}
              >
                <Settings2 aria-hidden="true" size={14} />
                Go to settings
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  closeContextMenu();
                  onReloadPlugin(contextMenu.pluginId);
                }}
              >
                <RefreshCw aria-hidden="true" size={14} />
                Reload plugin
              </button>
            </div>,
            document.body,
          )
        : null}
    </nav>
  );
}

function groupItems(
  items: PluginRailItem[],
  groups: Record<string, string>,
): Array<[string, PluginRailItem[]]> {
  const grouped = new Map<string, PluginRailItem[]>();
  for (const item of items) {
    const group = groups[item.key]?.trim() || DEFAULT_GROUP;
    grouped.set(group, [...(grouped.get(group) ?? []), item]);
  }
  return [...grouped.entries()];
}

function loadPluginRailPreferences(): PluginRailPreferences {
  try {
    const value = JSON.parse(
      localStorage.getItem(PLUGIN_RAIL_STORAGE_KEY) ?? "{}",
    ) as Partial<PluginRailPreferences>;
    return {
      order: stringArray(value.order),
      hidden: stringArray(value.hidden),
      groups: stringRecord(value.groups),
      collapsedGroups: stringArray(value.collapsedGroups),
    };
  } catch {
    return { order: [], hidden: [], groups: {}, collapsedGroups: [] };
  }
}

function savePluginRailPreferences(preferences: PluginRailPreferences) {
  try {
    localStorage.setItem(PLUGIN_RAIL_STORAGE_KEY, JSON.stringify(preferences));
    notifySyncPreferenceChanged(PLUGIN_RAIL_STORAGE_KEY);
  } catch (error) {
    console.error("Unable to save plugin rail preferences:", error);
  }
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

function stringRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === "string",
    ),
  );
}

export const ActivityRail = memo(ActivityRailComponent);
