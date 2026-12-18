import type { EditorTab } from "../types";
import { tabHasUnsavedChanges } from "../lib/tabs";

export type DiskConflictAction =
  | "compare"
  | "keep-mine"
  | "use-disk"
  | "save-copy"
  | "recreate"
  | "restore-git"
  | "retry"
  | "close";

interface DiskConflictBannerProps {
  tab: EditorTab;
  disabled: boolean;
  onAction: (action: DiskConflictAction) => void;
}

interface BannerContent {
  message: string;
  actions: Array<[DiskConflictAction, string]>;
}

function bannerContent(tab: EditorTab): BannerContent | null {
  const dirty = tabHasUnsavedChanges(tab);
  const git: BannerContent["actions"] = tab.gitRestorable
    ? [["restore-git", "Restore from Git…"]]
    : [];
  switch (tab.diskState) {
    case "changed":
      return {
        message: `${tab.title} changed outside Denote. Your draft is not in the file yet.`,
        actions: [
          ["compare", "Compare…"],
          ["save-copy", "Save mine as copy"],
          ["use-disk", "Use disk version"],
          ["keep-mine", "Keep mine"],
        ],
      };
    case "missing":
      return {
        message: dirty
          ? `${tab.title} was moved or deleted outside Denote. Your draft is still here.`
          : `${tab.title} was moved or deleted outside Denote. This is the last version Denote read.`,
        actions: [
          ["close", dirty ? "Discard…" : "Close"],
          ...git,
          ["recreate", "Recreate file"],
        ],
      };
    case "unreadable":
      return {
        message: `Denote cannot read ${tab.title} on disk. Recreating it keeps the unreadable file as a copy.`,
        actions: [
          ["retry", "Try again"],
          ...git,
          ["recreate", "Recreate file"],
        ],
      };
    case "unwritable":
      return {
        message: `Denote cannot save ${tab.title}. Your draft is still here.`,
        actions: [
          ["save-copy", "Save mine as copy"],
          ["retry", "Try again"],
        ],
      };
    default:
      return null;
  }
}

export function DiskConflictBanner({
  tab,
  disabled,
  onAction,
}: DiskConflictBannerProps) {
  const content = bannerContent(tab);
  if (!content) {
    return null;
  }
  return (
    <section className="disk-banner" aria-label={`File status for ${tab.title}`}>
      <p>{content.message}</p>
      <div className="disk-banner__actions">
        {content.actions.map(([action, label], index) => (
          <button
            key={action}
            type="button"
            className={
              index === content.actions.length - 1
                ? "primary-button"
                : "secondary-button"
            }
            disabled={disabled}
            onClick={() => onAction(action)}
          >
            {label}
          </button>
        ))}
      </div>
    </section>
  );
}
