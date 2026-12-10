import { NextResponse } from "next/server";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { apiError, getAuthContext } from "@/lib/api";
import {
  getUserOrganizations,
  type OrganizationSummary,
} from "@/lib/organizations";
import {
  pickActiveOrganization,
  readActiveOrgCookie,
} from "@/lib/organizations/active-org";
import {
  assertWithinLimit,
  countOrgUsage,
  getUserSubscription,
  usageLimitFor,
  type UsageResource,
} from "@/lib/security/subscription";
import {
  enforceRateLimit,
  rateLimitHeaders,
  type RateLimitBucket,
} from "@/lib/security/rate-limit";

export type OrgContext = {
  supabase: SupabaseClient;
  user: User;
  organization: OrganizationSummary;
  subscription: Awaited<ReturnType<typeof getUserSubscription>>;
  rateLimitHeaders: Record<string, string>;
};

function withRateLimitHeaders(response: NextResponse, headers: Record<string, string>) {
  for (const [key, value] of Object.entries(headers)) {
    response.headers.set(key, value);
  }
  return response;
}

export async function requireOrgApiContext(options: {
  request: Request;
  rateLimit: RateLimitBucket;
  /** If set, membership role must be one of these. */
  writeRoles?: Array<OrganizationSummary["role"]>;
  /** Require an active subscription (default true). */
  requireActiveSubscription?: boolean;
}): Promise<OrgContext | { error: NextResponse }> {
  const auth = await getAuthContext();
  if ("error" in auth) return auth;

  const limit = await enforceRateLimit(options.rateLimit, options.request, auth.user.id);
  const headers = rateLimitHeaders(limit);
  if (!limit.allowed) {
    return {
      error: withRateLimitHeaders(
        apiError("Too many requests. Please try again shortly.", 429),
        headers
      ),
    };
  }

  const orgs = await getUserOrganizations(auth.user.id);
  if (orgs.length === 0) {
    return {
      error: withRateLimitHeaders(apiError("No organization found", 400), headers),
    };
  }

  const requestedOrgId =
    options.request.headers.get("x-organization-id") ||
    new URL(options.request.url).searchParams.get("organizationId") ||
    (await readActiveOrgCookie());

  const organization = pickActiveOrganization(orgs, requestedOrgId);

  if (!organization) {
    return {
      error: withRateLimitHeaders(
        apiError("Organization not found or access denied", 403),
        headers
      ),
    };
  }

  // Explicit header/query that fails membership check → hard deny (do not silently fall back)
  const explicit =
    options.request.headers.get("x-organization-id") ||
    new URL(options.request.url).searchParams.get("organizationId");
  if (explicit && organization.id !== explicit) {
    return {
      error: withRateLimitHeaders(
        apiError("Organization not found or access denied", 403),
        headers
      ),
    };
  }

  if (options.writeRoles && !options.writeRoles.includes(organization.role)) {
    return {
      error: withRateLimitHeaders(apiError("Insufficient permissions", 403), headers),
    };
  }

  let subscription;
  try {
    subscription = await getUserSubscription(auth.supabase, auth.user.id);
  } catch (error) {
    return {
      error: withRateLimitHeaders(
        apiError(error instanceof Error ? error.message : "Subscription lookup failed", 500),
        headers
      ),
    };
  }

  const requireActive = options.requireActiveSubscription !== false;
  if (requireActive && !subscription.active) {
    return {
      error: withRateLimitHeaders(
        apiError("Your subscription is not active. Update billing to continue.", 402),
        headers
      ),
    };
  }

  return {
    supabase: auth.supabase,
    user: auth.user,
    organization,
    subscription,
    rateLimitHeaders: headers,
  };
}

export function respondWithRateLimit<T extends NextResponse>(
  ctx: OrgContext,
  response: T
): T {
  return withRateLimitHeaders(response, ctx.rateLimitHeaders) as T;
}

export async function enforceUsageLimit(
  ctx: OrgContext,
  resource: UsageResource,
  label: string
): Promise<{ ok: true } | { error: NextResponse }> {
  const explicit = usageLimitFor(ctx.subscription.plan, resource);
  const current = await countOrgUsage(ctx.supabase, ctx.organization.id, resource);
  const check = assertWithinLimit(current, explicit, label);
  if (!check.ok) {
    return { error: respondWithRateLimit(ctx, apiError(check.message, 403)) };
  }
  return { ok: true };
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Never trust a client-supplied resource id without verifying org membership. */
export async function assertResourceInOrg(
  supabase: SupabaseClient,
  table: string,
  resourceId: string,
  organizationId: string
) {
  if (!UUID_RE.test(resourceId) || !UUID_RE.test(organizationId)) {
    return false;
  }

  const { data, error } = await supabase
    .from(table)
    .select("id, organization_id")
    .eq("id", resourceId)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data || data.organization_id !== organizationId) {
    return false;
  }
  return true;
}
