import { getAuthErrorMessage } from "@/lib/auth-errors";
import { apiError, apiSuccess } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { registerSchema } from "@/lib/validations";
import { findUserByEmail, issueSignupVerificationCode } from "@/lib/signup-verification";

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
    const parsed = registerSchema.safeParse(body);

    if (!parsed.success) {
      const res = apiError(parsed.error.errors[0]?.message || "Invalid input", 400);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const { email, password, displayName } = parsed.data;
    const admin = createAdminClient();
    const profile = { displayName, password };

    const existingUser = await findUserByEmail(admin, email);

    if (existingUser?.email_confirmed_at) {
      const res = apiError(
        "An account with this email already exists. Try signing in instead.",
        400
      );
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    if (existingUser) {
      await issueSignupVerificationCode(
        admin,
        existingUser.id,
        email,
        profile,
        existingUser.user_metadata?.signup_code as string | undefined
      );

      const res = apiSuccess({ message: "Check your email for your verification code" });
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: false,
      user_metadata: {
        display_name: displayName,
      },
    });

    if (createError) {
      const res = apiError(getAuthErrorMessage(createError.message), 400);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const userId = created.user?.id;

    if (!userId) {
      const res = apiError("Registration failed", 500);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    try {
      await issueSignupVerificationCode(admin, userId, email, profile);
    } catch (error) {
      console.error("Signup email error:", error);
      await admin.auth.admin.deleteUser(userId);
      const res = apiError("Could not send verification email. Please try again.", 500);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const res = apiSuccess({ message: "Check your email for your verification code" });
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  } catch (error) {
    console.error("Register error:", error);
    return apiError("Registration failed", 500);
  }
}
