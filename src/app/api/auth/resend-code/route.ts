import { z } from "zod";
import { apiError, apiSuccess } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { findUserByEmail, issueSignupVerificationCode } from "@/lib/signup-verification";

const resendCodeSchema = z.object({
  email: z.string().email("Invalid email address"),
  password: z.string().min(8, "Password is required"),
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
    const parsed = resendCodeSchema.safeParse(body);

    if (!parsed.success) {
      const res = apiError(parsed.error.errors[0]?.message || "Invalid input", 400);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const { email, password } = parsed.data;
    const admin = createAdminClient();
    const user = await findUserByEmail(admin, email);

    if (!user) {
      const res = apiError("No account found for this email. Sign up again.", 400);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    if (user.email_confirmed_at) {
      const res = apiError("This email is already verified. Try signing in.", 400);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const metadata = user.user_metadata ?? {};

    try {
      await issueSignupVerificationCode(
        admin,
        user.id,
        email,
        {
          displayName: String(metadata.display_name ?? ""),
          password,
        },
        metadata.signup_code as string | undefined
      );
    } catch (error) {
      console.error("Resend code error:", error);
      const res = apiError("Could not send a new verification code. Please try again.", 500);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const res = apiSuccess({ message: "A new verification code has been sent" });
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  } catch (error) {
    console.error("Resend code error:", error);
    return apiError("Could not resend verification code", 500);
  }
}
