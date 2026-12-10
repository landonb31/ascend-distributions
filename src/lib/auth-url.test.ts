import { describe, expect, it } from "vitest";
import {
  getAuthCallbackUrl,
  normalizeAuthActionLink,
  sanitizeAuthNextPath,
} from "./auth-url";

describe("auth URL & redirect safety", () => {
  it("allows safe relative next paths", () => {
    expect(sanitizeAuthNextPath("/reset-password")).toBe("/reset-password");
    expect(sanitizeAuthNextPath("/dashboard/settings?tab=billing")).toBe(
      "/dashboard/settings?tab=billing"
    );
  });

  it("blocks protocol-relative, absolute, backslash, and CRLF open redirects", () => {
    expect(sanitizeAuthNextPath("//evil.com")).toBe("/dashboard");
    expect(sanitizeAuthNextPath("https://evil.com/phish")).toBe("/dashboard");
    expect(sanitizeAuthNextPath("/\\evil.com")).toBe("/dashboard");
    expect(sanitizeAuthNextPath("/dashboard\r\nSet-Cookie: a=1")).toBe("/dashboard");
    expect(sanitizeAuthNextPath(null)).toBe("/dashboard");
  });

  it("builds production callback URLs and normalizes action links", () => {
    const callback = getAuthCallbackUrl("/reset-password");
    expect(callback).toContain("/auth/callback?next=%2Freset-password");
    const normalized = normalizeAuthActionLink(
      "https://example.supabase.co/auth/v1/verify?token=abc&redirect_to=http://localhost:3000",
      callback
    );
    expect(new URL(normalized).searchParams.get("redirect_to")).toBe(callback);
  });
});
