import { describe, expect, it, vi } from "vitest";
import { AttachmentHistory } from "./attachmentHistory";

const file = new File(["mock"], "a & b.png", { type: "image/png" });
const source = "assets/a & b.png";

function setup() {
  const calls: string[] = [];
  const discard = vi.fn(async () => { calls.push("discard"); });
  const restore = vi.fn(async () => { calls.push("restore"); });
  const history = new AttachmentHistory(discard, restore);
  history.add(source, file);
  return { calls, discard, history };
}

describe("AttachmentHistory", () => {
  it("only discards an image that this undo removed", async () => {
    const { discard, history } = setup();
    history.apply(new Set(), "");
    history.apply(new Set([source]), `<img src="assets/a &amp; b.png">`);
    history.apply(new Set([source]), `![](<${source}>)`);
    await history.ready(source);
    expect(discard).not.toHaveBeenCalled();
  });

  it("runs a quick undo and redo in order, once each", async () => {
    const { calls, history } = setup();
    history.apply(new Set([source]), "");
    const shown = history.ready(source);
    history.apply(new Set(), `![](<${source}>)`);
    await shown;
    expect(calls).toEqual(["discard", "restore"]);
  });
});
