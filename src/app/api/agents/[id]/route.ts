import { z } from "zod";
import { apiError, apiSuccess } from "@/lib/api";
import {
  assertResourceInOrg,
  requireOrgApiContext,
  respondWithRateLimit,
} from "@/lib/security/org-context";

const updateSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  description: z.string().max(2000).optional().nullable(),
  status: z.enum(["active", "paused", "archived"]).optional(),
  provider: z.string().max(80).optional().nullable(),
  monthlyOperatingCost: z.coerce.number().min(0).optional(),
  hostingCost: z.coerce.number().min(0).optional(),
  apiSpend: z.coerce.number().min(0).optional(),
  subscriptionRevenue: z.coerce.number().min(0).optional(),
  customerRevenue: z.coerce.number().min(0).optional(),
  businessId: z.string().uuid().optional().nullable(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "agents",
    writeRoles: ["owner", "administrator", "manager"],
  });
  if ("error" in ctx) return ctx.error;

  const { id } = await context.params;
  const owned = await assertResourceInOrg(ctx.supabase, "ai_agents", id, ctx.organization.id);
  if (!owned) return respondWithRateLimit(ctx, apiError("Agent not found", 404));

  const body = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return respondWithRateLimit(
      ctx,
      apiError(parsed.error.errors[0]?.message || "Invalid input")
    );
  }

  if (parsed.data.businessId) {
    const ok = await assertResourceInOrg(
      ctx.supabase,
      "businesses",
      parsed.data.businessId,
      ctx.organization.id
    );
    if (!ok) {
      return respondWithRateLimit(ctx, apiError("Business not found in your organization", 403));
    }
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (parsed.data.name) patch.name = parsed.data.name;
  if (parsed.data.description !== undefined) patch.description = parsed.data.description;
  if (parsed.data.status) patch.status = parsed.data.status;
  if (parsed.data.provider !== undefined) patch.provider = parsed.data.provider;
  if (parsed.data.monthlyOperatingCost !== undefined) {
    patch.monthly_operating_cost = parsed.data.monthlyOperatingCost;
  }
  if (parsed.data.hostingCost !== undefined) patch.hosting_cost = parsed.data.hostingCost;
  if (parsed.data.apiSpend !== undefined) patch.api_spend = parsed.data.apiSpend;
  if (parsed.data.subscriptionRevenue !== undefined) {
    patch.subscription_revenue = parsed.data.subscriptionRevenue;
  }
  if (parsed.data.customerRevenue !== undefined) {
    patch.customer_revenue = parsed.data.customerRevenue;
  }
  if (parsed.data.businessId !== undefined) patch.business_id = parsed.data.businessId;

  const { data, error } = await ctx.supabase
    .from("ai_agents")
    .update(patch)
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .select("*")
    .single();

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(ctx, apiSuccess({ agent: data }));
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "agents",
    writeRoles: ["owner", "administrator", "manager"],
  });
  if ("error" in ctx) return ctx.error;

  const { id } = await context.params;
  const owned = await assertResourceInOrg(ctx.supabase, "ai_agents", id, ctx.organization.id);
  if (!owned) return respondWithRateLimit(ctx, apiError("Agent not found", 404));

  const { error } = await ctx.supabase
    .from("ai_agents")
    .delete()
    .eq("id", id)
    .eq("organization_id", ctx.organization.id);

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(ctx, apiSuccess({ ok: true }));
}
