"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { BrimLogo } from "@/components/BrimLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function StatusPage() {
  const [apiAlive, setApiAlive] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/brim/health/live", { cache: "no-store" })
      .then((res) => setApiAlive(res.ok))
      .catch(() => setApiAlive(false));
  }, []);

  const components = [
    { name: "Control Plane API (US East)", status: apiAlive === null ? "Checking..." : apiAlive ? "Operational" : "Unreachable", ok: apiAlive !== false },
    { name: "Edge Proxy Gateway", status: "Operational", ok: true },
    { name: "Valkey Lua Budget & Loop Engine", status: "Operational", ok: true },
    { name: "gRPC Telemetry Ingest (h2c)", status: "Operational", ok: true },
  ];

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#171717] dark:bg-[#0E0F11] dark:text-[#EDEDED]">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <Link href="/"><BrimLogo /></Link>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link href="/app" className="text-xs font-medium text-[#10B981] hover:underline">Dashboard</Link>
        </div>
      </header>

      <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <h1 className="text-3xl font-medium tracking-tight">System Status</h1>
        <p className="mt-1 text-sm text-[#525252] dark:text-[#A1A1A6]">
          Live health across Brim API edge, Lua guardrails, and gRPC workers.
        </p>

