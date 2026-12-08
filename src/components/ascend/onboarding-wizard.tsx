"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ONBOARDING_GOALS } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function OnboardingWizard({
  organizationId,
  displayName,
}: {
  organizationId: string;
  displayName: string;
}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [goals, setGoals] = useState<string[]>([]);
  const [businessName, setBusinessName] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggleGoal(id: string) {
    setGoals((prev) => (prev.includes(id) ? prev.filter((g) => g !== id) : [...prev, id]));
  }

  async function finish() {
    setLoading(true);
    setError(null);

    if (businessName.trim()) {
      const res = await fetch("/api/businesses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: businessName.trim() }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setLoading(false);
        setError(json.error || "Could not create business");
        return;
      }
    }

    const res = await fetch("/api/onboarding/complete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ organizationId, goals }),
    });
    setLoading(false);
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      setError(json.error || "Could not complete onboarding");
      return;
    }

    router.push("/dashboard");
    router.refresh();
  }

  return (
    <div className="mx-auto max-w-xl space-y-8 py-8">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-sky-400">Welcome</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-zinc-50">
          Welcome to ASCEND, {displayName}
        </h1>
        <p className="mt-2 text-sm text-zinc-500">
          Everything you operate. One place to manage it.
        </p>
      </div>

      {step === 0 && (
        <div className="space-y-4 rounded-xl border border-white/[0.08] bg-zinc-900/50 p-6">
          <p className="text-sm text-zinc-300">What are you managing?</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {ONBOARDING_GOALS.map((goal) => (
              <button
                key={goal.id}
                type="button"
                onClick={() => toggleGoal(goal.id)}
                className={`rounded-lg border px-4 py-3 text-left text-sm ${
                  goals.includes(goal.id)
                    ? "border-sky-500/40 bg-sky-500/10 text-sky-200"
                    : "border-white/10 text-zinc-400"
                }`}
              >
                {goal.label}
              </button>
            ))}
          </div>
          <Button className="bg-sky-600 hover:bg-sky-500" onClick={() => setStep(1)}>
            Continue
          </Button>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-4 rounded-xl border border-white/[0.08] bg-zinc-900/50 p-6">
          <p className="text-sm text-zinc-300">Create your first business (optional)</p>
          <Input
            placeholder="Business name"
            value={businessName}
            onChange={(e) => setBusinessName(e.target.value)}
            className="bg-zinc-950 border-white/10"
          />
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep(0)}>
              Back
            </Button>
            <Button className="bg-sky-600 hover:bg-sky-500" onClick={() => setStep(2)}>
              Continue
            </Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4 rounded-xl border border-white/[0.08] bg-zinc-900/50 p-6">
          <p className="text-sm text-zinc-300">Integrations</p>
          <p className="text-sm text-zinc-500">
            You can connect supported providers later from Integrations. Providers show as Available
            or Awaiting configuration — nothing is required to start; manual tracking works immediately.
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep(1)}>
              Back
            </Button>
            <Button className="bg-sky-600 hover:bg-sky-500" disabled={loading} onClick={finish}>
              {loading ? "Finishing…" : "Go to Command Center"}
            </Button>
          </div>
        </div>
      )}

      {error && <p className="text-sm text-red-400">{error}</p>}
    </div>
  );
}
