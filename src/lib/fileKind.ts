import type { FileNode } from "../types";

export function kindFromPath(path: string): Exclude<FileNode["kind"], "folder"> {
  const extension = path.split(".").slice(-1)[0]?.toLocaleLowerCase();
  if (extension === "md" || extension === "markdown" || extension === "mdx") {
    return "markdown";
  }
  if (extension === "txt") {
    return "text";
  }
  if (
    ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif"].includes(
      extension,
    )
  ) {
    return "image";
  }
  if (extension === "pdf") {
    return "pdf";
  }
  return "file";
}
