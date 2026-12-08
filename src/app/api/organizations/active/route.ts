import { z } from "zod";
import { apiError, apiSuccess, getAuthContext } from "@/lib/api";
import { getUserOrganizations } from "@/lib/organizations";
import { writeActiveOrgCookie } from "@/lib/organizations/active-org";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";

const schema = z.object({
  organizationId: z.string().uuid(),
});

export async function POST(request: Request) {
  const auth = await getAuthContext();
  if ("error" in auth) return auth.error;

  const limit = await enforceRateLimit("admin", request, auth.user.id);
  const headers = rateLimitHeaders(limit);
  if (!limit.allowed) {
    const res = apiError("Too many requests. Please try again shortly.", 429);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const res = apiError(parsed.error.errors[0]?.message || "Invalid input");
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const orgs = await getUserOrganizations(auth.user.id);
  const match = orgs.find((o) => o.id === parsed.data.organizationId);
  if (!match) {
    const res = apiError("Organization not found or access denied", 403);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  await writeActiveOrgCookie(match.id);

  await auth.supabase.from("audit_logs").insert({
    organization_id: match.id,
    user_id: auth.user.id,
    action: "organization.switched",
    resource_type: "organization",
    resource_id: match.id,
  });

  const res = apiSuccess({
    activeOrganizationId: match.id,
    organization: match,
  });
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
}
