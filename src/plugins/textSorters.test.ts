import { describe, expect, it } from "vitest";
import type { DocumentBatch, FileNode } from "../types";
import { appendText, sameTextSorterDestination, textSorterVault, verifyTextSorterEdit } from "./textSorters";

const node = (path: string, kind: FileNode["kind"]): FileNode => ({
  path, name: path.split("/").pop()!, kind, children: [], size: 0,
  modifiedAt: null, bookmarked: false, pinned: false,
});

describe("textSorterVault", () => {
  it("sends folders and bounded note starts, including notes not indexed yet", () => {
    const batch = {
      documents: [{ path: "Finance/Rent.md", title: "Rent", content: `---\ntags: x\n---\n${"é".repeat(5_000)}` }],
    } as unknown as DocumentBatch;
    const vault = textSorterVault(
      [node("Finance", "folder"), node("Finance/Rent.md", "markdown"), node("Finance/New.md", "markdown"), node("a.png", "image")],
      batch,
    );
    expect(vault.folders).toEqual(["Finance"]);
    expect(vault.notes.map(({ path, title }) => [path, title])).toEqual([
      ["Finance/Rent.md", "Rent"],
      ["Finance/New.md", "New"],
    ]);
    expect(new TextEncoder().encode(vault.notes[0].excerpt).byteLength).toBeLessThanOrEqual(4_096);
    expect(vault.notes[0].excerpt.startsWith("é")).toBe(true);
  });
});

describe("verifyTextSorterEdit", () => {
  const inbox = "One\n\n---\n\nTwo\nlines\n";

  it("accepts added separators, a new text, and a new order", () => {
    expect(verifyTextSorterEdit(inbox, `${inbox}\n---\n\nThree\n`, { type: "capture", text: "Three" })).toBe(true);
    expect(verifyTextSorterEdit(inbox, "Two\nlines\n\n---\n\nOne\n", { type: "arrange" })).toBe(true);
    expect(verifyTextSorterEdit(inbox, "One\n", { type: "remove", blurbId: "a" })).toBe(true);
    expect(verifyTextSorterEdit("", "```\na\n```\n", { type: "capture", text: "```\na" })).toBe(true);
  });

  it("rejects lost, changed, or invented text", () => {
    expect(verifyTextSorterEdit(inbox, "One\n\n---\n\nThree\n", { type: "capture", text: "Three" })).toBe(false);
    expect(verifyTextSorterEdit(inbox, inbox, { type: "capture", text: "Three" })).toBe(false);
    expect(verifyTextSorterEdit(inbox, "One\n", { type: "arrange" })).toBe(false);
    expect(verifyTextSorterEdit(inbox, "Other\n", { type: "remove", blurbId: "a" })).toBe(false);
    expect(verifyTextSorterEdit(inbox, `${inbox}\n`, { type: "assign", blurbId: "a", category: null, subcategory: null })).toBe(false);
  });
});

it("appends below existing text and starts an empty note cleanly", () => {
  expect(appendText("", "New")).toBe("New\n");
  expect(appendText("Old\n\n\n", "New")).toBe("Old\n\nNew\n");
});

it("allows another free name but never another place", () => {
  const create = (path: string) => ({ path, create: true });
  expect(sameTextSorterDestination(create("A/x.md"), create("A/x 2.md"))).toBe(true);
  expect(sameTextSorterDestination(create("A/x.md"), create("B/x.md"))).toBe(false);
  expect(sameTextSorterDestination(create("A/x.md"), { path: "A/x.md", create: false })).toBe(false);
});
