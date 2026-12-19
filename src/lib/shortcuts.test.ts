import { describe, expect, it } from "vitest";
import {
  editorZoomShortcut,
  isClosePaneShortcut,
  isCommandPaletteShortcut,
  isDictationShortcut,
  isDictationTarget,
  isLinkShortcut,
  isNewFileShortcut,
  isNewTabShortcut,
  isFindShortcut,
  isReplaceShortcut,
  isVaultSearchShortcut,
  isSettingsShortcut,
  isSplitPaneShortcut,
  paneFocusShortcut,
} from "./shortcuts";

describe("dictation shortcut", () => {
  const controlSpace = { ctrlKey: true, metaKey: false, altKey: false, shiftKey: false, code: "Space", key: " " };
  it("uses physical Control-Space, including on macOS", () => {
    expect(isDictationShortcut(controlSpace)).toBe(true);
    expect(isDictationShortcut({ ...controlSpace, code: "Unidentified" })).toBe(true);
  });
  it("does not capture Command-Space, extra modifiers, or other keys", () => {
    for (const event of [
      { ...controlSpace, ctrlKey: false, metaKey: true },
      { ...controlSpace, altKey: true }, { ...controlSpace, shiftKey: true },
      { ...controlSpace, key: "x", code: "KeyX" },
    ]) expect(isDictationShortcut(event)).toBe(false);
  });
  it("accepts note/editor/tab and Speech controls, but never auxiliary note search or form input", () => {
    const pane = document.createElement("section");
    pane.dataset.paneId = "synthetic-pane";
    pane.innerHTML = `<div contenteditable="true"></div><button role="tab"></button>
      <input aria-label="Synthetic auxiliary input"><textarea></textarea><select></select>
      <div class="cm-panels"><div class="cm-search"><input name="search"><button>Find next</button></div></div>
      <div role="dialog"><button>Confirm</button></div>`;
    expect(isDictationTarget(pane.querySelector('[contenteditable="true"]'))).toBe(true);
    expect(isDictationTarget(pane.querySelector('[role="tab"]'))).toBe(true);
    for (const target of pane.querySelectorAll("input, textarea, select, .cm-search button, [role='dialog'] button")) {
      expect(isDictationTarget(target)).toBe(false);
    }
    const speech = document.createElement("section");
    speech.dataset.sensitiveTool = "speech";
    speech.innerHTML = "<button>Finish recording</button>";
    expect(isDictationTarget(speech.querySelector("button"))).toBe(true);
    expect(isDictationTarget(document.createElement("input"))).toBe(false);
  });
});

