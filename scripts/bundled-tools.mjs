import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  createReadStream,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import {
  basename,
  dirname,
  isAbsolute,
  join,
  posix,
  relative,
  resolve,
  sep,
} from "node:path";
import { spawnSync } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { create, extract, list } from "tar";

const root = fileURLToPath(new URL("..", import.meta.url));
const lockPath = join(root, "bundled-tools.lock.json");
const resourcesRoot = join(root, "src-tauri", "resources", "tools");
const preparedRoot = join(root, "src-tauri", "target", "bundled-tools");
const cacheRoot = join(root, "src-tauri", "target", "bundled-tools-cache");
const denoteVersion = JSON.parse(
  readFileSync(join(root, "package.json"), "utf8"),
).version;
const MAX_REDIRECTS = 4;
const MAX_DOWNLOAD_ATTEMPTS = 4;
const MAX_GITHUB_METADATA_BYTES = 1024 * 1024;
const RETRYABLE_HTTP_STATUSES = new Set([408, 429, 500, 502, 503, 504]);
const RETRYABLE_NETWORK_CODES = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EAI_AGAIN",
  "ENETUNREACH",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "UND_ERR_SOCKET",
]);
const MAX_EXPANDED_BYTES = 512 * 1024 * 1024;
const MAX_ARCHIVE_ENTRIES = 30_000;
const MAX_PACKAGED_TOOL_BYTES = 96 * 1024 * 1024;
const XCRUN_PATH = "/usr/bin/xcrun";

export function currentTarget(platform = process.platform, arch = process.arch) {
  const key = `${platform}:${arch}`;
  const targets = {
    "linux:x64": "x86_64-unknown-linux-gnu",
    "darwin:x64": "x86_64-apple-darwin",
    "darwin:arm64": "aarch64-apple-darwin",
    "win32:x64": "x86_64-pc-windows-msvc",
  };
  const target = targets[key];
  if (!target) {
    throw new Error(`Bundled tools do not support ${platform} ${arch}.`);
  }
  return target;
}

export function safeArchivePath(value) {
  const normalized = value.replaceAll("\\", "/");
  return (
    normalized.length > 0 &&
    !normalized.startsWith("/") &&
    !/^[A-Za-z]:/.test(normalized) &&
    normalized.split("/").every((part) => part !== ".." && part !== "")
  );
}

function safeArchiveSymlink(path, linkpath) {
  const normalizedLink = linkpath.replaceAll("\\", "/");
  if (
    normalizedLink.startsWith("/") ||
    /^[A-Za-z]:/.test(normalizedLink) ||
    normalizedLink.includes("\0")
  ) {
    return false;
  }
  const target = posix.normalize(
    posix.join(posix.dirname(path), normalizedLink),
  );
  return (
    safeArchivePath(target) &&
    target.split("/")[0] === path.replaceAll("\\", "/").split("/")[0]
  );
}

export function redirectAllowed(url, allowlist) {
  const parsed = new URL(url);
  return parsed.protocol === "https:" && allowlist.includes(parsed.hostname);
}

export function githubApiUrlAllowed(url) {
  const parsed = new URL(url);
  return (
    parsed.protocol === "https:" &&
    parsed.hostname === "api.github.com" &&
    parsed.port === "" &&
    parsed.username === "" &&
    parsed.password === ""
  );
}

export function githubApiToken(
  environment = process.env,
  loadStoredToken = () => {
    const outcome = spawnSync(
      "gh",
      ["auth", "token", "--hostname", "github.com"],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      },
    );
    return outcome.status === 0 ? outcome.stdout?.trim() ?? "" : null;
  },
) {
  return (
    environment.GH_TOKEN?.trim() ||
    environment.GITHUB_TOKEN?.trim() ||
    loadStoredToken()?.trim() ||
    null
  );
}

