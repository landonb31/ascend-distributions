import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import path from "path";

/**
 * Static multi-tenant isolation checks.
 * Live RLS verification requires DATABASE_URL + applied migrations.
 */
describe("organization isolation", () => {
  it("API routes scope tenant writes to verified organization membership", () => {
    const files = [
      "src/app/api/transactions/route.ts",
      "src/app/api/transactions/[id]/route.ts",
      "src/app/api/agents/route.ts",
      "src/app/api/agents/[id]/route.ts",
      "src/app/api/software/route.ts",
      "src/app/api/software/[id]/route.ts",
      "src/app/api/businesses/route.ts",
      "src/app/api/businesses/[id]/route.ts",
      "src/app/api/onboarding/complete/route.ts",
    ];

    for (const file of files) {
      const source = readFileSync(path.join(process.cwd(), file), "utf8");
      expect(source).toMatch(/requireOrgApiContext|requireOrgAccess|assertResourceInOrg/);
      expect(source).toMatch(/organization_id|organization\.id|organizationId/);
    }
  });

  it("mutation routes do not trust client-supplied foreign org ids without checks", () => {
    const tx = readFileSync(
      path.join(process.cwd(), "src/app/api/transactions/route.ts"),
      "utf8"
    );
    expect(tx).toContain("assertResourceInOrg");
    expect(tx).toContain('organization_id: ctx.organization.id');

    const onboarding = readFileSync(
      path.join(process.cwd(), "src/app/api/onboarding/complete/route.ts"),
      "utf8"
    );
    expect(onboarding).toContain("requireOrgAccess");
  });

  it("RLS policies in migrations gate org resources by membership", () => {
    const migration = readFileSync(
      path.join(process.cwd(), "supabase/migrations/006_ascend_platform.sql"),
      "utf8"
    );
    expect(migration).toContain("is_org_member");
    expect(migration).toContain("org_role");
    expect(migration).toMatch(/ENABLE ROW LEVEL SECURITY/);
    expect(migration).toContain("USING (public.is_org_member(organization_id)");
  });
});

describe("unauthorized access controls", () => {
  it("protected APIs require authentication context", () => {
    const files = [
      "src/lib/security/org-context.ts",
      "src/lib/api.ts",
    ];
    for (const file of files) {
      const source = readFileSync(path.join(process.cwd(), file), "utf8");
      expect(source).toMatch(/Unauthorized|getAuthContext/);
    }
  });

  it("assertResourceInOrg rejects non-UUID resource or organization ids safely", async () => {
    const { assertResourceInOrg } = await import("./org-context");
    const fakeSupabase = {
      from() {
        throw new Error("Should not query database for non-UUID input");
      },
    } as never;
    expect(
      await assertResourceInOrg(
        fakeSupabase,
        "transactions",
        "not-a-uuid",
        "00000000-0000-0000-0000-000000000001"
      )
    ).toBe(false);
  });
});
