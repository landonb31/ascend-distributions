"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SoftwareCreateForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [monthlyOperatingCost, setMonthlyOperatingCost] = useState("0");
  const [hostingCost, setHostingCost] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetch("/api/software", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        monthlyOperatingCost: Number(monthlyOperatingCost),
        hostingCost: Number(hostingCost),
      }),
    });
    const json = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) {
      setError(json.error || "Could not create application");
      return;
    }
    setName("");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5">
      <p className="text-sm font-medium text-zinc-200">Add application</p>
      <Input
        placeholder="Application name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
        className="bg-zinc-950 border-white/10"
      />
      <Input
        type="number"
        step="0.01"
        min="0"
        placeholder="Monthly operating cost"
        value={monthlyOperatingCost}
        onChange={(e) => setMonthlyOperatingCost(e.target.value)}
        className="bg-zinc-950 border-white/10"
      />
      <Input
        type="number"
        step="0.01"
        min="0"
        placeholder="Hosting cost"
        value={hostingCost}
        onChange={(e) => setHostingCost(e.target.value)}
        className="bg-zinc-950 border-white/10"
      />
      {error && <p className="text-xs text-red-400">{error}</p>}
      <Button type="submit" disabled={loading} className="bg-sky-600 hover:bg-sky-500">
        {loading ? "Saving…" : "Add application"}
      </Button>
    </form>
  );
}
