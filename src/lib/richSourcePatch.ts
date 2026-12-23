import {
  codeBlockEditorDescriptors$,
  defaultCodeBlockLanguage$,
  directiveDescriptors$,
  importMdastTreeToLexical,
  importVisitors$,
  jsxComponentDescriptors$,
  jsxKindMismatchPolicy$,
  markdown$,
  markdownProcessingError$,
  markdownSourceEditorValue$,
  mdastExtensions$,
  muteChange$,
  realmPlugin,
  rootEditor$,
  setMarkdown$,
  syntaxExtensions$,
  viewMode$,
  type NodeRef,
  type Realm,
} from "@mdxeditor/editor";
import {
  $getRoot,
  $isElementNode,
  $isParagraphNode,
  $setSelection,
  CLEAR_HISTORY_COMMAND,
  HISTORY_MERGE_TAG,
  HISTORY_PUSH_TAG,
  SKIP_DOM_SELECTION_TAG,
  type LexicalNode,
} from "lexical";
import type { Root, RootContent } from "mdast";
import { fromMarkdown, type Options } from "mdast-util-from-markdown";
import { hasUnpairedHtml } from "./githubMarkdown";
import { isFrontmatter, reparseBlocks } from "./markdownParser";

declare module "@mdxeditor/editor" {
  // Exported by the package, but missing from its types.
  export const mdastExtensions$: NodeRef<NonNullable<Options["mdastExtensions"]>>;
}

export interface RichSourceView {
  patch: RichSourcePatch;
  /** Shows Rich mode with the page it last had, and returns its Markdown. Null when that page is unusable. */
  open: () => string | null;
  /** Shows Rich mode with this source, imported as a whole. */
  openSource: (source: string) => void;
  /** Imports the whole source into the Rich page. */
  replace: (source: string) => void;
  /** Adds the rest of a note that opened with the blocks before `end` only. */
  finish: (source: string, end: number) => { markdown: string; error: string | null };
}

export type RichSourcePatch = (previous: string, next: string, adopt: () => void) => boolean;

/** Keeping the caret costs a walk through the note for every changed block. */
const MANY_PATCHES = 20;
const ONE_NODE_BLOCKS = new Set([
  "blockquote", "code", "definition", "heading", "list", "paragraph", "table", "thematicBreak", "yaml",
]);

interface ShownBlock {
  start: number;
  end: number;
}

interface BlockPatch {
  index: number;
  removed: RootContent[];
  added: RootContent[];
}

/**
 * Changes the source behind an open Rich editor by importing only the blocks
 * that differ. Returns false, with the note still as it was, when the blocks on
 * the page are not clearly those of the previous source. The caller then opens
 * the new source from scratch.
 */
