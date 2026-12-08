import { cookies } from "next/headers";
import type { OrganizationSummary } from "@/lib/organizations";

export const ACTIVE_ORG_COOKIE = "ascend_active_org";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value
  );
}

/** Resolve active org from membership list + optional preferred id (cookie/header). Never trusts unknown ids. */
export function pickActiveOrganization(
  orgs: OrganizationSummary[],
  preferredId?: string | null
): OrganizationSummary | null {
  if (orgs.length === 0) return null;

  if (preferredId && isUuid(preferredId)) {
    const match = orgs.find((o) => o.id === preferredId);
    if (match) return match;
  }

  return orgs.find((o) => o.onboarding_completed) || orgs[0] || null;
}

export async function readActiveOrgCookie(): Promise<string | null> {
  const store = await cookies();
  const value = store.get(ACTIVE_ORG_COOKIE)?.value;
  if (!value || !isUuid(value)) return null;
  return value;
}

export async function writeActiveOrgCookie(organizationId: string) {
  if (!isUuid(organizationId)) {
    throw new Error("Invalid organization id");
  }
  const store = await cookies();
  store.set(ACTIVE_ORG_COOKIE, organizationId, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: COOKIE_MAX_AGE,
  });
}

export async function clearActiveOrgCookie() {
  const store = await cookies();
  store.delete(ACTIVE_ORG_COOKIE);
}