export function parseZipEntries(bytes) {
  const view = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes);
  const eocd = findEndOfCentralDirectory(view);
  const entries = view.readUInt16LE(eocd + 10);
  const centralSize = view.readUInt32LE(eocd + 12);
  const centralOffset = view.readUInt32LE(eocd + 16);
  if (entries > MAX_ARCHIVE_ENTRIES || centralOffset + centralSize > view.length) {
    throw new Error("ZIP central directory is outside the archive bounds.");
  }
  let offset = centralOffset;
  let expandedBytes = 0;
  const paths = [];
  for (let index = 0; index < entries; index += 1) {
    if (view.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error("ZIP central directory contains an invalid entry.");
    }
    const compressedSize = view.readUInt32LE(offset + 20);
    const expandedSize = view.readUInt32LE(offset + 24);
    const nameLength = view.readUInt16LE(offset + 28);
    const extraLength = view.readUInt16LE(offset + 30);
    const commentLength = view.readUInt16LE(offset + 32);
    const externalAttributes = view.readUInt32LE(offset + 38);
    const name = view.subarray(offset + 46, offset + 46 + nameLength).toString("utf8");
    if (!safeArchivePath(name.replace(/\/$/, ""))) {
      throw new Error(`ZIP archive contains unsafe path ${name}.`);
    }
    const unixType = (externalAttributes >>> 16) & 0xf000;
    if (unixType === 0xa000 || unixType === 0x6000 || unixType === 0x2000) {
      throw new Error(`ZIP archive contains unsupported entry ${name}.`);
    }
    expandedBytes += expandedSize;
    if (
      expandedBytes > MAX_EXPANDED_BYTES ||
      compressedSize > MAX_EXPANDED_BYTES
    ) {
      throw new Error("ZIP archive exceeds the expanded size limit.");
    }
    paths.push(name);
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return paths;
}

function findEndOfCentralDirectory(bytes) {
  const minimum = Math.max(0, bytes.length - 65_557);
  for (let offset = bytes.length - 22; offset >= minimum; offset -= 1) {
    if (bytes.readUInt32LE(offset) === 0x06054b50) {
      if (bytes.readUInt16LE(offset + 20) !== 0) {
        throw new Error("ZIP archive comments are not supported.");
      }
      return offset;
    }
  }
  throw new Error("ZIP end-of-central-directory record is missing.");
}

export function sha256File(path) {
  const hash = createHash("sha256");
  const bytes = readFileSync(path);
  hash.update(bytes);
  return hash.digest("hex");
}

export function assertPackagedSize(sizes) {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  if (total > MAX_PACKAGED_TOOL_BYTES) {
    throw new Error(
      `Bundled tool archives exceed the ${MAX_PACKAGED_TOOL_BYTES} byte package limit.`,
    );
  }
}

export function gitMakeFlags(environment = process.env) {
  return [
    `-j${Math.max(1, Math.min(4, Number(environment.DENOTE_TOOL_BUILD_JOBS ?? 2)))}`,
    // Git's Cargo recipe must inherit Make's open jobserver descriptors.
    "QUIET_CARGO=+",
    "NO_GETTEXT=YesPlease",
    "NO_TCLTK=YesPlease",
    "NO_PYTHON=YesPlease",
    "INSTALL_SYMLINKS=YesPlease",
  ];
}

export function gitBuildEnvironment(
  targetName,
  environment = process.env,
  {
    spawn = spawnSync,
    stat = statSync,
  } = {},
) {
  const buildEnvironment = {
    ...environment,
    SOURCE_DATE_EPOCH: "1782745159",
    TZ: "UTC",
    LC_ALL: "C",
  };
  if (targetName.endsWith("apple-darwin")) {
    const resolutionEnvironment = { ...buildEnvironment };
    delete resolutionEnvironment.SDKROOT;
    const sdkRoot = xcrunOutput(
      "macOS SDK",
      ["--sdk", "macosx", "--show-sdk-path"],
      resolutionEnvironment,
      spawn,
    );
    const sdkMetadata = resolvedPathMetadata("macOS SDK", sdkRoot, stat);
    if (!sdkMetadata.isDirectory()) {
      throw new Error(`The resolved macOS SDK path is not a directory: ${sdkRoot}`);
    }
    const clang = xcrunOutput(
      "macOS clang",
      ["--sdk", "macosx", "--find", "clang"],
      resolutionEnvironment,
      spawn,
    );
    const clangMetadata = resolvedPathMetadata("macOS clang", clang, stat);
    if (!clangMetadata.isFile()) {
      throw new Error(`The resolved macOS clang path is not a file: ${clang}`);
    }
    buildEnvironment.SDKROOT = sdkRoot;
    buildEnvironment.CC = clang;
  }
  const launcher = environment.DENOTE_TOOL_COMPILER_LAUNCHER;
  if (launcher) {
    buildEnvironment.CC = `${launcher} ${buildEnvironment.CC ?? "cc"}`;
  }
  return buildEnvironment;
}

