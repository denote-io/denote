import { getCurrentWindow } from "@tauri-apps/api/window";

import type { ExternalFileDropEvent } from "../components/FileTree";

/** Where files added to a vault folder come from. */
export type FolderImportSource = "clipboard" | "picker" | "drop";

/**
 * The name for an image pasted from the clipboard, in local time. The host
 * appends the extension of the image format it saves.
 */
export function pastedImageName(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `Pasted image ${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )} ${pad(date.getHours())}.${pad(date.getMinutes())}.${pad(date.getSeconds())}`;
}

/**
 * Forwards operating-system file drags over the main window in CSS pixels.
 * The dropped paths stay with the host; only the position reaches the tree.
 */
export function subscribeExternalFileDrops(
  listener: (event: ExternalFileDropEvent) => void,
): () => void {
  const appWindow = getCurrentWindow();
  if (typeof appWindow.onDragDropEvent !== "function") {
    return () => {};
  }
  let disposed = false;
  let unlisten: (() => void) | undefined;
  void appWindow
    .onDragDropEvent(({ payload }) => {
      if (payload.type === "leave") {
        listener({ type: "leave" });
        return;
      }
      if (payload.type === "enter" || payload.type === "over" || payload.type === "drop") {
        const scale = window.devicePixelRatio || 1;
        listener({
          type: payload.type === "drop" ? "drop" : "over",
          clientX: payload.position.x / scale,
          clientY: payload.position.y / scale,
        });
      }
    })
    .then((cleanup) => {
      if (disposed) {
        cleanup();
      } else {
        unlisten = cleanup;
      }
    })
    .catch((error: unknown) => {
      console.error("Unable to listen for dropped files:", error);
    });
  return () => {
    disposed = true;
    unlisten?.();
  };
}
