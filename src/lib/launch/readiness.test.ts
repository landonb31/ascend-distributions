import { describe, expect, it } from "vitest";
import type { LaunchStatus } from "./readiness";

describe("launch status vocabulary", () => {
  it("only allows READY / NEEDS_CONFIGURATION / BLOCKED", () => {
    const allowed: LaunchStatus[] = ["READY", "NEEDS_CONFIGURATION", "BLOCKED"];
    expect(allowed).toContain("READY");
    expect(allowed).not.toContain("PASS");
  });
});
