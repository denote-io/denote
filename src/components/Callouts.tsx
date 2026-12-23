import {
  $isDirectiveNode,
  addComposerChild$,
  ButtonOrDropdownButton,
  editorInFocus$,
  iconComponentFor$,
  insertDirective$,
  NestedLexicalEditor,
  realmPlugin,
  rootEditor$,
  Select,
  type DirectiveDescriptor,
  type DirectiveNode,
  type Realm,
} from "@mdxeditor/editor";
import { useCellValues, usePublisher } from "@mdxeditor/gurx";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $isQuoteNode } from "@lexical/rich-text";
import { mergeRegister } from "@lexical/utils";
import {
  $addUpdateTag,
  $getSelection,
  $insertNodes,
  $isParagraphNode,
  $isRangeSelection,
  COMMAND_PRIORITY_CRITICAL,
  COMMAND_PRIORITY_HIGH,
  KEY_ENTER_COMMAND,
  PASTE_COMMAND,
  PASTE_TAG,
  type LexicalEditor,
  type LexicalNode,
} from "lexical";
import type { ContainerDirective } from "mdast-util-directive";
import { useEffect } from "react";
import { ALERT_TYPES, isAlertType } from "../lib/githubMarkdown";
import { calloutsToDirectives, markdownEditorSource } from "../lib/markdown";
import { $importSource } from "../lib/richSourcePatch";

const label = (type: string) => type.charAt(0).toUpperCase() + type.slice(1);
const ITEMS = ALERT_TYPES.map((type) => ({ value: type, label: label(type) }));

export const calloutDescriptor: DirectiveDescriptor = {
  name: "callout",
  attributes: [],
  hasChildren: true,
  testNode: (node) => isAlertType(node.name),
  Editor: ({ mdastNode }) => (
    <div
      className={`denote-callout denote-callout--${mdastNode.name}`}
      role="note"
      aria-label={label(mdastNode.name)}
      data-label={label(mdastNode.name)}
    >
      <NestedLexicalEditor<ContainerDirective>
        block
        contentEditableProps={{ "aria-label": `${label(mdastNode.name)} text` }}
        getContent={(node) => node.children}
        getUpdatedMdastNode={(node, children) =>
          ({ ...node, children: children as ContainerDirective["children"] })}
      />
    </div>
  ),
};

export function $isCallout(node: LexicalNode | null | undefined): boolean {
  return $isDirectiveNode(node) && isAlertType(node.getMdastNode().name);
}

/** Moves the caret into a callout once it is drawn, which can replace the node. */
function focusCallout(editor: LexicalEditor, callout: DirectiveNode): void {
  setTimeout(() => editor.update(() => {
    if (callout.isAttached()) callout.getLatest().select();
  }), 80);
}

export function ChangeCalloutType() {
  const [focused, rootEditor] = useCellValues(editorInFocus$, rootEditor$);
  const callout = focused?.rootNode;
  if (!$isDirectiveNode(callout)) return null;
  return (
    <Select
      value={callout.getMdastNode().name}
      onChange={(name) => {
        rootEditor?.update(() => callout.setMdastNode({ ...callout.getMdastNode(), name }));
        // The change closes the list, which takes the focus out of the callout.
        if (rootEditor) focusCallout(rootEditor, callout);
      }}
      triggerTitle="Select callout type"
      placeholder="Callout type"
      items={ITEMS}
    />
  );
}

export function InsertCallout() {
  const insertDirective = usePublisher(insertDirective$);
  const [iconFor] = useCellValues(iconComponentFor$);
  return (
    <ButtonOrDropdownButton
      title="Insert callout"
      onChoose={(name) => insertDirective({ type: "containerDirective", name })}
      items={ITEMS}
    >
      {iconFor("admonition")}
    </ButtonOrDropdownButton>
  );
}

/** The callouts and other blocks in pasted Markdown. Null when it has no callout. */
function $pastedCallouts(realm: Realm, text: string): LexicalNode[] | null {
  const source = text.replace(/\r\n?/g, "\n");
  if (calloutsToDirectives(source) === source) return null;
  try {
    return $importSource(realm, markdownEditorSource(source));
  } catch (error) {
    console.warn("The pasted Markdown has syntax that Rich mode cannot show. Pasting it as text.", error);
    return null;
  }
}

/** Replaces a line such as `> [!NOTE]` with an empty callout. */
function $replaceTypedCallout(realm: Realm, editor: LexicalEditor): boolean {
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || !selection.isCollapsed()) return false;
  const block = selection.anchor.getNode().getTopLevelElement();
  if (!$isQuoteNode(block) && !$isParagraphNode(block)) return false;
  const text = block.getTextContent();
  if (text.includes("\n")) return false;
  const line = $isQuoteNode(block) ? `> ${text}` : text;
  const source = calloutsToDirectives(line);
  if (source === line) return false;
  const [callout] = $importSource(realm, source);
  if (!$isDirectiveNode(callout)) return false;
  block.replace(callout);
  callout.selectNext();
  focusCallout(editor, callout);
  return true;
}

/** Shows callouts that are pasted or typed as Markdown in Rich mode. */
export const calloutInputPlugin = realmPlugin({
  init(realm) {
    realm.pub(addComposerChild$, () => {
      const [editor] = useLexicalComposerContext();
      useEffect(() => mergeRegister(
        editor.registerCommand(PASTE_COMMAND, (event) => {
          const data = "clipboardData" in event ? event.clipboardData : null;
          if (!data || data.files?.length || data.getData("application/x-lexical-editor")) return false;
          if (!$isRangeSelection($getSelection())) return false;
          const nodes = $pastedCallouts(realm, data.getData("text/plain"));
          if (!nodes) return false;
          event.preventDefault();
          $addUpdateTag(PASTE_TAG);
          $insertNodes(nodes);
          return true;
        }, COMMAND_PRIORITY_HIGH),
        editor.registerCommand(KEY_ENTER_COMMAND, (event) => {
          if (event?.isComposing || !$replaceTypedCallout(realm, editor)) return false;
          event?.preventDefault();
          return true;
        }, COMMAND_PRIORITY_CRITICAL),
      ), [editor]);
      return null;
    });
  },
});
