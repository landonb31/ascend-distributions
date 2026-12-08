"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[dashboard]", error.message);
  }, [error]);

  return (
    <div className="rounded-xl border border-rose-500/20 bg-rose-500/5 px-6 py-10 text-center">
      <h2 className="text-lg font-medium text-zinc-100">Something went wrong</h2>
      <p className="mx-auto mt-2 max-w-md text-sm text-zinc-500">
        This page could not be loaded. Try again. If the problem continues, contact ASCEND support.
      </p>
      <Button onClick={reset} className="mt-6 bg-sky-600 hover:bg-sky-500">
        Try again
      </Button>
    </div>
  );
}
