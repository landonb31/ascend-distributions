import { PageHeader } from "@/components/ascend/page-header";
import { loadAdminUsers } from "@/lib/admin/platform-metrics";
import { formatDate } from "@/lib/utils";
import { AdminSearchForm } from "@/components/admin/admin-search-form";

export const metadata = { title: "Admin — Users" };

interface PageProps {
  searchParams: Promise<{ q?: string }>;
}

export default async function AdminUsersPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const users = await loadAdminUsers(params.q);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Customer users"
        description="Registered accounts, subscription status, and organization membership counts. Credentials are never shown."
      />
      <AdminSearchForm placeholder="Search by email…" defaultValue={params.q || ""} />

      <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-zinc-900/40">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-white/[0.08] text-left text-xs uppercase tracking-wide text-zinc-500">
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Email</th>
              <th className="px-4 py-3 font-medium">Role</th>
              <th className="px-4 py-3 font-medium">Plan</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Orgs</th>
              <th className="px-4 py-3 font-medium">Joined</th>
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id} className="border-b border-white/[0.05] hover:bg-white/[0.02]">
                <td className="px-4 py-3 text-zinc-100">{user.displayName || "—"}</td>
                <td className="px-4 py-3 text-zinc-400">{user.email}</td>
                <td className="px-4 py-3 capitalize text-zinc-300">{user.role}</td>
                <td className="px-4 py-3 text-zinc-300">{user.subscription.plan}</td>
                <td className="px-4 py-3 capitalize text-zinc-300">
                  {user.subscription.status}
                  {user.subscription.cancelAtPeriodEnd ? " · canceling" : ""}
                </td>
                <td className="px-4 py-3 text-zinc-300">{user.organizationCount}</td>
                <td className="px-4 py-3 text-zinc-500">{formatDate(user.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {users.length === 0 && (
          <p className="px-4 py-10 text-center text-sm text-zinc-500">No users matched.</p>
        )}
      </div>
    </div>
  );
}
