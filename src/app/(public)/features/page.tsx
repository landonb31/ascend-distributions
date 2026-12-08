import Link from "next/link";
import { FEATURES, APP_TAGLINE } from "@/lib/constants";
import { Button } from "@/components/ui/button";

export const metadata = { title: "Features" };

export default function FeaturesPage() {
  return (
    <div className="mx-auto max-w-6xl px-6 py-20">
      <div className="max-w-2xl">
        <h1 className="text-4xl font-semibold tracking-tight">ASCEND features</h1>
        <p className="mt-4 text-zinc-500">{APP_TAGLINE}</p>
      </div>
      <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {FEATURES.map((feature) => (
          <div key={feature.title} className="rounded-xl border border-white/[0.08] bg-zinc-900/40 p-5">
            <h2 className="font-medium text-zinc-100">{feature.title}</h2>
            <p className="mt-2 text-sm text-zinc-500">{feature.description}</p>
          </div>
        ))}
      </div>
      <Button asChild className="mt-10 bg-sky-600 hover:bg-sky-500">
        <Link href="/register">Get started</Link>
      </Button>
    </div>
  );
}
