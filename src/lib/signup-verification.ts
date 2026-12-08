import type { SupabaseClient } from "@supabase/supabase-js";
import { sendVerificationCodeEmail } from "@/lib/email";
import { formatVerificationCode, generateVerificationCode } from "@/lib/verification-code";

type AdminClient = SupabaseClient;

const CODE_TTL_MS = 60 * 60 * 1000;

export async function findUserByEmail(admin: AdminClient, email: string) {
  const target = email.toLowerCase();

  // Prefer indexed public.users lookup when the row exists.
  const { data: row } = await admin
    .from("users")
    .select("id, email")
    .ilike("email", target)
    .maybeSingle();

  if (row?.id) {
    const { data, error } = await admin.auth.admin.getUserById(row.id);
    if (error) throw error;
    return data.user;
  }

  // Fallback: paginate Auth Admin (avoids hard 1000-user ceiling).
  let page = 1;
  const perPage = 200;
  while (page <= 50) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const users = data.users || [];
    const match = users.find((user) => user.email?.toLowerCase() === target);
    if (match) return match;
    if (users.length < perPage) return undefined;
    page += 1;
  }

  return undefined;
}

export async function issueSignupVerificationCode(
  admin: AdminClient,
  userId: string,
  email: string,
  profile: {
    displayName: string;
    password?: string;
  },
  previousCode?: string | null
) {
  const verificationCode = generateVerificationCode(previousCode ?? undefined);

  const updatePayload: {
    password?: string;
    user_metadata: Record<string, unknown>;
  } = {
    user_metadata: {
      display_name: profile.displayName,
      signup_code: verificationCode,
      signup_code_expires_at: new Date(Date.now() + CODE_TTL_MS).toISOString(),
      signup_code_issued_at: new Date().toISOString(),
    },
  };

  if (profile.password) {
    updatePayload.password = profile.password;
  }

  const { error: updateError } = await admin.auth.admin.updateUserById(userId, updatePayload);

  if (updateError) {
    throw updateError;
  }

  const emailResult = await sendVerificationCodeEmail(
    email,
    formatVerificationCode(verificationCode)
  );

  if (!emailResult || emailResult.error) {
    throw emailResult?.error ?? new Error("Failed to send verification email");
  }

  return verificationCode;
}

export function isSignupCodeExpired(expiresAt: string | null | undefined) {
  if (!expiresAt) {
    return true;
  }

  return new Date(expiresAt).getTime() < Date.now();
}
