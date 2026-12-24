import { describe, expect, it } from "vitest";
import catalogJson from "../../plugins/catalog.json";
import { assertValidPluginCatalogEntry, pluginGuideUrl, type PluginCatalogEntry } from "./pluginCatalog";

const reference = catalogJson[0] as PluginCatalogEntry;

describe("plugin catalog entries", () => {
  it("rejects guide text and broken metadata", () => {
    expect(() => assertValidPluginCatalogEntry(reference)).not.toThrow();
    expect(() => assertValidPluginCatalogEntry({ ...reference, guide: "# Synthetic guide" }))
      .toThrow("guide belongs in the plugin package");
    expect(() => assertValidPluginCatalogEntry({ ...reference, artifact: null })).toThrow("artifact must be an object");
    expect(() => assertValidPluginCatalogEntry(null)).toThrow("must be an object");
  });

  it("links to the guide at the pinned release tag", () => {
    const entry = structuredClone(reference);
    entry.artifact.url = "https://github.com/denote-io/denote-synthetic/releases/download/v1.2.3/denote.synthetic-1.2.3.tgz";
    entry.manifest.documentation = "docs/user guide.md";
    expect(pluginGuideUrl(entry)).toBe("https://github.com/denote-io/denote-synthetic/blob/v1.2.3/docs/user%20guide.md");
    entry.artifact.url = "https://example.test/synthetic.tgz";
    expect(pluginGuideUrl(entry)).toBeNull();
  });
});
