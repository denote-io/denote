import { notifySyncPreferenceChanged } from "./syncPreferences";

const STORAGE_KEY = "denote-show-dotfiles";
const VAULT_STORAGE_KEY = "denote-vault-dotfiles";

/** Vault path to its own choice. Vaults without an entry follow the global setting. */
export type VaultDotfileSettings = Readonly<Record<string, boolean>>;

export function getShowDotfiles(): boolean {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored !== "false";
  } catch {
    return true;
  }
}

export function saveShowDotfiles(showDotfiles: boolean): boolean {
  localStorage.setItem(STORAGE_KEY, String(showDotfiles));
  notifySyncPreferenceChanged(STORAGE_KEY);
  return showDotfiles;
}

export function getVaultDotfileSettings(): VaultDotfileSettings {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(VAULT_STORAGE_KEY) ?? "{}");
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"),
    );
  } catch (error) {
    console.error("Unable to read per-vault dotfile settings:", error);
    return {};
  }
}

/** A null choice removes the vault override. */
export function saveVaultDotfileSetting(
  vaultPath: string,
  showDotfiles: boolean | null,
): VaultDotfileSettings {
  const { [vaultPath]: _previous, ...others } = getVaultDotfileSettings();
  const next = showDotfiles === null ? others : { ...others, [vaultPath]: showDotfiles };
  localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(next));
  return next;
}

export function isDotEntry(name: string): boolean {
  return name.startsWith(".");
}

export function isHiddenPath(path: string): boolean {
  return path.split("/").some(isDotEntry);
}

/** Code projects always show their dot entries, and any folder that leads to them. */
export function isDotEntryVisible(
  path: string,
  showDotfiles: boolean,
  projectPaths: readonly string[],
): boolean {
  return (
    showDotfiles ||
    projectPaths.some(
      (root) =>
        root === "" ||
        path === root ||
        path.startsWith(`${root}/`) ||
        root.startsWith(`${path}/`),
    )
  );
}
