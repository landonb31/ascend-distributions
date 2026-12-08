import { describe, expect, it } from "vitest";
import {
  assertWithinLimit,
  hasPlatformAccess,
  isSubscriptionActive,
  normalizePlan,
  planAllowsTeamInvites,
  usageLimitFor,
} from "./subscription";

describe("subscription enforcement", () => {
  it("normalizes unknown plans to free", () => {
    expect(normalizePlan(undefined)).toBe("free");
    expect(normalizePlan("bogus")).toBe("free");
    expect(normalizePlan("pro")).toBe("pro");
  });

  it("keeps free-tier access after paid cancellation", () => {
    expect(hasPlatformAccess("free", "canceled")).toBe(true);
    expect(hasPlatformAccess("free", "active")).toBe(true);
    expect(hasPlatformAccess("standard", "canceled")).toBe(false);
    expect(hasPlatformAccess("standard", "past_due")).toBe(false);
    expect(hasPlatformAccess("pro", "active")).toBe(true);
    expect(isSubscriptionActive("past_due")).toBe(false);
  });

  it("enforces free-tier business and team limits", () => {
    expect(usageLimitFor("free", "businesses")).toBe(2);
    expect(usageLimitFor("free", "teamMembers")).toBe(1);
    expect(usageLimitFor("free", "agents")).toBe(3);
    expect(planAllowsTeamInvites("free")).toBe(false);
    expect(planAllowsTeamInvites("standard")).toBe(true);
  });

  it("blocks when usage reaches plan limit", () => {
    expect(assertWithinLimit(2, 2, "Businesses")).toEqual({
      ok: false,
      message: "Businesses limit reached for your plan (2). Upgrade to continue.",
    });
    expect(assertWithinLimit(1, 2, "Businesses")).toEqual({ ok: true });
    expect(assertWithinLimit(100, null, "Businesses")).toEqual({ ok: true });
  });

  it("applies higher limits on business/enterprise", () => {
    expect(usageLimitFor("pro", "businesses")).toBeNull();
    expect(usageLimitFor("enterprise", "teamMembers")).toBeNull();
    expect(usageLimitFor("standard", "integrations")).toBe(10);
  });
});
