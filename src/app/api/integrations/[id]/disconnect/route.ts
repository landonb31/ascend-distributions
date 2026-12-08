import { apiError, apiSuccess } from "@/lib/api";
import { getIntegrationAdapter } from "@/lib/integrations/framework";
import {
  clearConnectionCredentials,
  getConnectionById,
  loadDecryptedCredentials,
} from "@/lib/integrations/connection-service";
import { logPlatformEvent } from "@/lib/ops/events";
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

  const connection = await getConnectionById(ctx.supabase, ctx.organization.id, id);
  if (!connection) {
    return respondWithRateLimit(ctx, apiError("Connection not found", 404));
  }

  // Best-effort provider revoke — never block disconnect on revoke failure
  if (connection.credentials_encrypted) {
    try {
      const adapter = getIntegrationAdapter(connection.provider_id);
      if (adapter?.revoke) {
        const credentials = loadDecryptedCredentials(connection);
        await adapter.revoke(credentials);
      }
    } catch {
      // Credentials are still cleared locally
    }
  }

  try {
    await clearConnectionCredentials(ctx.supabase, ctx.organization.id, id);
  } catch (error) {
    await logPlatformEvent({
      category: "integration_sync",
      severity: "error",
      source: "integrations.disconnect",
      message: "Failed to disconnect integration",
      organizationId: ctx.organization.id,
      userId: ctx.user.id,
      metadata: { connectionId: id },
    });
    return respondWithRateLimit(
      ctx,
      apiError(error instanceof Error ? error.message : "Disconnect failed", 500)
    );
  }

  await ctx.supabase.from("audit_logs").insert({
    organization_id: ctx.organization.id,
    user_id: ctx.user.id,
    action: "integration.disconnected",
    resource_type: "integration_connection",
    resource_id: id,
    metadata: { providerId: connection.provider_id },
  });

  return respondWithRateLimit(ctx, apiSuccess({ ok: true, status: "disconnected" }));
}
