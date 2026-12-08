import Link from "next/link";
import { Button } from "@/components/ui/button";
import { APP_TAGLINE, COMPANY_NAME } from "@/lib/constants";

export function CTASection() {
  return (
    <section className="py-24 sm:py-32">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-white/[0.08] bg-zinc-900/50 px-8 py-16 text-center">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Ready for one command center?
          </h2>
          <p className="mx-auto mt-4 max-w-xl text-zinc-500">
            {APP_TAGLINE} Powered by {COMPANY_NAME}.
          </p>
          <Button asChild size="lg" className="mt-8 bg-sky-600 hover:bg-sky-500">
            <Link href="/register">Create your ASCEND account</Link>
          </Button>
        </div>
      </div>
    </section>
  );
}
