import { z } from "zod";
import { apiError, apiSuccess, getAuthContext } from "@/lib/api";
import {
  completeAccountDeletion,
  evaluateAccountDeletion,
} from "@/lib/account/deletion";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";

const schema = z.object({
  requestId: z.string().uuid(),
  confirmEmail: z.string().email(),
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

  const eligibility = await evaluateAccountDeletion(auth.user.id);
  const res = apiSuccess({ eligibility });
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
}

/** User confirms deletion with email match; may still require admin review. */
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

  if (
    !auth.user.email ||
    parsed.data.confirmEmail.toLowerCase() !== auth.user.email.toLowerCase()
  ) {
    const res = apiError("Email confirmation does not match the signed-in account", 403);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }

  try {
    const result = await completeAccountDeletion({
      requestId: parsed.data.requestId,
      userId: auth.user.id,
      reviewedBy: auth.user.id,
    });
    const res = apiSuccess(result);
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  } catch (error) {
    const res = apiError(
      error instanceof Error ? error.message : "Deletion processing failed",
      400
    );
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  }
}
