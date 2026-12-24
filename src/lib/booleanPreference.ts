export interface BooleanPreference {
  get: () => boolean;
  save: (enabled: boolean) => void;
}

/** A device-local on/off choice that is off until the user turns it on. */
export function booleanPreference(key: string): BooleanPreference {
  return {
    get() {
      try {
        return localStorage.getItem(key) === "true";
      } catch {
        return false;
      }
    },
    save(enabled) {
      try {
        localStorage.setItem(key, String(enabled));
      } catch (error) {
        // The choice still applies in memory for this session.
        console.warn(`Unable to store the ${key} preference:`, error);
      }
    },
  };
}

export const pluginAutoUpdate = booleanPreference("denote-plugin-auto-update");
/** Not synced: automatic commits may publish files, so each device asks. */
export const gitCommitNewFiles = booleanPreference("denote-git-commit-new-files");
