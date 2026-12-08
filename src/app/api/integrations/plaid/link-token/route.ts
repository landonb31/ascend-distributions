import { apiError, apiSuccess } from "@/lib/api";
import { createPlaidLinkToken, isPlaidConfigured } from "@/lib/integrations/adapters/plaid";
import { getConnectionById, loadDecryptedCredentials } from "@/lib/integrations/connection-service";
import { isCredentialEncryptionConfigured, redactProviderErrorMessage } from "@/lib/integrations/credentials";
import {
  requireOrgApiContext,
  respondWithRateLimit,
} from "@/lib/security/org-context";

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

  let connectionId: string | undefined;
  try {
    const json = (await request.json().catch(() => ({}))) as { connectionId?: string };
    connectionId = typeof json.connectionId === "string" ? json.connectionId : undefined;
  } catch {
    connectionId = undefined;
  }

  try {
    let accessToken: string | undefined;
    if (connectionId) {
      const connection = await getConnectionById(
        ctx.supabase,
        ctx.organization.id,
        connectionId
      );
      if (!connection || connection.provider_id !== "plaid") {
        return respondWithRateLimit(ctx, apiError("Plaid connection not found", 404));
      }
      const creds = loadDecryptedCredentials(connection);
      if (typeof creds.access_token === "string") accessToken = creds.access_token;
    }

    const token = await createPlaidLinkToken({
      organizationId: ctx.organization.id,
      userId: ctx.user.id,
      accessToken,
    });

    await ctx.supabase.from("audit_logs").insert({
      organization_id: ctx.organization.id,
      user_id: ctx.user.id,
      action: "integration.plaid_link_token_created",
      resource_type: "integration_connection",
      resource_id: connectionId || null,
      metadata: { providerId: "plaid", updateMode: Boolean(accessToken) },
    });

    return respondWithRateLimit(
      ctx,
      apiSuccess({
        link_token: token.link_token,
        expiration: token.expiration,
      })
    );
  } catch (error) {
    return respondWithRateLimit(
      ctx,
      apiError(
        redactProviderErrorMessage(
          error instanceof Error ? error.message : "Failed to create Plaid Link token"
        ),
        400
      )
    );
  }
}
