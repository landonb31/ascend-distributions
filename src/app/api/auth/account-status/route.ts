import { z } from "zod";
import { apiError, apiSuccess } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { findUserByEmail } from "@/lib/signup-verification";

const accountStatusSchema = z.object({
  email: z.string().email("Invalid email address"),
});

export async function POST(request: Request) {
  try {
    const limit = await enforceRateLimit("auth", request);
    const headers = rateLimitHeaders(limit);
    if (!limit.allowed) {
      const res = apiError("Too many requests. Please try again shortly.", 429);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const body = await request.json();
    const parsed = accountStatusSchema.safeParse(body);

    if (!parsed.success) {
      const res = apiError(parsed.error.errors[0]?.message || "Invalid input", 400);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const admin = createAdminClient();
    const user = await findUserByEmail(admin, parsed.data.email);

    if (!user) {
      const res = apiSuccess({ exists: false, needsVerification: false });
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const res = apiSuccess({
      exists: true,
      needsVerification: !user.email_confirmed_at,
    });
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  } catch (error) {
    console.error("Account status error:", error);
    return apiError("Failed to check account status", 500);
  }
}
