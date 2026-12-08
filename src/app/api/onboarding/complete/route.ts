import { z } from "zod";
import { apiError, apiSuccess, getAuthContext } from "@/lib/api";
import { requireOrgAccess } from "@/lib/organizations";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";

const schema = z.object({
  organizationId: z.string().uuid(),
  goals: z.array(z.string()).default([]),
});

export async function POST(request: Request) {
  const auth = await getAuthContext();
  if ("error" in auth) return auth.error;

  const limit = await enforceRateLimit("default", request, auth.user.id);
  const headers = rateLimitHeaders(limit);
  if (!limit.allowed) {
    const res = apiError("Too many requests. Please try again shortly.", 429);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const res = apiError("Invalid input");
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  try {
    // Never trust client org id without membership verification
    await requireOrgAccess(auth.user.id, parsed.data.organizationId);
  } catch {
    const res = apiError("Organization access denied", 403);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const { error } = await auth.supabase
    .from("organizations")
    .update({
      onboarding_completed: true,
      onboarding_goals: parsed.data.goals,
      updated_at: new Date().toISOString(),
    })
    .eq("id", parsed.data.organizationId);

  if (error) {
    const res = apiError(error.message, 500);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const res = apiSuccess({ ok: true });
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
}
