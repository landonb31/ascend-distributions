"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CreateBusinessForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetch("/api/businesses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, industry, website }),
    });
    const json = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) {
      setError(json.error || "Could not create business");
      return;
    }
    setName("");
    setIndustry("");
    setWebsite("");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5">
      <p className="text-sm font-medium text-zinc-200">Add business</p>
      <Input
        placeholder="Business name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
        className="bg-zinc-950 border-white/10"
      />
      <Input
        placeholder="Industry (optional)"
        value={industry}
        onChange={(e) => setIndustry(e.target.value)}
        className="bg-zinc-950 border-white/10"
      />
      <Input
        placeholder="Website (optional)"
        value={website}
        onChange={(e) => setWebsite(e.target.value)}
        className="bg-zinc-950 border-white/10"
      />
      {error && <p className="text-xs text-red-400">{error}</p>}
      <Button type="submit" disabled={loading} className="bg-sky-600 hover:bg-sky-500">
        {loading ? "Saving…" : "Create business"}
      </Button>
    </form>
  );
}
