import type { ImportPoint } from "@mdxeditor/editor";
import { $isElementNode, type ElementNode, type LexicalNode } from "lexical";

/** Whether imported Markdown goes into a node, not to the caret through MDXEditor's import point. */
export function $isElementParent(parent: LexicalNode | ImportPoint): parent is ElementNode {
  return $isElementNode(parent as LexicalNode);
}
