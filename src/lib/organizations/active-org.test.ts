import { describe, expect, it } from "vitest";
import { isUuid, pickActiveOrganization } from "./active-org";
import type { OrganizationSummary } from "@/lib/organizations";

const orgs: OrganizationSummary[] = [
  {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Personal",
    slug: "personal",
    onboarding_completed: false,
    role: "owner",
  },
  {
    id: "22222222-2222-4222-8222-222222222222",
    name: "ASCEND Systems LLC",
    slug: "ascend",
    onboarding_completed: true,
    role: "viewer",
  },
];

describe("pickActiveOrganization", () => {
  it("validates uuids", () => {
    expect(isUuid(orgs[0].id)).toBe(true);
    expect(isUuid("not-a-uuid")).toBe(false);
  });

  it("honors preferred membership id", () => {
    const active = pickActiveOrganization(orgs, orgs[0].id);
    expect(active?.id).toBe(orgs[0].id);
  });

  it("ignores preferred ids that are not memberships", () => {
    const active = pickActiveOrganization(
      orgs,
      "33333333-3333-4333-8333-333333333333"
    );
    expect(active?.id).toBe(orgs[1].id);
  });

  it("prefers onboarded org when no preference", () => {
    expect(pickActiveOrganization(orgs, null)?.name).toBe("ASCEND Systems LLC");
  });
});
