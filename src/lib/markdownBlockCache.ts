import type { LexicalExportVisitor, LexicalVisitor } from "@mdxeditor/editor";
import {
  $getNodeByKey,
  $getRoot,
  $isElementNode,
  $isRootNode,
  type LexicalEditor,
  type LexicalNode,
  type NodeKey,
  type RootNode,
} from "lexical";
import type { Nodes, Root, RootContent } from "mdast";
import type { State } from "mdast-util-to-markdown";

interface ExportedBlock {
  /** The block and all it contains. Lexical copies a node before it changes one. */
  nodes: LexicalNode[];
  content: RootContent;
  /** Takes the place of an unchanged block in the exported tree. */
  standIn: RootContent;
  markdown: string;
  bulletBefore: string | undefined;
  bulletAfter: string | undefined;
}

/** These depend only on their own content and on the bullet of a list right before them. */
const REUSABLE = new Set(["blockquote", "heading", "list", "paragraph"]);

/**
 * Keeps the Markdown of the top-level blocks of one editor, so an export reads
 * and serializes only the blocks that changed since the last one.
 */
export class MarkdownBlockCache {
  private blocks = new Map<NodeKey, ExportedBlock>();
  private fresh = new WeakMap<Nodes, LexicalNode[]>();
  private standIns = new WeakMap<Nodes, ExportedBlock>();

  /** Nested editors, such as table cells, share the visitors but not this cache. */
  visitor(getEditor: () => LexicalEditor | null): LexicalVisitor {
    const visitor: LexicalExportVisitor<RootNode, RootContent> = {
      testLexicalNode: $isRootNode,
      priority: 100,
      visitLexicalNode: ({ lexicalNode, mdastParent, actions }) => {
        if (getEditor()?.getEditorState().read($getRoot) !== lexicalNode) {
          actions.nextVisitor();
          return;
        }
        const root: Root = { type: "root", children: [] };
        // The types leave out the root, which has no parent to append it to.
        actions.appendToParent(mdastParent, root as unknown as RootContent);
        const previous = this.blocks;
        this.blocks = new Map();
        for (const child of lexicalNode.getChildren()) {
          const key = child.getKey();
          const block = previous.get(key);
          if (block?.nodes[0] === child && block.nodes.every((node) => $getNodeByKey(node.getKey()) === node)) {
            this.blocks.set(key, block);
            root.children.push(block.standIn);
            continue;
          }
          const index = root.children.length;
          actions.visit(child, root);
          if (root.children.length === index + 1) this.fresh.set(root.children[index], $withDescendants(child));
        }
      },
    };
    return visitor;
  }

  render(root: Root, state: State, render: () => string): string {
    this.restoreMovedBlocks(root);
    const native = state.handle;
    // The serializer also reads `handle.handlers`, so keep its properties.
    state.handle = Object.assign((...args: Parameters<State["handle"]>) => {
      const [node, parent]: [Nodes, ...unknown[]] = args;
      if (parent !== root) return native(...args);
      const block = this.standIns.get(node);
      if (block) {
        state.bulletLastUsed = block.bulletAfter;
        return block.markdown;
      }
      const bulletBefore = state.bulletLastUsed;
      const markdown = native(...args);
      const nodes = this.fresh.get(node);
      if (nodes && REUSABLE.has(node.type) && !hasJsx(node)) {
        const content = node as RootContent;
        const standIn = { type: node.type, children: [] } as unknown as RootContent;
        const block = { nodes, content, standIn, markdown, bulletBefore, bulletAfter: state.bulletLastUsed };
        this.blocks.set(nodes[0].getKey(), block);
        this.standIns.set(standIn, block);
      }
      return markdown;
    }, native);
    try {
      return render();
    } finally {
      state.handle = native;
    }
  }

  /** A block that no longer follows the same kind of list may need another bullet. */
  private restoreMovedBlocks(root: Root) {
    let bullet: string | undefined;
    let known = true;
    root.children = root.children.map((child) => {
      const block = this.standIns.get(child);
      const reusable = block && known && block.bulletBefore === bullet;
      known = child.type !== "list" || Boolean(reusable);
      bullet = child.type === "list" && reusable ? block.bulletAfter : undefined;
      return block && !reusable ? block.content : child;
    });
  }
}

function $withDescendants(node: LexicalNode): LexicalNode[] {
  return $isElementNode(node) ? [node, ...node.getChildren().flatMap($withDescendants)] : [node];
}

/** Exporting JSX also adds its import, which a kept block would not do. */
function hasJsx(node: Nodes): boolean {
  return node.type.startsWith("mdxJsx") || ("children" in node && node.children.some(hasJsx));
}
