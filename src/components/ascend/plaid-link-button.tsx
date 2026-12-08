"use client";

import { useCallback, useEffect, useState } from "react";
import { usePlaidLink, type PlaidLinkOnSuccessMetadata } from "react-plaid-link";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

export function PlaidLinkButton({
  label = "Connect with Plaid Link",
  connectionId,
  disabled,
  onConnected,
  onError,
}: {
  label?: string;
  connectionId?: string | null;
  disabled?: boolean;
  onConnected: () => void;
  onError: (message: string) => void;
}) {
  const [linkToken, setLinkToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const fetchToken = useCallback(async () => {
    setBusy(true);
    onError("");
    try {
      const res = await fetch("/api/integrations/plaid/link-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(connectionId ? { connectionId } : {}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.link_token) {
        onError(data.error || "Could not start Plaid Link");
        setLinkToken(null);
        return;
      }
      setLinkToken(data.link_token);
    } catch {
      onError("Could not start Plaid Link");
      setLinkToken(null);
    } finally {
      setBusy(false);
    }
  }, [connectionId, onError]);

  const onSuccess = useCallback(
    async (publicToken: string | null, metadata: PlaidLinkOnSuccessMetadata) => {
      if (!publicToken) {
        onError("Plaid Link did not return a public token");
        return;
      }
      setBusy(true);
      try {
        const res = await fetch("/api/integrations/plaid/exchange", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            public_token: publicToken,
            metadata: {
              institution: metadata.institution
                ? {
                    name: metadata.institution.name,
                    institution_id: metadata.institution.institution_id,
                  }
                : undefined,
              accounts: (metadata.accounts || []).map((a) => ({
                id: a.id,
                name: a.name,
                mask: a.mask,
                type: a.type,
                subtype: a.subtype,
              })),
            },
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          onError(data.error || "Plaid connection failed");
          return;
        }
        setLinkToken(null);
        onConnected();
      } catch {
        onError("Plaid connection failed");
      } finally {
        setBusy(false);
      }
    },
    [onConnected, onError]
  );

  const { open, ready } = usePlaidLink({
    token: linkToken,
    onSuccess,
    onExit: () => {
      setBusy(false);
    },
  });

  useEffect(() => {
    if (linkToken && ready) {
      open();
    }
  }, [linkToken, ready, open]);

  return (
    <Button
      type="button"
      size="sm"
      className="w-full"
      disabled={disabled || busy}
      onClick={() => void fetchToken()}
    >
      {busy ? <Spinner className="size-3" /> : label}
    </Button>
  );
}
