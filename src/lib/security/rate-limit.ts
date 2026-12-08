import { createAdminClient } from "@/lib/supabase/admin";

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetAt: string;
  store: "postgres" | "unavailable";
};

type RateLimitConfig = {
  limit: number;
  windowSeconds: number;
};

export const RATE_LIMITS = {
  auth: { limit: 20, windowSeconds: 60 },
  transactions: { limit: 60, windowSeconds: 60 },
  businesses: { limit: 30, windowSeconds: 60 },
  agents: { limit: 30, windowSeconds: 60 },
  software: { limit: 30, windowSeconds: 60 },
  team: { limit: 20, windowSeconds: 60 },
  integrations: { limit: 30, windowSeconds: 60 },
  admin: { limit: 60, windowSeconds: 60 },
  default: { limit: 100, windowSeconds: 60 },
} as const satisfies Record<string, RateLimitConfig>;

export type RateLimitBucket = keyof typeof RATE_LIMITS;

function clientIp(request: Request) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown"
  );
}

export function rateLimitKey(bucket: RateLimitBucket, request: Request, userId?: string) {
  const ip = clientIp(request);
  return `${bucket}:${userId || "anon"}:${ip}`;
}

/**
 * Distributed rate limit via Postgres (shared across all app instances).
 * Requires migration 007 (`check_rate_limit` function).
 */
export async function enforceRateLimit(
  bucket: RateLimitBucket,
  request: Request,
  userId?: string
): Promise<RateLimitResult> {
  const config = RATE_LIMITS[bucket] || RATE_LIMITS.default;
  const key = rateLimitKey(bucket, request, userId);

  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("check_rate_limit", {
      p_key: key,
      p_limit: config.limit,
      p_window_seconds: config.windowSeconds,
    });

    if (error) {
      // Fail closed for auth; fail open for other buckets if store unavailable
      if (bucket === "auth") {
        return {
          allowed: false,
          remaining: 0,
          resetAt: new Date(Date.now() + config.windowSeconds * 1000).toISOString(),
          store: "unavailable",
        };
      }
      console.warn("Rate limit store unavailable:", error.message);
      return {
        allowed: true,
        remaining: config.limit,
        resetAt: new Date(Date.now() + config.windowSeconds * 1000).toISOString(),
        store: "unavailable",
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    return {
      allowed: Boolean(row?.allowed),
      remaining: Number(row?.remaining ?? 0),
      resetAt: row?.reset_at || new Date(Date.now() + config.windowSeconds * 1000).toISOString(),
      store: "postgres",
    };
  } catch (error) {
    console.warn("Rate limit error:", error);
    if (bucket === "auth") {
      return {
        allowed: false,
        remaining: 0,
        resetAt: new Date(Date.now() + config.windowSeconds * 1000).toISOString(),
        store: "unavailable",
      };
    }
    return {
      allowed: true,
      remaining: config.limit,
      resetAt: new Date(Date.now() + config.windowSeconds * 1000).toISOString(),
      store: "unavailable",
    };
  }
}

export function rateLimitHeaders(result: RateLimitResult) {
  return {
    "X-RateLimit-Remaining": String(result.remaining),
    "X-RateLimit-Reset": result.resetAt,
  };
}
