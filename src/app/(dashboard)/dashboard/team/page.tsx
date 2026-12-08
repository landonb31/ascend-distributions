import { PageHeader } from "@/components/ascend/page-header";
import { EmptyState } from "@/components/ascend/empty-state";
import { TeamInviteForm } from "@/components/ascend/team-invite-form";
import { PendingInvitesList } from "@/components/ascend/pending-invites-list";
import { createClient } from "@/lib/supabase/server";
import { resolveActiveOrganization } from "@/lib/organizations";

export const metadata = { title: "Team Members" };

export default async function TeamPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { active: org } = await resolveActiveOrganization(user.id);
  const canManage = org && ["owner", "administrator"].includes(org.role);

  const { data: memberRows } = org
    ? await supabase
        .from("organization_members")
        .select("id, role, user_id, accepted_at")
        .eq("organization_id", org.id)
    : { data: [] as never[] };

  const { data: pendingInvites } = org && canManage
    ? await supabase
        .from("organization_invitations")
        .select("id, email, role, expires_at, accepted_at, revoked_at, created_at")
        .eq("organization_id", org.id)
        .is("accepted_at", null)
        .is("revoked_at", null)
        .order("created_at", { ascending: false })
    : { data: [] as never[] };

  const userIds = (memberRows || []).map((m) => m.user_id);
  const { data: users } = userIds.length
    ? await supabase.from("users").select("id, email").in("id", userIds)
    : { data: [] as never[] };
  const { data: profiles } = userIds.length
    ? await supabase.from("profiles").select("user_id, display_name").in("user_id", userIds)
    : { data: [] as never[] };

  const emailMap = new Map((users || []).map((u) => [u.id, u.email]));
  const nameMap = new Map((profiles || []).map((p) => [p.user_id, p.display_name]));

  return (
    <div className="space-y-8">
      <PageHeader
        title="Team Members"
        description="Organization roles: Owner, Administrator, Manager, Viewer."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,320px)_1fr]">
        {canManage ? <TeamInviteForm /> : null}
        <div className="space-y-6 min-w-0">
          {(memberRows || []).length === 0 ? (
            <EmptyState
              title="No members found"
              description="Your organization membership will appear here after migration."
            />
          ) : (
            <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 divide-y divide-white/[0.05] overflow-hidden">
              {(memberRows || []).map((member) => (
                <div
                  key={member.id}
                  className="flex flex-col gap-2 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-zinc-100">
                      {nameMap.get(member.user_id) || "Member"}
                    </p>
                    <p className="truncate text-xs text-zinc-500">
                      {emailMap.get(member.user_id)}
                    </p>
                  </div>
                  <span className="w-fit rounded-full border border-white/10 px-2.5 py-0.5 text-[11px] uppercase tracking-wide text-zinc-400">
                    {member.role}
                  </span>
                </div>
              ))}
            </div>
          )}

          {canManage && (
            <PendingInvitesList
              invites={(pendingInvites || []).map((invite) => ({
                id: invite.id,
                email: invite.email,
                role: invite.role,
                expiresAt: invite.expires_at,
              }))}
            />
          )}
        </div>
      </div>
    </div>
  );
}
