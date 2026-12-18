import { execFileSync, spawnSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  normalizeVersion,
  readDenoteVersions,
  setDenoteVersion,
  windowsInstallerVersion,
} from "./release.mjs";

const temporaryRoots = [];

afterEach(() => {
  while (temporaryRoots.length > 0) {
    rmSync(temporaryRoots.pop(), { recursive: true, force: true });
  }
});

describe("release version script", () => {
  it("normalizes semantic versions and v-prefixed tags", () => {
    expect(normalizeVersion("1.2.3")).toBe("1.2.3");
    expect(normalizeVersion("v2.0.0-beta.1")).toBe("2.0.0-beta.1");
    expect(() => normalizeVersion("release-1")).toThrow("Invalid version");
  });

  it("updates every Denote version source and leaves the plugin catalog alone", () => {
    const root = createFixture();
    const catalogBefore = readFileSync(join(root, "plugins", "catalog.json"), "utf8");

    expect(setDenoteVersion(root, "v1.4.0")).toEqual({
      changed: true,
      currentVersion: "0.1.0",
      version: "1.4.0",
    });
    expect(new Set(Object.values(readDenoteVersions(root)))).toEqual(
      new Set(["1.4.0"]),
    );
    expect(readFileSync(join(root, "src-tauri", "Cargo.toml"), "utf8")).toContain(
      'description = "Synthetic desktop fixture"',
    );
    // Plugin archives are released from their own repositories.
    expect(readFileSync(join(root, "plugins", "catalog.json"), "utf8")).toBe(catalogBefore);
  });

  it("maps release candidates to numeric Windows installer versions and removes the override afterwards", () => {
    const root = createFixture();
    const config = () => JSON.parse(readFileSync(join(root, "src-tauri", "tauri.conf.json"), "utf8"));

    setDenoteVersion(root, "v1.0.0-rc.2");
    expect(config().version).toBe("1.0.0-rc.2");
    expect(config().bundle.windows.wix.version).toBe("1.0.0.2");
    expect(setDenoteVersion(root, "v1.0.0-rc.2", { checkOnly: true }).version).toBe("1.0.0-rc.2");

    setDenoteVersion(root, "1.0.0");
    expect(config().version).toBe("1.0.0");
    expect(config().bundle).toEqual({ targets: "all" });
    expect(setDenoteVersion(root, "v1.0.0", { checkOnly: true }).version).toBe("1.0.0");
  });

  it("ignores build metadata in the Windows installer version", () => {
    expect(windowsInstallerVersion("1.4.0-rc.1+build.2")).toBe("1.4.0.1");
    expect(windowsInstallerVersion("1.4.0-3")).toBe("1.4.0.3");
    expect(windowsInstallerVersion("1.4.0+build.2")).toBe("1.4.0");
    expect(windowsInstallerVersion("1.4.0")).toBeNull();
  });

  it("rejects prereleases that a Windows MSI cannot represent before writing", () => {
    const root = createFixture();
    const before = readFileSync(join(root, "src-tauri", "tauri.conf.json"), "utf8");

    for (const version of ["1.0.0-beta.1", "1.0.0-rc.0", "1.0.0-rc.1.1", "1.0.0-rc.65536"]) {
      expect(() => setDenoteVersion(root, version), version).toThrow("MSI");
    }
    expect(readFileSync(join(root, "src-tauri", "tauri.conf.json"), "utf8")).toBe(before);
    expect(new Set(Object.values(readDenoteVersions(root)))).toEqual(new Set(["0.1.0"]));
  });

  it("checks that a release candidate tag carries its Windows installer version", () => {
    const root = createFixture();
    setDenoteVersion(root, "1.0.0-rc.1");
    const path = join(root, "src-tauri", "tauri.conf.json");
    const config = JSON.parse(readFileSync(path, "utf8"));
    delete config.bundle.windows;
    writeJson(path, config);

    expect(() => setDenoteVersion(root, "v1.0.0-rc.1", { checkOnly: true }))
      .toThrow("Windows installer version (derived) does not match 1.0.0.1");
  });

  it("checks a tag without changing files", () => {
    const root = createFixture();
    const packageBefore = readFileSync(join(root, "package.json"), "utf8");

    expect(
      setDenoteVersion(root, "v0.1.0", { checkOnly: true }),
    ).toEqual({
      changed: false,
      currentVersion: "0.1.0",
      version: "0.1.0",
    });
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(packageBefore);
    expect(() =>
      setDenoteVersion(root, "v0.2.0", { checkOnly: true }),
    ).toThrow("does not match");
  });

  it("rejects mismatched manifests before writing", () => {
    const root = createFixture({ cargoVersion: "0.2.0" });
    const packageBefore = readFileSync(join(root, "package.json"), "utf8");

    expect(() => setDenoteVersion(root, "0.3.0")).toThrow("out of sync");
    expect(readFileSync(join(root, "package.json"), "utf8")).toBe(packageBefore);
  });

  it("rejects v-prefixed manifest versions", () => {
    const root = createFixture({ packageVersion: "v0.1.0" });

    expect(() => readDenoteVersions(root)).toThrow(
      "must contain an unprefixed semantic version",
    );
  });
});

