import { z } from "zod";
import { apiError, apiSuccess, getAuthContext } from "@/lib/api";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { logPlatformEvent } from "@/lib/ops/events";

const schema = z.object({
  requestType: z.enum(["data_export", "account_deletion"]),
  notes: z.string().max(1000).optional(),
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

  const { data, error } = await auth.supabase
    .from("account_requests")
    .select("id, request_type, status, notes, created_at, completed_at")
    .eq("user_id", auth.user.id)
    .order("created_at", { ascending: false })
    .limit(20);

  if (error) {
    const res = apiError(error.message, 500);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const res = apiSuccess({ requests: data || [] });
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
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const res = apiError(parsed.error.errors[0]?.message || "Invalid input");
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const { data: existing } = await auth.supabase
    .from("account_requests")
    .select("id")
    .eq("user_id", auth.user.id)
    .eq("request_type", parsed.data.requestType)
    .eq("status", "pending")
    .maybeSingle();

  if (existing) {
    const res = apiError("You already have a pending request of this type", 400);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const { data, error } = await auth.supabase
    .from("account_requests")
    .insert({
      user_id: auth.user.id,
      request_type: parsed.data.requestType,
      notes: parsed.data.notes || null,
      status: "pending",
    })
    .select("id, request_type, status, created_at")
    .single();

  if (error) {
    const res = apiError(error.message, 500);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  await logPlatformEvent({
    category: "auth",
    severity: "warning",
    source: "account.requests",
    message: `Account ${parsed.data.requestType} requested`,
    userId: auth.user.id,
    metadata: { requestId: data.id },
  });

  const res = apiSuccess({
    request: data,
    message:
      parsed.data.requestType === "account_deletion"
        ? "Deletion request submitted. An ASCEND administrator will confirm before any data is removed."
        : "Export request submitted. You will be contacted when the export is ready.",
  });
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
}
