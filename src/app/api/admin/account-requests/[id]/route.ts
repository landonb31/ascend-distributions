import { z } from "zod";
import { apiError, apiSuccess, requireAdmin } from "@/lib/api";
import { completeAccountDeletion } from "@/lib/account/deletion";
import { fulfillDataExportRequest } from "@/lib/account/export";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";

const schema = z.object({
  action: z.enum(["approve_deletion", "reject", "fulfill_export"]),
  organizationId: z.string().uuid().optional(),
  notes: z.string().max(1000).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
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
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const res = apiError(parsed.error.errors[0]?.message || "Invalid input");
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const admin = createAdminClient();
  const { data: row, error } = await admin
    .from("account_requests")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (error || !row) {
    const res = apiError("Request not found", 404);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  try {
    if (parsed.data.action === "reject") {
      await admin
        .from("account_requests")
        .update({
          status: "rejected",
          notes: parsed.data.notes || "Rejected by administrator",
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);
      const res = apiSuccess({ ok: true, status: "rejected" });
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    if (parsed.data.action === "approve_deletion") {
      if (row.request_type !== "account_deletion") {
        const res = apiError("Not a deletion request");
        for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
        return res;
      }
      const result = await completeAccountDeletion({
        requestId: id,
        userId: row.user_id,
        reviewedBy: auth.user.id,
      });
      const res = apiSuccess(result);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    if (parsed.data.action === "fulfill_export") {
      if (row.request_type !== "data_export") {
        const res = apiError("Not an export request");
        for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
        return res;
      }
      const organizationId = parsed.data.organizationId || row.organization_id;
      if (!organizationId) {
        const res = apiError("organizationId is required to fulfill export");
        for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
        return res;
      }
      const result = await fulfillDataExportRequest({
        requestId: id,
        userId: row.user_id,
        organizationId,
      });
      // Admins see artifact metadata but download token is for the user
      const res = apiSuccess({
        artifactId: result.artifactId,
        expiresAt: result.expiresAt,
        message: "Export fulfilled. Deliver download link to the requesting user securely.",
      });
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const res = apiError("Unsupported action");
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  } catch (err) {
    const res = apiError(err instanceof Error ? err.message : "Action failed", 400);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }
}
