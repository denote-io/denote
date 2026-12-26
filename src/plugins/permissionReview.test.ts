import { describe, expect, it } from "vitest";
import type { PluginPermissionRequest } from "@denote/plugin-sdk";
import { reviewPermissions } from "./permissionReview";

const network = (...hosts: string[]): PluginPermissionRequest => ({ capability: "network", hosts });
const process = (executables: Record<string, string[]>) =>
  ({ capability: "process", executables }) as PluginPermissionRequest;

describe("reviewPermissions", () => {
  it("keeps approved permissions and separates the new ones", () => {
    expect(
      reviewPermissions([{ capability: "calendar" }], [{ capability: "calendar" }, { capability: "commands" }]),
    ).toEqual({ kept: [{ capability: "calendar" }], added: [{ capability: "commands" }] });
  });

  it("treats a scope as approved only when it asks for nothing more", () => {
    const approved = [network("a.example", "b.example"), process({ macos: ["/bin/a", "/bin/b"] })];
    for (const kept of [
      network("b.example", "a.example"),
      network("a.example"),
      process({ macos: ["/bin/b"] }),
    ]) {
      expect(reviewPermissions(approved, [kept])).toEqual({ kept: [kept], added: [] });
    }
    for (const added of [
      network("a.example", "c.example"),
      network("*.example"),
      process({ macos: ["/bin/c"] }),
      process({ macos: ["/bin/a"], linux: ["/bin/a"] }),
    ]) {
      expect(reviewPermissions(approved, [added])).toEqual({ kept: [], added: [added] });
    }
  });

  it("counts everything as new without an earlier approval", () => {
    expect(reviewPermissions([], [network("a.example")]).added).toHaveLength(1);
  });
});
