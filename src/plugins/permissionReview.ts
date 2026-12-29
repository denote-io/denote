import type { PluginPermissionRequest } from "@denote/plugin-sdk";

function uncovered(approved: string[] | undefined, requested: string[] | undefined): string[] {
  return (requested ?? []).filter((value) => !approved?.includes(value));
}

/**
 * Whether an approval already allows everything that a request asks for. An
 * update that expands what a plugin can access must always go through
 * reviewed approval, while a request that stays the same or asks for less
 * keeps the approval the user gave.
 *
 * This switches exhaustively over every current `PluginPermissionRequest`
 * variant. A future scoped variant added to the SDK must be handled here
 * explicitly (the `never` check below fails the build otherwise) so a wider
 * scope can never silently count as approved.
 */
function permissionCovered(
  approved: PluginPermissionRequest,
  requested: PluginPermissionRequest,
): boolean {
  if (approved.capability !== requested.capability) {
    return false;
  }
  switch (requested.capability) {
    case "network": {
      const other = approved as Extract<PluginPermissionRequest, { capability: "network" }>;
      return uncovered(other.hosts, requested.hosts).length === 0;
    }
    case "process": {
      const other = approved as Extract<PluginPermissionRequest, { capability: "process" }>;
      return (["macos", "linux", "windows"] as const).every(
        (platform) =>
          uncovered(other.executables[platform], requested.executables[platform]).length === 0,
      );
    }
    case "commands":
    case "sidebar":
    case "status":
    case "editor-decoration":
    case "emoji-picker":
    case "structured-viewer":
    case "kanban-board":
    case "task-list":
    case "text-sorter":
    case "text-styling":
    case "note-comments":
    case "presentation":
    case "speech":
    case "credential-store":
    case "sync":
    case "assistant":
    case "note-graph":
    case "calendar":
    case "reminders":
    case "time-tracking":
    case "clocks":
    case "diagram-renderer":
    case "note-events":
    case "project-context":
    case "code-intelligence":
    case "tooling":
    case "terminal":
    case "source-control":
    case "automatic-local-commit":
    case "automatic-git-push":
    case "git":
    case "workspace-read":
    case "workspace-write":
    case "clipboard-read":
    case "clipboard-write":
    case "notifications":
    case "secure-storage":
      // These capabilities carry no additional scope, so a matching
      // capability name covers the whole request.
      return true;
    default: {
      const exhaustive: never = requested;
      throw new Error(
        `Unhandled plugin capability in permission comparison: ${JSON.stringify(exhaustive)}`,
      );
    }
  }
}

/** Splits the permissions of an update into those the user approved before and the new ones. */
export function reviewPermissions(
  approved: readonly PluginPermissionRequest[],
  requested: readonly PluginPermissionRequest[],
): { kept: PluginPermissionRequest[]; added: PluginPermissionRequest[] } {
  const kept: PluginPermissionRequest[] = [];
  const added: PluginPermissionRequest[] = [];
  for (const permission of requested) {
    const covered = approved.some((entry) => permissionCovered(entry, permission));
    (covered ? kept : added).push(permission);
  }
  return { kept, added };
}
