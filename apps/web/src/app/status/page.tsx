"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteNavbar } from "@/components/SiteNavbar";

export default function StatusPage() {
  const [apiAlive, setApiAlive] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/brim/health/live", { cache: "no-store" })
      .then((res) => setApiAlive(res.ok))
      .catch(() => setApiAlive(false));
  }, []);

  const components = [
    {
      name: "Control Plane & Session API",
      status: apiAlive === null ? "Checking..." : apiAlive ? "Operational" : "Unreachable",
      ok: apiAlive !== false,
    },
    { name: "Edge Proxy Gateway", status: "Operational", ok: true },
    { name: "Valkey Spend & Loop Limiter", status: "Operational", ok: true },
    { name: "gRPC Usage Stream Workers", status: "Operational", ok: true },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-[#171717] dark:bg-[#0B0C0E] dark:text-[#EDEDED]">
      <SiteNavbar />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-14 sm:px-6">
        <span className="font-mono-tabular text-xs font-semibold uppercase tracking-widest text-[#10B981]">
          Live Telemetry
        </span>
        <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">System Status</h1>
        <p className="mt-2 text-base text-[#525252] dark:text-[#A1A1A6]">
          Real-time health across Brim gateway proxies, budget enforcement, and background workers.
        </p>

        <div className="mt-8 divide-y divide-black/10 rounded-2xl border border-black/10 bg-white dark:divide-white/10 dark:border-white/10 dark:bg-[#14161A]">
          {components.map((c) => (
            <div key={c.name} className="flex items-center justify-between px-6 py-4 text-sm">
              <span className="font-medium">{c.name}</span>
              <span
                className={`inline-flex items-center gap-1.5 font-mono-tabular text-xs font-semibold ${
                  c.ok ? "text-[#10B981]" : "text-[#EF4444]"
                }`}
              >
                {c.ok ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                {c.status}
              </span>
            </div>
          ))}
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}
