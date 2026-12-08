import { PageHeader } from "@/components/ascend/page-header";
import { EmptyState } from "@/components/ascend/empty-state";
import { CreateBusinessForm } from "@/components/ascend/create-business-form";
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
                <div
                  key={b.id}
                  className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-medium text-zinc-100">{b.name}</h3>
                      {b.industry && <p className="mt-1 text-xs text-zinc-500">{b.industry}</p>}
                    </div>
                    <span className="text-[11px] uppercase tracking-wide text-zinc-500">
                      {b.is_active ? "Active" : "Inactive"}
                    </span>
                  </div>
                  {b.description && (
                    <p className="mt-3 text-sm text-zinc-400 line-clamp-3">{b.description}</p>
                  )}
                  {b.website && (
                    <a
                      href={b.website}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-3 inline-block text-xs text-sky-400 hover:text-sky-300"
                    >
                      {b.website}
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
