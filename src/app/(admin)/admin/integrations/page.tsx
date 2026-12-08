import { PageHeader } from "@/components/ascend/page-header";
import { getMarketplaceProviders } from "@/lib/integrations/framework";
import { createAdminClient } from "@/lib/supabase/admin";
import { isCredentialEncryptionConfigured } from "@/lib/integrations/credentials";

export const metadata = { title: "Admin — Integrations" };

export default async function AdminIntegrationsPage() {
  const providers = getMarketplaceProviders();
  const admin = createAdminClient();
  const { data: connections } = await admin
    .from("integration_connections")
    .select("provider_id, status");

  const byProvider = new Map<string, { total: number; connected: number }>();
  for (const row of connections || []) {
    const current = byProvider.get(row.provider_id) || { total: 0, connected: 0 };
    current.total += 1;
    if (row.status === "connected") current.connected += 1;
    byProvider.set(row.provider_id, current);
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="Integration framework"
        description="Provider adapter readiness and connection counts. Runtime-ready requires CREDENTIALS_ENCRYPTION_KEY plus provider OAuth/API env vars."
      />
      <p className="text-sm text-zinc-500">
        Credential encryption:{" "}
        {isCredentialEncryptionConfigured() ? "configured" : "not configured"}
      </p>
      <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 divide-y divide-white/[0.05]">
        {providers.map((provider) => {
          const usage = byProvider.get(provider.id) || { total: 0, connected: 0 };
          return (
            <div
              key={provider.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"
            >
              <div>
                <p className="text-zinc-100">{provider.name}</p>
                <p className="text-xs text-zinc-500">
                  {provider.category} · {provider.authMode}
                </p>
              </div>
              <div className="text-right text-xs text-zinc-500">
                <p>{provider.statusLabel}</p>
                <p>
                  {usage.connected} connected / {usage.total} connections
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