function xcrunOutput(label, args, environment, spawn) {
  const outcome = spawn(XCRUN_PATH, args, {
    encoding: "utf8",
    env: environment,
    stdio: ["ignore", "pipe", "pipe"],
  });
  if (outcome.error) {
    throw new Error(
      `Unable to resolve the active ${label} with ${XCRUN_PATH}: ${outcome.error.message}`,
    );
  }
  if (outcome.status !== 0) {
    const detail = outcome.stderr?.trim();
    throw new Error(
      `Unable to resolve the active ${label} with ${XCRUN_PATH} ${args.join(" ")}: exit code ${outcome.status}${detail ? `: ${detail}` : "."}`,
    );
  }
  const path = outcome.stdout?.trim() ?? "";
  if (!path) {
    throw new Error(
      `Unable to resolve the active ${label} with ${XCRUN_PATH}: the command returned no path.`,
    );
  }
  return path;
}

function resolvedPathMetadata(label, path, stat) {
  if (!isAbsolute(path)) {
    throw new Error(`The resolved ${label} path is not absolute: ${path}`);
  }
  try {
    return stat(path);
  } catch (error) {
    const detail = error instanceof Error ? ` ${error.message}` : "";
    throw new Error(`The resolved ${label} path does not exist: ${path}.${detail}`);
  }
}

class RetryableDownloadError extends Error {}

function isTransientNetworkError(error) {
  return (
    error?.name === "TimeoutError" ||
    error?.name === "AbortError" ||
    RETRYABLE_NETWORK_CODES.has(error?.code) ||
    RETRYABLE_NETWORK_CODES.has(error?.cause?.code)
  );
}

async function cancelDiscardedResponse(response, url) {
  try {
    await response.body?.cancel();
  } catch (error) {
    if (!isTransientNetworkError(error)) throw error;
    console.warn(`Unable to cancel discarded download response for ${url}: ${error.message}`);
  }
}

export async function downloadExact(
  artifact,
  allowlist,
  destination,
  { fetch: fetchArtifact = fetch, sleep = setTimeout, loadGithubToken = githubApiToken } = {},
) {
  mkdirSync(dirname(destination), { recursive: true });
  if (existsSync(destination)) {
    verifyArtifact(destination, artifact);
    return destination;
  }
  let bytes;
  try {
    bytes = await downloadWithRetries(artifact, allowlist, fetchArtifact, sleep);
  } catch (error) {
    if (!(error instanceof RetryableDownloadError)) throw error;
    const request = githubReleaseAssetRequest(artifact.archiveUrl ?? artifact.signatureUrl);
    if (!request) throw error;
    console.warn(`${error.message} Resolving the same locked asset through the official GitHub asset API.`);
    const token = loadGithubToken();
    const url = await resolveGithubReleaseAsset(request, artifact, allowlist, fetchArtifact, token);
    bytes = await downloadWithRetries(artifact, allowlist, fetchArtifact, sleep, { url, token });
  }
  writeFileSync(destination, bytes);
  verifyArtifact(destination, artifact);
  return destination;
}

async function downloadWithRetries(
  artifact, allowlist, fetchArtifact, sleep, options = {},
) {
  const originalUrl = options.url ?? artifact.archiveUrl ?? artifact.signatureUrl;
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await downloadBytes(artifact, allowlist, fetchArtifact, options);
    } catch (error) {
      const retryable =
        error instanceof RetryableDownloadError ||
        isTransientNetworkError(error);
      if (!retryable) throw error;
      const detail = error instanceof Error ? error.message : String(error);
      if (attempt === MAX_DOWNLOAD_ATTEMPTS) {
        throw new RetryableDownloadError(
          `Download failed after ${MAX_DOWNLOAD_ATTEMPTS} attempts for ${originalUrl}: ${detail}`,
          { cause: error },
        );
      }
      const delay = 1_000 * 2 ** (attempt - 1);
      console.warn(
        `Download attempt ${attempt}/${MAX_DOWNLOAD_ATTEMPTS} failed for ${originalUrl}: ${detail} Retrying in ${delay} ms.`,
      );
      await sleep(delay);
      continue;
    }
  }
}

