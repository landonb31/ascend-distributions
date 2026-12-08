"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/brand/logo";

export default function AcceptInvitePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = params.token;
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    async function accept() {
      setStatus("loading");
      const res = await fetch("/api/team/invite/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const json = await res.json().catch(() => ({}));
      if (cancelled) return;

      if (res.status === 401) {
        setStatus("error");
        setMessage("Sign in with the invited email to accept this invitation.");
        return;
      }

      if (!res.ok) {
        setStatus("error");
        setMessage(json.error || "Could not accept invitation");
        return;
      }

      setStatus("success");
      setMessage(json.message || "Invitation accepted");
      setTimeout(() => router.push("/dashboard/team"), 1200);
    }

    void accept();
    return () => {
      cancelled = true;
    };
  }, [token, router]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-zinc-950 px-4 text-zinc-100">
      <div className="w-full max-w-md space-y-6 rounded-2xl border border-white/[0.08] bg-zinc-900/60 p-8 text-center">
        <div className="flex justify-center">
          <Logo size={36} />
        </div>
        <h1 className="text-xl font-semibold tracking-tight">Team invitation</h1>
        {status === "loading" && (
          <p className="text-sm text-zinc-400">Accepting your invitation…</p>
        )}
        {status === "success" && (
          <p className="text-sm text-emerald-400">{message}</p>
        )}
        {status === "error" && (
          <div className="space-y-4">
            <p className="text-sm text-red-400">{message}</p>
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
              <Button asChild className="bg-sky-600 hover:bg-sky-500">
                <Link href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}>
                  Sign in
                </Link>
              </Button>
              <Button asChild variant="outline" className="border-white/10">
                <Link href={`/register?next=${encodeURIComponent(`/invite/${token}`)}`}>
                  Create account
                </Link>
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
