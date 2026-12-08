import { z } from "zod";
import { apiError, apiSuccess } from "@/lib/api";
import {
  assertResourceInOrg,
  requireOrgApiContext,
  respondWithRateLimit,
} from "@/lib/security/org-context";

const updateSchema = z.object({
  type: z.enum(["income", "expense"]).optional(),
  amount: z.coerce.number().positive().optional(),
  currency: z.string().optional(),
  category: z.string().max(120).optional().nullable(),
  description: z.string().max(500).optional().nullable(),
  occurredAt: z.string().optional(),
  businessId: z.string().uuid().optional().nullable(),
  agentId: z.string().uuid().optional().nullable(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "transactions",
    writeRoles: ["owner", "administrator", "manager"],
  });
  if ("error" in ctx) return ctx.error;

  const { id } = await context.params;
  const owned = await assertResourceInOrg(
    ctx.supabase,
    "transactions",
    id,
    ctx.organization.id
  );
  if (!owned) {
    return respondWithRateLimit(ctx, apiError("Transaction not found", 404));
  }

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

  if (parsed.data.agentId) {
    const ok = await assertResourceInOrg(
      ctx.supabase,
      "ai_agents",
      parsed.data.agentId,
      ctx.organization.id
    );
    if (!ok) {
      return respondWithRateLimit(ctx, apiError("Agent not found in your organization", 403));
    }
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (parsed.data.type) patch.type = parsed.data.type;
  if (parsed.data.amount !== undefined) patch.amount = parsed.data.amount;
  if (parsed.data.currency) patch.currency = parsed.data.currency;
  if (parsed.data.category !== undefined) patch.category = parsed.data.category;
  if (parsed.data.description !== undefined) patch.description = parsed.data.description;
  if (parsed.data.businessId !== undefined) patch.business_id = parsed.data.businessId;
  if (parsed.data.agentId !== undefined) patch.agent_id = parsed.data.agentId;
  if (parsed.data.occurredAt) {
    const occurred = new Date(parsed.data.occurredAt);
    if (Number.isNaN(occurred.getTime())) {
      return respondWithRateLimit(ctx, apiError("Invalid date"));
    }
    patch.occurred_at = occurred.toISOString();
  }

  const { data, error } = await ctx.supabase
    .from("transactions")
    .update(patch)
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .select("*")
    .single();

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(ctx, apiSuccess({ transaction: data }));
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "transactions",
    writeRoles: ["owner", "administrator", "manager"],
  });
  if ("error" in ctx) return ctx.error;

  const { id } = await context.params;
  const owned = await assertResourceInOrg(
    ctx.supabase,
    "transactions",
    id,
    ctx.organization.id
  );
  if (!owned) {
    return respondWithRateLimit(ctx, apiError("Transaction not found", 404));
  }

  const { error } = await ctx.supabase
    .from("transactions")
    .delete()
    .eq("id", id)
    .eq("organization_id", ctx.organization.id);

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(ctx, apiSuccess({ ok: true }));
}
