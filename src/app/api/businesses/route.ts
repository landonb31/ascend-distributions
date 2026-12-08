import { z } from "zod";
import { apiError, apiSuccess, getAuthContext } from "@/lib/api";
import { ensureUserOrganization, getUserOrganizations } from "@/lib/organizations";
import {
  enforceUsageLimit,
  requireOrgApiContext,
  respondWithRateLimit,
} from "@/lib/security/org-context";

const createSchema = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).optional(),
  industry: z.string().max(120).optional(),
  website: z.string().url().optional().or(z.literal("")),
});

export async function GET(request: Request) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "businesses",
  });
  if ("error" in ctx) return ctx.error;

  const { data, error } = await ctx.supabase
    .from("businesses")
    .select("*")
    .eq("organization_id", ctx.organization.id)
    .order("created_at", { ascending: false });

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(
    ctx,
    apiSuccess({ businesses: data || [], organizationId: ctx.organization.id })
  );
}

export async function POST(request: Request) {
  const auth = await getAuthContext();
  if ("error" in auth) return auth.error;

  // Bootstrap org before shared guard so first-time users can create a business
  const existingOrgs = await getUserOrganizations(auth.user.id);
  if (existingOrgs.length === 0) {
    const { data: profile } = await auth.supabase
      .from("profiles")
      .select("display_name")
      .eq("user_id", auth.user.id)
      .maybeSingle();
    await ensureUserOrganization(
      auth.user.id,
      auth.user.email || "",
      profile?.display_name || auth.user.email?.split("@")[0] || "Operator"
    );
  }

  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "businesses",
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

  const usage = await enforceUsageLimit(ctx, "businesses", "Businesses");
  if ("error" in usage) return usage.error;

  const { data, error } = await ctx.supabase
    .from("businesses")
    .insert({
      organization_id: ctx.organization.id,
      name: parsed.data.name,
      description: parsed.data.description || null,
      industry: parsed.data.industry || null,
      website: parsed.data.website || null,
      created_by: ctx.user.id,
    })
    .select("*")
    .single();

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(ctx, apiSuccess({ business: data }));
}
