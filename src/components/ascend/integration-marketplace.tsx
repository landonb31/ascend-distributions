"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  INTEGRATION_CATEGORY_LABELS,
  type IntegrationCategory,
} from "@/lib/integrations/catalog";
import type { MarketplaceProvider } from "@/lib/integrations/framework";
import { PlaidLinkButton } from "@/components/ascend/plaid-link-button";

type ConnectionView = {
  id: string;
  provider_id: string;
  status: string;
  health_status: string | null;
  last_synced_at: string | null;
  last_error: string | null;
  account_label?: string | null;
  auth_mode?: string | null;
};

const CATEGORIES: IntegrationCategory[] = [
  "financial",
  "ecommerce",
  "development",
  "ai",
  "productivity",
];

const FIELD_MAP: Record<string, Array<{ key: string; label: string; placeholder: string }>> = {
  stripe: [
    {
      key: "api_key",
      label: "Stripe secret or restricted key",
      placeholder: "rk_test_… or sk_test_…",
    },
  ],
  paypal: [
    { key: "client_id", label: "Client ID", placeholder: "PayPal REST client id" },
    { key: "client_secret", label: "Client secret", placeholder: "PayPal REST client secret" },
  ],
  plaid: [
    {
      key: "public_token",
      label: "Public token (advanced / Sandbox bypass)",
      placeholder: "public-sandbox-…",
    },
  ],
  shopify: [
    { key: "shop", label: "Shop domain", placeholder: "your-store.myshopify.com" },
    { key: "access_token", label: "Admin API access token", placeholder: "shpat_…" },
  ],
  woocommerce: [
    { key: "store_url", label: "Store URL", placeholder: "https://example.com" },
    { key: "consumer_key", label: "Consumer key", placeholder: "ck_…" },
    { key: "consumer_secret", label: "Consumer secret", placeholder: "cs_…" },
  ],
  github: [{ key: "api_key", label: "Personal access token", placeholder: "ghp_…" }],
  vercel: [{ key: "api_key", label: "Vercel token", placeholder: "vercel_…" }],
  supabase: [
    {
      key: "access_token",
      label: "Management access token (optional)",
      placeholder: "sbp_…",
    },
    {
      key: "project_url",
      label: "Project URL (optional)",
      placeholder: "https://xxxx.supabase.co",
    },
    {
      key: "supabase_key",
      label: "Project API key (optional)",
      placeholder: "eyJ… or service_role",
    },
  ],
  openai: [{ key: "api_key", label: "OpenAI API key", placeholder: "sk-…" }],
  anthropic: [{ key: "api_key", label: "Anthropic API key", placeholder: "sk-ant-…" }],
  notion: [{ key: "api_key", label: "Notion integration secret", placeholder: "secret_…" }],
};

function formatSyncedAt(value: string | null) {
  if (!value) return "Never synced";
  try {
    return `Last synced ${new Date(value).toLocaleString()}`;
  } catch {
    return "Last synced unknown";
  }
}

