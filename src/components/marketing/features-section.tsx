"use client";

import {
  Bot,
  Building2,
  LayoutDashboard,
  PieChart,
  Plug,
  Users,
} from "lucide-react";
import { FEATURES } from "@/lib/constants";

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Building2,
  Bot,
  Plug,
  PieChart,
  Users,
};

export function FeaturesSection() {
  return (
    <section className="py-24 sm:py-32">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="mb-16 max-w-2xl">
          <p className="text-sm font-medium text-sky-400 mb-3">Platform</p>
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Five modules. One operating system for your businesses.
          </h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => {
            const Icon = iconMap[feature.icon] || LayoutDashboard;
            return (
              <div
                key={feature.title}
                className="rounded-xl border border-white/[0.08] bg-zinc-900/40 p-6"
              >
                <Icon className="h-5 w-5 text-sky-400" />
                <h3 className="mt-4 font-medium text-zinc-100">{feature.title}</h3>
                <p className="mt-2 text-sm text-zinc-500">{feature.description}</p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
