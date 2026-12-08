import { PageHeader } from "@/components/ascend/page-header";
import { EmptyState } from "@/components/ascend/empty-state";
import { CreateAgentForm } from "@/components/ascend/create-agent-form";
import { MetricCard } from "@/components/ascend/metric-card";
import { createClient } from "@/lib/supabase/server";
import { resolveActiveOrganization } from "@/lib/organizations";
import { formatCurrency } from "@/lib/utils";

export const metadata = { title: "AI Agents" };

export default async function AgentsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { active: org } = await resolveActiveOrganization(user.id);
  const { data: agents } = org
    ? await supabase
        .from("ai_agents")
        .select("*")
        .eq("organization_id", org.id)
        .order("created_at", { ascending: false })
    : { data: [] as never[] };

  const list = agents || [];
  const totalCost = list.reduce(
    (s, a) =>
      s +
      Number(a.monthly_operating_cost || 0) +
      Number(a.api_spend || 0) +
      Number(a.hosting_cost || 0),
    0
  );
  const totalRevenue = list.reduce(
    (s, a) => s + Number(a.subscription_revenue || 0) + Number(a.customer_revenue || 0),
    0
  );

  return (
    <div className="space-y-8">
      <PageHeader
        title="AI Agents"
        description="Track bots, automations, and AI systems — costs are never claimed as connected until verified."
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard label="Agents" value={String(list.length)} />
        <MetricCard label="Operating costs" value={formatCurrency(totalCost)} />
        <MetricCard label="Attributed revenue" value={formatCurrency(totalRevenue)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,320px)_1fr]">
        <CreateAgentForm />
        <div className="min-w-0">
          {list.length === 0 ? (
            <EmptyState
              title="No agents registered"
              description="Add TradeCopilot, support bots, or custom automations to track profitability."
            />
          ) : (
            <div className="space-y-3">
              {list.map((agent) => {
                const cost =
                  Number(agent.monthly_operating_cost || 0) +
                  Number(agent.api_spend || 0) +
                  Number(agent.hosting_cost || 0);
                const revenue =
                  Number(agent.subscription_revenue || 0) + Number(agent.customer_revenue || 0);
                return (
                  <div
                    key={agent.id}
                    className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <h3 className="font-medium text-zinc-100">{agent.name}</h3>
                        <p className="mt-1 text-xs text-zinc-500">
                          {agent.provider || "Provider unset"} · {agent.status}
                          {" · "}
                          {agent.is_connected ? "Connected" : "Not connected"}
                        </p>
                      </div>
                      <div className="text-right text-sm">
                        <p className="text-zinc-400">Cost {formatCurrency(cost)}</p>
                        <p className="text-emerald-400">Rev {formatCurrency(revenue)}</p>
                        <p className="text-zinc-200">P/L {formatCurrency(revenue - cost)}</p>
                      </div>
                    </div>
                    {agent.description && (
                      <p className="mt-3 text-sm text-zinc-400">{agent.description}</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