function githubReleaseAssetRequest(url) {
  const parsed = new URL(url);
  const match = parsed.pathname.match(
    /^\/([\w-]+)\/([\w.-]+)\/releases\/download\/([^/]+)\/([^/]+)$/,
  );
  if (
    parsed.origin !== "https://github.com" || parsed.username || parsed.password ||
    parsed.search || parsed.hash || !match || [".", ".."].includes(match[2])
  ) return null;
  const [, owner, repo, encodedTag, encodedName] = match;
  return {
    originalUrl: url,
    repository: `${owner}/${repo}`,
    tag: decodeURIComponent(encodedTag),
    name: decodeURIComponent(encodedName),
    metadataUrl: `https://api.github.com/repos/${owner}/${repo}/releases/tags/${encodeURIComponent(decodeURIComponent(encodedTag))}`,
  };
}

function githubApiHeaders(token, accept) {
  return {
    accept,
    "user-agent": "Denote bundled-tools preparation",
    ...(token ? { authorization: `Bearer ${token}` } : {}),
  };
}

async function resolveGithubReleaseAsset(request, artifact, allowlist, fetchArtifact, token) {
  if (!redirectAllowed(request.metadataUrl, allowlist)) {
    throw new Error(`Download host is not allowed: ${request.metadataUrl}`);
  }
  const response = await fetchArtifact(request.metadataUrl, {
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
    headers: githubApiHeaders(token, "application/vnd.github+json"),
  });
  if (!response.ok || !response.body) {
    await cancelDiscardedResponse(response, request.metadataUrl);
    throw new Error(`Unable to read GitHub release metadata for ${request.originalUrl}: HTTP ${response.status}.`);
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    total += chunk.byteLength;
    if (total > MAX_GITHUB_METADATA_BYTES) {
      throw new Error("GitHub release metadata exceeds the 1 MiB limit.");
    }
    chunks.push(Buffer.from(chunk));
  }
  let release;
  try {
    release = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    throw new Error(`Invalid GitHub release metadata for ${request.originalUrl}.`, { cause: error });
  }
  const matches = Array.isArray(release?.assets)
    ? release.assets.filter((asset) => asset?.name === request.name)
    : [];
  const asset = matches.length === 1 ? matches[0] : null;
  const expectedSize = artifact.sizeBytes ?? artifact.signatureSizeBytes;
  const expectedHash = artifact.sha256 ?? artifact.signatureSha256;
  if (
    release?.tag_name !== request.tag || !asset ||
    !Number.isSafeInteger(asset.id) || asset.id <= 0 ||
    asset.state !== "uploaded" ||
    asset.browser_download_url !== request.originalUrl ||
    asset.url !== `https://api.github.com/repos/${request.repository}/releases/assets/${asset.id}` ||
    asset.size !== expectedSize ||
    (asset.digest != null && asset.digest !== `sha256:${expectedHash}`)
  ) {
    throw new Error(`GitHub release asset metadata does not match the lock for ${request.originalUrl}.`);
  }
  return asset.url;
}

