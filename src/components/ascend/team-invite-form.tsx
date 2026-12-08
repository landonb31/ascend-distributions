"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function TeamInviteForm() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"administrator" | "manager" | "viewer">("viewer");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    const res = await fetch("/api/team/invite", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, role }),
    });
    const json = await res.json().catch(() => ({}));
    setLoading(false);
    if (!res.ok) {
      setError(json.error || "Invite failed");
      return;
    }
    setMessage(json.message || "Invite processed");
    setEmail("");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-xl border border-white/[0.08] bg-zinc-900/50 p-5">
      <p className="text-sm font-medium text-zinc-200">Invite teammate</p>
      <Input
        type="email"
        placeholder="email@company.com"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        required
        className="bg-zinc-950 border-white/10"
      />
      <select
        value={role}
        onChange={(e) => setRole(e.target.value as typeof role)}
        className="h-10 w-full rounded-md border border-white/10 bg-zinc-950 px-3 text-sm text-zinc-200"
      >
        <option value="viewer">Viewer</option>
        <option value="manager">Manager</option>
        <option value="administrator">Administrator</option>
      </select>
      {error && <p className="text-xs text-red-400">{error}</p>}
      {message && <p className="text-xs text-sky-400">{message}</p>}
      <Button type="submit" disabled={loading} className="bg-sky-600 hover:bg-sky-500">
        {loading ? "Sending…" : "Invite"}
      </Button>
    </form>
  );
}
