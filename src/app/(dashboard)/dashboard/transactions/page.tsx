import { PageHeader } from "@/components/ascend/page-header";
import { EmptyState } from "@/components/ascend/empty-state";
import { CreateTransactionForm } from "@/components/ascend/create-transaction-form";
import { createClient } from "@/lib/supabase/server";
import { resolveActiveOrganization } from "@/lib/organizations";
import { formatCurrency } from "@/lib/utils";

export const metadata = { title: "Transactions" };

export default async function TransactionsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { active: org } = await resolveActiveOrganization(user.id);

  const [{ data: transactions }, { data: businesses }] = org
    ? await Promise.all([
        supabase
          .from("transactions")
          .select("*")
          .eq("organization_id", org.id)
          .order("occurred_at", { ascending: false })
          .limit(100),
        supabase.from("businesses").select("id, name").eq("organization_id", org.id),
      ])
    : [{ data: [] as never[] }, { data: [] as never[] }];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Transactions"
        description="All income and expenses from manual entry or future integrations."
      />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,320px)_1fr]">
        <CreateTransactionForm businesses={businesses || []} />
        <div className="min-w-0 rounded-xl border border-white/[0.08] bg-zinc-900/50 overflow-hidden">
          {(transactions || []).length === 0 ? (
            <div className="p-4">
              <EmptyState
                title="Ledger is empty"
                description="Add a manual transaction to start building real financial metrics."
              />
            </div>
          ) : (
            <>
              <div className="md:hidden divide-y divide-white/[0.05]">
                {(transactions || []).map((tx) => (
                  <div key={tx.id} className="space-y-1 px-4 py-3 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <p className="font-medium capitalize text-zinc-200">{tx.type}</p>
                      <p
                        className={
                          tx.type === "income" ? "text-emerald-400" : "text-zinc-200"
                        }
                      >
                        {formatCurrency(Number(tx.amount))}
                      </p>
                    </div>
                    <p className="text-xs text-zinc-500">
                      {new Date(tx.occurred_at).toLocaleDateString()}
                      {tx.category ? ` · ${tx.category}` : ""}
                    </p>
                    {tx.description ? (
                      <p className="truncate text-zinc-400">{tx.description}</p>
                    ) : null}
                  </div>
                ))}
              </div>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="border-b border-white/[0.06] text-left text-xs uppercase tracking-wide text-zinc-500">
                    <tr>
                      <th className="px-4 py-3 font-medium">Date</th>
                      <th className="px-4 py-3 font-medium">Type</th>
                      <th className="px-4 py-3 font-medium">Category</th>
                      <th className="px-4 py-3 font-medium">Description</th>
                      <th className="px-4 py-3 font-medium text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.05]">
                    {(transactions || []).map((tx) => (
                      <tr key={tx.id} className="text-zinc-300">
                        <td className="px-4 py-3 whitespace-nowrap">
                          {new Date(tx.occurred_at).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 capitalize">{tx.type}</td>
                        <td className="px-4 py-3">{tx.category || "—"}</td>
                        <td className="px-4 py-3 max-w-[240px] truncate">
                          {tx.description || "—"}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-medium ${
                            tx.type === "income" ? "text-emerald-400" : "text-zinc-200"
                          }`}
                        >
                          {formatCurrency(Number(tx.amount))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
