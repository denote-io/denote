import {
  $isDirectiveNode,
  ButtonOrDropdownButton,
  editorInFocus$,
  iconComponentFor$,
  insertDirective$,
  NestedLexicalEditor,
  rootEditor$,
  Select,
  type DirectiveDescriptor,
} from "@mdxeditor/editor";
import { useCellValues, usePublisher } from "@mdxeditor/gurx";
import type { LexicalNode } from "lexical";
import type { ContainerDirective } from "mdast-util-directive";
import { ALERT_TYPES, isAlertType } from "../lib/githubMarkdown";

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
        setTimeout(() => rootEditor?.update(() => callout.getLatest().select()), 80);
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
