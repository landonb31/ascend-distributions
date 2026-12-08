"use client";

import { useRouter, usePathname } from "next/navigation";
import { useState, useTransition } from "react";

export function AdminSearchForm({
  placeholder,
  defaultValue,
}: {
  placeholder: string;
  defaultValue?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [value, setValue] = useState(defaultValue || "");
  const [pending, startTransition] = useTransition();

  function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (value.trim()) params.set("q", value.trim());
    startTransition(() => {
      router.push(params.toString() ? `${pathname}?${params}` : pathname);
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-wrap gap-2">
      <input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="min-w-[220px] flex-1 rounded-lg border border-white/[0.1] bg-zinc-950 px-3 py-2 text-sm text-zinc-100 outline-none focus:border-sky-500/50"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white hover:bg-sky-500 disabled:opacity-60"
      >
        {pending ? "Searching…" : "Search"}
      </button>
    </form>
  );
}
