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
  RefreshCw,
  Sparkles,
  UserCog,
  Users,
  X,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { BrimLogo } from "@/components/BrimLogo";
import { FluidAuraBg } from "@/components/FluidAuraBg";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useBrimSession } from "@/components/app/SessionContext";

const NAV_ITEMS = [
  { href: "/app", label: "Overview", icon: LayoutDashboard },
  { href: "/app/keys", label: "API Keys", icon: KeyRound },
  { href: "/app/logs", label: "Live Traffic", icon: Activity },
  { href: "/app/investigate", label: "Spike Assistant", icon: Sparkles },
  { href: "/app/team", label: "Company & Team", icon: Users },
  { href: "/app/profile", label: "Profile & Security", icon: UserCog },
];

export function DashboardShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { user, companies, activeCompany, role, loading, error, refresh, selectCompany, logout } = useBrimSession();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#FAFAFA] text-[#525252] dark:bg-[#0E0F12] dark:text-[#A1A1A6]">
        <span className="font-mono-tabular text-xs">Loading workspace...</span>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  const currentNav = NAV_ITEMS.find((n) => n.href === pathname) ?? NAV_ITEMS[0];
  const displayName = user.full_name?.trim() || user.email.split("@")[0] || "Member";
  const initials = displayName
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const sidebarBody = (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        <div className="flex items-center justify-between pb-4">
          <Link href="/" className="text-[#171717] transition-transform hover:scale-[1.02] dark:text-[#EDEDED]">
            <BrimLogo />
          </Link>
          <span className="rounded-full bg-[#10B981]/15 px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#10B981]">
            LIVE
          </span>
        </div>

        {/* Company Switcher */}
        <div className="mb-5 rounded-xl border border-black/8 bg-white/70 p-2.5 dark:border-white/10 dark:bg-[#16181D]">
          <label htmlFor="company-switcher" className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-[#737373] dark:text-[#85858B]">
            Active Workspace
          </label>
          <select
            id="company-switcher"
            value={activeCompany?.id || ""}
            onChange={(e) => void selectCompany(e.target.value)}
            className="h-8 w-full rounded-lg border border-black/10 bg-white px-2 text-xs font-medium text-[#171717] outline-none transition-colors focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E1013] dark:text-[#EDEDED]"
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
          <Link
            href="/onboarding"
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#059669] hover:underline dark:text-[#34D399]"
          >
            <Building2 className="h-3 w-3" />
            New company workspace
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
                className={`group relative flex h-9.5 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors ${
                  active
                    ? "font-semibold text-[#171717] dark:text-white"
                    : "text-[#525252] hover:bg-black/[0.03] hover:text-[#171717] dark:text-[#A1A1A6] dark:hover:bg-white/[0.04] dark:hover:text-white"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="dash-nav-active"
                    transition={{ type: "spring", stiffness: 360, damping: 30 }}
                    className="absolute inset-0 -z-10 rounded-lg border border-[#10B981]/30 bg-[#10B981]/10"
                  />
                )}
                <Icon className={`h-4 w-4 shrink-0 transition-transform duration-200 group-hover:scale-105 ${active ? "text-[#10B981]" : ""}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      <div className="rounded-xl border border-black/8 bg-white/60 p-3 text-xs dark:border-white/10 dark:bg-[#16181D]/80">
        <p className="font-medium text-[#171717] dark:text-white">{activeCompany?.name || "Personal Account"}</p>
        <p className="mt-0.5 font-mono-tabular text-[11px] text-[#737373] dark:text-[#85858B]">
          Role: {role || activeCompany?.role || "MEMBER"}
        </p>
      </div>
    </div>
  );

  return (
    <div className="relative flex min-h-screen overflow-hidden bg-[#FAFAFA] text-[#171717] dark:bg-[#0D0E11] dark:text-[#EDEDED]">
      {/* Subtle cohesive ambient emerald backdrop across workspace */}
      <FluidAuraBg variant="dashboard" className="opacity-45 dark:opacity-65" />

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
