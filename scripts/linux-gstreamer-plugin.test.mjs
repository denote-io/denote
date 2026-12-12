import { createHash } from "node:crypto";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { afterEach, describe, expect, it } from "vitest";
import { gstreamerPlugin, verifyGstreamerPlugin } from "./linux-gstreamer-plugin.mjs";

const target = "x86_64-unknown-linux-gnu";
const syntheticBytes = Buffer.from("synthetic gstreamer plugin fixture\n");
const syntheticPlugin = {
  ...gstreamerPlugin,
  targets: {
    [target]: {
      asset: "libgsttauriasset-x86_64.so",
      sizeBytes: syntheticBytes.length,
      sha256: createHash("sha256").update(syntheticBytes).digest("hex"),
    },
  },
};
const temporaryRoots = [];

afterEach(() => {
  while (temporaryRoots.length > 0) {
    rmSync(temporaryRoots.pop(), { recursive: true, force: true });
  }
});

function createPackageRoot(bytes = syntheticBytes) {
  const root = mkdtempSync(join(tmpdir(), "denote-gstreamer-plugin-"));
  temporaryRoots.push(root);
  const directory = join(root, ...gstreamerPlugin.directory.split("/"));
  mkdirSync(directory, { recursive: true });
  if (bytes) writeFileSync(join(directory, gstreamerPlugin.fileName), bytes);
  mkdirSync(join(root, "usr", "bin"), { recursive: true });
  writeFileSync(join(root, "usr", "bin", "denote"), "synthetic executable\n");
  return { root, directory };
}

function readProjectFile(...segments) {
  return readFileSync(join(process.cwd(), ...segments), "utf8");
}

describe("packaged GStreamer plugin verification", () => {
  it("accepts the pinned plugin as the only file in its directory", () => {
    const { root } = createPackageRoot();

    expect(verifyGstreamerPlugin(root, target, syntheticPlugin)).toEqual({
      path: "usr/lib/Denote/gstreamer-1.0/libgsttauriasset.so",
      sha256: syntheticPlugin.targets[target].sha256,
    });
  });

  it("rejects a plugin whose bytes differ from the pin", () => {
    const sameSize = Buffer.from(syntheticBytes);
    sameSize[0] ^= 0xff;
    const { root } = createPackageRoot(sameSize);

    expect(() => verifyGstreamerPlugin(root, target, syntheticPlugin)).toThrow(
      /has SHA-256 [0-9a-f]{64}, expected/,
    );
  });

  it("rejects a plugin with an unexpected size", () => {
    const { root } = createPackageRoot(Buffer.from("short"));

    expect(() => verifyGstreamerPlugin(root, target, syntheticPlugin)).toThrow(
      /is 5 bytes, expected/,
    );
  });

  it("rejects a package without the plugin directory", () => {
    const root = mkdtempSync(join(tmpdir(), "denote-gstreamer-plugin-"));
    temporaryRoots.push(root);
    mkdirSync(join(root, "usr", "bin"), { recursive: true });

    expect(() => verifyGstreamerPlugin(root, target, syntheticPlugin)).toThrow(
      /found: none/,
    );
  });

  it("rejects an empty plugin directory", () => {
    const { root } = createPackageRoot(null);

    expect(() => verifyGstreamerPlugin(root, target, syntheticPlugin)).toThrow(
      /must contain only libgsttauriasset\.so, found: nothing/,
    );
  });

  it("rejects extra files beside the plugin", () => {
    const { root, directory } = createPackageRoot();
    writeFileSync(join(directory, "libgstextra.so"), "synthetic extra plugin\n");

    expect(() => verifyGstreamerPlugin(root, target, syntheticPlugin)).toThrow(
      /must contain only libgsttauriasset\.so/,
    );
  });

  it("rejects a second plugin directory elsewhere in the package", () => {
    const { root } = createPackageRoot();
    mkdirSync(join(root, "usr", "lib", "gstreamer-1.0"), { recursive: true });

    expect(() => verifyGstreamerPlugin(root, target, syntheticPlugin)).toThrow(
      /Expected one GStreamer plugin directory/,
    );
  });

  it.skipIf(process.platform === "win32")("rejects a symlinked plugin", () => {
    const { root, directory } = createPackageRoot(null);
    const outside = join(root, "outside.so");
    writeFileSync(outside, syntheticBytes);
    symlinkSync(outside, join(directory, gstreamerPlugin.fileName));

    expect(() => verifyGstreamerPlugin(root, target, syntheticPlugin)).toThrow(
      /must be a regular file/,
    );
  });

  it("rejects a target without a pin", () => {
    const { root } = createPackageRoot();

    expect(() =>
      verifyGstreamerPlugin(root, "aarch64-unknown-linux-gnu", syntheticPlugin),
    ).toThrow(/No pinned GStreamer plugin for Linux target/);
  });

  it("reports a failed verification from the command line", () => {
    const { root } = createPackageRoot();
    const result = spawnSync(
      process.execPath,
      [join(process.cwd(), "scripts", "linux-gstreamer-plugin.mjs"), "verify", root, target],
      { encoding: "utf8" },
    );

    expect(result.status).toBe(1);
    expect(result.stderr).toContain("GStreamer plugin verification failed");
  });
});

