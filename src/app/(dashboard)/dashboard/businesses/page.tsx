import { PageHeader } from "@/components/ascend/page-header";
import { EmptyState } from "@/components/ascend/empty-state";
import { CreateBusinessForm } from "@/components/ascend/create-business-form";
import { BusinessCard } from "@/components/ascend/business-card";
import { createClient } from "@/lib/supabase/server";
import { resolveActiveOrganization } from "@/lib/organizations";

export const metadata = { title: "Businesses" };

export default async function BusinessesPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { active: org } = await resolveActiveOrganization(user.id);
  const canEdit = Boolean(org && ["owner", "administrator", "manager"].includes(org.role));

  const { data: businesses } = org
    ? await supabase
        .from("businesses")
        .select("*")
        .eq("organization_id", org.id)
        .order("created_at", { ascending: false })
    : { data: [] as never[] };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Businesses"
        description="Create and manage the ventures you operate under this organization."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,320px)_1fr]">
        <CreateBusinessForm />
        <div className="min-w-0">
          {(businesses || []).length === 0 ? (
            <EmptyState
              title="No businesses yet"
              description="Add your first business to start tracking revenue, expenses, and performance."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {(businesses || []).map((b) => (
                <BusinessCard key={b.id} business={b} canEdit={canEdit} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
