const STORAGE_KEY = "denote-link-updates";

export const LINK_UPDATE_MODES = ["ask", "always", "never"] as const;
/** What to do with links to a note that was moved or renamed. */
export type LinkUpdateMode = (typeof LINK_UPDATE_MODES)[number];

export function getLinkUpdateMode(): LinkUpdateMode {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return LINK_UPDATE_MODES.find((mode) => mode === stored) ?? "ask";
  } catch {
    return "ask";
  }
}

export function saveLinkUpdateMode(mode: LinkUpdateMode): void {
  localStorage.setItem(STORAGE_KEY, mode);
}
