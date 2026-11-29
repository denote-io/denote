import { parse, tokenizer, type AnyNode, type ImportDeclaration } from "acorn";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { Plugin } from "vite";

const MAX_JAVASCRIPT_BYTES = 500_000;
const BASE64 = /^[A-Za-z0-9+/]+={0,2}$/;

function syntaxNodes(root: AnyNode): AnyNode[] {
  const nodes: AnyNode[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
    } else if (value !== null && typeof value === "object" && typeof Reflect.get(value, "type") === "string") {
      nodes.push(value as AnyNode);
      Object.values(value).forEach(visit);
    }
  };
  visit(root);
  return nodes;
}

// Highlights inlines its WASM as one Base64 module larger than the chunk budget.
export function externalizeHighlightsWasm(
  index: string,
  module: string,
  expected: Uint8Array,
): { bytes: Buffer; code: (url: string) => string } {
  const exported = parse(module, { ecmaVersion: "latest", sourceType: "module" }).body;
  const literal = exported[0]?.type === "ExportDefaultDeclaration" ? exported[0].declaration : null;
  if (exported.length !== 1 || literal?.type !== "Literal" ||
      typeof literal.value !== "string" || !BASE64.test(literal.value)) {
    throw new Error("Unsupported Highlights WASM module format.");
  }
  const bytes = Buffer.from(literal.value, "base64");
  if (!bytes.equals(expected)) throw new Error("Embedded Highlights WASM does not match the published package asset.");

  const program = parse(index, { ecmaVersion: "latest", sourceType: "module" });
  const imports = program.body.filter((statement): statement is ImportDeclaration =>
    statement.type === "ImportDeclaration" && statement.source.value === "./highlights.wasm.mjs");
  const specifier = imports[0]?.specifiers[0];
  if (imports.length !== 1 || imports[0].specifiers.length !== 1 || specifier?.type !== "ImportDefaultSpecifier") {
    throw new Error("Unsupported Highlights WASM loader format.");
  }
  const name = specifier.local.name;
  const nodes = syntaxNodes(program);
  const calls = nodes.filter((node) => node.type === "CallExpression" && !node.optional &&
    node.callee.type === "Identifier" && node.callee.name === "wasmBytes" &&
    node.arguments.length === 1 && node.arguments[0].type === "Identifier" && node.arguments[0].name === name);
  const references = nodes.filter((node) => node.type === "Identifier" && node.name === name);
  if (calls.length !== 1 || references.length !== 2) {
    throw new Error("Unsupported Highlights WASM loader format.");
  }
  const [declaration, call] = [imports[0], calls[0]];
  return {
    bytes,
    code: (url) => index.slice(0, declaration.start) + `const ${name} = await (async () => {
        const response = await fetch(${url});
        if (!response.ok) {
          throw new Error("Unable to load bundled Highlights WASM: " + response.status);
        }
        return new Uint8Array(await response.arrayBuffer());
      })();` + index.slice(declaration.end, call.start) + name + index.slice(call.end),
  };
}

export function extractGhosttyWasm(source: string, expected: Uint8Array): { start: number; end: number; bytes: Buffer } {
  const literals = [];
  for (const token of tokenizer(source, { ecmaVersion: "latest", sourceType: "module" })) {
    const value: unknown = Reflect.get(token, "value");
    if (token.type.label !== "string" || typeof value !== "string" ||
        !value.startsWith("data:application/wasm;base64,")) continue;
    const encoded = value.slice("data:application/wasm;base64,".length);
    if (!BASE64.test(encoded)) throw new Error("Unsupported Ghostty WASM encoding.");
    literals.push({ start: token.start, end: token.end, bytes: Buffer.from(encoded, "base64") });
  }
  if (literals.length !== 1) throw new Error("Expected exactly one embedded Ghostty WASM module.");
  if (!literals[0].bytes.equals(expected)) throw new Error("Embedded Ghostty WASM does not match the published package asset.");
  return literals[0];
}

