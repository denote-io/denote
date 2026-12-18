export interface ShortcutEvent {
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  code: string;
  key?: string;
}

export const DEFAULT_DICTATION_SHORTCUT: ShortcutEvent = {
  ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, code: "Space", key: " ",
};

export function isDictationShortcut(event: ShortcutEvent, shortcut = DEFAULT_DICTATION_SHORTCUT): boolean {
  const code = event.code && event.code !== "Unidentified" ? event.code :
    event.key === " " ? "Space" : /^[a-z]$/i.test(event.key ?? "") ? `Key${event.key?.toUpperCase()}` :
    /^[0-9]$/.test(event.key ?? "") ? `Digit${event.key}` : event.key;
  return event.ctrlKey === shortcut.ctrlKey && event.metaKey === shortcut.metaKey &&
    event.altKey === shortcut.altKey && event.shiftKey === shortcut.shiftKey && code === shortcut.code;
}

export function isDictationTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  if (target.closest("[data-speech-shortcut-setting]")) return false;
  if (target.closest('[data-sensitive-tool="speech"]')) return true;
  return Boolean(target.closest("[data-pane-id]") && !target.closest(
    "input, textarea, select, dialog, [role='dialog'], [role='search'], [role='searchbox'], [role='combobox'], [role='menu'], .cm-panels, .cm-tooltip",
  ));
}

export function isReplaceShortcut(
  event: ShortcutEvent,
  platform: string,
): boolean {
  const isMac = /Mac|iPhone|iPad|iPod/i.test(platform);
  return isMac
    ? event.metaKey &&
        !event.altKey &&
        !event.ctrlKey &&
        !event.shiftKey &&
        event.code === "KeyH"
    : event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey &&
        event.code === "KeyH";
}

export function isFindShortcut(event: ShortcutEvent, platform: string): boolean {
  return isFindKey(event, platform) && !event.shiftKey;
}

export function isVaultSearchShortcut(event: ShortcutEvent, platform: string): boolean {
  return isFindKey(event, platform) && event.shiftKey;
}

function isFindKey(event: ShortcutEvent, platform: string): boolean {
  const isMac = /Mac|iPhone|iPad|iPod/i.test(platform);
  return event.metaKey === isMac && event.ctrlKey === !isMac &&
    !event.altKey && event.code === "KeyF";
}

export function isCommandPaletteShortcut(
  event: ShortcutEvent,
  platform: string,
): boolean {
  const isMac = /Mac|iPhone|iPad|iPod/i.test(platform);
  return isMac
    ? event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        event.code === "KeyP"
    : event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey &&
        event.code === "KeyP";
}

export function isSettingsShortcut(
  event: ShortcutEvent,
  platform: string,
): boolean {
  return (
    hasPrimaryModifier(event, platform) &&
    !event.altKey &&
    !event.shiftKey &&
    (event.key === "," || event.code === "Comma")
  );
}

export type EditorZoomShortcut = "in" | "out" | "reset";

export function editorZoomShortcut(
  event: ShortcutEvent,
  platform: string,
): EditorZoomShortcut | null {
  const isMac = /Mac|iPhone|iPad|iPod/i.test(platform);
  const primaryModifier = isMac
    ? event.metaKey && !event.ctrlKey
    : event.ctrlKey && !event.metaKey;
  if (!primaryModifier || event.altKey) {
    return null;
  }
  if (event.key && event.key !== "Unidentified") {
    if (event.key === "+" || event.key === "=") {
      return "in";
    }
    if (event.key === "-") {
      return "out";
    }
    if (event.key === "0") {
      return "reset";
    }
    return null;
  }
  if (event.code === "Equal" || event.code === "NumpadAdd") {
    return "in";
  }
  if (
    !event.shiftKey &&
    (event.code === "Minus" || event.code === "NumpadSubtract")
  ) {
    return "out";
  }
  if (
    !event.shiftKey &&
    (event.code === "Digit0" || event.code === "Numpad0")
  ) {
    return "reset";
  }
  return null;
}

export function isNewFileShortcut(
  event: ShortcutEvent,
  platform: string,
): boolean {
  const isMac = /Mac|iPhone|iPad|iPod/i.test(platform);
  return isMac
    ? event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        event.code === "KeyN"
    : event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey &&
        event.code === "KeyN";
}

export function isNewTabShortcut(
  event: ShortcutEvent,
  platform: string,
): boolean {
  const isMac = /Mac|iPhone|iPad|iPod/i.test(platform);
  return isMac
    ? event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.shiftKey &&
        event.code === "KeyT"
    : event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !event.shiftKey &&
        event.code === "KeyT";
}

export function isLinkShortcut(
  event: ShortcutEvent,
  platform: string,
): boolean {
  return (
    hasPrimaryModifier(event, platform) &&
    !event.altKey &&
    !event.shiftKey &&
    (event.code === "KeyK" || event.key?.toLowerCase() === "k")
  );
}

function hasPrimaryModifier(event: ShortcutEvent, platform: string): boolean {
  const isMac = /Mac|iPhone|iPad|iPod/i.test(platform);
  return isMac
    ? event.metaKey && !event.ctrlKey
    : event.ctrlKey && !event.metaKey;
}

export function isSplitPaneShortcut(
  event: ShortcutEvent,
  platform: string,
): boolean {
  return (
    hasPrimaryModifier(event, platform) &&
    !event.altKey &&
    !event.shiftKey &&
    event.code === "Backslash"
  );
}

export function isClosePaneShortcut(
  event: ShortcutEvent,
  platform: string,
): boolean {
  return (
    hasPrimaryModifier(event, platform) &&
    !event.altKey &&
    event.shiftKey &&
    event.code === "Backslash"
  );
}

export type PaneFocusShortcut =
  | { kind: "index"; index: number }
  | { kind: "step"; direction: -1 | 1 };

export function paneFocusShortcut(
  event: ShortcutEvent,
  platform: string,
): PaneFocusShortcut | null {
  if (
    event.code === "F6" &&
    !event.ctrlKey &&
    !event.metaKey &&
    !event.altKey
  ) {
    return { kind: "step", direction: event.shiftKey ? -1 : 1 };
  }
  const isMac = /Mac|iPhone|iPad|iPod/i.test(platform);
  if (
    !hasPrimaryModifier(event, platform) ||
    (isMac ? !event.altKey || event.shiftKey : event.altKey || !event.shiftKey)
  ) {
    return null;
  }
  const digit = /^Digit([1-4])$/.exec(event.code);
  if (digit) {
    return { kind: "index", index: Number(digit[1]) - 1 };
  }
  if (isMac && (event.code === "ArrowRight" || event.code === "ArrowDown")) {
    return { kind: "step", direction: 1 };
  }
  if (isMac && (event.code === "ArrowLeft" || event.code === "ArrowUp")) {
    return { kind: "step", direction: -1 };
  }
  return null;
}