describe("release shell script", () => {
  it.each([
    { input: "1.4.0", tag: "v1.4.0", signTags: false },
    {
      input: "v1.4.0-rc.1+build.2",
      tag: "v1.4.0-rc.1+build.2",
      signTags: true,
    },
  ])(
    "generates commit and tag messages without an editor with tag signing $signTags",
    ({ input, tag, signTags }) => {
      const { root, remote, git, env } = createShellFixture({ signTags });
      const result = runRelease({ root, git, env }, input);

      expect(result.error).toBeUndefined();
      expect(result.status, result.stderr).toBe(0);
      expect(git("log", "-1", "--format=%B")).toBe(`Release ${tag}`);
      expect(git("cat-file", "-p", "HEAD")).not.toContain("\ngpgsig ");
      expect(
        git("for-each-ref", "--format=%(contents:subject)", `refs/tags/${tag}`),
      ).toBe(`Release ${tag}`);
      expect(
        git("cat-file", "-p", `refs/tags/${tag}`).includes(
          "-----BEGIN SSH SIGNATURE-----",
        ),
      ).toBe(signTags);
      const commit = git("rev-parse", "HEAD");
      expect(git("--git-dir", remote, "rev-parse", "refs/heads/main")).toBe(commit);
      expect(
        git("--git-dir", remote, "rev-parse", `refs/tags/${tag}^{commit}`),
      ).toBe(commit);
      expect(git("status", "--porcelain")).toBe("");
    },
    30_000,
  );

  it("releases the current commit when main already has the version", () => {
    const fixture = createShellFixture();
    const { remote, git } = fixture;
    const before = git("rev-parse", "HEAD");

    const result = runRelease(fixture, "0.1.0");

    expect(result.status, result.stderr).toBe(0);
    expect(git("rev-parse", "HEAD")).toBe(before);
    expect(git("--git-dir", remote, "rev-parse", "refs/tags/v0.1.0^{commit}")).toBe(before);
  }, 30_000);

  it("restores the version files after failed validation so the same version can run again", () => {
    const fixture = createShellFixture();
    const { root, remote, git } = fixture;
    const before = git("rev-parse", "HEAD");

    const failed = runRelease(fixture, "1.4.0", { FAIL_CARGO: "1" });
    expect(failed.status).not.toBe(0);
    expect(git("status", "--porcelain")).toBe("");
    expect(git("rev-parse", "HEAD")).toBe(before);
    expect(readDenoteVersions(root)["package.json"]).toBe("0.1.0");

    const retried = runRelease(fixture, "1.4.0");
    expect(retried.status, retried.stderr).toBe(0);
    expect(git("--git-dir", remote, "rev-parse", "refs/tags/v1.4.0^{commit}")).toBe(
      git("rev-parse", "HEAD"),
    );
  }, 60_000);

  it.each(["main", "v1.4.0"])("resumes after pushing %s failed", (ref) => {
    const fixture = createShellFixture();
    const { remote, git } = fixture;
    const hook = join(remote, "hooks", "update");
    mkdirSync(join(remote, "hooks"), { recursive: true });
    writeFileSync(hook, `#!/bin/sh\ncase "$1" in */${ref}) exit 1;; esac\n`, { mode: 0o755 });

    expect(runRelease(fixture, "1.4.0").status).not.toBe(0);
    const commit = git("rev-parse", "HEAD");
    rmSync(hook);

    const resumed = runRelease(fixture, "1.4.0");
    expect(resumed.status, resumed.stderr).toBe(0);
    expect(git("rev-parse", "HEAD")).toBe(commit);
    expect(git("--git-dir", remote, "rev-parse", "refs/heads/main")).toBe(commit);
    expect(git("--git-dir", remote, "rev-parse", "refs/tags/v1.4.0^{commit}")).toBe(commit);
  }, 60_000);

  it("refuses unpushed commits that are not the release commit", () => {
    const fixture = createShellFixture();
    fixture.git("commit", "--no-gpg-sign", "--allow-empty", "-qm", "Synthetic local work");

    const result = runRelease(fixture, "1.4.0");

    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("not on origin/main");
  }, 30_000);

  it.each([
    { state: "failed", env: {}, status: 0, dispatched: true },
    { state: "published", env: { GH_PUBLISHED: "https://example.invalid/release" }, status: 1, dispatched: false },
    { state: "running", env: { GH_ACTIVE: "https://example.invalid/run" }, status: 1, dispatched: false },
    { state: "unknown", env: { GH_FAIL: "1" }, status: 1, dispatched: false },
  ])("handles an existing remote tag whose release is $state", ({ env, status, dispatched }) => {
    const fixture = createShellFixture();
    const { remote, git } = fixture;
    git("tag", "--no-sign", "-a", "-m", "Release v0.1.0", "v0.1.0");
    git("push", "--quiet", "origin", "v0.1.0");
    const tagged = git("rev-parse", "v0.1.0");
    const log = join(remote, "gh.log");
    writeFileSync(log, "");

    const result = runRelease(fixture, "0.1.0", { ...env, GH_LOG: log.replaceAll("\\", "/") });

    expect(result.status, result.stderr).toBe(status);
    expect(readFileSync(log, "utf8").trim()).toBe(
      dispatched ? "workflow run release.yml --ref main --field tag=v0.1.0" : "",
    );
    expect(git("--git-dir", remote, "rev-parse", "refs/tags/v0.1.0")).toBe(tagged);
  }, 30_000);
});

