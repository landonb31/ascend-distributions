"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CreateAgentForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [provider, setProvider] = useState("");
  const [monthlyOperatingCost, setMonthlyOperatingCost] = useState("0");
  const [apiSpend, setApiSpend] = useState("0");
  const [hostingCost, setHostingCost] = useState("0");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetch("/api/agents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        provider,
        monthlyOperatingCost: Number(monthlyOperatingCost),
        apiSpend: Number(apiSpend),
        hostingCost: Number(hostingCost),
      }),
    });
    const json = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) {
      setError(json.error || "Could not create agent");
      return;
    }
    setName("");
    setProvider("");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5">
      <p className="text-sm font-medium text-zinc-200">Register AI agent</p>
      <p className="text-xs text-zinc-500">
        Agents are not marked connected until a provider integration is implemented and authenticated.
      </p>
      <Input
        placeholder="Agent name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
        className="bg-zinc-950 border-white/10"
      />
      <Input
        placeholder="Provider (OpenAI, Anthropic, custom…)"
        value={provider}
        onChange={(e) => setProvider(e.target.value)}
        className="bg-zinc-950 border-white/10"
      />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Input
          type="number"
          step="0.01"
          min="0"
          placeholder="OpEx"
          value={monthlyOperatingCost}
          onChange={(e) => setMonthlyOperatingCost(e.target.value)}
          className="bg-zinc-950 border-white/10"
        />
        <Input
          type="number"
          step="0.01"
          min="0"
          placeholder="API spend"
          value={apiSpend}
          onChange={(e) => setApiSpend(e.target.value)}
          className="bg-zinc-950 border-white/10"
        />
        <Input
          type="number"
          step="0.01"
          min="0"
          placeholder="Hosting"
          value={hostingCost}
          onChange={(e) => setHostingCost(e.target.value)}
          className="bg-zinc-950 border-white/10"
        />
      </div>
      {error && <p className="text-xs text-red-400">{error}</p>}
      <Button type="submit" disabled={loading} className="bg-sky-600 hover:bg-sky-500">
        {loading ? "Saving…" : "Add agent"}
      </Button>
    </form>
  );
}
