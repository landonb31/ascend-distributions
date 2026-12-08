import { PageHeader } from "@/components/ascend/page-header";
import { EmptyState } from "@/components/ascend/empty-state";
import { createClient } from "@/lib/supabase/server";
import { resolveActiveOrganization } from "@/lib/organizations";
import { SoftwareCreateForm } from "@/components/ascend/software-create-form";
import { formatCurrency } from "@/lib/utils";

export const metadata = { title: "Software & Applications" };

export default async function SoftwarePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { active: org } = await resolveActiveOrganization(user.id);
  const { data: apps } = org
    ? await supabase
        .from("software_applications")
        .select("*")
        .eq("organization_id", org.id)
        .order("created_at", { ascending: false })
    : { data: [] as never[] };

  return (
    <div className="space-y-8">
      <PageHeader
        title="Software & Applications"
        description="Track SaaS products and software systems you operate."
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,320px)_1fr]">
        <SoftwareCreateForm />
        {(apps || []).length === 0 ? (
          <EmptyState
            title="No software registered"
            description="Add the applications you build or operate to monitor costs and revenue."
          />
        ) : (
          <div className="space-y-3">
            {(apps || []).map((app) => {
              const cost =
                Number(app.monthly_operating_cost || 0) + Number(app.hosting_cost || 0);
              const revenue =
                Number(app.subscription_revenue || 0) + Number(app.customer_revenue || 0);
              return (
                <div key={app.id} className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5">
                  <div className="flex justify-between gap-3">
                    <div>
                      <h3 className="font-medium text-zinc-100">{app.name}</h3>
                      <p className="mt-1 text-xs text-zinc-500">{app.status}</p>
                    </div>
                    <div className="text-right text-sm text-zinc-300">
                      <p>Cost {formatCurrency(cost)}</p>
                      <p className="text-emerald-400">Rev {formatCurrency(revenue)}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
