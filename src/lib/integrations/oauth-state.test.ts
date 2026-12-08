import { describe, expect, it, vi, beforeEach } from "vitest";

const insert = vi.fn();
const select = vi.fn();
const update = vi.fn();
const eq = vi.fn();
const is = vi.fn();
const maybeSingle = vi.fn();

vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      insert,
      select: (...args: unknown[]) => {
        select(...args);
        return {
          eq: (...eqArgs: unknown[]) => {
            eq(...eqArgs);
            return { maybeSingle };
          },
        };
      },
      update: (...args: unknown[]) => {
        update(...args);
        return {
          eq: () => ({
            is: () => ({
              select: () => ({
                maybeSingle: () => Promise.resolve({ data: { id: "claimed" }, error: null }),
              }),
            }),
          }),
        };
      },
    }),
  }),
}));

describe("oauth state", () => {
  beforeEach(() => {
    vi.resetModules();
    insert.mockReset();
    select.mockReset();
    update.mockReset();
    eq.mockReset();
    is.mockReset();
    maybeSingle.mockReset();
  });

  it("stores hashed state tokens and returns the raw token", async () => {
    insert.mockResolvedValue({ error: null });
    const { createOAuthState } = await import("./oauth-state");
    const token = await createOAuthState({
      organizationId: "org-1",
      providerId: "stripe",
      userId: "user-1",
      redirectUri: "http://localhost:3000/api/integrations/oauth/callback",
    });
    expect(token.length).toBeGreaterThan(20);
    expect(insert).toHaveBeenCalled();
    const payload = insert.mock.calls[0][0];
    expect(payload.state_token).not.toEqual(token);
    expect(payload.provider_id).toBe("stripe");
    expect(payload.organization_id).toBe("org-1");
  });

  it("rejects missing or short state values", async () => {
    const { consumeOAuthState } = await import("./oauth-state");
    expect(await consumeOAuthState("")).toBeNull();
    expect(await consumeOAuthState("short")).toBeNull();
  });
});