describe("GStreamer plugin pin", () => {
  it("is re-checked whenever the Tauri CLI changes", () => {
    const manifest = JSON.parse(readProjectFile("package.json"));
    const lock = JSON.parse(readProjectFile("package-lock.json"));

    expect(manifest.devDependencies["@tauri-apps/cli"]).toBe(
      gstreamerPlugin.tauriCliVersion,
    );
    expect(lock.packages["node_modules/@tauri-apps/cli"].version).toBe(
      gstreamerPlugin.tauriCliVersion,
    );
  });

  it("uses the packaged product directory", () => {
    const { productName } = JSON.parse(readProjectFile("src-tauri", "tauri.conf.json"));

    expect(gstreamerPlugin.directory).toBe(`usr/lib/${productName}/gstreamer-1.0`);
  });

  it("matches the published notice and SBOM", () => {
    const notice = readProjectFile(
      "docs",
      "legal",
      "tauri-gstreamer-plugin",
      "NOTICE-tauri-gstreamer-plugin.md",
    );
    const sbom = JSON.parse(
      readProjectFile(
        "docs",
        "legal",
        "tauri-gstreamer-plugin",
        `tauri-gstreamer-plugin-${gstreamerPlugin.version}.spdx.json`,
      ),
    );
    const [component] = sbom.packages;

    expect(notice).toContain(`- Version: ${gstreamerPlugin.version}`);
    expect(notice).toContain(`- License: ${gstreamerPlugin.license}.`);
    expect(notice).toContain(`${gstreamerPlugin.repository}/tree/${gstreamerPlugin.sourceCommit}`);
    expect(notice).toContain(`Tauri CLI ${gstreamerPlugin.tauriCliVersion}`);
    expect(component.name).toBe(gstreamerPlugin.name);
    expect(component.versionInfo).toBe(gstreamerPlugin.version);
    expect(component.licenseDeclared).toBe(gstreamerPlugin.license);
    expect(component.downloadLocation).toBe(
      `${gstreamerPlugin.repository}/releases/tag/${gstreamerPlugin.sourceTag}`,
    );
    expect(component.externalRefs[0].referenceLocator).toBe(
      `git+${gstreamerPlugin.repository}@${gstreamerPlugin.sourceCommit}`,
    );
    for (const pin of Object.values(gstreamerPlugin.targets)) {
      expect(notice).toContain(
        `| \`${pin.asset}\` | ${pin.sizeBytes} bytes | \`${pin.sha256}\` |`,
      );
      expect(
        sbom.files.find(({ fileName }) => fileName === pin.asset).checksums,
      ).toEqual([{ algorithm: "SHA256", checksumValue: pin.sha256 }]);
    }
    expect(sbom.files).toHaveLength(Object.keys(gstreamerPlugin.targets).length);
  });
});