function runRelease({ root, git, env }, version, extraEnv = {}) {
  const bash = process.platform === "win32"
    ? resolve(git("--exec-path"), "../../../bin/bash.exe")
    : "bash";
  return spawnSync(bash, ["scripts/release.sh", version], {
    cwd: root,
    env: { ...env, ...extraEnv },
    encoding: "utf8",
    input: "",
    timeout: 20_000,
  });
}

function createShellFixture({ signTags = false } = {}) {
  const root = createFixture();
  const sandbox = mkdtempSync(join(tmpdir(), "denote-release-shell-"));
  temporaryRoots.push(sandbox);
  const remote = join(sandbox, "origin.git");
  const globalConfig = join(sandbox, "gitconfig");
  const validation = join(sandbox, "validation.sh");
  writeFileSync(globalConfig, "");
  writeFileSync(
    validation,
    `npm() {
  if [[ "$1" == run && "$2" == release ]]; then
    shift 3
    node scripts/release.mjs "$@"
  fi
}
cargo() { [[ -z "\${FAIL_CARGO:-}" ]]; }
gh() {
  [[ -z "\${GH_FAIL:-}" ]] || return 1
  case "$1 $2" in
    "api --paginate") printf '%s' "\${GH_PUBLISHED:-}" ;;
    "run list") printf '%s' "\${GH_ACTIVE:-}" ;;
    "workflow run") echo "$*" >> "$GH_LOG" ;;
    *) return 1 ;;
  esac
}
`,
  );
  const env = {
    ...process.env,
    BASH_ENV: validation.replaceAll("\\", "/"),
    GIT_CONFIG_GLOBAL: globalConfig,
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_EDITOR: "false",
    GIT_TERMINAL_PROMPT: "0",
    GIT_AUTHOR_NAME: "Synthetic Release",
    GIT_AUTHOR_EMAIL: "release@example.invalid",
    GIT_COMMITTER_NAME: "Synthetic Release",
    GIT_COMMITTER_EMAIL: "release@example.invalid",
  };
  const git = (...args) => execFileSync("git", args, {
    cwd: root,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 20_000,
  }).trim();
  mkdirSync(join(root, "scripts"));
  for (const name of ["release.sh", "release.mjs"]) {
    copyFileSync(
      fileURLToPath(new URL(name, import.meta.url)),
      join(root, "scripts", name),
    );
  }
  writeFileSync(join(root, "scripts", "updater-release.mjs"), "process.exit(0);\n");
  git("init", "--quiet", "--initial-branch=main");
  git("config", "core.autocrlf", "false");
  git("config", "commit.gpgSign", "true");
  git("config", "tag.gpgSign", String(signTags));
  if (signTags) {
    const signingKey = join(sandbox, "signing-key");
    execFileSync(
      "ssh-keygen",
      ["-q", "-t", "ed25519", "-N", "", "-C", "synthetic-release", "-f", signingKey],
      { env, stdio: ["ignore", "pipe", "pipe"], timeout: 20_000 },
    );
    git("config", "gpg.format", "ssh");
    git("config", "user.signingKey", signingKey);
  }
  git("add", ".");
  git("commit", "--no-gpg-sign", "-qm", "Synthetic release fixture");
  git("init", "--bare", "--quiet", remote);
  git("remote", "add", "origin", remote);
  git("push", "--quiet", "--set-upstream", "origin", "main");
  return { root, remote, git, env };
}

