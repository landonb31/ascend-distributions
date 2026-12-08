/**
 * Base URL for integration OAuth redirects.
 * Prefer INTEGRATION_OAUTH_BASE_URL so local Connect testing can use localhost
 * without changing NEXT_PUBLIC_APP_URL (used by auth emails / billing).
 */
export function getIntegrationAppUrl() {
  const oauthBase = process.env.INTEGRATION_OAUTH_BASE_URL?.replace(/\/$/, "");
  if (oauthBase) return oauthBase;

  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
  if (configured) return configured;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL.replace(/\/$/, "")}`;
  return "http://localhost:3000";
}

export function getIntegrationOAuthCallbackUrl() {
  return `${getIntegrationAppUrl()}/api/integrations/oauth/callback`;
}
