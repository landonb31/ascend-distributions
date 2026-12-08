import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  APP_NAME,
  APP_TAGLINE,
  COMPANY_NAME,
  COMPANY_URL,
  FEATURES,
  HOW_IT_WORKS,
} from "@/lib/constants";

export default function HomePage() {
  return (
    <div className="bg-zinc-950 text-zinc-100">
      <section className="relative overflow-hidden border-b border-white/[0.06]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(14,165,233,0.12),transparent_55%)]" />
        <div className="relative mx-auto max-w-6xl px-6 py-24 sm:py-32">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-400">
            {COMPANY_NAME}
          </p>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight sm:text-6xl">
            {APP_NAME}
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-zinc-400 sm:text-xl">{APP_TAGLINE}</p>
          <p className="mt-4 max-w-2xl text-sm text-zinc-500">
            The business command center for entrepreneurs, founders, agencies, and operators.
            Connect businesses, finances, AI agents, and infrastructure in one place.
          </p>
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

      <section className="mx-auto max-w-6xl px-6 py-20">
        <h2 className="text-2xl font-semibold tracking-tight">Built for operators</h2>
        <p className="mt-2 max-w-2xl text-sm text-zinc-500">
          Five modules. One command center. Real data only.
        </p>
        <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div
              key={feature.title}
              className="rounded-xl border border-white/[0.08] bg-zinc-900/40 p-5"
            >
              <h3 className="font-medium text-zinc-100">{feature.title}</h3>
              <p className="mt-2 text-sm text-zinc-500">{feature.description}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-y border-white/[0.06] bg-zinc-900/30">
        <div className="mx-auto max-w-6xl px-6 py-20">
          <h2 className="text-2xl font-semibold tracking-tight">How it works</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-4">
            {HOW_IT_WORKS.map((item) => (
              <div key={item.step}>
                <p className="text-xs font-semibold tracking-[0.16em] text-sky-400">{item.step}</p>
                <h3 className="mt-2 font-medium text-zinc-100">{item.title}</h3>
                <p className="mt-2 text-sm text-zinc-500">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-6 py-20">
        <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/50 px-8 py-12">
          <h2 className="text-2xl font-semibold tracking-tight">Ready to run everything from one place?</h2>
          <p className="mt-3 max-w-xl text-sm text-zinc-500">
            Developed, owned, and powered by{" "}
            <a href={COMPANY_URL} className="text-sky-400 hover:text-sky-300">
              {COMPANY_NAME}
            </a>
            .
          </p>
          <Button asChild className="mt-6 bg-sky-600 hover:bg-sky-500">
            <Link href="/register">Create your ASCEND account</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