function createFixture({
  cargoVersion = "0.1.0",
  packageVersion = "0.1.0",
} = {}) {
  const root = mkdtempSync(join(tmpdir(), "denote-release-"));
  temporaryRoots.push(root);
  mkdirSync(join(root, "src-tauri"));
  mkdirSync(join(root, "plugins"), { recursive: true });

  writeJson(join(root, "package.json"), {
    name: "synthetic-denote",
    version: packageVersion,
  });
  writeJson(join(root, "package-lock.json"), {
    name: "synthetic-denote",
    version: "0.1.0",
    lockfileVersion: 3,
    packages: {
      "": {
        name: "synthetic-denote",
        version: "0.1.0",
      },
    },
  });
  writeFileSync(
    join(root, "src-tauri", "Cargo.toml"),
    `[package]\nname = "synthetic-denote"\nversion = "${cargoVersion}"\ndescription = "Synthetic desktop fixture"\n\n[dependencies]\nserde = "1"\n`,
  );
  writeFileSync(
    join(root, "src-tauri", "Cargo.lock"),
    `version = 4\n\n[[package]]\nname = "denote"\nversion = "${cargoVersion}"\ndependencies = [\n "serde",\n]\n\n[[package]]\nname = "serde"\nversion = "1.0.0"\n`,
  );
  writeJson(join(root, "src-tauri", "tauri.conf.json"), {
    productName: "Synthetic Denote",
    version: "0.1.0",
    bundle: { targets: "all" },
  });
  writeJson(join(root, "plugins", "catalog.json"), [
    {
      manifest: {
        id: "denote.synthetic",
        version: "2.3.4",
      },
      artifact: {
        url: "https://github.com/denote-io/denote-synthetic/releases/download/v2.3.4/denote.synthetic-2.3.4.tgz",
        sha256: "0".repeat(64),
        sizeBytes: 1,
      },
      provenance: {
        publisherId: "denote",
        sourceCommit: "a".repeat(40),
        trusted: true,
      },
    },
  ]);

  return root;
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);
}
