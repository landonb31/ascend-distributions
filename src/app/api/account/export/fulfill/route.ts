import { z } from "zod";
import { apiError, apiSuccess, getAuthContext } from "@/lib/api";
import { fulfillDataExportRequest } from "@/lib/account/export";
import { resolveActiveOrganization } from "@/lib/organizations";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";

const schema = z.object({
  requestId: z.string().uuid(),
  organizationId: z.string().uuid().optional(),
});

/** Authenticated user fulfills their own pending export for an org they belong to. */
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

  const { active } = await resolveActiveOrganization(
    auth.user.id,
    parsed.data.organizationId
  );
  if (!active) {
    const res = apiError("No organization available for export", 400);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  if (parsed.data.organizationId && parsed.data.organizationId !== active.id) {
    const res = apiError("Organization not found or access denied", 403);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  try {
    const result = await fulfillDataExportRequest({
      requestId: parsed.data.requestId,
      userId: auth.user.id,
      organizationId: active.id,
    });
    const res = apiSuccess({
      ...result,
      // Return token once — store securely; link expires
      message: "Export ready. Download link expires in 24 hours.",
    });
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  } catch (error) {
    const res = apiError(
      error instanceof Error ? error.message : "Export fulfillment failed",
      400
    );
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }
}
