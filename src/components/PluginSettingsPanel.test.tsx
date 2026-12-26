import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import catalogJson from "../../plugins/catalog.json";
import type { PluginBundle } from "@denote/plugin-sdk";
import { assertValidPluginCatalogEntry, type PluginCatalogEntry } from "../lib/pluginCatalog";
import type { PluginView } from "../types";
import { PluginSettingsPanel } from "./PluginSettingsPanel";

const catalogValue: unknown = catalogJson[0];
assertValidPluginCatalogEntry(catalogValue);
const catalog: PluginCatalogEntry = catalogValue;

function plugin(overrides: Partial<PluginView> = {}): PluginView {
  return {
    catalog,
    status: "not-installed",
    enabled: false,
    error: null,
    approvedPermissions: [],
    previouslyApproved: false,
    settings: {},
    hasCredentials: false,
    ...overrides,
  };
}

function props(overrides: Partial<Parameters<typeof PluginSettingsPanel>[0]> = {}) {
  return {
    plugins: [plugin()],
    bundles: [],
    activeProject: null,
    loading: false,
    busyPluginIds: new Set<string>(),
    onEnable: vi.fn().mockResolvedValue(undefined),
    onDisable: vi.fn().mockResolvedValue(undefined),
    onDisableAll: vi.fn().mockResolvedValue(undefined),
    onUpdateAll: vi.fn().mockResolvedValue(undefined),
    autoUpdateEnabled: false,
    onSetAutoUpdateEnabled: vi.fn(),
    gitCommitNewFiles: false,
    onSetGitCommitNewFiles: vi.fn(),
    onClearData: vi.fn().mockResolvedValue(undefined),
    onClearCredentials: vi.fn().mockResolvedValue(undefined),
    onUpdateSettings: vi.fn().mockResolvedValue(undefined),
    onImportSettings: vi.fn().mockResolvedValue(undefined),
    onReadGuide: vi.fn().mockResolvedValue(null),
    onOpenLink: vi.fn(),
    onError: vi.fn(),
    ...overrides,
  };
}

function pluginDisclosure(name: string): HTMLDetailsElement {
  const nameElement = screen
    .getAllByText(name)
    .find((element) => element.closest("summary"));
  expect(nameElement).toBeDefined();
  const disclosure = nameElement!.closest("details");
  expect(disclosure).not.toBeNull();
  return disclosure as HTMLDetailsElement;
}

async function expandPlugin(
  user: ReturnType<typeof userEvent.setup>,
  name = "Reference plugin",
): Promise<HTMLDetailsElement> {
  const disclosure = pluginDisclosure(name);
  if (!disclosure.open) {
    await user.click(disclosure.querySelector("summary")!);
  }
  return disclosure;
}

