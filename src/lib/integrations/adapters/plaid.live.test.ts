/**
 * Live Sandbox tests — requires PLAID_CLIENT_ID + PLAID_SECRET and RUN_PLAID_LIVE_TESTS=1.
 * Uses /sandbox/public_token/create (bypasses Link UI) — never Production.
 */
import { describe, expect, it } from "vitest";
import { plaidAdapter } from "./plaid";
import {
  createSandboxPublicToken,
  exchangePlaidPublicToken,
  isPlaidConfigured,
  plaidEnvName,
} from "./plaid-client";

const enabled =
  process.env.RUN_PLAID_LIVE_TESTS === "1" &&
  isPlaidConfigured() &&
  plaidEnvName() === "sandbox";

describe.runIf(enabled)("plaid live sandbox", () => {
  it(
    "rejects invalid access tokens",
    async () => {
      await expect(
        plaidAdapter.validateApiKey!({ access_token: "access-sandbox-invalid" })
      ).rejects.toThrow();
    },
    30_000
  );

  it(
    "exchanges sandbox public token and syncs accounts/transactions",
    async () => {
      const publicToken = await createSandboxPublicToken("ins_109508");
      const exchanged = await exchangePlaidPublicToken(publicToken);
      expect(exchanged.access_token).toMatch(/^access-sandbox-/);
      expect(exchanged.item_id).toBeTruthy();
      expect(exchanged.accounts.length).toBeGreaterThan(0);

      const validated = await plaidAdapter.validateApiKey!({
        public_token: await createSandboxPublicToken("ins_109508"),
      });
      expect(validated.access_token).toBeTruthy();

      const sync = await plaidAdapter.sync(exchanged, {
        organizationId: "test-org",
        connectionId: "test-conn",
      });
      expect(sync.ok).toBe(true);
      expect(sync.healthStatus === "healthy" || sync.healthStatus === "degraded").toBe(true);
      expect(Array.isArray(sync.balances)).toBe(true);
      expect(sync.updatedCredentials?.transactions_cursor).toBeTypeOf("string");
      // Amounts must come from Plaid — never negative fabricated
      for (const row of sync.syncedRecords || []) {
        if (row.metadata?.removed) continue;
        expect(row.amount).toBeGreaterThanOrEqual(0);
        expect(row.externalId.startsWith("plaid_")).toBe(true);
      }
    },
    60_000
  );

  it(
    "revokes sandbox item",
    async () => {
      const publicToken = await createSandboxPublicToken("ins_109508");
      const exchanged = await exchangePlaidPublicToken(publicToken);
      await expect(plaidAdapter.revoke!(exchanged)).resolves.toBeUndefined();
    },
    30_000
  );
});

describe.runIf(!enabled)("plaid live sandbox (skipped)", () => {
  it("skips when RUN_PLAID_LIVE_TESTS!=1 or secrets missing", () => {
    expect(true).toBe(true);
  });
});
