import { PageHeader } from "@/components/ascend/page-header";
import { IntegrationMarketplace } from "@/components/ascend/integration-marketplace";
import { getMarketplaceProviders } from "@/lib/integrations/framework";
import { createClient } from "@/lib/supabase/server";
import { resolveActiveOrganization } from "@/lib/organizations";

export const metadata = { title: "Integrations" };

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ oauth?: string; provider?: string; message?: string }>;
}) {
  const params = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { active: org } = await resolveActiveOrganization(user.id);
  const { data: connections } = org
    ? await supabase
        .from("integration_connections")
        .select(
          "id, provider_id, status, health_status, last_synced_at, last_error, account_label, auth_mode"
        )
        .eq("organization_id", org.id)
    : { data: [] as never[] };

  const providers = getMarketplaceProviders();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Integrations"
        description="Connect providers through ASCEND’s integration marketplace. Connected status appears only after authentication succeeds."
      />
      <IntegrationMarketplace
        providers={providers}
        connections={connections || []}
        oauthStatus={params.oauth}
        oauthProvider={params.provider}
        oauthMessage={params.message}
      />
    </div>
  );
}
