import { realmPlugin, rootEditor$ } from "@mdxeditor/editor";
import {
  $getRoot,
  $isElementNode,
  HISTORY_MERGE_TAG,
  type Klass,
  type LexicalEditor,
  type LexicalNode,
} from "lexical";

interface NewTransform {
  type: string;
  listener: (node: LexicalNode) => void;
}

/**
 * Lexical marks every node of a type dirty when a transform for it is
 * registered, so the transform also sees the nodes that already exist. Plugins
 * register about ten of them while a note opens. In a long note that renders
 * and exports the whole text again. Running each new transform on those nodes
 * directly, all in one update, only touches the nodes it changes.
 */
export function batchNodeTransforms(editor: LexicalEditor): void {
  const register = editor.registerNodeTransform;
  let added: NewTransform[] = [];

  const run = () => {
    const transforms = added;
    added = [];
    if (transforms.length === 0) return;
    editor.update(() => {
      // Undo goes back to the first update history sees. That has to be the note
      // as it opened, also when no transform changes anything.
      $getRoot().markDirty();
      const nodes: LexicalNode[] = [];
      const collect = (node: LexicalNode) => {
        if ($isElementNode(node)) node.getChildren().forEach(collect);
        nodes.push(node);
      };
      collect($getRoot());
      for (const { type, listener } of transforms) {
        for (const node of nodes) {
          if (node.getType() !== type) continue;
          const latest = node.isAttached() ? node.getLatest() : null;
          if (latest) listener(latest);
        }
      }
    }, { tag: HISTORY_MERGE_TAG });
  };

  editor.registerNodeTransform = <T extends LexicalNode>(
    klass: Klass<T>,
    listener: (node: T) => void,
  ) => {
    // A replaced class runs its transforms on another type as well.
    if (editor._nodes.get(klass.getType())?.replaceWithKlass) {
      return register.call(editor, klass as Klass<LexicalNode>, listener as NewTransform["listener"]);
    }
    const update = editor.update;
    let marksNodes = false;
    let unregister: () => void;
    editor.update = () => { marksNodes = true; };
    try {
      unregister = register.call(editor, klass as Klass<LexicalNode>, listener as NewTransform["listener"]);
    } finally {
      editor.update = update;
    }
    if (!marksNodes) return unregister;
    const transform = { type: klass.getType(), listener: listener as NewTransform["listener"] };
    if (added.length === 0) queueMicrotask(run);
    added.push(transform);
    return () => {
      added = added.filter((item) => item !== transform);
      unregister();
    };
  };
}

export const nodeTransformBatchPlugin = realmPlugin({
  postInit(realm) {
    const editor = realm.getValue(rootEditor$);
    if (editor) batchNodeTransforms(editor);
  },
});
