"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  Building2,
  CreditCard,
  FileText,
  LayoutDashboard,
  Plug,
  Rocket,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ADMIN_NAV, APP_NAME } from "@/lib/constants";

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Users,
  Building2,
  CreditCard,
  Plug,
  Activity,
  FileText,
  Rocket,
};

export function AdminSidebar() {
  const pathname = usePathname();

  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-white/[0.08] bg-zinc-950 lg:flex">
      <div className="flex h-16 items-center gap-2 border-b border-white/[0.08] px-6">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-600">
          <span className="text-sm font-bold text-white">A</span>
        </div>
        <div>
          <span className="text-sm font-semibold">Admin</span>
          <p className="text-xs text-zinc-500">{APP_NAME}</p>
        </div>
      </div>

      <nav className="flex-1 space-y-1 p-4">
        {ADMIN_NAV.map((item) => {
          const Icon = iconMap[item.icon];
          const isActive =
            pathname === item.href ||
            (item.href !== "/admin" && pathname.startsWith(item.href));

          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-all",
                isActive
                  ? "border border-sky-500/20 bg-sky-500/10 text-sky-200"
                  : "text-zinc-400 hover:bg-white/5 hover:text-zinc-100"
              )}
            >
              {Icon && <Icon className="h-4 w-4" />}
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-white/[0.08] p-4">
        <Link
          href="/dashboard"
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-zinc-500 hover:bg-white/5 hover:text-zinc-200"
        >
          ← Back to Command Center
        </Link>
      </div>
    </aside>
  );
}
