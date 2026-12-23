import { activeEditor$, linkDialogState$, realmPlugin } from "@mdxeditor/editor";
import { $getSelection, $isRangeSelection } from "lexical";

/** Suggests the selected text as the title of a new link. */
export const linkTitlePlugin = realmPlugin({
  init(realm) {
    realm.sub(linkDialogState$, (state) => {
      if (
        state.type !== "edit" ||
        state.initialUrl !== "" ||
        state.title !== "" ||
        state.linkNodeKey !== ""
      ) {
        return;
      }
      const title = realm.getValue(activeEditor$)?.getEditorState().read(() => {
        const selection = $getSelection();
        return $isRangeSelection(selection) ? selection.getTextContent() : "";
      }).replace(/\s+/g, " ").trim();
      if (title) {
        // Publishing now would let the untitled state reach the dialog last.
        queueMicrotask(() => {
          if (realm.getValue(linkDialogState$) === state) {
            realm.pub(linkDialogState$, { ...state, title });
          }
        });
      }
    });
  },
});
