import Link from "next/link";
import { Button } from "@/components/ui/button";
import { APP_NAME, APP_TAGLINE, COMPANY_NAME } from "@/lib/constants";

export function HeroSection() {
  return (
    <section className="relative overflow-hidden border-b border-white/[0.06]">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(14,165,233,0.12),transparent_55%)]" />
      <div className="relative mx-auto max-w-6xl px-6 py-24 sm:py-32">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-400">
          {COMPANY_NAME}
        </p>
        <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">
          {APP_NAME}
        </h1>
        <p className="mt-4 max-w-2xl text-lg text-zinc-400">{APP_TAGLINE}</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild size="lg" className="bg-sky-600 hover:bg-sky-500">
            <Link href="/register">Get started</Link>
          </Button>
          <Button asChild size="lg" variant="outline" className="border-white/15">
            <Link href="/features">Explore features</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
