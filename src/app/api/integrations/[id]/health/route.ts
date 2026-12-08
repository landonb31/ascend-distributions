import { apiError, apiSuccess } from "@/lib/api";
import { runConnectionHealthCheck } from "@/lib/integrations/sync-service";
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

  const result = await runConnectionHealthCheck(ctx.supabase, {
    organizationId: ctx.organization.id,
    connectionId: id,
    userId: ctx.user.id,
  });

  if (!result.ok) {
    return respondWithRateLimit(
      ctx,
      apiError(result.message || "Health check failed", 400)
    );
  }

  return respondWithRateLimit(
    ctx,
    apiSuccess({
      ok: true,
      healthStatus: result.healthStatus,
      accountLabel: result.accountLabel,
    })
  );
}
