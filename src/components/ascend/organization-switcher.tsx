"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  Building2,
  Check,
  ChevronDown,
  LogOut,
  Plus,
  Settings2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { OrganizationSummary } from "@/lib/organizations";
import Link from "next/link";

const ROLE_LABEL: Record<OrganizationSummary["role"], string> = {
  owner: "Owner",
  administrator: "Administrator",
  manager: "Manager",
  viewer: "Viewer",
};

export function OrganizationSwitcher({
  organizations,
  activeOrganizationId,
}: {
  organizations: OrganizationSummary[];
  activeOrganizationId: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const active =
    organizations.find((o) => o.id === activeOrganizationId) || organizations[0] || null;

  async function switchOrg(organizationId: string) {
    setError(null);
    const res = await fetch("/api/organizations/active", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not switch organization");
      return;
    }
    setOpen(false);
    startTransition(() => {
      router.refresh();
    });
  }

  async function createOrg(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    const res = await fetch("/api/organizations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not create organization");
      return;
    }
    setName("");
    setCreating(false);
    setOpen(false);
    startTransition(() => {
      router.push("/dashboard/onboarding");
      router.refresh();
    });
  }

  async function leaveOrg(organizationId: string) {
    setError(null);
    const res = await fetch(`/api/organizations/${organizationId}`, {
      method: "DELETE",
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(data.error || "Could not leave organization");
      return;
    }
    setOpen(false);
    startTransition(() => {
      router.refresh();
    });
  }

  if (!active) {
    return (
      <div className="px-3 py-2 text-xs text-zinc-500">No organization yet</div>
    );
  }

  return (
    <div className="relative px-3 pb-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 rounded-lg border border-white/[0.08] bg-zinc-900/60 px-3 py-2 text-left transition hover:bg-zinc-900"
        aria-expanded={open}
        aria-haspopup="listbox"
      >
        <Building2 className="h-4 w-4 shrink-0 text-sky-400" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-zinc-100">{active.name}</p>
          <p className="truncate text-[11px] text-zinc-500">{ROLE_LABEL[active.role]}</p>
        </div>
        <ChevronDown className={cn("h-4 w-4 text-zinc-500 transition", open && "rotate-180")} />
      </button>

      {open && (
        <div className="absolute left-3 right-3 z-50 mt-2 overflow-hidden rounded-xl border border-white/[0.1] bg-zinc-950 shadow-xl">
          <div className="max-h-64 overflow-y-auto py-1">
            {organizations.map((org) => {
              const isActive = org.id === active.id;
              return (
                <button
                  key={org.id}
                  type="button"
                  disabled={pending}
                  onClick={() => switchOrg(org.id)}
                  className={cn(
                    "flex w-full items-start gap-2 px-3 py-2.5 text-left text-sm transition",
                    isActive ? "bg-sky-500/10 text-sky-200" : "text-zinc-300 hover:bg-white/[0.04]"
                  )}
                >
                  <Check
                    className={cn(
                      "mt-0.5 h-4 w-4 shrink-0",
                      isActive ? "opacity-100" : "opacity-0"
                    )}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{org.name}</span>
                    <span className="block text-[11px] text-zinc-500">
                      {ROLE_LABEL[org.role]}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="border-t border-white/[0.08] p-2 space-y-1">
            <Link
              href="/dashboard/organization"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-zinc-300 hover:bg-white/[0.04]"
            >
              <Settings2 className="h-4 w-4" />
              Organization settings
            </Link>
            <button
              type="button"
              onClick={() => setCreating((v) => !v)}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-zinc-300 hover:bg-white/[0.04]"
            >
              <Plus className="h-4 w-4" />
              Create organization
            </button>
            {active.role !== "owner" || organizations.length > 1 ? (
              <button
                type="button"
                onClick={() => leaveOrg(active.id)}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-rose-300/90 hover:bg-rose-500/10"
              >
                <LogOut className="h-4 w-4" />
                Leave this organization
              </button>
            ) : null}
          </div>

          {creating && (
            <form onSubmit={createOrg} className="border-t border-white/[0.08] space-y-2 p-3">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Organization name"
                required
                maxLength={120}
                className="w-full rounded-lg border border-white/[0.1] bg-zinc-900 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-sky-500/50"
              />
              <button
                type="submit"
                disabled={pending || !name.trim()}
                className="w-full rounded-lg bg-sky-600 px-3 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-50"
              >
                Create
              </button>
            </form>
          )}

          {error && (
            <p className="border-t border-white/[0.08] px-3 py-2 text-xs text-rose-300">{error}</p>
          )}
        </div>
      )}
    </div>
  );
}
