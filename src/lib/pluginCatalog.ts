import {
  PLUGIN_GUIDE_SECTIONS,
  validatePluginCatalogEntry,
  type PluginCatalogEntry as SdkPluginCatalogEntry,
} from "@denote/plugin-sdk";

/** Catalog metadata. A plugin's guide ships in its package, not here. */
export type PluginCatalogEntry = Omit<SdkPluginCatalogEntry, "guide">;

// The SDK's catalog contract still requires a guide, so its checks get this one.
const PLACEHOLDER_GUIDE = PLUGIN_GUIDE_SECTIONS.map((section) => `## ${section}`).join("\n");

export function assertValidPluginCatalogEntry(value: unknown): asserts value is PluginCatalogEntry {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Catalog entry must be an object.");
  }
  const errors = [...validatePluginCatalogEntry({ ...value, guide: PLACEHOLDER_GUIDE }).errors];
  if ("guide" in value) errors.push("guide belongs in the plugin package, not in the catalog.");
  if (errors.length) throw new Error(`Invalid plugin catalog entry:\n- ${errors.join("\n- ")}`);
}

/** The guide in the plugin's repository at the release tag that the catalog pins. */
export function pluginGuideUrl({ artifact, manifest }: PluginCatalogEntry): string | null {
  const release = /^(https:\/\/github\.com\/[\w.-]+\/[\w.-]+)\/releases\/download\/([^/]+)\/[^/]+$/.exec(artifact.url);
  if (!release) return null;
  const path = manifest.documentation.split("/").map(encodeURIComponent).join("/");
  return `${release[1]}/blob/${release[2]}/${path}`;
}
