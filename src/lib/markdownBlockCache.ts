import type { Root } from "mdast";
import type { State } from "mdast-util-to-markdown";

interface SerializedBlock {
  markdown: string;
  bulletLastUsed: string | undefined;
}

/**
 * Reuses the serialized text of unchanged top-level blocks between exports.
 * These block types depend only on their own content and the previous list's
 * bullet, so both form the key. Only blocks from the latest export are kept.
 */
export class MarkdownBlockCache {
  private blocks = new Map<string, SerializedBlock>();

  render(root: Root, state: State, render: () => string): string {
    const previous = this.blocks;
    const current = new Map<string, SerializedBlock>();
    const native = state.handle;
    // The serializer also reads `handle.handlers`, so keep its properties.
    state.handle = Object.assign((...args: Parameters<State["handle"]>) => {
      const [node, parent, context, info] = args;
      if (parent !== root || !["paragraph", "heading", "list"].includes(node.type)) {
        return native(node, parent, context, info);
      }
      const key = `${state.bulletLastUsed ?? ""}\u0000${JSON.stringify(node)}`;
      const cached = current.get(key) ?? previous.get(key);
      if (cached) {
        current.set(key, cached);
        state.bulletLastUsed = cached.bulletLastUsed;
        return cached.markdown;
      }
      const markdown = native(node, parent, context, info);
      current.set(key, { markdown, bulletLastUsed: state.bulletLastUsed });
      return markdown;
    }, native);
    try {
      return render();
    } finally {
      state.handle = native;
      this.blocks = current;
    }
  }
}
