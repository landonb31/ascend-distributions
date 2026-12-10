const PRODUCTION_APP_URL = "https://ascenddistributions.com";

/** Base URL used in auth emails — never localhost. */
export function getAuthRedirectBaseUrl() {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");

  if (configured && !/localhost|127\.0\.0\.1/i.test(configured)) {
    return configured;
  }

  return process.env.AUTH_REDIRECT_URL?.replace(/\/$/, "") || PRODUCTION_APP_URL;
}

/** Ensures auth redirects stay on-origin and cannot be abused as open redirects. */
export function sanitizeAuthNextPath(
  next: string | null | undefined,
  fallback = "/dashboard"
): string {
  if (!next || typeof next !== "string") return fallback;
  const trimmed = next.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\r\n]/.test(trimmed)
  ) {
    return fallback;
  }
  return trimmed;
}

export function getAuthCallbackUrl(next = "/verify") {
  const nextPath = sanitizeAuthNextPath(next, "/verify");
  return `${getAuthRedirectBaseUrl()}/auth/callback?next=${encodeURIComponent(nextPath)}`;
}

/** Supabase may ignore redirectTo if Site URL is localhost — force the production callback. */
export function normalizeAuthActionLink(actionLink: string, redirectTo: string) {
  try {
    const url = new URL(actionLink);
    url.searchParams.set("redirect_to", redirectTo);
    return url.toString();
  } catch {
    return actionLink;
  }
}
