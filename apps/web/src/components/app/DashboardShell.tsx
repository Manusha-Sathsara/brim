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

