import { NextResponse } from "next/server";
import { getIntegrationAdapter } from "@/lib/integrations/framework";
import { getIntegrationAppUrl } from "@/lib/integrations/app-url";
import { consumeOAuthState } from "@/lib/integrations/oauth-state";
import { upsertConnectedCredentials } from "@/lib/integrations/connection-service";
import { redactProviderErrorMessage } from "@/lib/integrations/credentials";
import {
  isValidShopifyShopDomain,
  verifyShopifyOAuthHmac,
} from "@/lib/integrations/adapters/shopify-oauth";
import { createAdminClient } from "@/lib/supabase/admin";
import { logPlatformEvent } from "@/lib/ops/events";

function redirectWithStatus(status: "connected" | "error", providerId?: string, message?: string) {
  const base = getIntegrationAppUrl();
  const url = new URL("/dashboard/integrations", base);
  url.searchParams.set("oauth", status);
  if (providerId) url.searchParams.set("provider", providerId);
  if (message) url.searchParams.set("message", message.slice(0, 180));
  return NextResponse.redirect(url.toString());
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");
  const realmId = url.searchParams.get("realmId") || undefined;
  const shop = url.searchParams.get("shop") || undefined;

  if (oauthError) {
    return redirectWithStatus("error", undefined, oauthError);
  }
  if (!code || !state) {
    return redirectWithStatus("error", undefined, "Missing OAuth code or state");
  }

  const stateRecord = await consumeOAuthState(state);
  if (!stateRecord) {
    return redirectWithStatus("error", undefined, "Invalid or expired OAuth state");
  }

  const adapter = getIntegrationAdapter(stateRecord.providerId);
  if (!adapter?.exchangeCode) {
    return redirectWithStatus("error", stateRecord.providerId, "Provider does not support OAuth");
  }

  if (stateRecord.providerId === "shopify") {
    const apiSecret = process.env.SHOPIFY_API_SECRET?.trim() || "";
    if (!apiSecret) {
      return redirectWithStatus("error", "shopify", "SHOPIFY_API_SECRET is not configured");
    }
    if (!verifyShopifyOAuthHmac(url.searchParams, apiSecret)) {
      return redirectWithStatus("error", "shopify", "Invalid Shopify OAuth HMAC");
    }
    const shopDomain = shop || String(stateRecord.metadata.shop || "");
    if (!shopDomain || !isValidShopifyShopDomain(shopDomain)) {
      return redirectWithStatus("error", "shopify", "Invalid Shopify shop domain");
    }
  }

  try {
    const metadata = {
      ...stateRecord.metadata,
      ...(realmId ? { realm_id: realmId } : {}),
      ...(shop ? { shop } : {}),
    };

    const credentials = await adapter.exchangeCode({
      code,
      redirectUri: stateRecord.redirectUri,
      metadata,
    });

    // Merge provider-specific callback params (QuickBooks realmId, Shopify shop)
    if (realmId) credentials.realm_id = realmId;
    if (shop) credentials.shop = shop;
    if (stateRecord.metadata.shop && !credentials.shop) {
      credentials.shop = stateRecord.metadata.shop;
    }

    const accountLabel =
      typeof credentials.account_label === "string"
        ? credentials.account_label
        : typeof credentials.stripe_user_id === "string"
          ? String(credentials.stripe_user_id)
          : stateRecord.providerId;

    const admin = createAdminClient();
    const connection = await upsertConnectedCredentials(admin, {
      organizationId: stateRecord.organizationId,
      providerId: stateRecord.providerId,
      authMode: "oauth2",
      credentials,
      accountLabel,
      createdBy: stateRecord.userId,
    });

    await admin.from("audit_logs").insert({
      organization_id: stateRecord.organizationId,
      user_id: stateRecord.userId,
      action: "integration.connected",
      resource_type: "integration_connection",
      resource_id: connection.id,
      metadata: { providerId: stateRecord.providerId, authMode: "oauth2" },
    });

    await logPlatformEvent({
      category: "integration_sync",
      severity: "info",
      source: `integrations.oauth.${stateRecord.providerId}`,
      message: "OAuth connection established",
      organizationId: stateRecord.organizationId,
      userId: stateRecord.userId,
      metadata: { connectionId: connection.id, providerId: stateRecord.providerId },
    });

    return redirectWithStatus("connected", stateRecord.providerId);
  } catch (error) {
    const message = redactProviderErrorMessage(
      error instanceof Error ? error.message : "OAuth exchange failed"
    );
    await logPlatformEvent({
      category: "integration_sync",
      severity: "error",
      source: `integrations.oauth.${stateRecord.providerId}`,
      message: "OAuth exchange failed",
      organizationId: stateRecord.organizationId,
      userId: stateRecord.userId,
      metadata: { providerId: stateRecord.providerId },
    });
    return redirectWithStatus("error", stateRecord.providerId, message);
  }
}
