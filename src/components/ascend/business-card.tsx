"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2, Check, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export interface BusinessItem {
  id: string;
  name: string;
  industry: string | null;
  description: string | null;
  website: string | null;
  is_active: boolean;
}

export function BusinessCard({
  business,
  canEdit,
}: {
  business: BusinessItem;
  canEdit: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(business.name);
  const [industry, setIndustry] = useState(business.industry || "");
  const [website, setWebsite] = useState(business.website || "");
  const [description, setDescription] = useState(business.description || "");
  const [isActive, setIsActive] = useState(business.is_active);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const res = await fetch(`/api/businesses/${business.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        industry: industry || null,
        website: website || "",
        description: description || null,
        isActive,
      }),
    });
    const json = await res.json().catch(() => ({}));
    setSaving(false);
    if (!res.ok) {
      setError(json.error || "Could not update business");
      return;
    }
    setEditing(false);
    router.refresh();
  }

  async function handleDelete() {
    if (!window.confirm(`Delete "${business.name}"? This cannot be undone.`)) {
      return;
    }
    setDeleting(true);
    setError(null);
    const res = await fetch(`/api/businesses/${business.id}`, {
      method: "DELETE",
    });
    const json = await res.json().catch(() => ({}));
    setDeleting(false);
    if (!res.ok) {
      setError(json.error || "Could not delete business");
      return;
    }
    router.refresh();
  }

  if (editing) {
    return (
      <form
        onSubmit={handleSave}
        className="space-y-3 rounded-xl border border-sky-500/30 bg-zinc-900/70 p-5"
      >
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Business name"
          required
          className="bg-zinc-950 border-white/10"
        />
        <Input
          value={industry}
          onChange={(e) => setIndustry(e.target.value)}
          placeholder="Industry (optional)"
          className="bg-zinc-950 border-white/10"
        />
        <Input
          value={website}
          onChange={(e) => setWebsite(e.target.value)}
          placeholder="Website (https://...)"
          className="bg-zinc-950 border-white/10"
        />
        <Input
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description (optional)"
          className="bg-zinc-950 border-white/10"
        />
        <label className="flex items-center gap-2 text-xs text-zinc-400">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />
          Active business
        </label>
        {error && <p className="text-xs text-red-400">{error}</p>}
        <div className="flex items-center gap-2">
          <Button
            type="submit"
            size="sm"
            disabled={saving}
            className="bg-sky-600 hover:bg-sky-500"
          >
            <Check className="mr-1 h-3.5 w-3.5" />
            {saving ? "Saving…" : "Save"}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setEditing(false);
              setError(null);
            }}
            className="border-white/10"
          >
            <X className="mr-1 h-3.5 w-3.5" />
            Cancel
          </Button>
        </div>
      </form>
    );
  }

  return (
    <div className="rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-medium text-zinc-100">{business.name}</h3>
          {business.industry && (
            <p className="mt-1 text-xs text-zinc-500">{business.industry}</p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] uppercase tracking-wide text-zinc-500">
            {business.is_active ? "Active" : "Inactive"}
          </span>
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => setEditing(true)}
                aria-label={`Edit ${business.name}`}
                className="rounded p-1 text-zinc-400 hover:bg-white/10 hover:text-zinc-100"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                aria-label={`Delete ${business.name}`}
                className="rounded p-1 text-zinc-400 hover:bg-red-500/10 hover:text-red-400 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
      {business.description && (
        <p className="mt-3 text-sm text-zinc-400 line-clamp-3">{business.description}</p>
      )}
      {business.website && (
        <a
          href={business.website}
          target="_blank"
          rel="noreferrer"
          className="mt-3 inline-block text-xs text-sky-400 hover:text-sky-300"
        >
          {business.website}
        </a>
      )}
      {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
    </div>
  );
}
