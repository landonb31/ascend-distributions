export type IntegrationAuthMode = "oauth2" | "api_key";

export type HealthStatus = "unknown" | "healthy" | "degraded" | "error" | "disconnected";

export type SyncRecord = {
  externalId: string;
  type: "income" | "expense";
  amount: number;
  currency: string;
  category?: string;
  description?: string;
  occurredAt: string;
  metadata?: Record<string, unknown>;
};

export type SyncResult = {
  ok: boolean;
  records: number;
  /** Provider-sourced rows for persistence — never fabricated. */
  syncedRecords?: SyncRecord[];
  accountLabel?: string;
  balances?: Array<{ amount: number; currency: string; name?: string }>;
  usage?: Record<string, unknown>;
  /** Optional credential blob updates (e.g. Plaid transactions cursor). */
  updatedCredentials?: Record<string, unknown>;
  error?: string;
  healthStatus: Exclude<HealthStatus, "unknown" | "disconnected">;
};

export type HealthResult = {
  ok: boolean;
  healthStatus: HealthStatus;
  message?: string;
  accountLabel?: string;
};

export type AdapterSyncContext = {
  organizationId: string;
  connectionId: string;
};

export type IntegrationAdapter = {
  providerId: string;
  /** Supported authentication modes for this adapter. */
  authModes: IntegrationAuthMode[];
  /** Preferred mode shown in marketplace when multiple are available. */
  preferredAuthMode: IntegrationAuthMode;
  /** Code path is implemented (not a placeholder). */
  isImplemented: boolean;
  /** True when env + encryption allow live auth attempts. */
  isRuntimeReady: () => boolean;
  /** Operator-facing setup instructions (never secrets). */
  getConfigInstructions: () => string;
  getAuthorizeUrl?: (input: {
    organizationId: string;
    redirectUri: string;
    state: string;
    metadata?: Record<string, string>;
  }) => string | Promise<string>;
  exchangeCode?: (input: {
    code: string;
    redirectUri: string;
    metadata?: Record<string, string>;
  }) => Promise<Record<string, unknown>>;
  /** Validate user-supplied API credentials; return sanitized credential blob to encrypt. */
  validateApiKey?: (input: Record<string, string>) => Promise<Record<string, unknown>>;
  refreshToken?: (credentials: Record<string, unknown>) => Promise<Record<string, unknown>>;
  sync: (
    credentials: Record<string, unknown>,
    ctx: AdapterSyncContext
  ) => Promise<SyncResult>;
  healthCheck: (credentials: Record<string, unknown>) => Promise<HealthResult>;
  revoke?: (credentials: Record<string, unknown>) => Promise<void>;
};
