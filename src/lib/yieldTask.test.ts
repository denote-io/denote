// @vitest-environment node
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { describe, expect, it } from "vitest";
import { yieldTask } from "./yieldTask";

describe("yieldTask", () => {
  it("resumes everyone who waits, in order", async () => {
    const order: number[] = [];
    await Promise.all([1, 2, 3].map((item) => yieldTask().then(() => order.push(item))));
    expect(order).toEqual([1, 2, 3]);
  });

  it("finishes pending work, then lets the process end", () => {
    const source = stripTypeScriptTypes(readFileSync(new URL("./yieldTask.ts", import.meta.url), "utf8"));
    const script = `${source}\nawait yieldTask(); await yieldTask(); console.log("done");`;
    const output = execFileSync(process.execPath, ["--input-type=module", "-e", script], { timeout: 10_000, encoding: "utf8" });
    expect(output).toBe("done\n");
  });
});
