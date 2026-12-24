import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DEFAULT_EDITOR_DISPLAY_SETTINGS } from "../lib/editorDisplay";
import "../App.css";
import { EditorSettingsDialog } from "./EditorSettingsDialog";

const pluginProps = {
  themePreference: "dark" as const,
  onThemePreferenceChange: vi.fn(),
  remoteImagesAllowed: false,
  onRemoteImagesAllowedChange: vi.fn(),
  plugins: [],
  pluginBundles: [],
  activeProject: null,
  pluginsLoading: false,
  busyPluginIds: new Set<string>(),
  onEnablePlugin: vi.fn(),
  onDisablePlugin: vi.fn(),
  onDisableAllPlugins: vi.fn(),
  onUpdateAllPlugins: vi.fn(),
  pluginAutoUpdateEnabled: false,
  onSetPluginAutoUpdateEnabled: vi.fn(),
  gitCommitNewFiles: false,
  onSetGitCommitNewFiles: vi.fn(),
  onClearPluginData: vi.fn(),
  onClearPluginCredentials: vi.fn(),
  onUpdatePluginSettings: vi.fn(),
  onImportPluginSettings: vi.fn(),
  onReadPluginGuide: vi.fn().mockResolvedValue(null),
  onOpenLink: vi.fn(),
  onPluginError: vi.fn(),
};

const fileSettings = {
  showDotfiles: true,
  vaultShowDotfiles: null,
  onShowDotfilesChange: vi.fn(),
  onVaultShowDotfilesChange: vi.fn(),
  linkUpdateMode: "ask" as const,
  onLinkUpdateModeChange: vi.fn(),
  kanbanCardLimit: 5,
  onKanbanCardLimitChange: vi.fn(),
};

