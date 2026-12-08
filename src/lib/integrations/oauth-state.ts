import { createHash, randomBytes } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";

const STATE_TTL_MS = 10 * 60 * 1000;

export type OAuthStateRecord = {
  stateToken: string;
  organizationId: string;
  providerId: string;
  userId: string;
  redirectUri: string;
  metadata: Record<string, string>;
};

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createOAuthState(input: {
  organizationId: string;
  providerId: string;
  userId: string;
  redirectUri: string;
  metadata?: Record<string, string>;
}): Promise<string> {
  const raw = randomBytes(32).toString("base64url");
  const admin = createAdminClient();
  const expiresAt = new Date(Date.now() + STATE_TTL_MS).toISOString();

  const { error } = await admin.from("integration_oauth_states").insert({
    state_token: hashToken(raw),
    organization_id: input.organizationId,
    provider_id: input.providerId,
    user_id: input.userId,
    redirect_uri: input.redirectUri,
    metadata: input.metadata || {},
    expires_at: expiresAt,
  });

  if (error) {
    throw new Error(`Failed to create OAuth state: ${error.message}`);
  }

  return raw;
}

export async function consumeOAuthState(rawState: string): Promise<OAuthStateRecord | null> {
  if (!rawState || rawState.length < 16) return null;
  const admin = createAdminClient();
  const hashed = hashToken(rawState);
  const now = new Date().toISOString();

  const { data, error } = await admin
    .from("integration_oauth_states")
    .select(
      "id, organization_id, provider_id, user_id, redirect_uri, metadata, expires_at, consumed_at"
    )
    .eq("state_token", hashed)
    .maybeSingle();

  if (error || !data) return null;
  if (data.consumed_at) return null;
  if (data.expires_at < now) return null;

  const { data: claimed, error: claimError } = await admin
    .from("integration_oauth_states")
    .update({ consumed_at: now })
    .eq("id", data.id)
    .is("consumed_at", null)
    .select("id")
    .maybeSingle();

  if (claimError || !claimed) return null;

  return {
    stateToken: rawState,
    organizationId: data.organization_id,
    providerId: data.provider_id,
    userId: data.user_id,
    redirectUri: data.redirect_uri,
    metadata: (data.metadata || {}) as Record<string, string>,
  };
}