describe("replace shortcut", () => {
  it("uses Command-H on macOS", () => {
    expect(
      isReplaceShortcut(
        {
          ctrlKey: false,
          metaKey: true,
          altKey: false,
          shiftKey: false,
          code: "KeyH",
        },
        "MacIntel",
      ),
    ).toBe(true);
  });

  describe("find and vault search shortcuts", () => {
    const key = (modifiers: Partial<Parameters<typeof isFindShortcut>[0]>) => ({
      ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, code: "KeyF", ...modifiers,
    });

    it.each([
      ["MacIntel", { metaKey: true }, { ctrlKey: true }],
      ["Win32", { ctrlKey: true }, { metaKey: true }],
      ["Linux x86_64", { ctrlKey: true }, { metaKey: true }],
    ])("finds without Shift and searches the vault with it on %s", (platform, modifier, other) => {
      expect(isFindShortcut(key(modifier), platform)).toBe(true);
      expect(isVaultSearchShortcut(key(modifier), platform)).toBe(false);
      expect(isFindShortcut(key({ ...modifier, shiftKey: true }), platform)).toBe(false);
      expect(isVaultSearchShortcut(key({ ...modifier, shiftKey: true }), platform)).toBe(true);
      for (const extra of [other, { ...modifier, ...other }, { ...modifier, altKey: true }, { ...modifier, code: "KeyH" }]) {
        expect(isFindShortcut(key(extra), platform)).toBe(false);
        expect(isVaultSearchShortcut(key({ ...extra, shiftKey: true }), platform)).toBe(false);
      }
    });
  });

  it("supports Control-H on Windows and Linux", () => {
    expect(
      isReplaceShortcut(
        {
          ctrlKey: true,
          metaKey: false,
          altKey: false,
          shiftKey: false,
          code: "KeyH",
        },
        "Win32",
      ),
    ).toBe(true);
  });

  it("does not activate platform-specific shortcuts on the wrong OS", () => {
    expect(
      isReplaceShortcut(
        {
          ctrlKey: false,
          metaKey: true,
          altKey: false,
          shiftKey: false,
          code: "KeyH",
        },
        "Win32",
      ),
    ).toBe(false);
  });

  describe("command palette shortcut", () => {
    it("uses Command-P on macOS", () => {
      expect(
        isCommandPaletteShortcut(
          {
            ctrlKey: false,
            metaKey: true,
            altKey: false,
            shiftKey: false,
            code: "KeyP",
          },
          "MacIntel",
        ),
      ).toBe(true);
    });

    it("uses Control-P on Windows and Linux", () => {
      expect(
        isCommandPaletteShortcut(
          {
            ctrlKey: true,
            metaKey: false,
            altKey: false,
            shiftKey: false,
            code: "KeyP",
          },
          "Linux x86_64",
        ),
      ).toBe(true);
    });

    describe("new file shortcut", () => {
      it("uses Command-N on macOS and Control-N elsewhere", () => {
        const base = {
          altKey: false,
          shiftKey: false,
          code: "KeyN",
        };
        expect(
          isNewFileShortcut(
            { ...base, metaKey: true, ctrlKey: false },
            "MacIntel",
          ),
        ).toBe(true);
        expect(
          isNewFileShortcut(
            { ...base, metaKey: false, ctrlKey: true },
            "Linux x86_64",
          ),
        ).toBe(true);
      });

      describe("new tab shortcut", () => {
        it("uses Command-T on macOS and Control-T elsewhere", () => {
          const base = {
            altKey: false,
            shiftKey: false,
            code: "KeyT",
          };
          expect(
            isNewTabShortcut(
              { ...base, metaKey: true, ctrlKey: false },
              "MacIntel",
            ),
          ).toBe(true);
          expect(
            isNewTabShortcut(
              { ...base, metaKey: false, ctrlKey: true },
              "Win32",
            ),
          ).toBe(true);
        });
      });

      describe("editor zoom shortcuts", () => {
        it("supports zoom in, out, and reset on macOS", () => {
          const base = {
            ctrlKey: false,
            metaKey: true,
            altKey: false,
            shiftKey: false,
          };
          expect(
            editorZoomShortcut({ ...base, code: "Equal", shiftKey: true }, "MacIntel"),
          ).toBe("in");
          expect(editorZoomShortcut({ ...base, code: "Minus" }, "MacIntel")).toBe(
            "out",
          );
          expect(editorZoomShortcut({ ...base, code: "Digit0" }, "MacIntel")).toBe(
            "reset",
          );
        });

        it("uses Control on Windows and Linux", () => {
          expect(
            editorZoomShortcut(
              {
                ctrlKey: true,
                metaKey: false,
                altKey: false,
                shiftKey: false,
                code: "NumpadAdd",
              },
              "Win32",
            ),
          ).toBe("in");
        });

        it("uses produced keys on non-US keyboard layouts", () => {
          expect(
            editorZoomShortcut(
              {
                ctrlKey: false,
                metaKey: true,
                altKey: false,
                shiftKey: false,
                code: "BracketRight",
                key: "+",
              },
              "MacIntel",
            ),
          ).toBe("in");
          expect(
            editorZoomShortcut(
              {
                ctrlKey: false,
                metaKey: true,
                altKey: false,
                shiftKey: false,
                code: "Slash",
                key: "-",
              },
              "MacIntel",
            ),
          ).toBe("out");
          expect(
            editorZoomShortcut(
              {
                ctrlKey: false,
                metaKey: true,
                altKey: false,
                shiftKey: true,
                code: "Digit0",
                key: "0",
              },
              "MacIntel",
            ),
          ).toBe("reset");
          expect(
            editorZoomShortcut(
              {
                ctrlKey: false,
                metaKey: true,
                altKey: false,
                shiftKey: false,
                code: "Digit0",
                key: "à",
              },
              "MacIntel",
            ),
          ).toBeNull();
        });
      });
    });
  });
});

