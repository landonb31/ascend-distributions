"use client";

import Link from "next/link";
import { Bell, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface DashboardHeaderProps {
  displayName: string;
}

export function DashboardHeader({ displayName }: DashboardHeaderProps) {
  return (
    <header className="sticky top-0 z-30 hidden h-16 items-center justify-between gap-4 border-b border-white/[0.08] bg-zinc-950/80 px-4 backdrop-blur-xl md:px-6 lg:flex lg:px-8">
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-sky-400/90">
          Command Center
        </p>
        <h2 className="truncate text-sm font-semibold text-zinc-100">
          Hey, <span className="text-sky-300">{displayName}</span>
        </h2>
      </div>

      <div className="mx-4 hidden max-w-md flex-1 items-center xl:flex">
        <div className="relative w-full">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <Input
            placeholder="Search businesses, agents, transactions…"
            className="border-white/10 bg-white/[0.03] pl-9 text-zinc-200"
          />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 sm:gap-3">
        <Button
          variant="ghost"
          size="icon"
          className="text-zinc-400 hover:text-zinc-100"
          aria-label="Notifications"
        >
          <Bell className="h-4 w-4" />
        </Button>
        <Button asChild className="bg-sky-600 hover:bg-sky-500">
          <Link href="/dashboard/transactions">
            <Plus className="mr-1 h-4 w-4" />
            <span className="hidden sm:inline">Add transaction</span>
            <span className="sm:hidden">Add</span>
          </Link>
        </Button>
      </div>
    </header>
  );
}