export function IntegrationMarketplace({
  providers,
  connections,
  oauthStatus,
  oauthProvider,
  oauthMessage,
}: {
  providers: MarketplaceProvider[];
  connections: ConnectionView[];
  oauthStatus?: string | null;
  oauthProvider?: string | null;
  oauthMessage?: string | null;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<IntegrationCategory | "all">("all");
  const [activeProvider, setActiveProvider] = useState<string | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const connectionMap = useMemo(
    () => new Map(connections.map((c) => [c.provider_id, c])),
    [connections]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return providers.filter((p) => {
      if (categoryFilter !== "all" && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q)
      );
    });
  }, [providers, query, categoryFilter]);

  async function connectOAuth(provider: MarketplaceProvider, metadata?: Record<string, string>) {
    setError(null);
    setBusyId(provider.id);
    try {
      const res = await fetch("/api/integrations/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerId: provider.id,
          mode: "oauth2",
          metadata,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Could not start OAuth");
        return;
      }
      if (data.authorizeUrl) {
        window.location.href = data.authorizeUrl;
        return;
      }
      setError("OAuth URL missing");
    } finally {
      setBusyId(null);
    }
  }

  async function connectApiKey(provider: MarketplaceProvider) {
    setError(null);
    setBusyId(provider.id);
    try {
      const res = await fetch("/api/integrations/connect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          providerId: provider.id,
          mode: "api_key",
          credentials: fields,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Authentication failed");
        return;
      }
      setActiveProvider(null);
      setFields({});
      startTransition(() => router.refresh());
    } finally {
      setBusyId(null);
    }
  }

  async function syncConnection(connectionId: string) {
    setError(null);
    setBusyId(connectionId);
    try {
      const res = await fetch(`/api/integrations/${connectionId}/sync`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Sync failed");
        return;
      }
      startTransition(() => router.refresh());
    } finally {
      setBusyId(null);
    }
  }

  async function disconnect(connectionId: string) {
    setError(null);
    setBusyId(connectionId);
    try {
      const res = await fetch(`/api/integrations/${connectionId}/disconnect`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Disconnect failed");
        return;
      }
      startTransition(() => router.refresh());
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      {oauthStatus === "connected" && (
        <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
          {oauthProvider || "Provider"} connected successfully.
        </p>
      )}
      {oauthStatus === "error" && (
        <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
          OAuth failed{oauthProvider ? ` for ${oauthProvider}` : ""}
          {oauthMessage ? `: ${oauthMessage}` : ""}
        </p>
      )}
      {error && (
        <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search integrations…"
          className="sm:max-w-sm"
        />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCategoryFilter("all")}
            className={`rounded-md border px-2.5 py-1 text-xs ${
              categoryFilter === "all"
                ? "border-white/30 text-zinc-100"
                : "border-white/10 text-zinc-500"
            }`}
          >
            All
          </button>
          {CATEGORIES.map((category) => (
            <button
              key={category}
              type="button"
              onClick={() => setCategoryFilter(category)}
              className={`rounded-md border px-2.5 py-1 text-xs ${
                categoryFilter === category
                  ? "border-white/30 text-zinc-100"
                  : "border-white/10 text-zinc-500"
              }`}
            >
              {INTEGRATION_CATEGORY_LABELS[category]}
            </button>
          ))}
        </div>
      </div>

      {CATEGORIES.map((category) => {
        const categoryProviders = filtered.filter((p) => p.category === category);
        if (categoryProviders.length === 0) return null;
        return (
          <section key={category} className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-[0.14em] text-zinc-500">
              {INTEGRATION_CATEGORY_LABELS[category]}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {categoryProviders.map((provider) => {
                const connection = connectionMap.get(provider.id);
                const connected = connection?.status === "connected";
                const isBusy = busyId === provider.id || busyId === connection?.id;
                const showForm = activeProvider === provider.id;

                return (
                  <div
                    key={provider.id}
                    className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-medium text-zinc-100">{provider.name}</h3>
                        <p className="mt-2 text-sm text-zinc-400">{provider.description}</p>
                      </div>
                      <span className="shrink-0 rounded-full border border-white/10 px-2 py-0.5 text-[10px] uppercase tracking-wide text-zinc-500">
                        {connected
                          ? "connected"
                          : provider.runtimeReady
                            ? "available"
                            : "awaiting config"}
                      </span>
                    </div>
                    <p className="mt-3 text-xs text-zinc-500">{provider.permissions}</p>
                    <p className="mt-1 text-xs text-zinc-600">
                      Auth: {provider.authModes.join(" / ") || provider.authMode}
                    </p>
                    {connection?.account_label && connected && (
                      <p className="mt-1 text-xs text-zinc-400">{connection.account_label}</p>
                    )}
                    {connected && connection && (
                      <p className="mt-1 text-xs text-zinc-500">
                        {formatSyncedAt(connection.last_synced_at)}
                        {connection.health_status ? ` · ${connection.health_status}` : ""}
                      </p>
                    )}
                    {connection?.last_error && (
                      <p className="mt-2 text-xs text-rose-300">{connection.last_error}</p>
                    )}
                    {!connected && !provider.runtimeReady && (
                      <p className="mt-2 text-xs text-zinc-600">
                        Not available yet. Platform configuration is still required before this
                        provider can be connected.
                      </p>
                    )}
                    {!connected && provider.runtimeReady && provider.apiKeyReady && (
                      <p className="mt-2 text-xs text-zinc-600">
                        Connect with your own credentials. ASCEND stores them encrypted and never
                        fabricates a connected state.
                      </p>
                    )}

                    {showForm && !connected && (
                      <div className="mt-3 space-y-2">
                        {(FIELD_MAP[provider.id] || [{ key: "api_key", label: "API key", placeholder: "" }]).map(
                          (field) => (
                            <div key={field.key} className="space-y-1">
                              <label className="text-[11px] text-zinc-500">{field.label}</label>
                              <Input
                                type="password"
                                autoComplete="off"
                                placeholder={field.placeholder}
                                value={fields[field.key] || ""}
                                onChange={(e) =>
                                  setFields((prev) => ({ ...prev, [field.key]: e.target.value }))
                                }
                              />
                            </div>
                          )
                        )}
                        <div className="flex gap-2">
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy || pending}
                            onClick={() => connectApiKey(provider)}
                            className="flex-1"
                          >
                            {isBusy ? <Spinner className="size-3" /> : "Authenticate"}
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setActiveProvider(null);
                              setFields({});
                            }}
                          >
                            Cancel
                          </Button>
                        </div>
                      </div>
                    )}

                    {connected && connection ? (
                      <div className="mt-4 space-y-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isBusy || pending}
                          className="w-full"
                          onClick={() => syncConnection(connection.id)}
                        >
                          {isBusy ? (
                            <>
                              <Spinner className="size-3" /> Syncing…
                            </>
                          ) : (
                            "Sync now"
                          )}
                        </Button>
                        {provider.id === "plaid" && provider.runtimeReady && (
                          <PlaidLinkButton
                            label="Update bank link"
                            connectionId={connection.id}
                            disabled={isBusy || pending}
                            onConnected={() => startTransition(() => router.refresh())}
                            onError={(message) => setError(message || null)}
                          />
                        )}
                        <ConfirmDialog
                          disabled={isBusy || pending}
                          title="Disconnect integration?"
                          description="Stored provider credentials will be revoked and the connection marked disconnected. You can reconnect later."
                          confirmLabel="Disconnect"
                          destructive
                          onConfirm={() => disconnect(connection.id)}
                          trigger={
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isBusy || pending}
                              className="w-full border-rose-500/30 text-rose-300 hover:bg-rose-500/10"
                            >
                              Disconnect
                            </Button>
                          }
                        />
                      </div>
                    ) : !showForm ? (
                      <div className="mt-4 space-y-2">
                        {provider.id === "plaid" && provider.runtimeReady && (
                          <PlaidLinkButton
                            disabled={isBusy || pending}
                            onConnected={() => startTransition(() => router.refresh())}
                            onError={(message) => setError(message || null)}
                          />
                        )}
                        {provider.oauthReady && (
                          <Button
                            type="button"
                            size="sm"
                            disabled={isBusy || pending}
                            className="w-full"
                            onClick={() => {
                              if (provider.id === "shopify") {
                                const shop = window.prompt(
                                  "Shopify shop domain (e.g. store.myshopify.com)"
                                );
                                if (!shop) return;
                                void connectOAuth(provider, { shop });
                                return;
                              }
                              void connectOAuth(provider);
                            }}
                          >
                            {isBusy ? <Spinner className="size-3" /> : "Connect with OAuth"}
                          </Button>
                        )}
                        {provider.apiKeyReady && provider.id !== "plaid" && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy || pending}
                            className="w-full"
                            onClick={() => {
                              setActiveProvider(provider.id);
                              setFields({});
                              setError(null);
                            }}
                          >
                            Connect with API key
                          </Button>
                        )}
                        {provider.id === "plaid" && provider.runtimeReady && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy || pending}
                            className="w-full"
                            onClick={() => {
                              setActiveProvider(provider.id);
                              setFields({});
                              setError(null);
                            }}
                          >
                            Advanced: paste public token
                          </Button>
                        )}
                        {!provider.runtimeReady && (
                          <button
                            type="button"
                            disabled
                            className="w-full rounded-md border border-white/10 px-3 py-2 text-xs text-zinc-500"
                          >
                            Awaiting configuration
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