describe("PluginSettingsPanel", () => {
  it("explains safe mode, blocks activation and keeps package recovery available", async () => {
    const user = userEvent.setup();
    const gitCatalog: unknown = catalogJson.find((entry) => entry.manifest.id === "denote.git");
    assertValidPluginCatalogEntry(gitCatalog);
    const onInspectTools = vi.fn().mockResolvedValue([]);
    const options = props({
      safeMode: true,
      developmentSupported: true,
      autoUpdateEnabled: true,
      plugins: [
        plugin({ enabled: true, status: "update-available", previouslyApproved: true }),
        plugin({ catalog: gitCatalog }),
      ],
      onInspectTools,
    });
    render(<PluginSettingsPanel {...options} />);

    expect(screen.getByText(/restart without --safe-mode/i)).toBeVisible();
    expect(screen.getByText("Paused in safe mode", { exact: true })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: "Automatically update plugins" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Load local plugin archive" })).toBeDisabled();
    expect(onInspectTools).not.toHaveBeenCalled();
    await expandPlugin(user);
    expect(screen.getByRole("button", { name: "Review and update" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Disable and remove code" })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Disable all plugins" }));
    await waitFor(() => expect(options.onDisableAll).toHaveBeenCalledOnce());
    expect(options.onEnable).not.toHaveBeenCalled();
  });

  it("collapses plugins to their name and status until opened", async () => {
    const user = userEvent.setup();
    render(<PluginSettingsPanel {...props()} />);

    const disclosure = pluginDisclosure("Reference plugin");
    const summary = disclosure.querySelector("summary");
    expect(disclosure).not.toHaveAttribute("open");
    expect(summary).toHaveTextContent("Reference plugin");
    expect(summary).toHaveTextContent("Disabled");
    expect(summary).not.toHaveTextContent(catalog.manifest.description);

    await user.click(summary!);

    expect(disclosure).toHaveAttribute("open");
    expect(screen.getByText(catalog.manifest.description)).toBeInTheDocument();
  });

  it("separates plugin updates from the global recovery action", async () => {
    const user = userEvent.setup();
    const onSetAutoUpdateEnabled = vi.fn();
    render(
      <PluginSettingsPanel
        {...props({
          plugins: [plugin({ enabled: true, status: "enabled" })],
          onSetAutoUpdateEnabled,
        })}
      />,
    );

    const autoUpdate = screen.getByRole("checkbox", {
      name: "Automatically update plugins",
    });
    expect(autoUpdate.closest(".plugin-settings__updates")).not.toBeNull();
    await user.click(autoUpdate);
    expect(onSetAutoUpdateEnabled).toHaveBeenCalledWith(true);

    expect(
      screen
        .getByRole("button", { name: "Disable all plugins" })
        .closest(".plugin-settings__recovery"),
    ).not.toBeNull();
  });

  it("offers host-owned signing discovery and cross-platform key guidance", async () => {
    const user = userEvent.setup();
    const gitCatalog = {
      ...catalog,
      manifest: {
        ...catalog.manifest,
        id: "denote.git",
        name: "Git vault versioning",
        settings: {
          version: 1,
          properties: {
            useSystemGitSettings: {
              type: "boolean" as const,
              title: "Use system Git settings",
              default: true,
            },
            gpgSigningKey: {
              type: "string" as const,
              title: "GPG signing key",
              default: "",
              sensitive: true,
            },
          },
        },
      },
    };
    render(
      <PluginSettingsPanel
        {...props({
          gitSigningActions: {
            onInspect: vi.fn(),
            onSave: vi.fn(),
            onDelete: vi.fn(),
          },
          plugins: [
            plugin({
              catalog: gitCatalog,
              settings: {
                useSystemGitSettings: true,
                gpgSigningKey: "",
              },
            }),
          ],
        })}
      />,
    );

    await expandPlugin(user, "Git vault versioning");

    expect(
      screen.getByText("Signing credentials"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Detect signing key" }),
    ).toBeInTheDocument();
  });

  it("shows catalog metadata and filters plugins", async () => {
    const user = userEvent.setup();
    render(<PluginSettingsPanel {...props()} />);

    await expandPlugin(user);
    expect(screen.getByText("Not stored locally")).toBeInTheDocument();

    const search = screen.getByRole("searchbox", { name: "Search plugins" });
    await user.type(search, "missing");
    expect(screen.getByText("No plugins match these filters.")).toBeInTheDocument();
    await user.clear(search);
    const { name, description, category } = catalog.manifest;
    for (const text of [name, description, category]) {
      await user.clear(search);
      await user.type(search, text);
      expect(pluginDisclosure("Reference plugin"), text).toBeInTheDocument();
    }
  });

  it("hides update notices and actions for a disabled viewer", async () => {
    const user = userEvent.setup();
    const onEnable = vi.fn().mockResolvedValue(undefined);
    const viewerCatalog = {
      ...catalog,
      manifest: { ...catalog.manifest, id: "denote.json-yaml-viewer", name: "JSON and YAML viewer" },
    };
    const disabled = plugin({
      catalog: viewerCatalog,
      enabled: false,
      status: "update-available",
      previouslyApproved: true,
    });
    render(<PluginSettingsPanel {...props({ plugins: [disabled], developmentSupported: true, onEnable })} />);

    const row = pluginDisclosure("JSON and YAML viewer");
    expect(row.querySelector("summary")).toHaveTextContent("Disabled");
    expect(row.querySelector("summary")).not.toHaveTextContent(/update available/i);
    await expandPlugin(user, "JSON and YAML viewer");
    expect(screen.getByText("Not stored locally")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enable" })).toBeEnabled();
    expect(screen.queryByRole("button", { name: /update all/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /review and/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Disable and remove code" })).not.toBeInTheDocument();
    expect(onEnable).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Enable" }));
    expect(screen.getByRole("heading", { name: "Approve permissions?" })).toBeInTheDocument();
    expect(onEnable).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Approve and enable" }));
    expect(onEnable).toHaveBeenCalledWith("denote.json-yaml-viewer", viewerCatalog.manifest.permissions);
  });

  it("saves the current draft when detecting a signing key", async () => {
    const user = userEvent.setup();
    const gitCatalogValue: unknown = catalogJson.find((entry) => entry.manifest.id === "denote.git");
    assertValidPluginCatalogEntry(gitCatalogValue);
    const settings = { gitExecutableMode: "bundled", useSystemGitSettings: true };
    const gitPlugin = plugin({ catalog: gitCatalogValue, enabled: true, status: "enabled", settings });
    const onUpdateSettings = vi.fn().mockResolvedValue(undefined);
    const onInspect = vi.fn().mockResolvedValue({
      format: "openpgp", program: "/synthetic/gpg", key: "A".repeat(40),
      keySource: "Git configuration", credentialId: "b".repeat(64),
      hasSavedPassphrase: false, guidance: "Synthetic signing key.",
    });
    const actions = props({
      plugins: [gitPlugin], onUpdateSettings,
      gitSigningActions: { onInspect, onSave: vi.fn(), onDelete: vi.fn() },
    });
    const view = render(<PluginSettingsPanel {...actions} />);
    onUpdateSettings.mockImplementationOnce(async () => {
      view.rerender(<PluginSettingsPanel {...actions} plugins={[{
        ...gitPlugin, settings: { ...settings, gitExecutableMode: "system" },
      }]} />);
    });
    await expandPlugin(user, "Git vault versioning");
    await user.selectOptions(screen.getByRole("combobox", { name: /Git source/ }), "system");
    await user.click(screen.getByRole("button", { name: "Save settings and detect signing key" }));
    await waitFor(() => expect(onUpdateSettings).toHaveBeenCalledWith("denote.git", { ...settings, gitExecutableMode: "system" }));
    expect(await screen.findByText("A".repeat(40))).toBeInTheDocument();
    expect(onInspect).toHaveBeenCalledTimes(1);
  });

  it("loads local archives only when development support is available", async () => {
    const user = userEvent.setup();
    const onLoadDevelopment = vi.fn().mockResolvedValue(undefined);
    render(
      <PluginSettingsPanel
        {...props({
          developmentSupported: true,
          onLoadDevelopment,
        })}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "Load local plugin archive" }),
    );

    expect(onLoadDevelopment).toHaveBeenCalledOnce();
  });

  it("keeps the archive picker usable while Git tool inspection is pending", async () => {
    const user = userEvent.setup();
    const onLoadDevelopment = vi.fn().mockResolvedValue(undefined);
    const onInspectTools = vi.fn(() => new Promise<never>(() => {}));
    render(<PluginSettingsPanel {...props({
      plugins: [plugin({ catalog: { ...catalog, manifest: { ...catalog.manifest, id: "denote.git" } } })],
      developmentSupported: true,
      onLoadDevelopment,
      onInspectTools,
    })} />);
    await waitFor(() => expect(onInspectTools).toHaveBeenCalled());
    await user.click(screen.getByRole("button", { name: "Load local plugin archive" }));
    expect(onLoadDevelopment).toHaveBeenCalledOnce();
  });

  it("shows pending archive selection and prevents duplicate picker clicks", async () => {
    const user = userEvent.setup();
    const onLoadDevelopment = vi.fn();
    render(<PluginSettingsPanel {...props({
      developmentSupported: true,
      developmentLoading: true,
      onLoadDevelopment,
    })} />);
    const button = screen.getByRole("button", { name: "Loading local plugin archive…" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    await user.click(button);
    expect(onLoadDevelopment).not.toHaveBeenCalled();
  });

  it("labels local development archives as untrusted session code", () => {
    render(
      <PluginSettingsPanel
        {...props({
          plugins: [
            plugin({
              development: true,
              catalog: {
                ...catalog,
                provenance: {
                  publisherId: "development",
                  sourceCommit: "0".repeat(64),
                  trusted: false,
                },
              },
            }),
          ],
        })}
      />,
    );

    expect(screen.getByText("Local development archive")).toBeInTheDocument();
    expect(
      screen.getByText(/trusted only for this development session/i),
    ).toBeInTheDocument();
  });

  it("explains the isolated sync permission before it is approved", () => {
    const sync = plugin({
      catalog: {
        ...catalog,
        manifest: { ...catalog.manifest, id: "denote.sync", name: "Whole-app sync", permissions: [{ capability: "sync" }] },
      },
    });
    render(<PluginSettingsPanel {...props({ plugins: [sync] })} />);

    expect(within(pluginDisclosure("Whole-app sync")).getByText(
      "Sync: replicate all vaults, preferences, history and plugin data through storage you choose, end-to-end encrypted. Plugin code never sees the data.",
    )).toBeInTheDocument();
  });

  it("requires permission approval before enabling", async () => {
    const user = userEvent.setup();
    const onEnable = vi.fn().mockResolvedValue(undefined);
    render(<PluginSettingsPanel {...props({ onEnable })} />);

    await user.click(screen.getByRole("button", { name: "Enable" }));
    expect(
      screen.getByRole("heading", { name: "Approve permissions?" }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Approve and enable" }),
    );

    expect(onEnable).toHaveBeenCalledWith("denote.reference", [
      { capability: "commands" },
      { capability: "sidebar" },
      { capability: "status" },
      { capability: "editor-decoration" },
      { capability: "note-events" },
      { capability: "secure-storage" },
    ]);
  });

  it("updates only enabled previously approved plugins with an available update", async () => {
    const user = userEvent.setup();
    const onUpdateAll = vi.fn().mockResolvedValue(undefined);
    const git = plugin({
      catalog: {
        ...catalog,
        manifest: {
          ...catalog.manifest,
          id: "denote.git",
          name: "Git vault versioning",
        },
      },
      enabled: true,
      status: "update-available",
      previouslyApproved: true,
    });
    const reference = plugin({
      enabled: false,
      status: "update-available",
      previouslyApproved: true,
    });
    const neverApproved = plugin({
      catalog: {
        ...catalog,
        manifest: {
          ...catalog.manifest,
          id: "denote.never-approved",
          name: "Never approved",
        },
      },
      status: "update-available",
      previouslyApproved: false,
    });
    render(
      <PluginSettingsPanel
        {...props({
          plugins: [git, reference, neverApproved],
          onUpdateAll,
        })}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "Update all approved plugins (1)" }),
    );
    const confirmation = screen
      .getByRole("heading", { name: "Update approved plugins?" })
      .closest("section");
    expect(confirmation).not.toBeNull();
    expect(within(confirmation!).getByText("Git vault versioning")).toBeInTheDocument();
    expect(within(confirmation!).queryByText("Reference plugin")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Update all" }));

    expect(onUpdateAll).toHaveBeenCalledOnce();
  });

  it("describes and approves focused project context access", async () => {
    const user = userEvent.setup();
    const onEnable = vi.fn().mockResolvedValue(undefined);
    const projectContextCatalog = {
      ...catalog,
      manifest: {
        ...catalog.manifest,
        permissions: [{ capability: "project-context" } as const],
      },
    };
    render(
      <PluginSettingsPanel
        {...props({
          plugins: [plugin({ catalog: projectContextCatalog })],
          onEnable,
        })}
      />,
    );

    await user.click(screen.getByText("Permissions and guide"));
    expect(
      screen.getByText("Observe the focused project root"),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Enable" }));
    await user.click(
      screen.getByRole("button", { name: "Approve and enable" }),
    );

    expect(onEnable).toHaveBeenCalledWith("denote.reference", [
      { capability: "project-context" },
    ]);
  });

  it("shows code tooling roles only for a focused project", () => {
    const bundle: PluginBundle = {
      id: "code-tooling",
      name: "Code tooling",
      categories: ["code"],
      roles: [
        { id: "git", name: "Git", candidatePluginIds: [] },
        {
          id: "terminal",
          name: "Terminal",
          candidatePluginIds: ["denote.reference"],
        },
      ],
    };
    const { rerender } = render(
      <PluginSettingsPanel {...props({ bundles: [bundle] })} />,
    );

    expect(
      screen.queryByRole("heading", { name: "Code tooling" }),
    ).not.toBeInTheDocument();

    rerender(
      <PluginSettingsPanel
        {...props({
          bundles: [bundle],
          activeProject: {
            id: "project-synthetic",
            rootPath: "projects/synthetic",
            available: true,
            explicit: true,
            workspaceId: null,
          },
        })}
      />,
    );

    const section = screen
      .getByRole("heading", { name: "Code tooling" })
      .closest("section");
    expect(section).not.toBeNull();
    expect(within(section!).getByText("Unavailable")).toBeInTheDocument();
    expect(within(section!).getAllByText("Disabled")).toHaveLength(2);
    expect(
      within(section!).getByText(/review and enable plugins individually/i),
    ).toBeInTheDocument();
  });

  it("reports candidate lifecycle detail without adding bundle actions", () => {
    const failed = plugin({
      status: "failed",
      error: "Synthetic activation failure",
    });
    const enabled = plugin({
      catalog: {
        ...catalog,
        manifest: {
          ...catalog.manifest,
          id: "denote.synthetic-enabled",
          name: "Synthetic enabled plugin",
        },
      },
      status: "enabled",
      enabled: true,
    });
    const update = plugin({
      catalog: {
        ...catalog,
        manifest: {
          ...catalog.manifest,
          id: "denote.synthetic-update",
          name: "Synthetic update plugin",
        },
      },
      status: "update-available",
    });
    const incompatible = plugin({
      catalog: {
        ...catalog,
        manifest: {
          ...catalog.manifest,
          id: "denote.synthetic-incompatible",
          name: "Synthetic incompatible plugin",
        },
      },
      status: "incompatible",
      error: "Requires a newer Denote version",
    });
    const bundle: PluginBundle = {
      id: "code-tooling",
      name: "Code tooling",
      categories: ["code"],
      roles: [
        {
          id: "linter",
          name: "Linter",
          candidatePluginIds: [
            "denote.reference",
            "denote.synthetic-update",
            "denote.synthetic-incompatible",
          ],
        },
        {
          id: "compiler",
          name: "Compiler",
          candidatePluginIds: ["denote.synthetic-enabled"],
        },
      ],
    };
    render(
      <PluginSettingsPanel
        {...props({
          plugins: [failed, update, incompatible, enabled],
          bundles: [bundle],
          activeProject: {
            id: "project-synthetic",
            rootPath: "",
            available: true,
            explicit: true,
            workspaceId: null,
          },
        })}
      />,
    );

    const section = screen
      .getByRole("heading", { name: "Code tooling" })
      .closest("section");
    expect(section).not.toBeNull();
    expect(
      within(section!).getByText("Failed — Synthetic activation failure"),
    ).toBeInTheDocument();
    expect(within(section!).getAllByText("Disabled")).toHaveLength(2);
    expect(within(section!).queryByText(/update available/i)).not.toBeInTheDocument();
    expect(
      within(section!).getByText(
        "Incompatible — Requires a newer Denote version",
      ),
    ).toBeInTheDocument();
    expect(within(section!).getAllByText("Enabled")).toHaveLength(2);
    expect(
      within(section!).queryByRole("button"),
    ).not.toBeInTheDocument();
    expect(
      screen.getAllByRole("button", { name: "Enable" }).length,
    ).toBeGreaterThan(0);
    expect(
      screen.queryByRole("button", { name: "Review and enable" }),
    ).not.toBeInTheDocument();
  });

  it("offers package disable and explicit data cleanup", async () => {
    const user = userEvent.setup();
    const onDisable = vi.fn().mockResolvedValue(undefined);
    const onClearData = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <PluginSettingsPanel
        {...props({
          plugins: [plugin({ enabled: true, status: "enabled" })],
          onDisable,
          onClearData,
        })}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "Disable and remove code" }),
    );
    expect(onDisable).toHaveBeenCalledWith("denote.reference");

    rerender(
      <PluginSettingsPanel
        {...props({
          plugins: [plugin({ enabled: false, status: "disabled" })],
          onDisable,
          onClearData,
        })}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Delete saved data" }));
    await user.click(screen.getByRole("button", { name: "Delete data" }));
    expect(onClearData).toHaveBeenCalledWith("denote.reference");
  });

  it("offers a recovery action that disables every active plugin", async () => {
    const user = userEvent.setup();
    const onDisableAll = vi.fn().mockResolvedValue(undefined);
    render(
      <PluginSettingsPanel
        {...props({
          plugins: [plugin({ enabled: true, status: "enabled" })],
          onDisableAll,
        })}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "Disable all plugins" }),
    );

    expect(onDisableAll).toHaveBeenCalledOnce();
  });

  it("keeps credential cleanup available after permission removal", () => {
    const withoutSecureStorage = {
      ...catalog,
      manifest: {
        ...catalog.manifest,
        permissions: [{ capability: "commands" } as const],
      },
    };
    render(
      <PluginSettingsPanel
        {...props({
          plugins: [
            plugin({
              catalog: withoutSecureStorage,
              hasCredentials: true,
            }),
          ],
        })}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Delete credentials" }),
    ).toBeInTheDocument();
  });

  it("labels catalog changes as updates requiring review", () => {
    render(
      <PluginSettingsPanel
        {...props({
          plugins: [
            plugin({
              status: "update-available",
              enabled: true,
            }),
          ],
        })}
      />,
    );

    expect(
      screen.getByRole("button", { name: "Review and update" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Enabled · update available")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Disable and remove code" }),
    ).toBeInTheDocument();
  });

  it("keeps approved permissions in an update and asks only for the new ones", async () => {
    const user = userEvent.setup();
    const onEnable = vi.fn().mockResolvedValue(undefined);
    const updated = {
      ...catalog,
      manifest: {
        ...catalog.manifest,
        permissions: [
          { capability: "calendar" as const },
          { capability: "network" as const, hosts: ["calendar.example"] },
        ],
      },
    };
    const view = plugin({
      catalog: updated,
      status: "update-available",
      enabled: true,
      previouslyApproved: true,
      approvedPermissions: [{ capability: "calendar" }],
    });
    const { rerender } = render(
      <PluginSettingsPanel {...props({ plugins: [view], onEnable })} />,
    );
    await expandPlugin(user);
    await user.click(screen.getByRole("button", { name: "Review and update" }));

    const review = screen.getByRole("region", { name: "Approve new permissions?" });
    const added = within(review).getByText("New in this version").parentElement!;
    const kept = within(review).getByText("Already approved").parentElement!;
    expect(within(added).getByText("Hosts: calendar.example")).toBeInTheDocument();
    expect(within(added).getAllByRole("listitem")).toHaveLength(1);
    expect(within(kept).getAllByRole("listitem")).toHaveLength(1);
    await user.click(within(review).getByRole("button", { name: "Approve and update" }));
    expect(onEnable).toHaveBeenCalledWith(updated.manifest.id, updated.manifest.permissions);

    rerender(
      <PluginSettingsPanel
        {...props({
          plugins: [{ ...view, approvedPermissions: updated.manifest.permissions }],
          onEnable,
        })}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Review and update" }));
    const unchanged = screen.getByRole("region", { name: "Update with the same permissions?" });
    expect(within(unchanged).queryByText("New in this version")).not.toBeInTheDocument();
    expect(within(unchanged).getByRole("button", { name: "Update" })).toBeEnabled();
  });

  it("resets and imports declarative plugin settings", async () => {
    const user = userEvent.setup();
    const onUpdateSettings = vi.fn().mockResolvedValue(undefined);
    const onImportSettings = vi.fn().mockResolvedValue(undefined);
    const configurableCatalog = {
      ...catalog,
      manifest: {
        ...catalog.manifest,
        settings: {
          version: 1,
          properties: {
            enabled: {
              type: "boolean" as const,
              title: "Enabled",
              default: false,
            },
          },
        },
      },
    };
    render(
      <PluginSettingsPanel
        {...props({
          plugins: [
            plugin({
              catalog: configurableCatalog,
              settings: { enabled: true },
            }),
          ],
          onUpdateSettings,
          onImportSettings,
        })}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: "Reset settings" }),
    );
    expect(onUpdateSettings).toHaveBeenCalledWith("denote.reference", {
      enabled: false,
    });

    await user.click(screen.getByText("Import or export settings JSON"));
    const json = screen.getByRole("textbox", {
      name: "Reference plugin settings JSON",
    });
    fireEvent.change(json, {
      target: {
        value: '{"schemaVersion":1,"settings":{"enabled":true}}',
      },
    });
    await user.click(screen.getByRole("button", { name: "Import JSON" }));
    expect(onImportSettings).toHaveBeenCalledWith(
      "denote.reference",
      1,
      { enabled: true },
    );
  });

  it("masks sensitive string settings", () => {
    const configurableCatalog = {
      ...catalog,
      manifest: {
        ...catalog.manifest,
        settings: {
          version: 1,
          properties: {
            signingKey: {
              type: "string" as const,
              title: "GPG signing key",
              default: "",
              sensitive: true,
            },
          },
        },
      },
    };
    render(
      <PluginSettingsPanel
        {...props({
          plugins: [
            plugin({
              catalog: configurableCatalog,
              settings: { signingKey: "ABCDEF1234567890" },
            }),
          ],
        })}
      />,
    );

    expect(screen.getByLabelText("GPG signing key")).toHaveAttribute(
      "type",
      "password",
    );
  });

  it("shows the installed package's guide and reads it again after an update", async () => {
    const user = userEvent.setup();
    const onReadGuide = vi.fn()
      .mockResolvedValueOnce("## Usage\n\nThe **first** version.\n\n<b>Raw</b> [site](https://example.test)")
      .mockResolvedValueOnce("## Usage\n\nThe second version.");
    const options = props({ onReadGuide });
    const installed = (version: string) => plugin({
      enabled: true, status: "enabled", runtimeManifest: { ...catalog.manifest, version },
    });
    const view = render(<PluginSettingsPanel {...options} plugins={[installed("0.0.9")]} />);
    expect(onReadGuide).not.toHaveBeenCalled();

    await user.click(screen.getByText("Permissions and guide"));

    expect((await screen.findByText("first")).tagName).toBe("STRONG");
    expect(onReadGuide).toHaveBeenCalledWith("denote.reference");
    expect(view.container.querySelector(".plugin-guide :is(a, b)")).toBeNull();
    expect(screen.queryByRole("button", { name: "Read the guide on GitHub" })).not.toBeInTheDocument();

    view.rerender(<PluginSettingsPanel {...options} plugins={[installed("0.0.9")]} />);
    expect(onReadGuide).toHaveBeenCalledOnce();
    view.rerender(<PluginSettingsPanel {...options} plugins={[installed("0.1.0")]} />);
    expect(await screen.findByText("The second version.")).toBeInTheDocument();
  });

  it("links to the pinned guide when no package is on disk", async () => {
    const user = userEvent.setup();
    const options = props();
    render(<PluginSettingsPanel {...options} />);

    await user.click(screen.getByText("Permissions and guide"));
    await user.click(await screen.findByRole("button", { name: "Read the guide on GitHub" }));

    expect(options.onOpenLink).toHaveBeenCalledWith(
      `https://github.com/denote-io/denote-reference/blob/v${catalog.manifest.version}/guide.md`,
    );
  });

  it("explains an unreadable guide without marking the plugin as failed", async () => {
    const user = userEvent.setup();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const options = props({
        plugins: [plugin({ enabled: true, status: "enabled" })],
        onReadGuide: vi.fn().mockRejectedValue("The guide of plugin denote.reference is too large to show"),
      });
      render(<PluginSettingsPanel {...options} />);

      await user.click(screen.getByText("Permissions and guide"));

      expect(await screen.findByRole("alert")).toHaveTextContent("too large to show");
      expect(options.onError).not.toHaveBeenCalled();
      expect(logged).toHaveBeenCalledOnce();
      expect(screen.getByRole("button", { name: "Disable and remove code" })).toBeEnabled();
    } finally {
      logged.mockRestore();
    }
  });

  it("opens a requested plugin, clears filters that hide it, and scrolls to its settings", async () => {
    const user = userEvent.setup();
    const gitCatalog: unknown = catalogJson.find((entry) => entry.manifest.id === "denote.git");
    assertValidPluginCatalogEntry(gitCatalog);
    const scrolled = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function () { scrolled(this); };
    try {
      const options = props({
        plugins: [plugin({ enabled: true, status: "enabled" }), plugin({ catalog: gitCatalog, enabled: true, status: "enabled" })],
        onInspectTools: vi.fn().mockResolvedValue([]),
      });
      const view = render(<PluginSettingsPanel {...options} />);
      await user.type(screen.getByRole("searchbox", { name: "Search plugins" }), "no such plugin");
      expect(screen.getByText("No plugins match these filters.")).toBeInTheDocument();

      view.rerender(<PluginSettingsPanel {...options} requestedPluginId="denote.git" />);

      await waitFor(() => expect(scrolled).toHaveBeenCalledOnce());
      const git = pluginDisclosure("Git vault versioning");
      const settings = git.querySelector(".plugin-card__settings");
      expect(git.open).toBe(true);
      expect(pluginDisclosure("Reference plugin").open).toBe(false);
      expect(scrolled).toHaveBeenCalledWith(settings);
      expect(settings).toContainElement(document.activeElement as HTMLElement);

      // Reference plugin has no settings, so its row is the target.
      view.rerender(<PluginSettingsPanel {...options} requestedPluginId="denote.reference" />);
      await waitFor(() => expect(scrolled).toHaveBeenCalledTimes(2));
      const reference = pluginDisclosure("Reference plugin");
      expect(reference.open).toBe(true);
      expect(scrolled).toHaveBeenLastCalledWith(reference);
      expect(reference.querySelector("summary")).toHaveFocus();
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });
});
