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
  industry: z.string().max(120).optional().nullable(),
  website: z.string().url().optional().or(z.literal("")).nullable(),
  isActive: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "businesses",
    writeRoles: ["owner", "administrator", "manager"],
  });
  if ("error" in ctx) return ctx.error;

  const { id } = await context.params;
  const owned = await assertResourceInOrg(
    ctx.supabase,
    "businesses",
    id,
    ctx.organization.id
  );
  if (!owned) {
    return respondWithRateLimit(ctx, apiError("Business not found", 404));
  }

  const body = await request.json().catch(() => null);
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return respondWithRateLimit(
      ctx,
      apiError(parsed.error.errors[0]?.message || "Invalid input")
    );
  }

  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.description !== undefined) {
    patch.description = parsed.data.description || null;
  }
  if (parsed.data.industry !== undefined) {
    patch.industry = parsed.data.industry || null;
  }
  if (parsed.data.website !== undefined) {
    patch.website = parsed.data.website || null;
  }
  if (parsed.data.isActive !== undefined) {
    patch.is_active = parsed.data.isActive;
  }

  const { data, error } = await ctx.supabase
    .from("businesses")
    .update(patch)
    .eq("id", id)
    .eq("organization_id", ctx.organization.id)
    .select("*")
    .single();

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(ctx, apiSuccess({ business: data }));
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "businesses",
    writeRoles: ["owner", "administrator", "manager"],
  });
  if ("error" in ctx) return ctx.error;

  const { id } = await context.params;
  const owned = await assertResourceInOrg(
    ctx.supabase,
    "businesses",
    id,
    ctx.organization.id
  );
  if (!owned) {
    return respondWithRateLimit(ctx, apiError("Business not found", 404));
  }

  const { error } = await ctx.supabase
    .from("businesses")
    .delete()
    .eq("id", id)
    .eq("organization_id", ctx.organization.id);

  if (error) return respondWithRateLimit(ctx, apiError(error.message, 500));
  return respondWithRateLimit(ctx, apiSuccess({ ok: true }));
}
