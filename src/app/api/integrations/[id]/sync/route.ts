import { apiError, apiSuccess } from "@/lib/api";
import { redactProviderErrorMessage } from "@/lib/integrations/credentials";
import { runConnectionSync } from "@/lib/integrations/sync-service";
import {
  requireOrgApiContext,
  respondWithRateLimit,
  assertResourceInOrg,
} from "@/lib/security/org-context";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "integrations",
    writeRoles: ["owner", "administrator", "manager"],
  });
  if ("error" in ctx) return ctx.error;

  const { id } = await context.params;
  const belongs = await assertResourceInOrg(
    ctx.supabase,
    "integration_connections",
    id,
    ctx.organization.id
  );
  if (!belongs) {
    return respondWithRateLimit(ctx, apiError("Connection not found", 404));
  }

  const result = await runConnectionSync(ctx.supabase, {
    organizationId: ctx.organization.id,
    connectionId: id,
    userId: ctx.user.id,
  });

  if (!result.ok) {
    const status = result.error?.includes("already in progress") ? 409 : 400;
    return respondWithRateLimit(
      ctx,
      apiError(redactProviderErrorMessage(result.error || "Sync failed"), status)
    );
  }

  await ctx.supabase.from("audit_logs").insert({
    organization_id: ctx.organization.id,
    user_id: ctx.user.id,
    action: "integration.synced",
    resource_type: "integration_connection",
    resource_id: id,
    metadata: { records: result.records },
  });

  return respondWithRateLimit(
    ctx,
    apiSuccess({
      ok: true,
      records: result.records,
      healthStatus: result.healthStatus,
      accountLabel: result.accountLabel,
      balances: result.balances,
      usage: result.usage,
    })
  );
}
