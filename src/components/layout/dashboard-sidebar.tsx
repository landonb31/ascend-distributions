"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  AppWindow,
  ArrowLeftRight,
  Bot,
  Building2,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  Menu,
  PieChart,
  Plug,
  Settings,
  Shield,
  TrendingDown,
  TrendingUp,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/brand/logo";
import { APP_NAME, DASHBOARD_NAV_SECTIONS } from "@/lib/constants";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { createClient } from "@/lib/supabase/client";
import { OrganizationSwitcher } from "@/components/ascend/organization-switcher";
import type { OrganizationSummary } from "@/lib/organizations";

const iconMap: Record<string, React.ComponentType<{ className?: string }>> = {
  LayoutDashboard,
  Building2,
  Bot,
  AppWindow,
  Plug,
  ArrowLeftRight,
  TrendingUp,
  TrendingDown,
  PieChart,
  FileText,
  Users,
  CreditCard,
  Settings,
  Shield,
  Activity,
};

interface DashboardSidebarProps {
  user?: {
    displayName: string;
    avatarUrl?: string | null;
    email: string;
  };
  organizations?: OrganizationSummary[];
  activeOrganizationId?: string | null;
}

export function DashboardSidebar({
  user,
  organizations = [],
  activeOrganizationId = null,
}: DashboardSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const supabase = createClient();

  async function handleSignOut() {
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const activeName =
    organizations.find((o) => o.id === activeOrganizationId)?.name ||
    organizations[0]?.name ||
    null;

  const sidebarContent = (
    <>
      <div className="flex h-16 items-center gap-3 border-b border-white/[0.08] px-5">
        <Link href="/dashboard" className="flex items-center gap-2.5">
          <Logo size={28} />
          <div className="hidden lg:block">
            <p className="text-sm font-semibold tracking-wide text-white">{APP_NAME}</p>
            {activeName && (
              <p className="text-[11px] text-zinc-500 truncate max-w-[140px]">{activeName}</p>
            )}
          </div>
        </Link>
      </div>

      <div className="pt-3">
        <OrganizationSwitcher
          organizations={organizations}
          activeOrganizationId={activeOrganizationId}
        />
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {DASHBOARD_NAV_SECTIONS.map((section) => (
          <div key={section.title}>
            <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
              {section.title}
            </p>
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = iconMap[item.icon];
                const isActive =
                  pathname === item.href ||
                  (item.href !== "/dashboard" && pathname.startsWith(item.href));

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                      isActive
                        ? "bg-sky-500/10 text-sky-300 border border-sky-500/20"
                        : "text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100 border border-transparent"
                    )}
                  >
                    {Icon && <Icon className="h-4 w-4 shrink-0" />}
                    <span className="truncate">{item.label}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {user && (
        <div className="border-t border-white/[0.08] p-4">
          <div className="flex items-center gap-3 rounded-lg px-2 py-2">
            <Avatar className="h-8 w-8">
              <AvatarImage src={user.avatarUrl || undefined} />
              <AvatarFallback className="bg-zinc-800 text-zinc-200">
                {user.displayName.charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-zinc-100">{user.displayName}</p>
              <p className="truncate text-xs text-zinc-500">{user.email}</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="mt-2 w-full justify-start text-zinc-500 hover:text-zinc-200"
            onClick={handleSignOut}
          >
            <LogOut className="mr-2 h-4 w-4" />
            Sign out
          </Button>
        </div>
      )}
    </>
  );

  return (
    <>
      <div className="fixed top-0 left-0 right-0 z-40 flex h-14 items-center justify-between border-b border-white/[0.08] bg-zinc-950/90 px-4 backdrop-blur lg:hidden">
        <button onClick={() => setMobileOpen(true)} aria-label="Open menu">
          <Menu className="h-5 w-5 text-zinc-300" />
        </button>
        <span className="text-sm font-semibold tracking-wide">{APP_NAME}</span>
        <div className="w-5" />
      </div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="absolute left-0 top-0 flex h-full w-72 flex-col border-r border-white/[0.08] bg-zinc-950">
            <div className="flex justify-end p-4">
              <button onClick={() => setMobileOpen(false)} aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            {sidebarContent}
          </aside>
        </div>
      )}

      <aside className="hidden lg:fixed lg:inset-y-0 lg:z-40 lg:flex lg:w-64 lg:flex-col border-r border-white/[0.08] bg-zinc-950">
        {sidebarContent}
      </aside>
    </>
  );
}
