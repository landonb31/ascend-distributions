import { describe, expect, it } from "vitest";
import { RATE_LIMITS, rateLimitKey } from "./rate-limit";

describe("API rate limiting", () => {
  it("defines production buckets for protected surfaces", () => {
    expect(RATE_LIMITS.auth.limit).toBeGreaterThan(0);
    expect(RATE_LIMITS.transactions.limit).toBeGreaterThan(0);
    expect(RATE_LIMITS.businesses.limit).toBeGreaterThan(0);
    expect(RATE_LIMITS.agents.limit).toBeGreaterThan(0);
    expect(RATE_LIMITS.team.limit).toBeGreaterThan(0);
    expect(RATE_LIMITS.integrations.limit).toBeGreaterThan(0);
    expect(RATE_LIMITS.admin.limit).toBeGreaterThan(0);
  });

  it("scopes keys by bucket, user, and IP", () => {
    const request = new Request("https://example.com/api/auth/register", {
      headers: { "x-forwarded-for": "203.0.113.10, 10.0.0.1" },
    });
    expect(rateLimitKey("auth", request)).toBe("auth:anon:203.0.113.10");
    expect(rateLimitKey("auth", request, "user-1")).toBe("auth:user-1:203.0.113.10");
  });
});
