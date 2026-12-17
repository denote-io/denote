import { describe, expect, it } from "vitest";

import { pastedImageName } from "./folderImport";

describe("pastedImageName", () => {
  it("names a pasted image with its local time and no path separators", () => {
    const name = pastedImageName(new Date(2026, 0, 5, 9, 4, 3));

    expect(name).toBe("Pasted image 2026-01-05 09.04.03");
    expect(name).not.toMatch(/[/\\:]/);
  });
});
