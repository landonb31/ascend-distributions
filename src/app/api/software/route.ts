import { z } from "zod";
import { apiError, apiSuccess } from "@/lib/api";
import {
  enforceUsageLimit,
  requireOrgApiContext,
  respondWithRateLimit,
} from "@/lib/security/org-context";

const createSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional(),
  monthlyOperatingCost: z.coerce.number().min(0).default(0),
  hostingCost: z.coerce.number().min(0).default(0),
  subscriptionRevenue: z.coerce.number().min(0).default(0),
  customerRevenue: z.coerce.number().min(0).default(0),
  website: z.string().url().optional().or(z.literal("")),
});

export async function GET(request: Request) {
  const ctx = await requireOrgApiContext({ request, rateLimit: "software" });
  if ("error" in ctx) return ctx.error;

  const { data, error } = await ctx.supabase
    .from("software_applications")
    .select("*")
    .eq("organization_id", ctx.organization.id)
    .order("created_at", { ascending: false });

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(ctx, apiSuccess({ applications: data || [] }));
}

export async function POST(request: Request) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "software",
    writeRoles: ["owner", "administrator", "manager"],
  });
  if ("error" in ctx) return ctx.error;

  const usage = await enforceUsageLimit(ctx, "software", "Software applications");
  if ("error" in usage) return usage.error;

  const body = await request.json().catch(() => null);
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return respondWithRateLimit(
      ctx,
      apiError(parsed.error.errors[0]?.message || "Invalid input")
    );
  }

  const { data, error } = await ctx.supabase
    .from("software_applications")
    .insert({
      organization_id: ctx.organization.id,
      name: parsed.data.name,
      description: parsed.data.description || null,
      monthly_operating_cost: parsed.data.monthlyOperatingCost,
      hosting_cost: parsed.data.hostingCost,
      subscription_revenue: parsed.data.subscriptionRevenue,
      customer_revenue: parsed.data.customerRevenue,
      website: parsed.data.website || null,
      created_by: ctx.user.id,
    })
    .select("*")
    .single();

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(ctx, apiSuccess({ application: data }));
}
