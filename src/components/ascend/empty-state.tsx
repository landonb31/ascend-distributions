import Link from "next/link";
import { Button } from "@/components/ui/button";

export function EmptyState({
  title,
  description,
  actionHref,
  actionLabel,
}: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="rounded-xl border border-dashed border-white/[0.1] bg-gradient-to-b from-zinc-900/50 to-zinc-950/40 px-6 py-14 text-center">
      <div className="mx-auto mb-4 h-10 w-10 rounded-full border border-white/[0.08] bg-zinc-900/80" aria-hidden />
      <h3 className="text-base font-medium tracking-tight text-zinc-100">{title}</h3>
      <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-zinc-500">{description}</p>
      {actionHref && actionLabel && (
        <Button asChild className="mt-6 bg-sky-600 hover:bg-sky-500 text-white">
          <Link href={actionHref}>{actionLabel}</Link>
        </Button>
      )}
    </div>
  );
}
