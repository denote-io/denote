import { createHash } from "node:crypto";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// The Tauri bundler downloads this prebuilt plugin into every DEB and RPM. Its
// release and hashes are hardcoded in the bundler, so they change only with
// the Tauri CLI version recorded here.
export const gstreamerPlugin = Object.freeze({
  tauriCliVersion: "2.13.0",
  name: "gst-plugin-tauri",
  version: "0.0.2",
  license: "MIT OR Apache-2.0",
  repository: "https://github.com/tauri-apps/tauri-gstreamer-plugin",
  sourceTag: "gst-plugin-tauri-v0.0.2",
  sourceCommit: "17eb91d8402ed0286ed0be6a086acad8e10e6c15",
  directory: "usr/lib/Denote/gstreamer-1.0",
  fileName: "libgsttauriasset.so",
  targets: Object.freeze({
    "x86_64-unknown-linux-gnu": Object.freeze({
      asset: "libgsttauriasset-x86_64.so",
      sizeBytes: 194696,
      sha256: "7e94585bd146e20022df4fee574f10967840bae9ded3b5099a13b182cdb0d2f8",
    }),
  }),
});

const PLUGIN_DIRECTORY_NAME = "gstreamer-1.0";

export function verifyGstreamerPlugin(root, target, plugin = gstreamerPlugin) {
  const pin = plugin.targets[target];
  if (!pin) {
    throw new Error(`No pinned GStreamer plugin for Linux target: ${target}`);
  }
  const packageRoot = resolve(root);
  const expectedDirectory = plugin.directory.split("/").join(sep);
  const directories = readdirSync(packageRoot, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.name === PLUGIN_DIRECTORY_NAME)
    .map((entry) => relative(packageRoot, join(entry.parentPath, entry.name)));
  if (directories.length !== 1 || directories[0] !== expectedDirectory) {
    throw new Error(
      `Expected one GStreamer plugin directory at ${plugin.directory}, found: ${
        directories.join(", ") || "none"
      }`,
    );
  }
  const directory = join(packageRoot, expectedDirectory);
  if (!lstatSync(directory).isDirectory()) {
    throw new Error(`${plugin.directory} must be a real directory.`);
  }
  const entries = readdirSync(directory);
  if (entries.length !== 1 || entries[0] !== plugin.fileName) {
    throw new Error(
      `${plugin.directory} must contain only ${plugin.fileName}, found: ${
        entries.join(", ") || "nothing"
      }`,
    );
  }
  const file = join(directory, plugin.fileName);
  const metadata = lstatSync(file);
  if (!metadata.isFile()) {
    throw new Error(`${plugin.fileName} must be a regular file.`);
  }
  if (metadata.size !== pin.sizeBytes) {
    throw new Error(
      `${plugin.fileName} is ${metadata.size} bytes, expected ${pin.sizeBytes}.`,
    );
  }
  const sha256 = createHash("sha256").update(readFileSync(file)).digest("hex");
  if (sha256 !== pin.sha256) {
    throw new Error(
      `${plugin.fileName} has SHA-256 ${sha256}, expected ${pin.sha256} for ${plugin.name} ${plugin.version}.`,
    );
  }
  return { path: `${plugin.directory}/${plugin.fileName}`, sha256 };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, ...args] = process.argv.slice(2);
  if (command !== "verify" || args.length !== 2) {
    console.error(
      "Usage: node scripts/linux-gstreamer-plugin.mjs verify <extracted-package-root> <target>",
    );
    process.exit(2);
  }
  try {
    const { path, sha256 } = verifyGstreamerPlugin(args[0], args[1]);
    console.log(
      `Verified ${gstreamerPlugin.name} ${gstreamerPlugin.version} at ${path} (SHA-256 ${sha256}).`,
    );
  } catch (error) {
    console.error(`GStreamer plugin verification failed: ${error.message}`);
    process.exit(1);
  }
}
