import { apiError, apiSuccess } from "@/lib/api";
import { getMarketplaceProviders } from "@/lib/integrations/framework";
import {
  requireOrgApiContext,
  respondWithRateLimit,
} from "@/lib/security/org-context";

export async function GET(request: Request) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "integrations",
    requireActiveSubscription: false,
  });
  if ("error" in ctx) return ctx.error;

  const { data: connections, error } = await ctx.supabase
    .from("integration_connections")
    .select(
      "id, provider_id, status, health_status, last_synced_at, last_error, created_at, updated_at"
    )
    .eq("organization_id", ctx.organization.id)
    .order("created_at", { ascending: false });

  if (error) {
    return respondWithRateLimit(ctx, apiError(error.message, 500));
  }

  // Never return credentials_encrypted
  return respondWithRateLimit(
    ctx,
    apiSuccess({
      providers: getMarketplaceProviders(),
      connections: connections || [],
    })
  );
}