export const richSourcePatchPlugin = realmPlugin<{
  view: { current: RichSourceView | null };
  onPage?: () => void;
}>({
  postInit(realm, params) {
    if (!params) return;
    let parsed: { source: string; root: Root } | null = null;
    const patch: RichSourcePatch = (previousSource, nextSource, adopt) => {
      const editor = realm.getValue(rootEditor$);
      if (!editor || editor.isComposing()) return false;
      // The editor trims the Markdown it opens.
      const previous = previousSource.trim();
      const next = nextSource.trim();
      const parse = (source: string) => parseSource(realm, source);
      let patches: BlockPatch[] | null;
      let previousBlocks: RootContent[];
      try {
        const root = parsed?.source === previous ? parsed.root : parse(previous);
        const change = reparseBlocks(previous, root, next, parse);
        if (!change) return false;
        // Only the first line of a note opens frontmatter, not that of a part of it.
        if (change.from > 0 && isFrontmatter(change.root.children[change.from])) return false;
        if (/^(?:---|\+\+\+)/.test(next) && !isFrontmatter(root.children[0])) return false;
        previousBlocks = root.children;
        parsed = { source: next, root: change.root };
        patches = blockPatches(previous, next, root.children, change);
        // The other half of a tag can be in a block that is not read again.
        if (patches.some(({ removed, added }) => hasUnpairedHtml([...removed, ...added]))) return false;
      } catch {
        return false;
      }
      if (patches.length === 0) return false;

      let applied = false;
      editor.update(() => {
        const root = $getRoot();
        const shown = root.getChildren();
        let blocks: ShownBlock[];
        let added: LexicalNode[][];
        try {
          blocks = $shownBlocks(realm, previousBlocks, shown);
          const end = blocks.length > 0 ? blocks[blocks.length - 1].end : 0;
          // An empty paragraph follows a note that ends with another kind of block.
          if (end > shown.length || shown.slice(end).some((node) => node.getTextContent() !== "") ||
              !patches.every(({ index, removed }) => sameNodes(
                $importBlocks(realm, removed),
                blocks.slice(index, index + removed.length).flatMap(({ start, end }) => shown.slice(start, end)),
              ))) return;
          adopt();
          added = patches.map((patch) => $importBlocks(realm, patch.added));
        } catch {
          return;
        }
        if (patches.length > MANY_PATCHES) $setSelection(null);
        patches.forEach(({ index, removed }, patch) => {
          const { start } = blocks[index];
          const { end } = blocks[index + removed.length - 1];
          const next = shown[start] as LexicalNode | undefined;
          for (const node of added[patch]) {
            if (next) next.insertBefore(node, false);
            else root.append(node);
          }
          for (const node of shown.slice(start, end)) node.remove(true);
        });
        applied = true;
      }, { discrete: true, tag: [HISTORY_PUSH_TAG, SKIP_DOM_SELECTION_TAG] });
      return applied;
    };
    const withoutChanges = (run: () => void) => {
      const muted = realm.getValue(muteChange$);
      realm.pub(muteChange$, true);
      try {
        run();
      } finally {
        realm.pub(muteChange$, muted);
      }
    };
    params.view.current = {
      patch,
      open: () => {
        if (realm.getValue(markdownProcessingError$) !== null) return null;
        const shown = realm.getValue(markdown$);
        // MDXEditor imports the note again when the source view has other text than the page.
        withoutChanges(() => realm.pubIn({ [markdownSourceEditorValue$]: shown, [viewMode$]: "rich-text" }));
        return shown;
      },
      openSource: (source) => withoutChanges(() =>
        realm.pubIn({ [markdownSourceEditorValue$]: source, [viewMode$]: "rich-text" })),
      replace: (source) => realm.pub(setMarkdown$, source),
      finish: (source, end) => {
        const editor = realm.getValue(rootEditor$);
        let finished = false;
        withoutChanges(() => editor?.update(() => {
          if (realm.getValue(markdownProcessingError$) !== null) return;
          try {
            $finishPage(realm, source.trim(), end);
            finished = true;
          } catch (error) {
            console.error("Adding the rest of a long note failed. Opening it again as a whole.", error);
          }
        }, { discrete: true, tag: [HISTORY_MERGE_TAG, SKIP_DOM_SELECTION_TAG] }));
        if (!finished) {
          realm.pub(setMarkdown$, source);
          editor?.update(() => {}, { discrete: true });
          // Undo must not bring back the first part as if it were the note.
          editor?.dispatchCommand(CLEAR_HISTORY_COMMAND, undefined);
        }
        return {
          markdown: realm.getValue(markdown$),
          error: realm.getValue(markdownProcessingError$)?.error ?? null,
        };
      },
    };
    if (params.onPage) {
      realm.getValue(rootEditor$)?.registerRootListener((root) => { if (root) params.onPage?.(); });
    }
  },
});

function $finishPage(realm: Realm, source: string, end: number): void {
  const blocks = parseSource(realm, source).children;
  const rest = blocks.findIndex(({ position }) => position!.start.offset! >= end);
  const continues = rest > 0 && blocks[rest - 1].position!.end.offset! <= end;
  const root = $getRoot();
  if (continues) {
    // The first part ended with a copy of the link definitions.
    for (let last = root.getLastChild(); last && isFiller(last); last = root.getLastChild()) last.remove(true);
  } else {
    root.clear();
  }
  $importInto(realm, root, continues ? blocks.slice(rest) : blocks);
}

