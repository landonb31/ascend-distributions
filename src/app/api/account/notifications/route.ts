import { z } from "zod";
import { apiError, apiSuccess, getAuthContext } from "@/lib/api";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";

const schema = z.object({
  emailProduct: z.boolean(),
  emailSecurity: z.boolean(),
  emailBilling: z.boolean(),
  emailTeam: z.boolean(),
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

  const { data } = await auth.supabase
    .from("notification_preferences")
    .select("*")
    .eq("user_id", auth.user.id)
    .maybeSingle();

  const res = apiSuccess({
    preferences: {
      emailProduct: data?.email_product ?? true,
      emailSecurity: data?.email_security ?? true,
      emailBilling: data?.email_billing ?? true,
      emailTeam: data?.email_team ?? true,
    },
  });
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
}

export async function PUT(request: Request) {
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

  const { error } = await auth.supabase.from("notification_preferences").upsert({
    user_id: auth.user.id,
    email_product: parsed.data.emailProduct,
    email_security: parsed.data.emailSecurity,
    email_billing: parsed.data.emailBilling,
    email_team: parsed.data.emailTeam,
    updated_at: new Date().toISOString(),
  });

  if (error) {
    const res = apiError(error.message, 500);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  const res = apiSuccess({ ok: true });
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
}
