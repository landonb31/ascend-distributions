import { isCredentialEncryptionConfigured } from "../credentials";
import type { IntegrationAdapter } from "../types";

function env(key: string) {
  return process.env[key]?.trim() || "";
}

const SCOPES = [
  "openid",
  "email",
  "profile",
  "https://www.googleapis.com/auth/drive.metadata.readonly",
].join(" ");

export const googleWorkspaceAdapter: IntegrationAdapter = {
  providerId: "google_workspace",
  authModes: ["oauth2"],
  preferredAuthMode: "oauth2",
  isImplemented: true,
  isRuntimeReady: () =>
    isCredentialEncryptionConfigured() &&
    Boolean(env("GOOGLE_CLIENT_ID") && env("GOOGLE_CLIENT_SECRET")),
  getConfigInstructions: () =>
    "Google Cloud Console → OAuth client (Web): GOOGLE_CLIENT_ID + GOOGLE_CLIENT_SECRET. Authorized redirect: {APP_URL}/api/integrations/oauth/callback. Scopes: openid email profile + drive.metadata.readonly. Enable Google Drive API. Note: this is Drive metadata, not Admin SDK.",
  getAuthorizeUrl: ({ redirectUri, state }) => {
    const clientId = env("GOOGLE_CLIENT_ID");
    if (!clientId) throw new Error("GOOGLE_CLIENT_ID is not configured");
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    url.searchParams.set("client_id", clientId);
    url.searchParams.set("redirect_uri", redirectUri);
    url.searchParams.set("response_type", "code");
    url.searchParams.set("scope", SCOPES);
    url.searchParams.set("access_type", "offline");
    url.searchParams.set("prompt", "consent");
    url.searchParams.set("state", state);
    return url.toString();
  },
  exchangeCode: async ({ code, redirectUri }) => {
    const clientId = env("GOOGLE_CLIENT_ID");
    const clientSecret = env("GOOGLE_CLIENT_SECRET");
    if (!clientId || !clientSecret) throw new Error("Google OAuth credentials missing");
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    const data = (await res.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error?: string;
    };
    if (!data.access_token) throw new Error(data.error || "Google token exchange failed");
    const profileRes = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
      headers: { Authorization: `Bearer ${data.access_token}` },
    });
    const profile = (await profileRes.json()) as { email?: string; name?: string };
    return {
      auth_mode: "oauth2",
      access_token: data.access_token,
      refresh_token: data.refresh_token,
      expires_at: Date.now() + (data.expires_in || 3600) * 1000,
      account_label: profile.email || profile.name || "Google Workspace",
    };
  },
  refreshToken: async (credentials) => {
    const clientId = env("GOOGLE_CLIENT_ID");
    const clientSecret = env("GOOGLE_CLIENT_SECRET");
    const refresh = String(credentials.refresh_token || "");
    if (!clientId || !clientSecret || !refresh) throw new Error("Google refresh unavailable");
    const res = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refresh,
        grant_type: "refresh_token",
      }),
    });
    const data = (await res.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
    };
    if (!data.access_token) throw new Error(data.error || "Google token refresh failed");
    return {
      ...credentials,
      access_token: data.access_token,
      expires_at: Date.now() + (data.expires_in || 3600) * 1000,
    };
  },
  sync: async (credentials) => {
    try {
      const token = String(credentials.access_token || "");
      const res = await fetch(
        "https://www.googleapis.com/drive/v3/files?pageSize=25&fields=files(id,name,mimeType,modifiedTime)",
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (!res.ok) throw new Error("Google Drive metadata sync failed");
      const data = (await res.json()) as {
        files?: Array<{ id: string; name: string; mimeType: string; modifiedTime?: string }>;
      };
      return {
        ok: true,
        records: 0,
        syncedRecords: [],
        accountLabel:
          typeof credentials.account_label === "string"
            ? credentials.account_label
            : "Google Workspace",
        usage: {
          drive_files: data.files || [],
          file_count: data.files?.length || 0,
        },
        healthStatus: "healthy" as const,
      };
    } catch (error) {
      return {
        ok: false,
        records: 0,
        error: error instanceof Error ? error.message : "Google Workspace sync failed",
        healthStatus: "error" as const,
      };
    }
  },
  healthCheck: async (credentials) => {
    try {
      const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
        headers: { Authorization: `Bearer ${credentials.access_token}` },
      });
      if (!res.ok) throw new Error("Google health check failed");
      const profile = (await res.json()) as { email?: string };
      return {
        ok: true,
        healthStatus: "healthy",
        accountLabel: profile.email || "Google Workspace",
      };
    } catch (error) {
      return {
        ok: false,
        healthStatus: "error",
        message: error instanceof Error ? error.message : "Google health check failed",
      };
    }
  },
};
