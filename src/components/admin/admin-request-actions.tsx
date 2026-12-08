"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";

export function AdminRequestActions({
  requestId,
  requestType,
  status,
  organizationId,
}: {
  requestId: string;
  requestType: string;
  status: string;
  organizationId?: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [orgId, setOrgId] = useState(organizationId || "");

  async function run(action: "approve_deletion" | "reject" | "fulfill_export") {
    const res = await fetch(`/api/admin/account-requests/${requestId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        organizationId: orgId || undefined,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast({
        title: "Action failed",
        description: data.error || "Request could not be processed",
        variant: "destructive",
      });
      return;
    }
    toast({
      title: "Updated",
      description: data.message || `Request ${action.replaceAll("_", " ")}`,
      variant: "success",
    });
    startTransition(() => router.refresh());
  }

  if (status !== "pending" && status !== "processing") {
    return <span className="text-xs text-zinc-600">—</span>;
  }

  return (
    <div className="flex flex-col gap-2">
      {requestType === "data_export" && (
        <input
          value={orgId}
          onChange={(e) => setOrgId(e.target.value)}
          placeholder="Organization UUID"
          className="rounded-md border border-white/10 bg-zinc-950 px-2 py-1 text-xs text-zinc-200"
          aria-label="Organization id for export"
        />
      )}
      <div className="flex flex-wrap gap-1">
        {requestType === "account_deletion" && (
          <Button
            size="sm"
            disabled={pending}
            className="bg-sky-600 hover:bg-sky-500"
            onClick={() => run("approve_deletion")}
          >
            Approve
          </Button>
        )}
        {requestType === "data_export" && (
          <Button
            size="sm"
            disabled={pending || !orgId}
            className="bg-sky-600 hover:bg-sky-500"
            onClick={() => run("fulfill_export")}
          >
            Fulfill
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          className="border-white/10"
          onClick={() => run("reject")}
        >
          Reject
        </Button>
      </div>
    </div>
  );
}
