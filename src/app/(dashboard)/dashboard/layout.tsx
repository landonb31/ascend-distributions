import { DashboardSidebar } from "@/components/layout/dashboard-sidebar";
import { DashboardHeader } from "@/components/layout/dashboard-header";
import { SupabaseSetupNotice } from "@/components/auth/supabase-setup-notice";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/server";
import {
  ensureUserOrganization,
  resolveActiveOrganization,
} from "@/lib/organizations";
import { redirect } from "next/navigation";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!isSupabaseConfigured()) {
    return <SupabaseSetupNotice title="Dashboard requires Supabase" />;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, avatar_url")
    .eq("user_id", user.id)
    .single();

  const displayName =
    profile?.display_name || user.email?.split("@")[0] || "Operator";

  let organizations: Awaited<ReturnType<typeof resolveActiveOrganization>>["orgs"] = [];
  let activeOrganizationId: string | null = null;

  try {
    let resolved = await resolveActiveOrganization(user.id);
    if (resolved.orgs.length === 0) {
      await ensureUserOrganization(
        user.id,
        user.email || "",
        displayName
      );
      resolved = await resolveActiveOrganization(user.id);
    }
    organizations = resolved.orgs;
    activeOrganizationId = resolved.active?.id ?? null;
  } catch {
    organizations = [];
    activeOrganizationId = null;
  }

  return (
    <div className="relative min-h-screen bg-zinc-950 text-zinc-100">
      <DashboardSidebar
        organizations={organizations}
        activeOrganizationId={activeOrganizationId}
        user={{
          displayName,
          avatarUrl: profile?.avatar_url,
          email: user.email || "",
        }}
      />
      <div className="relative lg:pl-64">
        <DashboardHeader displayName={displayName} />
        <div className="pt-14 lg:pt-0">
          <div className="mx-auto max-w-7xl px-3 py-6 sm:px-6 sm:py-8 lg:px-8">{children}</div>
        </div>
      </div>
    </div>
  );
}
