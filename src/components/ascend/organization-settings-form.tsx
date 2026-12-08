"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { OrganizationSummary } from "@/lib/organizations";
import { Button } from "@/components/ui/button";

const ROLE_LABEL: Record<OrganizationSummary["role"], string> = {
  owner: "Owner",
  administrator: "Administrator",
  manager: "Manager",
  viewer: "Viewer",
};

export function OrganizationSettingsForm({
  organization,
  canEdit,
  canLeave,
  organizationsCount,
}: {
  organization: OrganizationSummary;
  canEdit: boolean;
  canLeave: boolean;
  organizationsCount: number;
}) {
  const router = useRouter();
  const [name, setName] = useState(organization.name);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setMessage(null);
    const res = await fetch(`/api/organizations/${organization.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not save");
      return;
    }
    setMessage("Organization updated.");
    startTransition(() => router.refresh());
  }

  async function leave() {
    setError(null);
    const res = await fetch(`/api/organizations/${organization.id}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not leave organization");
      return;
    }
    startTransition(() => {
      router.push("/dashboard");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      <form
        onSubmit={save}
        className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5 space-y-4"
      >
        <div>
          <p className="text-xs uppercase tracking-wide text-zinc-500">Your role</p>
          <p className="mt-1 text-sm text-zinc-200">{ROLE_LABEL[organization.role]}</p>
        </div>
        <div>
          <label className="text-xs uppercase tracking-wide text-zinc-500" htmlFor="org-name">
            Organization name
          </label>
          <input
            id="org-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={!canEdit || pending}
            maxLength={120}
            className="mt-2 w-full rounded-lg border border-white/[0.1] bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-sky-500/50 disabled:opacity-60"
          />
        </div>
        {canEdit && (
          <Button type="submit" disabled={pending} className="bg-sky-600 hover:bg-sky-500">
            Save changes
          </Button>
        )}
        {!canEdit && (
          <p className="text-sm text-zinc-500">
            Only owners and administrators can edit organization settings.
          </p>
        )}
        {message && <p className="text-sm text-emerald-400">{message}</p>}
        {error && <p className="text-sm text-rose-300">{error}</p>}
      </form>

      <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5 space-y-3">
        <h2 className="text-sm font-medium text-zinc-200">Leave organization</h2>
        <p className="text-sm text-zinc-500">
          You belong to {organizationsCount} organization
          {organizationsCount === 1 ? "" : "s"}. Leaving removes your access to this
          organization&apos;s data.
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={!canLeave || pending}
          onClick={leave}
          className="border-rose-500/40 text-rose-300 hover:bg-rose-500/10"
        >
          Leave organization
        </Button>
        {!canLeave && organization.role === "owner" && (
          <p className="text-xs text-zinc-500">
            Sole owners cannot leave. Transfer ownership first or create another organization.
          </p>
        )}
      </div>
    </div>
  );
}