export function frontendBundle(): Plugin {
  return {
    name: "denote-frontend-bundle",
    apply: "build",
    transform(source, id) {
      const path = id.replaceAll("\\", "/");
      if (path.endsWith("/node_modules/@pierre/highlights/dist/index.js")) {
        const wasm = externalizeHighlightsWasm(
          source,
          readFileSync(resolve(dirname(id), "highlights.wasm.mjs"), "utf8"),
          readFileSync(resolve(dirname(id), "highlights.wasm")),
        );
        const reference = this.emitFile({ type: "asset", name: "highlights.wasm", source: wasm.bytes });
        return { code: wasm.code(`import.meta.ROLLUP_FILE_URL_${reference}`), map: null };
      }
      if (path.endsWith("/node_modules/ghostty-web/dist/ghostty-web.js")) {
        const wasm = extractGhosttyWasm(source, readFileSync(resolve(dirname(id), "../ghostty-vt.wasm")));
        const reference = this.emitFile({ type: "asset", name: "ghostty-vt.wasm", source: wasm.bytes });
        this.emitFile({ type: "asset", name: "ghostty-web-LICENSE.txt", source: readFileSync(resolve(dirname(id), "../LICENSE")) });
        this.emitFile({ type: "asset", name: "ghostty-LICENSE.txt", source: readFileSync(resolve(dirname(id), "../../../docs/licenses/ghostty.txt")) });
        return { code: source.slice(0, wasm.start) + `import.meta.ROLLUP_FILE_URL_${reference}` + source.slice(wasm.end), map: null };
      }
      const match = path.match(
        /\/node_modules\/@shikijs\/langs\/dist\/([^/]+)\.mjs$/,
      );
      if (!match || Buffer.byteLength(source) < MAX_JAVASCRIPT_BYTES) {
        return;
      }

      const program = parse(source, { ecmaVersion: "latest", sourceType: "module" });
      const declaration = program.body.find(
        (statement) => statement.type === "VariableDeclaration",
      );
      const frozen = declaration?.declarations[0]?.init;
      const json = frozen?.type === "CallExpression" ? frozen.arguments[0] : null;
      const literal = json?.type === "CallExpression" ? json.arguments[0] : null;
      if (
        frozen?.type !== "CallExpression" ||
        frozen.optional ||
        frozen.arguments.length !== 1 ||
        frozen.callee.type !== "MemberExpression" ||
        frozen.callee.computed ||
        frozen.callee.object.type !== "Identifier" ||
        frozen.callee.object.name !== "Object" ||
        frozen.callee.property.type !== "Identifier" ||
        frozen.callee.property.name !== "freeze" ||
        json?.type !== "CallExpression" ||
        json.optional ||
        json.arguments.length !== 1 ||
        json.callee.type !== "MemberExpression" ||
        json.callee.computed ||
        json.callee.object.type !== "Identifier" ||
        json.callee.object.name !== "JSON" ||
        json.callee.property.type !== "Identifier" ||
        json.callee.property.name !== "parse" ||
        literal?.type !== "Literal" ||
        typeof literal.value !== "string"
      ) {
        throw new Error(`Unsupported large syntax grammar format: ${id}`);
      }
      JSON.parse(literal.value);
      const reference = this.emitFile({
        type: "asset",
        name: `${match[1]}.json`,
        source: literal.value,
      });
      const replacement = `await (async () => {
        const response = await fetch(import.meta.ROLLUP_FILE_URL_${reference});
        if (!response.ok) {
          throw new Error(${JSON.stringify(`Unable to load bundled ${match[1]} syntax grammar`)} + ": " + response.status);
        }
        return response.json();
      })()`;
      return {
        code: source.slice(0, json.start) + replacement + source.slice(json.end),
        map: null,
      };
    },
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (
          output.type === "chunk" &&
          Buffer.byteLength(output.code) > MAX_JAVASCRIPT_BYTES
        ) {
          this.error(
            `${output.fileName} exceeds the ${MAX_JAVASCRIPT_BYTES}-byte JavaScript budget. Split the module or its static data.`,
          );
        }
      }
    },
  };
}
