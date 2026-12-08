import { z } from "zod";
import { apiError, apiSuccess } from "@/lib/api";
import { getAuthRedirectBaseUrl } from "@/lib/auth-url";
import { sendTeamInvitationEmail } from "@/lib/email";
import {
  createOrganizationInvitation,
} from "@/lib/invitations";
import {
  enforceUsageLimit,
  requireOrgApiContext,
  respondWithRateLimit,
} from "@/lib/security/org-context";
import { planAllowsTeamInvites } from "@/lib/security/subscription";
import { createAdminClient } from "@/lib/supabase/admin";
import { findUserByEmail } from "@/lib/signup-verification";

const inviteSchema = z.object({
  email: z.string().email(),
  role: z.enum(["administrator", "manager", "viewer"]).default("viewer"),
});

export async function GET(request: Request) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "team",
    writeRoles: ["owner", "administrator"],
  });
  if ("error" in ctx) return ctx.error;

  const { data, error } = await ctx.supabase
    .from("organization_invitations")
    .select("id, email, role, expires_at, accepted_at, revoked_at, created_at")
    .eq("organization_id", ctx.organization.id)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(ctx, apiSuccess({ invitations: data || [] }));
}

export async function POST(request: Request) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "team",
    writeRoles: ["owner", "administrator"],
  });
  if ("error" in ctx) return ctx.error;

  if (!planAllowsTeamInvites(ctx.subscription.plan)) {
    return respondWithRateLimit(
      ctx,
      apiError("Your plan does not include team invitations. Upgrade to invite members.", 403)
    );
  }

  const usage = await enforceUsageLimit(ctx, "teamMembers", "Team members");
  if ("error" in usage) return usage.error;

  const body = await request.json().catch(() => null);
  const parsed = inviteSchema.safeParse(body);
  if (!parsed.success) {
    return respondWithRateLimit(
      ctx,
      apiError(parsed.error.errors[0]?.message || "Invalid input")
    );
  }

  const email = parsed.data.email.toLowerCase();
  const admin = createAdminClient();
  const existing = await findUserByEmail(admin, email);

  if (existing) {
    const { data: already } = await ctx.supabase
      .from("organization_members")
      .select("id")
      .eq("organization_id", ctx.organization.id)
      .eq("user_id", existing.id)
      .maybeSingle();

    if (already) {
      return respondWithRateLimit(
        ctx,
        apiError("User is already a member of this organization", 400)
      );
    }

    // Existing confirmed account: add immediately AND send invite record for audit
    if (existing.email_confirmed_at) {
      const { error } = await ctx.supabase.from("organization_members").insert({
        organization_id: ctx.organization.id,
        user_id: existing.id,
        role: parsed.data.role,
        invited_email: email,
        invited_at: new Date().toISOString(),
        accepted_at: new Date().toISOString(),
      });
      if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));

      await ctx.supabase.from("audit_logs").insert({
        organization_id: ctx.organization.id,
        user_id: ctx.user.id,
        action: "team.member_added",
        resource_type: "organization_member",
        metadata: { email, role: parsed.data.role, userId: existing.id },
      });

      return respondWithRateLimit(
        ctx,
        apiSuccess({
          status: "added",
          message: "Existing ASCEND user added to your organization.",
        })
      );
    }
  }

  let invitation;
  let token: string;
  try {
    const created = await createOrganizationInvitation({
      organizationId: ctx.organization.id,
      email,
      role: parsed.data.role,
      invitedBy: ctx.user.id,
    });
    invitation = created.invitation;
    token = created.token;
  } catch (error) {
    return respondWithRateLimit(
      ctx,
      apiError(error instanceof Error ? error.message : "Failed to create invitation", 500)
    );
  }

  const acceptUrl = `${getAuthRedirectBaseUrl()}/invite/${token}`;
  const inviterName =
    ctx.user.user_metadata?.display_name ||
    ctx.user.email?.split("@")[0] ||
    "A teammate";

  try {
    await sendTeamInvitationEmail({
      to: email,
      organizationName: ctx.organization.name,
      inviterName,
      role: parsed.data.role,
      acceptUrl,
      expiresAt: invitation.expires_at,
    });
  } catch (error) {
    console.error("Invite email error:", error);
  }

  await ctx.supabase.from("audit_logs").insert({
    organization_id: ctx.organization.id,
    user_id: ctx.user.id,
    action: "team.invite_created",
    resource_type: "organization_invitation",
    resource_id: invitation.id,
    metadata: { email, role: parsed.data.role },
  });

  return respondWithRateLimit(
    ctx,
    apiSuccess({
      status: "invited",
      invitationId: invitation.id,
      expiresAt: invitation.expires_at,
      message: existing
        ? "Invitation created. Ask them to verify their account and open the invite link."
        : "Invitation email sent. They can register with that email, then accept the invite.",
    })
  );
}
