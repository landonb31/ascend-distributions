import { z } from "zod";
import { apiError, apiSuccess, getAuthContext } from "@/lib/api";
import {
  leaveOrganization,
  updateOrganizationSettings,
} from "@/lib/organizations";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";

const updateSchema = z.object({
  name: z.string().min(1).max(120).optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthContext();
  if ("error" in auth) return auth.error;

  const limit = await enforceRateLimit("admin", request, auth.user.id);
  const headers = rateLimitHeaders(limit);
  if (!limit.allowed) {
    const res = apiError("Too many requests. Please try again shortly.", 429);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    const res = apiError(parsed.error.errors[0]?.message || "Invalid input");
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  try {
    const organization = await updateOrganizationSettings(auth.user.id, id, parsed.data);
    const res = apiSuccess({ organization });
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Update failed";
    const status = message.includes("Insufficient") || message.includes("denied") ? 403 : 400;
    const res = apiError(message, status);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthContext();
  if ("error" in auth) return auth.error;

  const limit = await enforceRateLimit("admin", request, auth.user.id);
  const headers = rateLimitHeaders(limit);
  if (!limit.allowed) {
    const res = apiError("Too many requests. Please try again shortly.", 429);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const { id } = await context.params;

  try {
    const result = await leaveOrganization(auth.user.id, id);
    await auth.supabase.from("audit_logs").insert({
      organization_id: id,
      user_id: auth.user.id,
      action: "organization.left",
      resource_type: "organization",
      resource_id: id,
    });
    const res = apiSuccess(result);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Could not leave organization";
    const status = message.includes("denied") ? 403 : 400;
    const res = apiError(message, status);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }
}
