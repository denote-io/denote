import { describe, expect, it } from "vitest";
import {
  changeLines, chatMarkdown, chatNotePath, chatTitle, citationParts, locateSelection, usageLabel, withoutChangeBlocks,
  type AssistantSource,
} from "./assistant";

const source: AssistantSource = { path: "Plans/Trip.md", title: "Trip", heading: "Budget", startLine: 4, endLine: 6 };

describe("assistant text helpers", () => {
  it("links only citations that have a source", () => {
    expect(citationParts("Two days [1], maybe three [2] or [0].", [source]))
      .toEqual(["Two days ", { number: 1, source }, ", maybe three [2] or [0]."]);
  });

  it("separates the explanation from proposed changes, also while they are streaming", () => {
    const answer = "I shortened it.\n\n=== EDIT Trip.md\n<<<<<<< SEARCH\nlong\n=======\nshort\n>>>>>>> END\nDone.";
    expect(withoutChangeBlocks(answer)).toEqual({ prose: "I shortened it.\n\nDone.", hasChanges: true });
    expect(withoutChangeBlocks(answer.slice(0, 60)).prose).toBe("I shortened it.");
    expect(withoutChangeBlocks("Plain answer").hasChanges).toBe(false);
  });

  it("finds the Markdown source of a rich editor selection", () => {
    const content = "# Trip\n\nFirst **bold** day\n\n- Pack [bag](bag.md)\n- Leave\n";
    expect(locateSelection(content, "First bold day")).toEqual({ text: "First **bold** day", startLine: 3 });
    expect(locateSelection(content, "bold day\nPack bag")).toEqual({
      text: "First **bold** day\n\n- Pack [bag](bag.md)", startLine: 3,
    });
    expect(locateSelection(content, "missing")).toBeNull();
    expect(locateSelection(content, "  \n")).toBeNull();
    expect(locateSelection("same\n\nsame", "same")).toBeNull();
  });

  it("shows added, removed, and hidden lines", () => {
    const before = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"].join("\n");
    const lines = changeLines(before, before.replace("a", "A").replace("j", "J"));
    expect(lines.filter((line) => line.kind !== "context")).toEqual([
      { kind: "removed", text: "a" }, { kind: "added", text: "A" }, { kind: "gap", text: "" },
      { kind: "removed", text: "j" }, { kind: "added", text: "J" },
    ]);
  });

  it("names and exports a chat without replacing a note", () => {
    const title = chatTitle("What/when: is the trip?\nMore detail");
    expect(title).toBe("What/when: is the trip?");
    const taken = new Set(["What when is the trip.md"]);
    expect(chatNotePath(title, (path) => taken.has(path))).toBe("What when is the trip 2.md");
    expect(chatNotePath("???", () => false)).toBe("Chat.md");
    expect(chatMarkdown(title, [
      { role: "user", text: "When?", mode: "answer" },
      { role: "assistant", text: "Soon [1].", mode: "answer", sources: [source] },
    ])).toBe(`# ${title}\n\n## When?\n\nSoon [1].\n\n1. Plans/Trip.md, Budget, lines 4 to 6\n`);
  });

  it("shows only the usage that is known", () => {
    expect(usageLabel({ inputTokens: 1200, outputTokens: 30, cost: null })).toBe(`${(1200).toLocaleString()} tokens in, 30 tokens out`);
    expect(usageLabel({ inputTokens: null, outputTokens: null, cost: 0.00001 })).toBe("less than $0.0001");
    expect(usageLabel(undefined)).toBe("");
  });
});
