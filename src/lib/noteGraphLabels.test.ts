// @vitest-environment node

import { describe, expect, it } from "vitest";
import { placeNoteGraphLabels } from "./noteGraphLabels";

function candidate(id: string, x: number, y: number, title = id) {
  return { id, title, x, y, radius: 6 };
}

describe("note graph labels", () => {
  it("hides a label that would overlap an earlier one", () => {
    const labels = placeNoteGraphLabels([
      candidate("Garden plan", 100, 100),
      candidate("Reading list", 120, 106),
      candidate("Recipes", 100, 140),
    ]);

    expect(labels.map(({ id }) => id)).toEqual(["Garden plan", "Recipes"]);
  });

  it("keeps labels that sit side by side without touching", () => {
    const labels = placeNoteGraphLabels([
      candidate("Home", 100, 100),
      candidate("Workshop", 200, 100),
    ]);

    expect(labels).toHaveLength(2);
  });

  it("starts each label beside its dot and shortens long titles", () => {
    const [label] = placeNoteGraphLabels([
      candidate("a", 100, 100, "A very long note title about paper gliders"),
    ]);

    expect(label.text).toBe("A very long note titl…");
    expect(label.x).toBe(111);
    expect(label.width).toBeGreaterThan(0);
  });

  it("reserves more width for full-width characters", () => {
    const [latin] = placeNoteGraphLabels([candidate("a", 0, 0, "abcd")]);
    const [wide] = placeNoteGraphLabels([candidate("a", 0, 0, "ノート集")]);

    expect(wide.width).toBeGreaterThan(latin.width);
  });
});
