import { apiError, apiSuccess } from "@/lib/api";
import { getAuthRedirectBaseUrl } from "@/lib/auth-url";
import { sendTeamInvitationEmail } from "@/lib/email";
import {
  generateInviteToken,
  hashInviteToken,
  inviteExpiryDate,
  revokeInvitation,
} from "@/lib/invitations";
import {
  requireOrgApiContext,
  respondWithRateLimit,
} from "@/lib/security/org-context";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "team",
    writeRoles: ["owner", "administrator"],
  });
  if ("error" in ctx) return ctx.error;

  const { id } = await context.params;
  const body = await request.json().catch(() => ({}));
  const action = body?.action || "resend";
  if (action !== "resend") {
    return respondWithRateLimit(ctx, apiError("Unsupported action", 400));
  }

  const admin = createAdminClient();
  const { data: invite, error } = await admin
    .from("organization_invitations")
    .select("*")
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .maybeSingle();

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  if (!invite) return respondWithRateLimit(ctx, apiError("Invitation not found", 404));
  if (invite.accepted_at) {
    return respondWithRateLimit(ctx, apiError("Invitation already accepted", 400));
  }
  if (invite.revoked_at) {
    return respondWithRateLimit(ctx, apiError("Invitation was revoked", 400));
  }

  const token = generateInviteToken();
  const tokenHash = hashInviteToken(token);
  const expiresAt = inviteExpiryDate().toISOString();

  const { error: updateError } = await admin
    .from("organization_invitations")
    .update({
      token_hash: tokenHash,
      expires_at: expiresAt,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("organization_id", ctx.organization.id);

  if (updateError) {
    return respondWithRateLimit(ctx, apiError(updateError.message, 500));
  }

  const acceptUrl = `${getAuthRedirectBaseUrl()}/invite/${token}`;
  const inviterName =
    ctx.user.user_metadata?.display_name ||
    ctx.user.email?.split("@")[0] ||
    "A teammate";

  try {
    await sendTeamInvitationEmail({
      to: invite.email,
      organizationName: ctx.organization.name,
      inviterName,
      role: invite.role,
      acceptUrl,
      expiresAt,
    });
  } catch (emailError) {
    console.error("Invite resend email error:", emailError);
    return respondWithRateLimit(
      ctx,
      apiError(
        emailError instanceof Error ? emailError.message : "Could not resend invitation email",
        502
      )
    );
  }

  await ctx.supabase.from("audit_logs").insert({
    organization_id: ctx.organization.id,
    user_id: ctx.user.id,
    action: "team.invite_resent",
    resource_type: "organization_invitation",
    resource_id: id,
    metadata: { email: invite.email },
  });

  return respondWithRateLimit(
    ctx,
    apiSuccess({ ok: true, status: "resent", expiresAt })
  );
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "team",
    writeRoles: ["owner", "administrator"],
  });
  if ("error" in ctx) return ctx.error;

  const { id } = await context.params;

  try {
    await revokeInvitation(id, ctx.organization.id);
  } catch (revokeError) {
    return respondWithRateLimit(
      ctx,
      apiError(
        revokeError instanceof Error ? revokeError.message : "Could not revoke invitation",
        400
      )
    );
  }

  await ctx.supabase.from("audit_logs").insert({
    organization_id: ctx.organization.id,
    user_id: ctx.user.id,
    action: "team.invite_revoked",
    resource_type: "organization_invitation",
    resource_id: id,
  });

  return respondWithRateLimit(ctx, apiSuccess({ ok: true, status: "revoked" }));
}
