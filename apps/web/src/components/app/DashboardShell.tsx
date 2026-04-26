"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReactNode, useState } from "react";
import {
  Activity,
  Building2,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { BrimLogo } from "@/components/BrimLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useBrimSession } from "@/components/app/SessionContext";

const NAV_ITEMS = [
  { href: "/app", label: "Overview", icon: LayoutDashboard },
  { href: "/app/keys", label: "API Keys", icon: KeyRound },
  { href: "/app/logs", label: "Live Traffic", icon: Activity },
  { href: "/app/investigate", label: "Spike Assistant", icon: Sparkles },
  { href: "/app/team", label: "Company & Team", icon: Users },
];

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, companies, activeCompany, loading, selectCompany, logout } = useBrimSession();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] text-[#525252] dark:bg-[#141415] dark:text-[#A1A1A6]">
        <span className="font-mono-tabular text-xs">Loading workspace...</span>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  const sidebarBody = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="flex items-center justify-between pb-4">
          <Link href="/" className="text-[#171717] dark:text-[#EDEDED]">
            <BrimLogo />
          </Link>
        </div>

        {/* Company Switcher */}
        <div className="mb-5">
          <label htmlFor="company-switcher" className="mb-1.5 block text-[11px] font-medium text-[#737373] dark:text-[#85858B]">
            Company
          </label>
          <div className="relative">
            <select
              id="company-switcher"
              value={activeCompany?.id || ""}
              onChange={(e) => void selectCompany(e.target.value)}
              className="h-9 w-full rounded-lg border border-black/10 bg-white px-2.5 text-xs font-medium text-[#171717] outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#19191B] dark:text-[#EDEDED]"
            >
              {companies.length === 0 ? (
                <option value="">No company yet</option>
              ) : (
                companies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))
              )}
            </select>
          </div>
          <Link
            href="/onboarding"
            className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-[#10B981] hover:underline"
          >
            <Building2 className="h-3 w-3" />
            New company setup
          </Link>
        </div>

        <nav className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors ${
                  active
                    ? "bg-black/[0.06] font-medium text-[#171717] dark:bg-white/[0.08] dark:text-[#EDEDED]"
                    : "text-[#525252] hover:bg-black/[0.03] hover:text-[#171717] dark:text-[#A1A1A6] dark:hover:bg-white/[0.04] dark:hover:text-[#EDEDED]"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0 stroke-[1.5]" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3 border-t border-black/10 pt-3 dark:border-white/10">
        <div className="flex items-center justify-between">
          <ThemeToggle />
          <button
            type="button"
            onClick={() => void logout()}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs text-[#525252] hover:text-[#EF4444] dark:text-[#A1A1A6]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Log out
          </button>
        </div>
        <div className="truncate font-mono-tabular text-[11px] text-[#737373] dark:text-[#85858B]">
          {user.email}
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#FAFAFA] text-[#171717] dark:bg-[#141415] dark:text-[#EDEDED]">
      {/* Desktop 240px Sidebar */}
      <aside className="hidden w-60 shrink-0 border-r border-black/10 bg-[#F4F4F5] dark:border-white/10 dark:bg-[#0F0F10] lg:block">
        <div className="sticky top-0 h-screen">{sidebarBody}</div>
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="w-64 border-r border-black/10 bg-[#F4F4F5] dark:border-white/10 dark:bg-[#0F0F10]">
            {sidebarBody}
          </div>
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            className="flex-1 bg-black/40"
          />
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header className="flex h-14 items-center justify-between border-b border-black/10 bg-white px-4 dark:border-white/10 dark:bg-[#0F0F10] lg:hidden">
          <button
            type="button"
            aria-label="Open menu"
            onClick={() => setMobileOpen((o) => !o)}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-black/10 dark:border-white/10"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
          <BrimLogo />
          <ThemeToggle />
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
