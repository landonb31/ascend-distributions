import { PageHeader } from "@/components/ascend/page-header";
import { loadAdminOrganizations } from "@/lib/admin/platform-metrics";
import { formatDate } from "@/lib/utils";
import { AdminSearchForm } from "@/components/admin/admin-search-form";

export const metadata = { title: "Admin — Organizations" };

interface PageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function AdminOrganizationsPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const orgs = await loadAdminOrganizations(params.q);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Organizations"
        description="Tenant workspaces with usage counts. Private ledger amounts are not listed here."
      />
      <AdminSearchForm placeholder="Search organizations…" defaultValue={params.q || ""} />

      <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-zinc-900/40">
        <table className="w-full min-w-[880px] text-sm">
          <thead>
            <tr className="border-b border-white/[0.08] text-left text-xs uppercase tracking-wide text-zinc-500">
              <th className="px-4 py-3 font-medium">Organization</th>
              <th className="px-4 py-3 font-medium">Members</th>
              <th className="px-4 py-3 font-medium">Businesses</th>
              <th className="px-4 py-3 font-medium">Agents</th>
              <th className="px-4 py-3 font-medium">Software</th>
              <th className="px-4 py-3 font-medium">Integrations</th>
              <th className="px-4 py-3 font-medium">Transactions</th>
              <th className="px-4 py-3 font-medium">Onboarded</th>
              <th className="px-4 py-3 font-medium">Created</th>
            </tr>
          </thead>
          <tbody>
            {orgs.map((org) => (
              <tr key={org.id} className="border-b border-white/[0.05] hover:bg-white/[0.02]">
                <td className="px-4 py-3">
                  <p className="font-medium text-zinc-100">{org.name}</p>
                  <p className="text-xs text-zinc-500">{org.billing_email || org.slug || org.id.slice(0, 8)}</p>
                </td>
                <td className="px-4 py-3 text-zinc-300">{org.members}</td>
                <td className="px-4 py-3 text-zinc-300">{org.businesses}</td>
                <td className="px-4 py-3 text-zinc-300">{org.agents}</td>
                <td className="px-4 py-3 text-zinc-300">{org.software}</td>
                <td className="px-4 py-3 text-zinc-300">{org.integrations}</td>
                <td className="px-4 py-3 text-zinc-300">{org.transactions}</td>
                <td className="px-4 py-3 text-zinc-300">
                  {org.onboarding_completed ? "Yes" : "No"}
                </td>
                <td className="px-4 py-3 text-zinc-500">{formatDate(org.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {orgs.length === 0 && (
          <p className="px-4 py-10 text-center text-sm text-zinc-500">No organizations matched.</p>
        )}
      </div>
    </div>
  );
}