function isFiller(node: LexicalNode): boolean {
  return node.getType() === "reference-definition" || ($isParagraphNode(node) && node.isEmpty());
}

/** Where each block of the source is on the page. A comment, for one, is nowhere. */
function $shownBlocks(realm: Realm, blocks: RootContent[], shown: LexicalNode[]): ShownBlock[] {
  let start = 0;
  return blocks.map((block) => {
    const end = start + (ONE_NODE_BLOCKS.has(block.type) ? 1 : $importBlocks(realm, [block]).length);
    if (end > shown.length) throw new Error("The page has fewer blocks than its source.");
    const range = { start, end };
    start = end;
    return range;
  });
}

function blockPatches(
  previous: string,
  next: string,
  blocks: RootContent[],
  change: { root: Root; from: number; removed: number; added: number },
): BlockPatch[] {
  let { from } = change;
  const before = blocks.slice(from, from + change.removed);
  const after = change.root.children.slice(from, from + change.added);
  const same = (left: RootContent, right: RootContent) =>
    left.type === right.type && sourceOf(previous, left) === sourceOf(next, right) &&
    JSON.stringify(left.data?.denoteTight) === JSON.stringify(right.data?.denoteTight);
  while (before.length > 0 && after.length > 0 && same(before[0], after[0])) {
    before.shift();
    after.shift();
    from += 1;
  }
  while (before.length > 0 && after.length > 0 && same(before[before.length - 1], after[after.length - 1])) {
    before.pop();
    after.pop();
  }
  // A different number of blocks has nothing to line up in between.
  if (before.length !== after.length) {
    return before.length > 0 ? [{ index: from, removed: before, added: after }] : [];
  }
  return before.flatMap((block, index) => same(block, after[index])
    ? []
    : [{ index: from + index, removed: [block], added: [after[index]] }]);
}

function sourceOf(source: string, { position }: RootContent): string {
  return source.slice(position!.start.offset, position!.end.offset);
}

function parseSource(realm: Realm, source: string): Root {
  return fromMarkdown(source, {
    extensions: realm.getValue(syntaxExtensions$),
    mdastExtensions: realm.getValue(mdastExtensions$),
  });
}

/** The nodes that Rich mode shows for this source. */
export function $importSource(realm: Realm, source: string): LexicalNode[] {
  return $importBlocks(realm, parseSource(realm, source).children);
}

function $importBlocks(realm: Realm, children: RootContent[]): LexicalNode[] {
  const nodes: LexicalNode[] = [];
  const root = { append: (node: LexicalNode) => nodes.push(node), getType: () => "root" };
  // Importing can change the tree, which is kept for the next patch.
  $importInto(realm, root, structuredClone(children));
  return nodes;
}

function $importInto(
  realm: Realm,
  root: Parameters<typeof importMdastTreeToLexical>[0]["root"],
  children: RootContent[],
): void {
  const get = <T>(cell: NodeRef<T>) => realm.getValue(cell);
  importMdastTreeToLexical({
    root,
    mdastRoot: { type: "root", children },
    visitors: [...get(importVisitors$)],
    jsxComponentDescriptors: get(jsxComponentDescriptors$),
    jsxKindMismatchPolicy: get(jsxKindMismatchPolicy$),
    directiveDescriptors: get(directiveDescriptors$),
    codeBlockEditorDescriptors: get(codeBlockEditorDescriptors$),
    defaultCodeBlockLanguage: get(defaultCodeBlockLanguage$),
  });
}

function sameNodes(left: LexicalNode[], right: LexicalNode[]): boolean {
  return left.length === right.length && left.every((node, index) =>
    node.getType() === right[index].getType() && contentOf(node) === contentOf(right[index]));
}

function contentOf(node: LexicalNode): string {
  return $isElementNode(node)
    ? node.getTextContent()
    : JSON.stringify(node.exportJSON(), (key, value: unknown) => ["position", "__cacheKey"].includes(key) ? undefined : value);
}
