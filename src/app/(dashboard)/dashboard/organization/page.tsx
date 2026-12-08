import { PageHeader } from "@/components/ascend/page-header";
import { OrganizationSettingsForm } from "@/components/ascend/organization-settings-form";
import { createClient } from "@/lib/supabase/server";
import { resolveActiveOrganization } from "@/lib/organizations";
import { redirect } from "next/navigation";

export const metadata = { title: "Organization" };

export default async function OrganizationSettingsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { active, orgs } = await resolveActiveOrganization(user.id);
  if (!active) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Organization"
          description="You are not a member of any organization yet."
        />
      </div>
    );
  }

  const canEdit = active.role === "owner" || active.role === "administrator";

  return (
    <div className="space-y-8">
      <PageHeader
        title="Organization"
        description="Manage the active organization name, review your role, and leave when permitted."
      />
      <OrganizationSettingsForm
        organization={active}
        canEdit={canEdit}
        canLeave
        organizationsCount={orgs.length}
      />
    </div>
  );
}
