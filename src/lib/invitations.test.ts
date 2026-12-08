import { describe, expect, it } from "vitest";
import {
  generateInviteToken,
  hashInviteToken,
  invitationStatus,
  inviteExpiryDate,
} from "./invitations";

describe("team invitation security", () => {
  it("generates opaque tokens and stores only hashes", () => {
    const token = generateInviteToken();
    expect(token.length).toBeGreaterThan(20);
    const hash = hashInviteToken(token);
    expect(hash).toHaveLength(64);
    expect(hash).not.toContain(token);
    expect(hashInviteToken(token)).toBe(hash);
  });

  it("marks invitations expired / revoked / accepted correctly", () => {
    const future = inviteExpiryDate(7).toISOString();
    expect(
      invitationStatus({ expires_at: future, accepted_at: null, revoked_at: null })
    ).toBe("pending");
    expect(
      invitationStatus({
        expires_at: future,
        accepted_at: new Date().toISOString(),
        revoked_at: null,
      })
    ).toBe("accepted");
    expect(
      invitationStatus({
        expires_at: future,
        accepted_at: null,
        revoked_at: new Date().toISOString(),
      })
    ).toBe("revoked");
    expect(
      invitationStatus({
        expires_at: new Date(Date.now() - 1000).toISOString(),
        accepted_at: null,
        revoked_at: null,
      })
    ).toBe("expired");
  });
});
