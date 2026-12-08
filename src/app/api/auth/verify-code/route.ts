import { getAuthErrorMessage } from "@/lib/auth-errors";
import { apiError, apiSuccess } from "@/lib/api";
import { acceptPendingInvitesForEmail } from "@/lib/invitations";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit, rateLimitHeaders } from "@/lib/security/rate-limit";
import { verifyCodeSchema } from "@/lib/validations";
import { findUserByEmail } from "@/lib/signup-verification";
import { formatVerificationCode, isValidVerificationCode } from "@/lib/verification-code";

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
    const parsed = verifyCodeSchema.safeParse(body);

    if (!parsed.success) {
      const res = apiError(parsed.error.errors[0]?.message || "Invalid input", 400);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const { email, code, password } = parsed.data;
    const normalizedCode = formatVerificationCode(code);

    if (!isValidVerificationCode(normalizedCode)) {
      const res = apiError("Enter the 6-digit code from your email", 400);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const admin = createAdminClient();
    const user = await findUserByEmail(admin, email);

    if (!user) {
      const res = apiError("No account found for this email. Sign up again.", 400);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const metadata = user.user_metadata ?? {};
    const storedCode = formatVerificationCode(String(metadata.signup_code ?? ""));
    const expiresAt = metadata.signup_code_expires_at
      ? new Date(String(metadata.signup_code_expires_at))
      : null;

    if (!storedCode || storedCode !== normalizedCode) {
      const res = apiError("That code is incorrect. Check your email and try again.", 400);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    if (!expiresAt || expiresAt.getTime() < Date.now()) {
      const res = apiError("That code has expired. Sign up again to get a new one.", 400);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const { error: confirmError } = await admin.auth.admin.updateUserById(user.id, {
      email,
      password,
      email_confirm: true,
      role: "authenticated",
      user_metadata: {
        ...metadata,
        signup_code: null,
        signup_code_expires_at: null,
      },
    });

    if (confirmError) {
      const res = apiError(getAuthErrorMessage(confirmError.message), 400);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const { data: confirmedUser, error: readError } = await admin.auth.admin.getUserById(user.id);

    if (readError || !confirmedUser.user?.email_confirmed_at) {
      console.error("Email confirm verification failed:", readError, confirmedUser?.user);
      const res = apiError("Email could not be confirmed. Please try again.", 500);
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    try {
      await acceptPendingInvitesForEmail(user.id, email);
    } catch (error) {
      console.error("Pending invite accept error:", error);
    }

    const supabase = await createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (signInError) {
      const res = apiSuccess({ message: "Email verified. Please sign in." });
      for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
      return res;
    }

    const res = apiSuccess({ message: "Email verified" });
    for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
    return res;
  } catch (error) {
    console.error("Verify code error:", error);
    return apiError("Verification failed", 500);
  }
}
