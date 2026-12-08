import { z } from "zod";
import { apiError, apiSuccess, getAuthContext } from "@/lib/api";
import {
  createOrganizationForUser,
  getUserOrganizations,
  resolveActiveOrganization,
} from "@/lib/organizations";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";

const createSchema = z.object({
  name: z.string().min(1).max(120),
});

export async function GET(request: Request) {
  const auth = await getAuthContext();
  if ("error" in auth) return auth.error;

  const limit = await enforceRateLimit("admin", request, auth.user.id);
  const headers = rateLimitHeaders(limit);
  if (!limit.allowed) {
    const res = apiError("Too many requests. Please try again shortly.", 429);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const { orgs, active } = await resolveActiveOrganization(auth.user.id);
  const res = apiSuccess({
    organizations: orgs,
    activeOrganizationId: active?.id ?? null,
  });
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
}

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
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    const res = apiError(parsed.error.errors[0]?.message || "Invalid input");
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  try {
    const org = await createOrganizationForUser({
      userId: auth.user.id,
      email: auth.user.email || "",
      name: parsed.data.name,
    });
    const organizations = await getUserOrganizations(auth.user.id);
    const res = apiSuccess({ organization: org, organizations });
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  } catch (error) {
    const res = apiError(error instanceof Error ? error.message : "Could not create organization", 400);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }
}
