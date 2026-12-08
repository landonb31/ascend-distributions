"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Spinner } from "@/components/ui/spinner";

export function IntegrationDisconnectButton({ connectionId }: { connectionId: string }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function disconnect() {
    setError(null);
    const res = await fetch(`/api/integrations/${connectionId}/disconnect`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not disconnect");
      return;
    }
    startTransition(() => router.refresh());
  }

  return (
    <div className="mt-4 space-y-1">
      <ConfirmDialog
        disabled={pending}
        title="Disconnect integration?"
        description="Stored provider credentials will be revoked and the connection marked disconnected. You can reconnect later."
        confirmLabel="Disconnect"
        destructive
        onConfirm={disconnect}
        trigger={
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={pending}
            className="w-full border-rose-500/30 text-rose-300 hover:bg-rose-500/10"
          >
            {pending ? (
              <>
                <Spinner className="size-3" /> Disconnecting…
              </>
            ) : (
              "Disconnect"
            )}
          </Button>
        }
      />
      {error && <p className="text-xs text-rose-300">{error}</p>}
    </div>
  );
}
