"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Menu, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { BrimLogo } from "@/components/BrimLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { fetchMe, UserProfile } from "@/lib/brimApi";

const NAV_LINKS = [
  { href: "/#architecture", label: "How it works" },
  { href: "/security", label: "Security" },
  { href: "/#pricing", label: "Pricing" },
  { href: "/#faq", label: "FAQ" },
  { href: "/docs", label: "Docs" },
];

export function SiteNavbar() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [hoveredHref, setHoveredHref] = useState<string | null>(null);
  const [activeUser, setActiveUser] = useState<UserProfile | null>(null);

  useEffect(() => {
    let alive = true;
    void fetchMe()
      .then((me) => {
        if (alive) setActiveUser(me.user);
      })
      .catch(() => {
        if (alive) setActiveUser(null);
      });
    return () => {
      alive = false;
    };
  }, [pathname]);

  const initials = (activeUser?.full_name || activeUser?.email || "B")
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="sticky top-0 z-40 border-b border-black/10 bg-[#FAFAFA]/85 backdrop-blur-md dark:border-white/10 dark:bg-[#0B0C0E]/85">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="group flex items-center gap-2 transition-transform duration-200 hover:scale-[1.02]">
          <BrimLogo />
        </Link>

        <nav className="hidden items-center gap-1 md:flex" onMouseLeave={() => setHoveredHref(null)}>
          {NAV_LINKS.map((item) => {
            const isActive = pathname === item.href || hoveredHref === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                onMouseEnter={() => setHoveredHref(item.href)}
                className="relative rounded-lg px-3.5 py-2 text-sm font-medium text-[#525252] transition-colors hover:text-[#171717] dark:text-[#A1A1A6] dark:hover:text-white"
              >
                {isActive && (
                  <motion.span
                    layoutId="nav-hover-pill"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className="absolute inset-0 -z-10 rounded-lg bg-black/[0.05] dark:bg-white/[0.07]"
                  />
                )}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="hidden items-center gap-2.5 md:flex">
          <ThemeToggle />
          {activeUser ? (
            <Link
              href="/app"
              className="group inline-flex h-9 items-center gap-2 rounded-lg bg-[#10B981] px-3.5 text-sm font-medium text-[#0B0C0E] shadow-[0_0_20px_rgba(16,185,129,0.28)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#34D399]"
            >
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#0B0C0E]/20 text-[10px] font-bold">
                {initials}
              </span>
              <span>Open Console</span>
              <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-[#525252] transition-all duration-200 hover:bg-black/[0.04] hover:text-[#171717] dark:text-[#A1A1A6] dark:hover:bg-white/[0.06] dark:hover:text-white"
              >
                Log in
              </Link>
              <Link
                href="/signup"
                className="group inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#171717] px-4 text-sm font-medium text-white transition-all duration-200 hover:-translate-y-0.5 hover:bg-black hover:shadow-[0_6px_20px_rgba(16,185,129,0.2)] dark:bg-[#EDEDED] dark:text-[#0B0C0E] dark:hover:bg-white"
              >
                <span>Start free</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </Link>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 md:hidden">
          <ThemeToggle />
          <button
            type="button"
            aria-label="Toggle menu"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-black/10 transition-colors hover:bg-black/[0.04] dark:border-white/10 dark:hover:bg-white/[0.06]"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            data-testid="mobile-nav-drawer"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden border-t border-black/10 bg-[#FAFAFA] dark:border-white/10 dark:bg-[#0B0C0E] md:hidden"
          >
            <div className="space-y-3 px-4 py-4">
              {NAV_LINKS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileOpen(false)}
                  className="block rounded-lg px-2 py-1.5 text-sm font-medium text-[#525252] hover:bg-black/[0.04] hover:text-[#171717] dark:text-[#A1A1A6] dark:hover:bg-white/[0.06] dark:hover:text-white"
                >
                  {item.label}
                </Link>
              ))}
              <div className="flex gap-2 pt-2">
                {activeUser ? (
                  <Link
                    href="/app"
                    onClick={() => setMobileOpen(false)}
                    className="flex h-10 flex-1 items-center justify-center rounded-lg bg-[#10B981] text-sm font-semibold text-[#0B0C0E]"
                  >
                    Open Console ({activeUser.full_name || activeUser.email})
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/login"
                      onClick={() => setMobileOpen(false)}
                      className="flex h-10 flex-1 items-center justify-center rounded-lg border border-black/15 text-sm font-medium dark:border-white/15"
                    >
                      Log in
                    </Link>
                    <Link
                      href="/signup"
                      onClick={() => setMobileOpen(false)}
                      className="flex h-10 flex-1 items-center justify-center rounded-lg bg-[#10B981] text-sm font-semibold text-[#0B0C0E]"
                    >
                      Start free
                    </Link>
                  </>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}
