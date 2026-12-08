import { PageHeader } from "@/components/ascend/page-header";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatDate } from "@/lib/utils";
import { AdminRequestActions } from "@/components/admin/admin-request-actions";

export const metadata = { title: "Admin — Account Requests" };

export default async function AdminRequestsPage() {
  const admin = createAdminClient();
  const { data: requests } = await admin
    .from("account_requests")
    .select("id, user_id, request_type, status, notes, organization_id, created_at, completed_at")
    .order("created_at", { ascending: false })
    .limit(100);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Account requests"
        description="Data export and account deletion queue. Approve, reject, or fulfill with organization scoping."
      />
      <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-zinc-900/40">
        <table className="w-full min-w-[820px] text-sm">
          <thead>
            <tr className="border-b border-white/[0.08] text-left text-xs uppercase tracking-wide text-zinc-500">
              <th className="px-4 py-3 font-medium">Type</th>
              <th className="px-4 py-3 font-medium">User</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Org</th>
              <th className="px-4 py-3 font-medium">Created</th>
              <th className="px-4 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody>
            {(requests || []).map((row) => (
              <tr key={row.id} className="border-b border-white/[0.05]">
                <td className="px-4 py-3 text-zinc-200">{row.request_type}</td>
                <td className="px-4 py-3 font-mono text-xs text-zinc-500">
                  {row.user_id.slice(0, 8)}…
                </td>
                <td className="px-4 py-3 capitalize text-zinc-300">{row.status}</td>
                <td className="px-4 py-3 font-mono text-xs text-zinc-500">
                  {row.organization_id ? `${row.organization_id.slice(0, 8)}…` : "—"}
                </td>
                <td className="px-4 py-3 text-zinc-500">{formatDate(row.created_at)}</td>
                <td className="px-4 py-3">
                  <AdminRequestActions
                    requestId={row.id}
                    requestType={row.request_type}
                    status={row.status}
                    organizationId={row.organization_id}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {(!requests || requests.length === 0) && (
          <p className="px-4 py-10 text-center text-sm text-zinc-500">No account requests.</p>
        )}
      </div>
    </div>
  );
}
