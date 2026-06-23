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
          <span className="rounded-md border border-black/10 bg-black/[0.04] px-2 py-0.5 font-mono-tabular text-[10px] font-semibold uppercase tracking-wider text-[#525252] dark:border-white/10 dark:bg-white/[0.06] dark:text-[#A1A1A6]">
            Console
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

      <div className="flex items-center justify-between gap-2 rounded-xl border border-black/8 bg-white/60 p-3 text-xs dark:border-white/10 dark:bg-[#16181D]/80">
        <p className="truncate font-medium text-[#171717] dark:text-white">{activeCompany?.name || "Personal Account"}</p>
        <span className="shrink-0 rounded-md bg-[#10B981]/15 px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#059669] dark:text-[#34D399]">
          {role || activeCompany?.role || "MEMBER"}
        </span>
      </div>
    </div>
  );

  return (
    <div className="relative flex min-h-screen overflow-x-clip bg-[#FAFAFA] text-[#171717] dark:bg-[#0D0E11] dark:text-[#EDEDED]">
      {/* Subtle cohesive ambient emerald backdrop across workspace */}
      <FluidAuraBg variant="dashboard" className="opacity-45 dark:opacity-65" />

      {/* Desktop 240px Sidebar */}
      <aside className="relative z-10 hidden w-60 shrink-0 border-r border-black/10 bg-[#F4F4F5]/90 backdrop-blur-md dark:border-white/10 dark:bg-[#0B0C0E]/90 lg:block">
        <div className="sticky top-0 h-screen">{sidebarBody}</div>
      </aside>

      {/* Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex lg:hidden"
          >
            <motion.div
              initial={{ x: -240 }}
              animate={{ x: 0 }}
              exit={{ x: -240 }}
              transition={{ type: "spring", stiffness: 320, damping: 32 }}
              className="w-64 border-r border-black/10 bg-[#F4F4F5] dark:border-white/10 dark:bg-[#0B0C0E]"
            >
              {sidebarBody}
            </motion.div>
            <button
              type="button"
              aria-label="Close navigation"
              onClick={() => setMobileOpen(false)}
              className="flex-1 bg-black/45 backdrop-blur-xs"
            />
          </motion.div>
        )}
      </AnimatePresence>

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        {/* Clean Top Header Bar (Desktop + Mobile): Breadcrumb left · Full Name, Email, ThemeToggle, Logout right */}
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-black/10 bg-white/80 px-4 backdrop-blur-md dark:border-white/10 dark:bg-[#0B0C0E]/80 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open menu"
              onClick={() => setMobileOpen((o) => !o)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 dark:border-white/10 lg:hidden"
            >
              {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
            <div className="hidden items-center gap-2 text-xs sm:flex">
              <span className="font-mono-tabular text-[#737373] dark:text-[#85858B]">
                {activeCompany?.name || "Workspace"}
              </span>
              <span className="text-[#737373]">/</span>
              <span className="font-semibold text-[#171717] dark:text-white">{currentNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3">
            <Link
              href="/app/profile"
              data-testid="header-user-profile"
              className="group flex items-center gap-2.5 rounded-xl border border-black/10 bg-[#FAFAFA] px-2.5 py-1.5 transition-all duration-200 hover:border-[#10B981]/45 dark:border-white/10 dark:bg-[#14161A]"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[#10B981]/20 font-mono-tabular text-xs font-bold text-[#059669] dark:text-[#34D399]">
                {initials}
              </span>
              <div className="hidden text-left leading-tight sm:block">
                <p className="max-w-[140px] truncate text-xs font-semibold text-[#171717] dark:text-white">
                  {displayName}
                </p>
                <p className="max-w-[160px] truncate font-mono-tabular text-[11px] text-[#737373] dark:text-[#85858B]">
                  {user.email}
                </p>
              </div>
            </Link>

            <ThemeToggle />

            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-black/10 bg-white px-3 text-xs font-medium text-[#525252] transition-all duration-200 hover:border-[#EF4444]/40 hover:bg-[#EF4444]/10 hover:text-[#EF4444] dark:border-white/10 dark:bg-[#14161A] dark:text-[#A1A1A6] dark:hover:text-[#EF4444]"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </header>

        {error && (
          <div className="mx-4 mt-4 flex items-center justify-between rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-2.5 text-xs text-[#B45309] dark:text-[#FBBF24] sm:mx-6">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void refresh()}
              className="inline-flex items-center gap-1 rounded-md border border-current/25 px-2.5 py-1 font-medium hover:bg-black/5"
            >
              <RefreshCw className="h-3 w-3" /> Retry
            </button>
          </div>
        )}

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          <motion.div
            key={pathname}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: "easeOut" }}
          >
            {children}
          </motion.div>
        </main>
      </div>
    </div>
  );
}
