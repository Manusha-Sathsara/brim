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

