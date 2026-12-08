import { describe, expect, it } from "vitest";
import type { DeletionEligibility } from "./deletion";

describe("account deletion eligibility shape", () => {
  it("documents blockers for shared ownership", () => {
    const sample: DeletionEligibility = {
      canAutoComplete: false,
      blockers: ['Sole-owner transfer required for organization "Acme" (3 members).'],
      ownedOrganizations: [{ id: "1", name: "Acme", memberCount: 3 }],
      memberships: 1,
      hasActivePaidSubscription: false,
    };
    expect(sample.canAutoComplete).toBe(false);
    expect(sample.blockers[0]).toContain("transfer required");
  });
});
