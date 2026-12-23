import {
  createActiveEditorSubscription$,
  markdown$,
  realmPlugin,
} from "@mdxeditor/editor";
import {
  COMMAND_PRIORITY_CRITICAL,
  mergeRegister,
  REDO_COMMAND,
  UNDO_COMMAND,
} from "lexical";

export type AttachmentChange = (source: string, file: File) => Promise<unknown>;

interface SavedAttachment {
  file: File;
  /** Undo took the image out of the note, so its file may be gone. */
  removed: boolean;
  /** Keeps a quick undo and redo from reaching the disk out of order. */
  tail: Promise<unknown>;
}

function mentions(markdown: string, source: string): boolean {
  return [source, source.replace(/&/g, "&amp;"), encodeURI(source)].some(
    (form) => markdown.includes(form),
  );
}

/**
 * Keeps the files of images added in this editor in step with undo and redo.
 * The images stay in memory until the editor closes, as its undo history does.
 */
export class AttachmentHistory {
  private readonly saved = new Map<string, SavedAttachment>();

  constructor(
    private readonly discard: AttachmentChange,
    private readonly restore: AttachmentChange,
  ) {}

  add(source: string, file: File): void {
    this.saved.set(source, { file, removed: false, tail: Promise.resolve() });
  }

  sourcesIn(markdown: string): Set<string> {
    return new Set(
      [...this.saved.keys()].filter((source) => mentions(markdown, source)),
    );
  }

  /** Call after an undo or redo, with the sources shown before it. */
  apply(before: ReadonlySet<string>, markdown: string): void {
    const after = this.sourcesIn(markdown);
    for (const [source, attachment] of this.saved) {
      if (after.has(source)) {
        void this.ready(source).catch(() => {});
      } else if (before.has(source) && !attachment.removed) {
        attachment.removed = true;
        this.enqueue(source, attachment, this.discard).catch(() => {});
      }
    }
  }

  /** Resolves once the file is back on disk, if undo had removed it. */
  ready(source: string): Promise<unknown> {
    const attachment = this.saved.get(source);
    if (!attachment) return Promise.resolve();
    if (attachment.removed) {
      attachment.removed = false;
      return this.enqueue(source, attachment, this.restore);
    }
    return attachment.tail;
  }

  private enqueue(
    source: string,
    attachment: SavedAttachment,
    change: AttachmentChange,
  ): Promise<unknown> {
    const run = attachment.tail
      .catch(() => {})
      .then(() => change(source, attachment.file));
    attachment.tail = run;
    return run;
  }
}

export const attachmentHistoryPlugin = realmPlugin<{
  history: AttachmentHistory;
}>({
  init(realm, params) {
    if (!params) return;
    const { history } = params;
    let before: Set<string> | null = null;
    const beforeChange = () => {
      if (before === null) {
        before = history.sourcesIn(realm.getValue(markdown$));
        // The Markdown is current once the history step has been applied.
        window.setTimeout(() => {
          const shown = before ?? new Set<string>();
          before = null;
          history.apply(shown, realm.getValue(markdown$));
        }, 0);
      }
      return false;
    };
    realm.pub(createActiveEditorSubscription$, (editor) =>
      mergeRegister(
        editor.registerCommand(UNDO_COMMAND, beforeChange, COMMAND_PRIORITY_CRITICAL),
        editor.registerCommand(REDO_COMMAND, beforeChange, COMMAND_PRIORITY_CRITICAL),
      ),
    );
  },
});
