#!/usr/bin/env bash

set -euo pipefail

readonly RELEASE_FILES=(
  package.json
  package-lock.json
  src-tauri/Cargo.toml
  src-tauri/Cargo.lock
  src-tauri/tauri.conf.json
)

fail() {
  printf 'Release failed: %s\n' "$*" >&2
  exit 1
}

restore_release_files() {
  local status=$?
  trap - EXIT
  if ((status != 0)); then
    printf 'Restoring the version files so this release can be run again.\n' >&2
    git restore --staged --worktree -- "${RELEASE_FILES[@]}" ||
      printf 'Could not restore the version files; check git status.\n' >&2
  fi
  exit "$status"
}

# The tag is already on origin, so the version is fixed to that commit: start
# the Release workflow for it again unless it is published or still running.
retry_tagged_release() {
  local published active
  command -v gh >/dev/null ||
    fail "remote tag ${TAG} already exists; install the GitHub CLI (gh) to retry its release"

  published="$(
    gh api --paginate "repos/{owner}/{repo}/releases?per_page=100" \
      --jq ".[] | select(.tag_name == \"${TAG}\" and (.draft | not)) | .html_url"
  )" || fail "cannot check whether ${TAG} is already published"
  [[ -z "$published" ]] || fail "${TAG} is already published: ${published}"

  active="$(
    gh run list --workflow release.yml --limit 50 \
      --json displayTitle,status,url \
      --jq ".[] | select(.displayTitle == \"${RELEASE_MESSAGE}\" and .status != \"completed\") | .url"
  )" || fail "cannot check for a running ${TAG} release"
  [[ -z "$active" ]] || fail "${TAG} is still being released: ${active}"

  gh workflow run release.yml --ref main --field "tag=${TAG}" ||
    fail "cannot start the Release workflow for ${TAG}"
  printf 'Retrying %s from its existing tag. Commits added to main since then are not included.\n' "$TAG"
}

if [[ $# -ne 1 ]]; then
  fail "usage: scripts/release.sh <version-or-v-prefixed-tag>"
fi

SCRIPT_DIRECTORY="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)" ||
  fail "cannot resolve the script directory"
readonly SCRIPT_DIRECTORY

REPOSITORY_ROOT="$(
  git -C "${SCRIPT_DIRECTORY}/.." rev-parse --show-toplevel 2>/dev/null
)" || fail "run this script from the Denote repository"
readonly REPOSITORY_ROOT
cd "$REPOSITORY_ROOT"

VERSION="$(
  node --input-type=module -e '
    import { normalizeVersion } from "./scripts/release.mjs";

    try {
      process.stdout.write(normalizeVersion(process.argv[1]));
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
      process.exit(1);
    }
  ' "$1"
)" || fail "invalid release version"
readonly VERSION
readonly TAG="v${VERSION}"
readonly RELEASE_MESSAGE="Release ${TAG}"

[[ "$(git branch --show-current)" == "main" ]] ||
  fail "run this script from the main branch"
[[ -z "$(git status --porcelain)" ]] ||
  fail "main must have no staged, unstaged, or untracked changes"

git switch main
git fetch origin
git merge --ff-only origin/main

if [[ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]]; then
  # An earlier run may have committed the release but failed to push it.
  [[ "$(git rev-parse HEAD^)" == "$(git rev-parse origin/main)" &&
    "$(git log -1 --format=%s)" == "$RELEASE_MESSAGE" ]] ||
    fail "main contains commits that are not on origin/main"
fi
[[ -z "$(git status --porcelain)" ]] ||
  fail "main must remain clean after updating from origin/main"

REMOTE_TAG="$(git ls-remote --tags origin "refs/tags/${TAG}")" ||
  fail "cannot read tags from origin"
readonly REMOTE_TAG
if [[ -n "$REMOTE_TAG" ]]; then
  retry_tagged_release
  exit 0
fi

if git rev-parse --verify --quiet "refs/tags/${TAG}" >/dev/null; then
  [[ "$(git rev-parse "refs/tags/${TAG}^{commit}")" == "$(git rev-parse origin/main)" ]] ||
    fail "local tag ${TAG} is not on origin and does not match origin/main; delete it with: git tag -d ${TAG}"
  npm run release -- --check "$TAG"
  git push origin "$TAG"
  exit 0
fi

node scripts/updater-release.mjs status
npm ci --ignore-scripts

trap restore_release_files EXIT
npm run release -- "$VERSION"
npm run release -- --check "$TAG"

npm run fetch:plugins
npm test
npm run check:plugins
npm run check:plugin-downloads
npm run prepare:bundled-tools
npm run verify:bundled-tools
npm run build
cargo fmt --manifest-path src-tauri/Cargo.toml -- --check
cargo test --manifest-path src-tauri/Cargo.toml -p denote -p denote-core
cargo check --manifest-path src-tauri/Cargo.toml

git diff --cached --quiet ||
  fail "release validation unexpectedly staged files"
[[ -z "$(git ls-files --others --exclude-standard)" ]] ||
  fail "release validation created untracked files"

while IFS= read -r changed_file; do
  allowed=false
  for release_file in "${RELEASE_FILES[@]}"; do
    if [[ "$changed_file" == "$release_file" ]]; then
      allowed=true
      break
    fi
  done
  [[ "$allowed" == true ]] ||
    fail "release validation changed unexpected file ${changed_file}"
done < <(git diff --name-only)

if git diff --quiet -- "${RELEASE_FILES[@]}"; then
  printf 'main is already at version %s; releasing the current commit.\n' "$VERSION"
else
  git add -- "${RELEASE_FILES[@]}"
  git diff --quiet ||
    fail "release files remain unstaged"
  git commit --no-gpg-sign -m "$RELEASE_MESSAGE"
fi
trap - EXIT

[[ -z "$(git status --porcelain)" ]] ||
  fail "working tree is not clean after the release commit"

git push origin main

git tag --annotate --message "$RELEASE_MESSAGE" "$TAG"
git push origin "$TAG"
