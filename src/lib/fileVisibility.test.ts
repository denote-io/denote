import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  getShowDotfiles,
  getVaultDotfileSettings,
  saveShowDotfiles,
  saveVaultDotfileSetting,
} from "./fileVisibility";

describe("file visibility preference", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("shows dotfiles by default and persists changes", () => {
    expect(getShowDotfiles()).toBe(true);
    expect(saveShowDotfiles(false)).toBe(false);
    expect(getShowDotfiles()).toBe(false);
    expect(saveShowDotfiles(true)).toBe(true);
    expect(getShowDotfiles()).toBe(true);
  });

  it("uses the default when storage cannot be read", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage unavailable");
    });

    expect(getShowDotfiles()).toBe(true);
  });

  it("uses the default for an invalid stored value", () => {
    localStorage.setItem("denote-show-dotfiles", "invalid");
    expect(getShowDotfiles()).toBe(true);
  });

  it("surfaces write errors without changing the stored preference", () => {
    const setItem = vi
      .spyOn(Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw new Error("storage unavailable");
      });

    expect(() => saveShowDotfiles(false)).toThrow("storage unavailable");
    expect(setItem).toHaveBeenCalled();
  });

  it("stores and removes a choice for one vault", () => {
    expect(saveVaultDotfileSetting("/vault-a", false)).toEqual({ "/vault-a": false });
    saveVaultDotfileSetting("/vault-b", true);
    expect(saveVaultDotfileSetting("/vault-a", null)).toEqual({ "/vault-b": true });
    expect(getVaultDotfileSettings()).toEqual({ "/vault-b": true });
    expect(getShowDotfiles()).toBe(true);
  });
});
