import { z } from "zod";
import { apiError, apiSuccess } from "@/lib/api";
import {
  getIntegrationAdapter,
  isProviderOAuthConfigured,
} from "@/lib/integrations/framework";
import { getIntegrationOAuthCallbackUrl } from "@/lib/integrations/app-url";
import { createOAuthState } from "@/lib/integrations/oauth-state";
import {
  markConnectionPending,
  upsertConnectedCredentials,
} from "@/lib/integrations/connection-service";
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
  providerId: z.string().min(1),
  mode: z.enum(["oauth2", "api_key"]).optional(),
  /** Extra fields for API-key providers (never logged). */
  credentials: z.record(z.string()).optional(),
  metadata: z.record(z.string()).optional(),
});

export async function POST(request: Request) {
  const ctx = await requireOrgApiContext({
    request,
    rateLimit: "integrations",
    writeRoles: ["owner", "administrator", "manager"],
  });
  if ("error" in ctx) return ctx.error;

  if (!isCredentialEncryptionConfigured()) {
    return respondWithRateLimit(
      ctx,
      apiError("Credential encryption is not configured", 503)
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
    return respondWithRateLimit(ctx, apiError("Invalid connect payload", 400));
  }

  const { providerId, credentials, metadata } = parsed.data;
  const adapter = getIntegrationAdapter(providerId);
  if (!adapter?.isImplemented) {
    return respondWithRateLimit(ctx, apiError("Provider is not implemented", 400));
  }
  if (!adapter.isRuntimeReady()) {
    return respondWithRateLimit(
      ctx,
      apiError("Provider is awaiting configuration", 503)
    );
  }

  const mode =
    parsed.data.mode ||
    (adapter.authModes.includes("api_key") && credentials
      ? "api_key"
      : adapter.preferredAuthMode);

  if (!adapter.authModes.includes(mode)) {
    return respondWithRateLimit(ctx, apiError(`Auth mode ${mode} is not supported`, 400));
  }

  try {
    if (mode === "api_key") {
      if (!adapter.validateApiKey) {
        return respondWithRateLimit(ctx, apiError("API key auth is not supported", 400));
      }
      if (!credentials || Object.keys(credentials).length === 0) {
        return respondWithRateLimit(ctx, apiError("Credentials are required", 400));
      }

      const validated = await adapter.validateApiKey(credentials);
      const accountLabel =
        typeof validated.account_label === "string" ? validated.account_label : undefined;

      const connection = await upsertConnectedCredentials(ctx.supabase, {
        organizationId: ctx.organization.id,
        providerId,
        authMode: "api_key",
        credentials: validated,
        accountLabel,
        createdBy: ctx.user.id,
      });

      await ctx.supabase.from("audit_logs").insert({
        organization_id: ctx.organization.id,
        user_id: ctx.user.id,
        action: "integration.connected",
        resource_type: "integration_connection",
        resource_id: connection.id,
        metadata: { providerId, authMode: "api_key" },
      });

      await logPlatformEvent({
        category: "integration_sync",
        severity: "info",
        source: `integrations.connect.${providerId}`,
        message: "Integration connected via API key",
        organizationId: ctx.organization.id,
        userId: ctx.user.id,
        metadata: { providerId, connectionId: connection.id },
      });

      return respondWithRateLimit(
        ctx,
        apiSuccess({
          ok: true,
          mode: "api_key",
          connection,
        })
      );
    }

    // OAuth 2.0
    if (!adapter.getAuthorizeUrl) {
      return respondWithRateLimit(ctx, apiError("OAuth is not supported for this provider", 400));
    }

    if (!isProviderOAuthConfigured(providerId)) {
      return respondWithRateLimit(
        ctx,
        apiError("OAuth is not configured for this provider yet", 503)
      );
    }

    const redirectUri = getIntegrationOAuthCallbackUrl();
    const state = await createOAuthState({
      organizationId: ctx.organization.id,
      providerId,
      userId: ctx.user.id,
      redirectUri,
      metadata: metadata || {},
    });

    let authorizeUrl: string;
    try {
      authorizeUrl = await adapter.getAuthorizeUrl({
        organizationId: ctx.organization.id,
        redirectUri,
        state,
        metadata: metadata || {},
      });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Could not start OAuth";
      return respondWithRateLimit(
        ctx,
        apiError(redactProviderErrorMessage(message), 503)
      );
    }

    await markConnectionPending(ctx.supabase, {
      organizationId: ctx.organization.id,
      providerId,
      authMode: "oauth2",
      createdBy: ctx.user.id,
    });

    await ctx.supabase.from("audit_logs").insert({
      organization_id: ctx.organization.id,
      user_id: ctx.user.id,
      action: "integration.oauth_started",
      resource_type: "integration_connection",
      metadata: { providerId, authMode: "oauth2" },
    });

    return respondWithRateLimit(
      ctx,
      apiSuccess({
        ok: true,
        mode: "oauth2",
        authorizeUrl,
      })
    );
  } catch (error) {
    const message = redactProviderErrorMessage(
      error instanceof Error ? error.message : "Connect failed"
    );
    await logPlatformEvent({
      category: "integration_sync",
      severity: "error",
      source: `integrations.connect.${providerId}`,
      message: "Integration connect failed",
      organizationId: ctx.organization.id,
      userId: ctx.user.id,
      metadata: { providerId },
    });
    return respondWithRateLimit(ctx, apiError(message, 400));
  }
}