async function downloadBytes(artifact, allowlist, fetchArtifact, options = {}) {
  let url = options.url ?? artifact.archiveUrl ?? artifact.signatureUrl;
  const signal = AbortSignal.timeout(60_000);
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    if (!redirectAllowed(url, allowlist)) {
      throw new Error(`Download host is not allowed: ${url}`);
    }
    const response = await fetchArtifact(url, {
      redirect: "manual",
      signal,
      headers: githubApiUrlAllowed(url)
        ? githubApiHeaders(options.token, "application/octet-stream")
        : { "user-agent": "Denote bundled-tools preparation" },
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      await cancelDiscardedResponse(response, url);
      const location = response.headers.get("location");
      if (!location || redirects === MAX_REDIRECTS) {
        throw new Error(`Download redirect limit exceeded for ${url}.`);
      }
      url = new URL(location, url).toString();
      continue;
    }
    if (!response.ok || !response.body) {
      await cancelDiscardedResponse(response, url);
      const Failure = RETRYABLE_HTTP_STATUSES.has(response.status)
        ? RetryableDownloadError
        : Error;
      throw new Failure(`Download failed for ${url}: HTTP ${response.status}.`);
    }
    const expectedSize = artifact.sizeBytes ?? artifact.signatureSizeBytes;
    const declaredSize = Number(response.headers.get("content-length") ?? 0);
    if (
      !response.headers.get("content-encoding") &&
      declaredSize &&
      declaredSize !== expectedSize
    ) {
      await cancelDiscardedResponse(response, url);
      throw new Error(`Download size changed for ${url}.`);
    }
    const chunks = [];
    let total = 0;
    for await (const chunk of response.body) {
      total += chunk.byteLength;
      if (total > expectedSize) {
        throw new Error(`Download exceeded the locked size for ${url}.`);
      }
      chunks.push(Buffer.from(chunk));
    }
    if (total !== expectedSize) {
      throw new Error(`Download size did not match the lock for ${url}.`);
    }
    return Buffer.concat(chunks);
  }
  throw new Error(`Download could not be completed for ${url}.`);
}

function verifyArtifact(path, artifact) {
  const expectedSize = artifact.sizeBytes ?? artifact.signatureSizeBytes;
  const expectedHash = artifact.sha256 ?? artifact.signatureSha256;
  if (statSync(path).size !== expectedSize || sha256File(path) !== expectedHash) {
    rmSync(path, { force: true });
    throw new Error(`Cached artifact failed integrity verification: ${basename(path)}.`);
  }
}

async function verifySignedTag(url, expectedTag, expectedCommit) {
  if (!githubApiUrlAllowed(url)) {
    throw new Error(`Signed release tag URL is not allowed: ${url}`);
  }
  const token = githubApiToken();
  const response = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
    headers: {
      accept: "application/vnd.github+json",
      "user-agent": "Denote bundled-tools preparation",
      ...(token
        ? { authorization: `Bearer ${token}` }
        : {}),
    },
  });
  if (!response.ok) {
    const authenticationHint = [401, 403].includes(response.status)
      ? token
        ? " The GitHub credential was rejected or its API quota is exhausted."
        : " Run `gh auth login` or set GH_TOKEN or GITHUB_TOKEN to avoid anonymous API limits."
      : "";
    throw new Error(
      `Unable to verify signed release tag: HTTP ${response.status}.${authenticationHint}`,
    );
  }
  const value = await response.json();
  if (
    value.tag !== expectedTag ||
    value.object?.sha !== expectedCommit ||
    value.object?.type !== "commit" ||
    value.verification?.verified !== true ||
    value.verification?.reason !== "valid"
  ) {
    throw new Error(`Release tag verification failed for ${expectedTag}.`);
  }
}

async function validateTar(path) {
  let entries = 0;
  let expandedBytes = 0;
  await list({
    file: path,
    strict: true,
    onentry(entry) {
      entries += 1;
      const safeSymlink =
        entry.type === "SymbolicLink" &&
        safeArchiveSymlink(entry.path, entry.linkpath);
      if (
        entries > MAX_ARCHIVE_ENTRIES ||
        !safeArchivePath(entry.path.replace(/\/$/, "")) ||
        (!["File", "Directory"].includes(entry.type) && !safeSymlink)
      ) {
        throw new Error(`Archive contains unsafe entry ${entry.path}.`);
      }
      expandedBytes += entry.size;
      if (expandedBytes > MAX_EXPANDED_BYTES) {
        throw new Error("Archive exceeds the expanded size limit.");
      }
    },
  });
}

async function extractTar(path, destination) {
  await validateTar(path);
  mkdirSync(destination, { recursive: true });
  await extract({ cwd: destination, file: path, strict: true });
}

