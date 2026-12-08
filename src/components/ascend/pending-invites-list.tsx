"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";

type Invite = {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
};

export function PendingInvitesList({ invites }: { invites: Invite[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (invites.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-white/[0.08] px-4 py-5 text-sm text-zinc-500">
        No pending invitations.
      </div>
    );
  }

  async function revoke(id: string) {
    setBusyId(id);
    setError(null);
    const res = await fetch(`/api/team/invite/${id}`, { method: "DELETE" });
    const json = await res.json().catch(() => ({}));
    setBusyId(null);
    if (!res.ok) {
      setError(json.error || "Could not revoke invitation");
      return;
    }
    router.refresh();
  }

  return (
    <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 overflow-hidden">
      <div className="border-b border-white/[0.06] px-4 py-3">
        <p className="text-sm font-medium text-zinc-200">Pending invitations</p>
      </div>
      {error && <p className="px-4 pt-3 text-xs text-red-400">{error}</p>}
      <ul className="divide-y divide-white/[0.05]">
        {invites.map((invite) => (
          <li
            key={invite.id}
            className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="min-w-0">
              <p className="truncate text-sm text-zinc-100">{invite.email}</p>
              <p className="text-xs text-zinc-500">
                {invite.role} · expires {new Date(invite.expiresAt).toLocaleDateString()}
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busyId === invite.id}
              onClick={() => revoke(invite.id)}
              className="border-white/10 text-zinc-300"
            >
              {busyId === invite.id ? "Revoking…" : "Revoke"}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}
