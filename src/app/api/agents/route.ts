import { z } from "zod";
import { apiError, apiSuccess } from "@/lib/api";
import {
  assertResourceInOrg,
  enforceUsageLimit,
  requireOrgApiContext,
  respondWithRateLimit,
} from "@/lib/security/org-context";

const createSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional(),
  provider: z.string().max(80).optional(),
  monthlyOperatingCost: z.coerce.number().min(0).default(0),
  hostingCost: z.coerce.number().min(0).default(0),
  apiSpend: z.coerce.number().min(0).default(0),
  subscriptionRevenue: z.coerce.number().min(0).default(0),
  customerRevenue: z.coerce.number().min(0).default(0),
  businessId: z.string().uuid().optional().nullable(),
});

export async function GET(request: Request) {
  const ctx = await requireOrgApiContext({ request, rateLimit: "agents" });
  if ("error" in ctx) return ctx.error;

  const { data, error } = await ctx.supabase
    .from("ai_agents")
    .select("*")
    .eq("organization_id", ctx.organization.id)
    .order("created_at", { ascending: false });

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(ctx, apiSuccess({ agents: data || [] }));
}

export async function POST(request: Request) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "agents",
    writeRoles: ["owner", "administrator", "manager"],
  });
  if ("error" in ctx) return ctx.error;

  const usage = await enforceUsageLimit(ctx, "agents", "AI agents");
  if ("error" in usage) return usage.error;

  const body = await request.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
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

  const { data, error } = await ctx.supabase
    .from("ai_agents")
    .insert({
      organization_id: ctx.organization.id,
      business_id: parsed.data.businessId || null,
      name: parsed.data.name,
      description: parsed.data.description || null,
      provider: parsed.data.provider || null,
      monthly_operating_cost: parsed.data.monthlyOperatingCost,
      hosting_cost: parsed.data.hostingCost,
      api_spend: parsed.data.apiSpend,
      subscription_revenue: parsed.data.subscriptionRevenue,
      customer_revenue: parsed.data.customerRevenue,
      is_connected: false,
      created_by: ctx.user.id,
    })
    .select("*")
    .single();

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(ctx, apiSuccess({ agent: data }));
}