function extractZip(path, destination) {
  parseZipEntries(readFileSync(path));
  mkdirSync(destination, { recursive: true });
  if (process.platform === "win32") {
    run(
      "powershell",
      [
        "-NoProfile",
        "-NonInteractive",
        "-Command",
        "Add-Type -AssemblyName System.IO.Compression.FileSystem; [IO.Compression.ZipFile]::ExtractToDirectory($env:DENOTE_ARCHIVE, $env:DENOTE_DESTINATION)",
      ],
      {
        env: {
          ...process.env,
          DENOTE_ARCHIVE: path,
          DENOTE_DESTINATION: destination,
        },
      },
    );
  } else {
    run("unzip", ["-q", path, "-d", destination]);
  }
}

function archiveRoot(extracted) {
  const entries = readdirSync(extracted, { withFileTypes: true }).filter(
    (entry) => entry.name !== "__MACOSX",
  );
  return entries.length === 1 && entries[0].isDirectory()
    ? join(extracted, entries[0].name)
    : extracted;
}

function run(program, args, options = {}) {
  const outcome = spawnSync(program, args, {
    cwd: options.cwd,
    env: options.env ?? process.env,
    encoding: "utf8",
    stdio: options.capture ? "pipe" : "inherit",
  });
  if (outcome.status !== 0) {
    const detail = options.capture ? ` ${outcome.stderr?.trim() ?? ""}` : "";
    throw new Error(`${program} failed with exit code ${outcome.status}.${detail}`);
  }
  return outcome.stdout?.trim() ?? "";
}

async function prepareGit(lock, targetName, target, staging, temporary) {
  const output = join(staging, "git");
  const definition =
    target.git.kind === "source-build"
      ? lock.git.sourceArtifact
      : lock.git.windowsArtifact;
  await verifySignedTag(
    definition.verifiedTagApi,
    target.git.kind === "source-build"
      ? lock.git.sourceTag
      : lock.git.windowsArtifact.sourceTag,
    target.git.kind === "source-build"
      ? lock.git.sourceCommit
      : lock.git.windowsArtifact.sourceCommit,
  );
  if (target.git.kind === "archive") {
    const archive = await downloadExact(
      definition,
      lock.redirectAllowlist,
      join(cacheRoot, definition.sha256),
    );
    extractZip(archive, output);
  } else {
    const source = await downloadExact(
      definition,
      lock.redirectAllowlist,
      join(cacheRoot, definition.sha256),
    );
    await downloadExact(
      {
        signatureUrl: definition.signatureUrl,
        signatureSizeBytes: definition.signatureSizeBytes,
        signatureSha256: definition.signatureSha256,
      },
      lock.redirectAllowlist,
      join(cacheRoot, definition.signatureSha256),
    );
    const signingKey = join(root, definition.signingKeyPath);
    if (
      statSync(signingKey).size !== definition.signingKeySizeBytes ||
      sha256File(signingKey) !== definition.signingKeySha256
    ) {
      throw new Error("The vendored Git release signing key failed integrity verification.");
    }
    const signature = join(cacheRoot, definition.signatureSha256);
    const keyring = mkdtempSync("/tmp/denote-gpg-");
    const signedTar = join(temporary, "git-source.tar");
    writeFileSync(signedTar, gunzipSync(readFileSync(source)));
    try {
      run("gpg", ["--batch", "--homedir", keyring, "--import", signingKey], {
        capture: true,
      });
      const verification = run(
        "gpg",
        [
          "--batch",
          "--homedir",
          keyring,
          "--status-fd",
          "1",
          "--verify",
          signature,
          signedTar,
        ],
        { capture: true },
      );
      if (
        !verification.includes(
          `[GNUPG:] VALIDSIG ${definition.signerFingerprint}`,
        )
      ) {
        throw new Error("Git source signature did not match the locked signer.");
      }
    } finally {
      rmSync(keyring, { recursive: true, force: true });
    }
    const extracted = join(temporary, "git-source");
    await extractTar(source, extracted);
    const sourceRoot = archiveRoot(extracted);
    mkdirSync(output, { recursive: true });
    const environment = gitBuildEnvironment(targetName);
    run("./configure", [`--prefix=${output}`, "--without-tcltk"], {
      cwd: sourceRoot,
      env: environment,
    });
    const makeFlags = gitMakeFlags();
    run("make", [...makeFlags, "all"], { cwd: sourceRoot, env: environment });
    run("make", [...makeFlags, "install"], { cwd: sourceRoot, env: environment });
    if (targetName.endsWith("apple-darwin")) {
      run("make", ["-C", "contrib/credential/osxkeychain"], {
        cwd: sourceRoot,
        env: environment,
      });
      cpSync(
        join(sourceRoot, "contrib", "credential", "osxkeychain", "git-credential-osxkeychain"),
        join(output, "libexec", "git-core", "git-credential-osxkeychain"),
      );
    }
    cpSync(join(sourceRoot, "COPYING"), join(output, "COPYING"));
  }
  makeExecutable(join(staging, target.git.executablePath));
  const version = run(join(staging, target.git.executablePath), ["--version"], {
    capture: true,
  });
  if (!version.startsWith(`git version ${lock.git.version}`)) {
    throw new Error(`Bundled Git version check failed: ${version}`);
  }
}

