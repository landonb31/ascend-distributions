import { z } from "zod";
import { apiError, apiSuccess, getAuthContext } from "@/lib/api";
import { acceptInvitation } from "@/lib/invitations";
import { writeActiveOrgCookie } from "@/lib/organizations/active-org";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";

const acceptSchema = z.object({
  token: z.string().min(20),
});

export async function POST(request: Request) {
  const auth = await getAuthContext();
  if ("error" in auth) return auth.error;

  const limit = await enforceRateLimit("team", request, auth.user.id);
  const headers = rateLimitHeaders(limit);
  if (!limit.allowed) {
    const res = apiError("Too many requests. Please try again shortly.", 429);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const body = await request.json().catch(() => null);
  const parsed = acceptSchema.safeParse(body);
  if (!parsed.success) {
    const res = apiError(parsed.error.errors[0]?.message || "Invalid token");
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  if (!auth.user.email) {
    const res = apiError("Authenticated user has no email", 400);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const result = await acceptInvitation(parsed.data.token, auth.user.id, auth.user.email);
  if (!result.ok) {
    const res = apiError(result.error, result.status);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  await writeActiveOrgCookie(result.organizationId);

  const res = apiSuccess({
    status: "accepted",
    organizationId: result.organizationId,
    role: result.role,
    message: "Invitation accepted. You now have access to the organization.",
  });
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
}
