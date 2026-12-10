import Link from "next/link";
import { APP_NAME, APP_TAGLINE, COMPANY_NAME, COMPANY_URL } from "@/lib/constants";
import { Button } from "@/components/ui/button";

export const metadata = {
  title: "About",
  description: `Learn about ${APP_NAME} and ${COMPANY_NAME} — the business command center built for operators.`,
};

const PRINCIPLES = [
  {
    title: "Real data only",
    description:
      "ASCEND never shows simulated metrics, placeholder balances, or fake connection statuses. Every figure reflects records you enter or verified integrations you explicitly authorize.",
  },
  {
    title: "Built for multi-venture operators",
    description:
      "Founders, agencies, and operators rarely run just one thing. ASCEND organizes businesses, software, AI agents, and finances inside clear organization boundaries.",
  },
  {
    title: "Security and tenant isolation",
    description:
      "Organization-level access control, row-level security policies, and strict credential handling keep each workspace isolated and auditable.",
  },
];

export default function AboutPage() {
  return (
    <div className="bg-zinc-950 text-zinc-100">
      <section className="border-b border-white/[0.06]">
        <div className="mx-auto max-w-5xl px-6 py-20 sm:py-28">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sky-400">
            About {APP_NAME}
          </p>
          <h1 className="mt-4 max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
            One command center for everything you operate.
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-relaxed text-zinc-400">
            {APP_NAME} is developed, owned, and powered by{" "}
            <a href={COMPANY_URL} className="text-sky-400 hover:text-sky-300">
              {COMPANY_NAME}
            </a>
            . We build practical operational software for entrepreneurs, founders, agencies, and
            operators who need a clear view of their businesses, finances, AI agents, and
            infrastructure without spreadsheet sprawl.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-6 py-16">
        <h2 className="text-2xl font-semibold tracking-tight">How we build</h2>
        <p className="mt-2 max-w-2xl text-sm text-zinc-500">{APP_TAGLINE}</p>
        <div className="mt-10 grid gap-5 md:grid-cols-3">
          {PRINCIPLES.map((item) => (
            <div
              key={item.title}
              className="rounded-xl border border-white/[0.08] bg-zinc-900/40 p-6"
            >
              <h3 className="font-medium text-zinc-100">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-400">{item.description}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="border-t border-white/[0.06]">
        <div className="mx-auto max-w-5xl px-6 py-16">
          <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/50 px-8 py-10">
            <h2 className="text-2xl font-semibold tracking-tight">Start with a free workspace</h2>
            <p className="mt-3 max-w-xl text-sm text-zinc-400">
              Create an account to organize your businesses and track finances manually, or reach
              out if you have questions about upcoming plans and integrations.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Button asChild className="bg-sky-600 hover:bg-sky-500">
                <Link href="/register">Start Free</Link>
              </Button>
              <Button asChild variant="outline" className="border-white/15">
                <Link href="/contact">Contact us</Link>
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