async function prepareGitHubCli(lock, target, staging, temporary, skipAttestation) {
  const definition = target.githubCli;
  const archive = await downloadExact(
    definition,
    lock.redirectAllowlist,
    join(cacheRoot, definition.sha256),
  );
  if (!skipAttestation) {
    run("gh", [
      "attestation",
      "verify",
      archive,
      "--repo",
      lock.githubCli.attestation.repository,
      "--predicate-type",
      lock.githubCli.attestation.predicateType,
      "--cert-identity",
      lock.githubCli.attestation.workflow,
      "--signer-digest",
      lock.githubCli.attestation.workflowCommit,
      "--source-digest",
      lock.githubCli.sourceCommit,
    ]);
  }
  const extracted = join(temporary, "gh");
  if (definition.format === "zip") {
    extractZip(archive, extracted);
  } else {
    await extractTar(archive, extracted);
  }
  cpSync(archiveRoot(extracted), join(staging, "gh"), { recursive: true });
  makeExecutable(join(staging, definition.executablePath));
  const version = run(join(staging, definition.executablePath), ["version"], {
    capture: true,
  });
  if (!version.startsWith(`gh version ${lock.githubCli.version}`)) {
    throw new Error(`Bundled GitHub CLI version check failed: ${version}`);
  }
}

function makeExecutable(path) {
  if (process.platform !== "win32") {
    chmodSync(path, 0o755);
  }
}

function assertExpectedTree(staging, target) {
  for (const path of [...target.git.expectedPaths, ...target.githubCli.expectedPaths]) {
    if (!existsSync(join(staging, path))) {
      throw new Error(`Prepared tools are missing expected path ${path}.`);
    }
  }
}

function filesUnder(directory) {
  const files = [];
  const stack = [directory];
  while (stack.length > 0) {
    const current = stack.pop();
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const path = join(current, entry.name);
      const metadata = lstatSync(path);
      if (metadata.isSymbolicLink()) {
        throw new Error(`Prepared tools contain symbolic link ${path}.`);
      }
      if (metadata.isDirectory()) {
        stack.push(path);
      } else if (metadata.isFile()) {
        files.push(path);
      } else {
        throw new Error(`Prepared tools contain unsupported file ${path}.`);
      }
    }
  }
  return files.sort();
}

function executableRecord(staging, definition) {
  const path = join(staging, definition.executablePath);
  return {
    executablePath: definition.executablePath,
    executableSizeBytes: statSync(path).size,
    executableSha256: sha256File(path),
  };
}

async function archiveTool(staging, targetName, tool) {
  const archiveName = `denote-tools-${targetName}-${tool}.tar.gz`;
  const archivePath = join(staging, archiveName);
  await create(
    {
      cwd: staging,
      file: archivePath,
      gzip: true,
      portable: true,
      noMtime: true,
      follow: false,
      strict: true,
    },
    [tool],
  );
  rmSync(join(staging, tool), { recursive: true, force: true });
  return archiveName;
}