describe("EditorSettingsDialog", () => {
  it("ignores a delayed native close event after Settings has already reopened", () => {
    const onClose = vi.fn();
    const view = (open: boolean) => (
      <EditorSettingsDialog
        {...fileSettings}
        {...pluginProps}
        open={open}
        disabled={false}
        settings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
        restoreTabs
        externalDomains={[]}
        allowAllExternalDomains={false}
        onChange={vi.fn()}
        onRestoreTabsChange={vi.fn()}
        onRemoveExternalDomain={vi.fn()}
        onClearExternalDomains={vi.fn()}
        onClose={onClose}
      />
    );
    const { rerender } = render(view(true));
    const dialog = screen.getByRole("dialog", { name: "Settings" });
    rerender(view(false));
    rerender(view(true));

    fireEvent(dialog, new Event("close"));

    expect(dialog).toHaveAttribute("open");
    expect(onClose).not.toHaveBeenCalled();
  });

  it("opens app lock in the Security section without exposing plugin controls", async () => {
    const user = userEvent.setup();
    render(<EditorSettingsDialog {...fileSettings} {...pluginProps} open disabled={false}
      settings={DEFAULT_EDITOR_DISPLAY_SETTINGS} restoreTabs externalDomains={[]} allowAllExternalDomains={false}
      onChange={vi.fn()} onRestoreTabsChange={vi.fn()} onRemoveExternalDomain={vi.fn()}
      onClearExternalDomains={vi.fn()} onClose={vi.fn()}
      appLock={{
        disabled: false, configure: vi.fn(), lock: vi.fn(),
        status: {
          enabled: false, locked: false, passwordEnabled: false, deviceAuthenticationEnabled: false,
          inactivityMinutes: null,
          deviceAuthentication: { available: false, name: "Device authentication", unavailableReason: "Synthetic unsupported device." },
        },
      }} />);
    await user.click(screen.getByRole("button", { name: "Security" }));
    expect(screen.getByRole("checkbox", { name: "Enable app lock" })).not.toBeChecked();
    expect(screen.queryByRole("button", { name: "Disable all plugins" })).not.toBeInTheDocument();
  });

  it("keeps a closed settings dialog out of layout", () => {
    render(
      <EditorSettingsDialog
        {...fileSettings}
        {...pluginProps}
        open={false}
        disabled={false}
        settings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
        restoreTabs
        externalDomains={[]}
        allowAllExternalDomains={false}
        onChange={vi.fn()}
        onRestoreTabsChange={vi.fn()}
        onRemoveExternalDomain={vi.fn()}
        onClearExternalDomains={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(
      getComputedStyle(screen.getByRole("dialog", { hidden: true })).display,
    ).toBe("none");
  });

  it("changes the persistent appearance preference with an accessible radio group", async () => {
    const user = userEvent.setup();
    const onThemePreferenceChange = vi.fn();
    render(
      <EditorSettingsDialog
        {...fileSettings}
        {...pluginProps}
        open
        disabled={false}
        settings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
        restoreTabs
        externalDomains={[]}
        allowAllExternalDomains={false}
        onChange={vi.fn()}
        onThemePreferenceChange={onThemePreferenceChange}
        onRestoreTabsChange={vi.fn()}
        onRemoveExternalDomain={vi.fn()}
        onClearExternalDomains={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const system = screen.getByRole("radio", { name: "System" });
    await user.click(system);
    expect(onThemePreferenceChange).toHaveBeenCalledWith("system");
  });

  it("applies display settings immediately", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <EditorSettingsDialog
        {...fileSettings}
        {...pluginProps}
        open
        disabled={false}
        settings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
        restoreTabs
        externalDomains={[]}
        allowAllExternalDomains={false}
        onChange={onChange}
        onRestoreTabsChange={vi.fn()}
        onRemoveExternalDomain={vi.fn()}
        onClearExternalDomains={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    await user.click(
      screen.getByRole("checkbox", { name: /show line numbers/i }),
    );

    expect(onChange).toHaveBeenCalledWith({
      ...DEFAULT_EDITOR_DISPLAY_SETTINGS,
      showLineNumbers: true,
    });
  });

  it("changes the current vault tab-restore preference", async () => {
    const user = userEvent.setup();
    const onRestoreTabsChange = vi.fn();
    render(
      <EditorSettingsDialog
        {...fileSettings}
        {...pluginProps}
        open
        disabled={false}
        settings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
        restoreTabs
        externalDomains={[]}
        allowAllExternalDomains={false}
        onChange={vi.fn()}
        onRestoreTabsChange={onRestoreTabsChange}
        onRemoveExternalDomain={vi.fn()}
        onClearExternalDomains={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    await user.click(
      screen.getByRole("checkbox", { name: /reopen tabs from the last session/i }),
    );

    expect(onRestoreTabsChange).toHaveBeenCalledWith(false);
  });

  it("changes the persistent editor font size", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <EditorSettingsDialog
        {...fileSettings}
        {...pluginProps}
        open
        disabled={false}
        settings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
        restoreTabs
        externalDomains={[]}
        allowAllExternalDomains={false}
        onChange={onChange}
        onRestoreTabsChange={vi.fn()}
        onRemoveExternalDomain={vi.fn()}
        onClearExternalDomains={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "Increase editor font size" }),
    );

    expect(onChange).toHaveBeenCalledWith({
      ...DEFAULT_EDITOR_DISPLAY_SETTINGS,
      fontSize: 17,
    });
  });

  it("changes source indentation between two and four spaces", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <EditorSettingsDialog
        {...fileSettings}
        {...pluginProps}
        open
        disabled={false}
        settings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
        restoreTabs
        externalDomains={[]}
        allowAllExternalDomains={false}
        onChange={onChange}
        onRestoreTabsChange={vi.fn()}
        onRemoveExternalDomain={vi.fn()}
        onClearExternalDomains={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("radio", { name: "2 spaces" }));
    expect(onChange).toHaveBeenCalledWith({
      ...DEFAULT_EDITOR_DISPLAY_SETTINGS,
      tabSize: 2,
    });
  });

  it("blocks preference changes while the workspace is busy", async () => {
    const user = userEvent.setup();
    const onRestoreTabsChange = vi.fn();
    render(
      <EditorSettingsDialog
        {...fileSettings}
        {...pluginProps}
        open
        disabled
        settings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
        restoreTabs
        externalDomains={[]}
        allowAllExternalDomains={false}
        onChange={vi.fn()}
        onRestoreTabsChange={onRestoreTabsChange}
        onRemoveExternalDomain={vi.fn()}
        onClearExternalDomains={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    const restore = screen.getByRole("checkbox", {
      name: /reopen tabs from the last session/i,
    });
    expect(restore).toBeDisabled();
    await user.click(restore);
    expect(onRestoreTabsChange).not.toHaveBeenCalled();
  });

  it("lists and removes allowed external domains", async () => {
    const user = userEvent.setup();
    const onRemoveExternalDomain = vi.fn();
    render(
      <EditorSettingsDialog
        {...fileSettings}
        {...pluginProps}
        open
        disabled={false}
        settings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
        restoreTabs
        externalDomains={["example.com"]}
        allowAllExternalDomains={false}
        onChange={vi.fn()}
        onRestoreTabsChange={vi.fn()}
        onRemoveExternalDomain={onRemoveExternalDomain}
        onClearExternalDomains={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText("example.com")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", {
        name: "Remove external domain example.com",
      }),
    );
    expect(onRemoveExternalDomain).toHaveBeenCalledWith("example.com");
  });

  it("opens the plugin manager inside settings", async () => {
    const user = userEvent.setup();
    render(
      <EditorSettingsDialog
        {...fileSettings}
        {...pluginProps}
        open
        disabled={false}
        settings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
        restoreTabs
        externalDomains={[]}
        allowAllExternalDomains={false}
        onChange={vi.fn()}
        onRestoreTabsChange={vi.fn()}
        onRemoveExternalDomain={vi.fn()}
        onClearExternalDomains={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Plugins" }));

    expect(
      screen.getByRole("heading", { name: "Plugins" }),
    ).toBeInTheDocument();
    expect(screen.getByText("No plugins match these filters.")).toBeInTheDocument();
  });

  it("opens directly on the plugin manager when the Sync panel asks for it", () => {
    render(
      <EditorSettingsDialog
        {...fileSettings}
        {...pluginProps}
        open
        requestedSection="plugins"
        disabled={false}
        settings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
        restoreTabs
        externalDomains={[]}
        allowAllExternalDomains={false}
        onChange={vi.fn()}
        onRestoreTabsChange={vi.fn()}
        onRemoveExternalDomain={vi.fn()}
        onClearExternalDomains={vi.fn()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByRole("button", { name: "Plugins" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("heading", { name: "Plugins" })).toBeInTheDocument();
  });

  it("changes dotfile, link update, and Kanban preferences", async () => {
    const user = userEvent.setup();
    render(
      <EditorSettingsDialog
        {...fileSettings}
        {...pluginProps}
        open
        disabled={false}
        settings={DEFAULT_EDITOR_DISPLAY_SETTINGS}
        restoreTabs
        externalDomains={[]}
        allowAllExternalDomains={false}
        onChange={vi.fn()}
        onRestoreTabsChange={vi.fn()}
        onRemoveExternalDomain={vi.fn()}
        onClearExternalDomains={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    await user.click(screen.getByRole("checkbox", { name: /Show dotfiles and folders/ }));
    expect(fileSettings.onShowDotfilesChange).toHaveBeenCalledWith(false);
    await user.click(screen.getByRole("radio", { name: "Hide" }));
    expect(fileSettings.onVaultShowDotfilesChange).toHaveBeenCalledWith(false);
    expect(screen.getByRole("radio", { name: "Ask" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Always" }));
    expect(fileSettings.onLinkUpdateModeChange).toHaveBeenCalledWith("always");
    await user.selectOptions(screen.getByRole("combobox", { name: "Cards shown per column" }), "8");
    expect(fileSettings.onKanbanCardLimitChange).toHaveBeenCalledWith(8);
  });
});
