import { z } from "zod";
import { apiError, apiSuccess } from "@/lib/api";
import { exchangePlaidPublicToken, isPlaidConfigured } from "@/lib/integrations/adapters/plaid";
import { upsertConnectedCredentials } from "@/lib/integrations/connection-service";
import {
  isCredentialEncryptionConfigured,
  redactProviderErrorMessage,
} from "@/lib/integrations/credentials";
import { logPlatformEvent } from "@/lib/ops/events";
import {
  requireOrgApiContext,
  respondWithRateLimit,
} from "@/lib/security/org-context";

const bodySchema = z.object({
  public_token: z.string().min(1),
  metadata: z
    .object({
      institution: z
        .object({
          name: z.string().optional(),
          institution_id: z.string().optional(),
        })
        .optional(),
      accounts: z
        .array(
          z.object({
            id: z.string().optional(),
            name: z.string().optional(),
            mask: z.string().nullable().optional(),
            type: z.string().optional(),
            subtype: z.string().nullable().optional(),
          })
        )
        .optional(),
    })
    .optional(),
});

export async function POST(request: Request) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "integrations",
    writeRoles: ["owner", "administrator", "manager"],
  });
  if ("error" in ctx) return ctx.error;

  if (!isCredentialEncryptionConfigured() || !isPlaidConfigured()) {
    return respondWithRateLimit(
      ctx,
      apiError("Plaid is not configured for this environment", 503)
    );
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return respondWithRateLimit(ctx, apiError("Invalid JSON body", 400));
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return respondWithRateLimit(ctx, apiError("public_token is required", 400));
  }

  try {
    const exchanged = await exchangePlaidPublicToken(parsed.data.public_token);
    const institutionName =
      parsed.data.metadata?.institution?.name || exchanged.institution_name;
    const accountLabel = institutionName
      ? `Plaid · ${institutionName}`
      : exchanged.account_label;

    const connection = await upsertConnectedCredentials(ctx.supabase, {
      organizationId: ctx.organization.id,
      providerId: "plaid",
      authMode: "api_key",
      credentials: {
        auth_mode: "api_key",
        access_token: exchanged.access_token,
        item_id: exchanged.item_id,
        institution_id: exchanged.institution_id,
        institution_name: institutionName,
        accounts: exchanged.accounts,
        transactions_cursor: "",
        account_label: accountLabel,
        link_accounts: parsed.data.metadata?.accounts || [],
      },
      accountLabel,
      createdBy: ctx.user.id,
    });

    await ctx.supabase.from("audit_logs").insert({
      organization_id: ctx.organization.id,
      user_id: ctx.user.id,
      action: "integration.connected",
      resource_type: "integration_connection",
      resource_id: connection.id,
      metadata: {
        providerId: "plaid",
        authMode: "api_key",
        via: "plaid_link",
        institution_id: exchanged.institution_id,
      },
    });

    await logPlatformEvent({
      category: "integration_sync",
      severity: "info",
      source: "integrations.connect.plaid",
      message: "Plaid Link connected",
      organizationId: ctx.organization.id,
      userId: ctx.user.id,
      metadata: { connectionId: connection.id, providerId: "plaid" },
    });

    return respondWithRateLimit(
      ctx,
      apiSuccess({
        ok: true,
        connection: {
          id: connection.id,
          status: connection.status,
          health_status: connection.health_status,
          account_label: connection.account_label,
          provider_id: connection.provider_id,
        },
      })
    );
  } catch (error) {
    await logPlatformEvent({
      category: "integration_sync",
      severity: "error",
      source: "integrations.connect.plaid",
      message: "Plaid Link exchange failed",
      organizationId: ctx.organization.id,
      userId: ctx.user.id,
      metadata: { providerId: "plaid" },
    });
    return respondWithRateLimit(
      ctx,
      apiError(
        redactProviderErrorMessage(
          error instanceof Error ? error.message : "Plaid token exchange failed"
        ),
        400
      )
    );
  }
}