function writeIntegrityManifest(
  lock,
  targetName,
  staging,
  executables,
) {
  const files = filesUnder(staging).map((path) => {
    const metadata = statSync(path);
    return {
      path: relative(staging, path).split(sep).join("/"),
      sizeBytes: metadata.size,
      sha256: sha256File(path),
    };
  });
  const manifest = {
    schemaVersion: 1,
    target: targetName,
    lockSha256: sha256File(lockPath),
    redirectAllowlist: lock.redirectAllowlist,
    git: {
      version: lock.git.version,
      archivePath: executables.git.archivePath,
      archiveUrl: `https://github.com/mbianchidev/denote/releases/download/v${denoteVersion}/${executables.git.archivePath}`,
      archiveRoot: "git",
      ...executables.git,
    },
    githubCli: {
      version: lock.githubCli.version,
      archivePath: executables.githubCli.archivePath,
      archiveUrl: `https://github.com/mbianchidev/denote/releases/download/v${denoteVersion}/${executables.githubCli.archivePath}`,
      archiveRoot: "gh",
      ...executables.githubCli,
    },
    files,
  };
  writeFileSync(join(staging, "integrity.json"), `${JSON.stringify(manifest, null, 2)}\n`);
}

export async function prepare({
  targetName = currentTarget(),
  skipAttestation = false,
} = {}) {
  const lock = JSON.parse(readFileSync(lockPath, "utf8"));
  if (JSON.stringify(lock).toLocaleLowerCase().includes("latest")) {
    throw new Error("The bundled-tools lock must never resolve latest.");
  }
  const target = lock.targets[targetName];
  if (!target) {
    throw new Error(`No bundled-tools lock entry exists for ${targetName}.`);
  }
  mkdirSync(cacheRoot, { recursive: true });
  mkdirSync(resourcesRoot, { recursive: true });
  mkdirSync(preparedRoot, { recursive: true });
  const temporary = mkdtempSync(join(preparedRoot, ".prepare-"));
  const staging = join(temporary, targetName);
  mkdirSync(staging);
  try {
    await prepareGit(lock, targetName, target, staging, temporary);
    await prepareGitHubCli(
      lock,
      target,
      staging,
      temporary,
      skipAttestation,
    );
    const legal = join(staging, "legal");
    mkdirSync(legal);
    for (const path of [
      lock.git.notice,
      lock.git.sourceArtifact.signingKeyPath,
      lock.git.sbom.path,
      lock.githubCli.sbom.path,
    ]) {
      cpSync(join(root, path), join(legal, basename(path)));
    }
    assertExpectedTree(staging, target);
    const executables = {
      git: executableRecord(staging, target.git),
      githubCli: executableRecord(staging, target.githubCli),
    };
    executables.git.archivePath = await archiveTool(staging, targetName, "git");
    executables.githubCli.archivePath = await archiveTool(
      staging,
      targetName,
      "gh",
    );
    assertPackagedSize([
      statSync(join(staging, executables.git.archivePath)).size,
      statSync(join(staging, executables.githubCli.archivePath)).size,
    ]);
    writeIntegrityManifest(
      lock,
      targetName,
      staging,
      executables,
    );
    const artifactOutput = join(preparedRoot, targetName);
    rmSync(artifactOutput, { recursive: true, force: true });
    renameSync(staging, artifactOutput);
    const resourceStaging = mkdtempSync(join(resourcesRoot, ".prepare-"));
    cpSync(join(artifactOutput, "legal"), join(resourceStaging, "legal"), {
      recursive: true,
    });
    cpSync(
      join(artifactOutput, "integrity.json"),
      join(resourceStaging, "integrity.json"),
    );
    const resourceOutput = join(resourcesRoot, targetName);
    rmSync(resourceOutput, { recursive: true, force: true });
    renameSync(resourceStaging, resourceOutput);
    rmSync(join(artifactOutput, "legal"), { recursive: true, force: true });
    rmSync(join(artifactOutput, "integrity.json"), { force: true });
    return realpathSync(resourceOutput);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

function argument(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? null : process.argv[index + 1];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const targetName = argument("--target") ?? currentTarget();
  const skipAttestation = process.argv.includes("--skip-attestation");
  prepare({ targetName, skipAttestation })
    .then((path) => console.log(`Prepared bundled tools at ${path}`))
    .catch((error) => {
      console.error(error instanceof Error ? error.message : error);
      process.exitCode = 1;
    });
}
