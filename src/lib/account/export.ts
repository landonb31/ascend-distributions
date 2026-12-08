import { createHash, randomBytes } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import { logPlatformEvent } from "@/lib/ops/events";

const EXPORT_TTL_HOURS = 24;

export function hashExportToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function generateExportToken() {
  return randomBytes(32).toString("base64url");
}

export async function fulfillDataExportRequest(input: {
  requestId: string;
  userId: string;
  organizationId: string;
}) {
  const admin = createAdminClient();

  const { data: request, error: reqError } = await admin
    .from("account_requests")
    .select("*")
    .eq("id", input.requestId)
    .eq("user_id", input.userId)
    .eq("request_type", "data_export")
    .maybeSingle();

  if (reqError) throw new Error(reqError.message);
  if (!request) throw new Error("Export request not found");
  if (request.status !== "pending" && request.status !== "processing") {
    throw new Error(`Export request is ${request.status}`);
  }

  const { data: membership } = await admin
    .from("organization_members")
    .select("role")
    .eq("organization_id", input.organizationId)
    .eq("user_id", input.userId)
    .maybeSingle();

  if (!membership) {
    throw new Error("Not a member of the requested organization");
  }

  await admin
    .from("account_requests")
    .update({
      status: "processing",
      organization_id: input.organizationId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.requestId);

  const [
    { data: org },
    { data: businesses },
    { data: agents },
    { data: software },
    { data: transactions },
    { data: members },
    { data: connections },
  ] = await Promise.all([
    admin
      .from("organizations")
      .select("id, name, slug, billing_email, onboarding_completed, created_at")
      .eq("id", input.organizationId)
      .maybeSingle(),
    admin
      .from("businesses")
      .select("id, name, industry, website, is_active, created_at")
      .eq("organization_id", input.organizationId),
    admin
      .from("ai_agents")
      .select(
        "id, name, provider, status, monthly_operating_cost, api_spend, hosting_cost, subscription_revenue, created_at"
      )
      .eq("organization_id", input.organizationId),
    admin
      .from("software_applications")
      .select("id, name, status, monthly_operating_cost, hosting_cost, created_at")
      .eq("organization_id", input.organizationId),
    admin
      .from("transactions")
      .select(
        "id, type, amount, category, description, occurred_at, business_id, agent_id, created_at"
      )
      .eq("organization_id", input.organizationId)
      .limit(5000),
    admin
      .from("organization_members")
      .select("role, invited_email, accepted_at, created_at")
      .eq("organization_id", input.organizationId),
    admin
      .from("integration_connections")
      .select("id, provider_id, status, health_status, last_synced_at, created_at")
      .eq("organization_id", input.organizationId),
  ]);

  const payload = {
    exportedAt: new Date().toISOString(),
    organization: org,
    membershipRole: membership.role,
    businesses: businesses || [],
    agents: agents || [],
    software: software || [],
    transactions: transactions || [],
    members: members || [],
    integrations: connections || [],
  };

  const json = JSON.stringify(payload, null, 2);
  const token = generateExportToken();
  const tokenHash = hashExportToken(token);
  const expiresAt = new Date(Date.now() + EXPORT_TTL_HOURS * 60 * 60 * 1000).toISOString();

  const { data: artifact, error: artError } = await admin
    .from("data_export_artifacts")
    .insert({
      request_id: input.requestId,
      user_id: input.userId,
      organization_id: input.organizationId,
      token_hash: tokenHash,
      storage_path: `inline:${input.requestId}`,
      payload_bytes: Buffer.byteLength(json, "utf8"),
      expires_at: expiresAt,
    })
    .select("id, expires_at")
    .single();

  if (artError || !artifact) {
    throw new Error(artError?.message || "Failed to create export artifact");
  }

  await admin
    .from("account_requests")
    .update({
      status: "completed",
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      metadata: { exportArtifactId: artifact.id, exportJson: json },
    })
    .eq("id", input.requestId);

  await logPlatformEvent({
    category: "auth",
    severity: "info",
    source: "account.export",
    message: "Data export fulfilled",
    userId: input.userId,
    organizationId: input.organizationId,
    metadata: { requestId: input.requestId, bytes: Buffer.byteLength(json, "utf8") },
  });

  return {
    artifactId: artifact.id as string,
    token,
    expiresAt: artifact.expires_at as string,
    downloadPath: `/api/account/export/download?token=${token}`,
  };
}

export async function getExportPayloadByToken(token: string) {
  const admin = createAdminClient();
  const tokenHash = hashExportToken(token);
  const { data: artifact, error } = await admin
    .from("data_export_artifacts")
    .select("*")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!artifact) {
    return { ok: false as const, error: "Invalid or unknown export token", status: 404 };
  }
  if (artifact.revoked_at) {
    return { ok: false as const, error: "Export link revoked", status: 410 };
  }
  if (new Date(artifact.expires_at).getTime() < Date.now()) {
    return { ok: false as const, error: "Export link expired", status: 410 };
  }

  const { data: request } = await admin
    .from("account_requests")
    .select("metadata, user_id, organization_id")
    .eq("id", artifact.request_id)
    .maybeSingle();

  const exportJson = (request?.metadata as { exportJson?: string } | null)?.exportJson;
  if (!exportJson) {
    return { ok: false as const, error: "Export payload unavailable", status: 404 };
  }

  try {
    const parsed = JSON.parse(exportJson) as { organization?: { id?: string } };
    if (parsed.organization?.id && parsed.organization.id !== artifact.organization_id) {
      return { ok: false as const, error: "Export integrity check failed", status: 403 };
    }
  } catch {
    return { ok: false as const, error: "Corrupt export payload", status: 500 };
  }

  await admin
    .from("data_export_artifacts")
    .update({ downloaded_at: new Date().toISOString() })
    .eq("id", artifact.id);

  return {
    ok: true as const,
    json: exportJson,
    organizationId: artifact.organization_id as string,
    userId: artifact.user_id as string,
    expiresAt: artifact.expires_at as string,
  };
}
