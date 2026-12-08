import { z } from "zod";
import { apiError, apiSuccess } from "@/lib/api";
import {
  assertResourceInOrg,
  requireOrgApiContext,
  respondWithRateLimit,
} from "@/lib/security/org-context";

const createSchema = z.object({
  type: z.enum(["income", "expense"]),
  amount: z.coerce.number().positive(),
  currency: z.string().default("USD"),
  category: z.string().max(120).optional(),
  description: z.string().max(500).optional(),
  occurredAt: z.string().datetime().or(z.string().min(8)),
  businessId: z.string().uuid().optional().nullable(),
  agentId: z.string().uuid().optional().nullable(),
});

export async function GET(request: Request) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "transactions",
  });
  if ("error" in ctx) return ctx.error;

  const { searchParams } = new URL(request.url);
  const type = searchParams.get("type");

  let query = ctx.supabase
    .from("transactions")
    .select("*")
    .eq("organization_id", ctx.organization.id)
    .order("occurred_at", { ascending: false })
    .limit(200);

  if (type === "income" || type === "expense") {
    query = query.eq("type", type);
  }

  const { data, error } = await query;
  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(ctx, apiSuccess({ transactions: data || [] }));
}

export async function POST(request: Request) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "transactions",
    writeRoles: ["owner", "administrator", "manager"],
  });
  if ("error" in ctx) return ctx.error;

  const body = await request.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return respondWithRateLimit(
      ctx,
      apiError(parsed.error.errors[0]?.message || "Invalid input")
    );
  }

  const occurred = new Date(parsed.data.occurredAt);
  if (Number.isNaN(occurred.getTime())) {
    return respondWithRateLimit(ctx, apiError("Invalid date"));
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

  const { data, error } = await ctx.supabase
    .from("transactions")
    .insert({
      organization_id: ctx.organization.id,
      business_id: parsed.data.businessId || null,
      agent_id: parsed.data.agentId || null,
      type: parsed.data.type,
      amount: parsed.data.amount,
      currency: parsed.data.currency,
      category: parsed.data.category || null,
      description: parsed.data.description || null,
      occurred_at: occurred.toISOString(),
      source: "manual",
      created_by: ctx.user.id,
    })
    .select("*")
    .single();

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(ctx, apiSuccess({ transaction: data }));
}
