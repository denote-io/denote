// @vitest-environment node
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { build } from "vite";
import { frontendBundle, extractGhosttyWasm, externalizeHighlightsWasm } from "./frontend-bundle";

vi.setConfig({ testTimeout: 30_000 });

const directories: string[] = [];

afterEach(() => {
  for (const directory of directories.splice(0)) {
    rmSync(directory, { recursive: true, force: true });
  }
});

async function bundleSource(
  source: string,
  path = "node_modules/@shikijs/langs/dist/synthetic.mjs",
  siblings: Record<string, string | Uint8Array> = {},
) {
  const root = mkdtempSync(join(tmpdir(), "denote-grammar-test-"));
  directories.push(root);
  const entry = join(root, path);
  mkdirSync(dirname(entry), { recursive: true });
  writeFileSync(entry, source);
  for (const [name, contents] of Object.entries(siblings)) {
    writeFileSync(join(dirname(entry), name), contents);
  }
  const result = await build({
    configFile: false,
    root,
    logLevel: "silent",
    plugins: [frontendBundle()],
    build: {
      write: false,
      minify: false,
      target: "esnext",
      lib: { entry, formats: ["es"], fileName: "grammar" },
    },
  });
  const bundle = Array.isArray(result) && result.length === 1 ? result[0] : result;
  if (Array.isArray(bundle) || !("output" in bundle)) {
    throw new Error("Expected one in-memory frontend bundle.");
  }
  return bundle.output;
}

describe("frontend bundle", () => {
  it("extracts Ghostty's byte-identical local WASM without executing package code", () => {
    const bytes = Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]);
    const literal = JSON.stringify(`data:application/wasm;base64,${bytes.toString("base64")}`);
    const source = `export const module = new URL(${literal}, import.meta.url);`;
    const extracted = extractGhosttyWasm(source, bytes);
    expect(extracted.bytes).toEqual(bytes);
    expect(source.slice(extracted.start, extracted.end)).toBe(literal);
    expect(() => extractGhosttyWasm(source, Buffer.from("different"))).toThrow(/match/);
    expect(() => extractGhosttyWasm("export const missing = true;", bytes)).toThrow(/exactly one/);
  });
  it("loads Highlights' byte-identical WASM from a local asset", async () => {
    const bytes = Buffer.concat([Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]), Buffer.alloc(400_000, 7)]);
    const output = await bundleSource(
      'import { initLazy, wasmBytes } from "./highlighter.js";\nimport wasm from "./highlights.wasm.mjs";\ninitLazy(() => new WebAssembly.Module(wasmBytes(wasm)));\n',
      "node_modules/@pierre/highlights/dist/index.js",
      {
        "highlighter.js": "export const initLazy = (load) => { globalThis.load = load; };\nexport const wasmBytes = (wasm) => wasm;\n",
        "highlights.wasm.mjs": `export default ${JSON.stringify(bytes.toString("base64"))};\n`,
        "highlights.wasm": bytes,
      },
    );
    const asset = output.find((item) => item.type === "asset");
    expect(asset?.fileName).toMatch(/highlights.*\.wasm$/);
    expect(asset?.type === "asset" && Buffer.from(asset.source)).toEqual(bytes);
    const chunk = output.find((item) => item.type === "chunk");
    expect(chunk?.type === "chunk" && chunk.code).toContain("response.ok");
    expect(chunk?.type === "chunk" && chunk.code).toContain("new WebAssembly.Module(wasm)");
    expect(chunk?.type === "chunk" && chunk.code.length).toBeLessThan(5_000);
  });

  it("rejects changed Highlights WASM sources instead of evaluating package code", () => {
    const bytes = Buffer.from([0, 97, 115, 109]);
    const index = 'import wasm from "./highlights.wasm.mjs";\nload(() => wasmBytes(wasm));\n';
    const module = `export default ${JSON.stringify(bytes.toString("base64"))};`;
    expect(externalizeHighlightsWasm(index, module, bytes).code("url")).not.toContain("wasmBytes");
    expect(() => externalizeHighlightsWasm(index, module, Buffer.from("different"))).toThrow(/match/);
    expect(() => externalizeHighlightsWasm(index, "export default atob(data);", bytes)).toThrow(/module format/);
    expect(() => externalizeHighlightsWasm(`${index}use(wasm);\n`, module, bytes)).toThrow(/loader format/);
  });
  it("moves large grammar data into an exact local JSON asset", async () => {
    const grammar = {
      name: "synthetic",
      scopeName: "source.synthetic",
      patterns: [{ match: "x".repeat(510_000) }],
    };
    const output = await bundleSource(
      `const lang = Object.freeze(JSON.parse(${JSON.stringify(JSON.stringify(grammar))}));\nexport default [lang];\n`,
    );
    const asset = output.find((item) => item.type === "asset");
    expect(asset?.fileName).toMatch(/synthetic.*\.json$/);
    if (asset?.type !== "asset") {
      throw new Error("Missing grammar asset.");
    }
    expect(JSON.parse(String(asset.source))).toEqual(grammar);
    const chunk = output.find((item) => item.type === "chunk");
    expect(chunk?.type === "chunk" && chunk.code).toContain("fetch(");
    expect(chunk?.type === "chunk" && chunk.code).toContain("response.ok");
    expect(chunk?.type === "chunk" && chunk.code).toContain("Object.freeze");
    expect(chunk?.type === "chunk" && chunk.code.length).toBeLessThan(5_000);
  });

  it("leaves small grammar modules inline", async () => {
    const output = await bundleSource(
      'const lang = Object.freeze(JSON.parse("{\\"name\\":\\"synthetic\\"}"));\nexport default [lang];',
    );
    expect(output.every((item) => item.type === "chunk")).toBe(true);
  });

  it("rejects unexpected large grammar formats instead of evaluating package code", async () => {
    await expect(bundleSource(
      `export default [{name: "synthetic", data: ${JSON.stringify("x".repeat(510_000))}}];`,
    )).rejects.toThrow(/grammar.*format/i);
  });

  it("rejects main-thread chunks over the byte budget, including Unicode", async () => {
    await expect(bundleSource(
      `export default ${JSON.stringify("\u00e9".repeat(260_000))};`,
      "entry.mjs",
    )).rejects.toThrow(/500000-byte JavaScript budget/);
  });

  it("keeps main-thread chunks below the byte budget", async () => {
    await expect(bundleSource(
      `export default ${JSON.stringify("x".repeat(490_000))};`,
      "entry.mjs",
    )).resolves.toHaveLength(1);
  });
});