describe("settings shortcut", () => {
  const event = (
    overrides: Partial<{
      ctrlKey: boolean;
      metaKey: boolean;
      altKey: boolean;
      shiftKey: boolean;
      code: string;
      key: string;
    }>,
  ) => ({
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    code: "Comma",
    key: ",",
    ...overrides,
  });

  it("uses Command-comma on macOS and Control-comma elsewhere", () => {
    expect(isSettingsShortcut(event({ metaKey: true }), "MacIntel")).toBe(true);
    expect(isSettingsShortcut(event({ ctrlKey: true }), "Win32")).toBe(true);
  });

  it("rejects the wrong or additional modifiers", () => {
    expect(isSettingsShortcut(event({ metaKey: true }), "Win32")).toBe(false);
    expect(
      isSettingsShortcut(event({ metaKey: true, shiftKey: true }), "MacIntel"),
    ).toBe(false);
  });
});

describe("pane shortcuts", () => {
  const event = (
    overrides: Partial<{
      ctrlKey: boolean;
      metaKey: boolean;
      altKey: boolean;
      shiftKey: boolean;
      code: string;
    }>,
  ) => ({
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    code: "Backslash",
    ...overrides,
  });

  it("splits panes with the primary modifier and backslash", () => {
    expect(isSplitPaneShortcut(event({ metaKey: true }), "MacIntel")).toBe(true);
    expect(isSplitPaneShortcut(event({ ctrlKey: true }), "Win32")).toBe(true);
    expect(isSplitPaneShortcut(event({ metaKey: true }), "Win32")).toBe(false);
    expect(
      isSplitPaneShortcut(event({ ctrlKey: true, shiftKey: true }), "Win32"),
    ).toBe(false);
  });

  it("closes panes with the shifted split shortcut", () => {
    expect(
      isClosePaneShortcut(event({ metaKey: true, shiftKey: true }), "MacIntel"),
    ).toBe(true);
    expect(isClosePaneShortcut(event({ ctrlKey: true }), "Win32")).toBe(false);
  });

  it("focuses panes by index and by direction", () => {
    expect(
      paneFocusShortcut(
        event({ metaKey: true, altKey: true, code: "Digit3" }),
        "MacIntel",
      ),
    ).toEqual({ kind: "index", index: 2 });
    expect(
      paneFocusShortcut(
        event({ ctrlKey: true, shiftKey: true, code: "Digit3" }),
        "Win32",
      ),
    ).toEqual({ kind: "index", index: 2 });
    expect(
      paneFocusShortcut(event({ code: "F6" }), "Win32"),
    ).toEqual({ kind: "step", direction: 1 });
    expect(
      paneFocusShortcut(event({ code: "F6", shiftKey: true }), "Win32"),
    ).toEqual({ kind: "step", direction: -1 });
    expect(
      paneFocusShortcut(event({ ctrlKey: true, code: "Digit1" }), "Win32"),
    ).toBeNull();
    expect(
      paneFocusShortcut(
        event({ ctrlKey: true, altKey: true, code: "Digit3" }),
        "Win32",
      ),
    ).toBeNull();
    expect(
      paneFocusShortcut(
        event({ ctrlKey: true, shiftKey: true, code: "Digit5" }),
        "Win32",
      ),
    ).toBeNull();
  });
});

describe("link shortcut", () => {
  const key = { altKey: false, shiftKey: false, code: "KeyK", key: "k" };
  it("uses Command-K on macOS and Ctrl-K elsewhere", () => {
    expect(isLinkShortcut({ ...key, metaKey: true, ctrlKey: false }, "MacIntel")).toBe(true);
    expect(isLinkShortcut({ ...key, metaKey: false, ctrlKey: true }, "MacIntel")).toBe(false);
    expect(isLinkShortcut({ ...key, metaKey: false, ctrlKey: true }, "Win32")).toBe(true);
    expect(isLinkShortcut({ ...key, metaKey: false, ctrlKey: true, shiftKey: true }, "Win32")).toBe(false);
  });
});
