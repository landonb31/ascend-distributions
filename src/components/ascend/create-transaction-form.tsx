"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function CreateTransactionForm({
  businesses = [],
  defaultType = "expense",
}: {
  businesses?: { id: string; name: string }[];
  defaultType?: "income" | "expense";
}) {
  const router = useRouter();
  const [type, setType] = useState<"income" | "expense">(defaultType);
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [businessId, setBusinessId] = useState("");
  const [occurredAt, setOccurredAt] = useState(new Date().toISOString().slice(0, 10));
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const res = await fetch("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type,
        amount: Number(amount),
        category,
        description,
        businessId: businessId || null,
        occurredAt: new Date(occurredAt).toISOString(),
      }),
    });
    const json = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) {
      setError(json.error || "Could not save transaction");
      return;
    }
    setAmount("");
    setCategory("");
    setDescription("");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5">
      <p className="text-sm font-medium text-zinc-200">Manual entry</p>
      <div className="flex gap-2">
        {(["income", "expense"] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setType(t)}
            className={`rounded-md border px-3 py-1.5 text-xs capitalize ${
              type === t
                ? "border-sky-500/40 bg-sky-500/10 text-sky-300"
                : "border-white/10 text-zinc-400"
            }`}
          >
            {t}
          </button>
        ))}
      </div>
      <Input
        type="number"
        step="0.01"
        min="0"
        placeholder="Amount"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        required
        className="bg-zinc-950 border-white/10"
      />
      <Input
        type="date"
        value={occurredAt}
        onChange={(e) => setOccurredAt(e.target.value)}
        required
        className="bg-zinc-950 border-white/10"
      />
      <Input
        placeholder="Category"
        value={category}
        onChange={(e) => setCategory(e.target.value)}
        className="bg-zinc-950 border-white/10"
      />
      <Input
        placeholder="Description"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        className="bg-zinc-950 border-white/10"
      />
      {businesses.length > 0 && (
        <select
          value={businessId}
          onChange={(e) => setBusinessId(e.target.value)}
          className="h-10 w-full rounded-md border border-white/10 bg-zinc-950 px-3 text-sm text-zinc-200"
        >
          <option value="">All / no business</option>
          {businesses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      )}
      {error && <p className="text-xs text-red-400">{error}</p>}
      <Button type="submit" disabled={loading} className="bg-sky-600 hover:bg-sky-500">
        {loading ? "Saving…" : "Add transaction"}
      </Button>
    </form>
  );
}
