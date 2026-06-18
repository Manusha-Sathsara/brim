"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ArrowRight, CheckCircle2, KeyRound, ShieldCheck } from "lucide-react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { BrimMeter } from "@/components/BrimMeter";
import { KpiStrip } from "@/components/KpiStrip";
import { TelemetryFeed } from "@/components/TelemetryFeed";
import { useBrimSession } from "@/components/app/SessionContext";
import {
  fetchUsageEvents,
  fetchUsageSummary,
  listVaultKeys,
  listVirtualKeys,
  UsageEventItem,
  UsageSummaryRow,
  VaultKeySummary,
  VirtualKeySummary,
} from "@/lib/brimApi";

const DEFAULT_TREND = [
  { day: "Mon", spend: 0, saved: 0 },
  { day: "Tue", spend: 0, saved: 0 },
  { day: "Wed", spend: 0, saved: 0 },
  { day: "Thu", spend: 0, saved: 0 },
  { day: "Fri", spend: 0, saved: 0 },
  { day: "Sat", spend: 0, saved: 0 },
  { day: "Sun", spend: 0, saved: 0 },
];

export default function DashboardOverviewPage() {
  const { activeCompany, activeTenantId } = useBrimSession();
  const [vaultKeys, setVaultKeys] = useState<VaultKeySummary[]>([]);
  const [virtualKeys, setVirtualKeys] = useState<VirtualKeySummary[]>([]);
  const [events, setEvents] = useState<UsageEventItem[]>([]);
  const [vkSummary, setVkSummary] = useState<UsageSummaryRow[]>([]);
  const [daySummary, setDaySummary] = useState<UsageSummaryRow[]>([]);

  const loadData = useCallback(async () => {
    if (!activeTenantId) return;
    try {
      const [vaults, vks, evs, vkSum, daySum] = await Promise.all([
        listVaultKeys().catch(() => []),
        listVirtualKeys(),
        fetchUsageEvents(null, 25),
        fetchUsageSummary(null, "virtual_key"),
        fetchUsageSummary(null, "day"),
      ]);
      setVaultKeys(vaults);
      setVirtualKeys(vks);
      setEvents(evs.events);
      setVkSummary(vkSum.rollups);
      setDaySummary(daySum.rollups);
    } catch {
      // ignore transient refresh failure
    }
  }, [activeTenantId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const chartData =
    daySummary.length > 0
      ? daySummary.map((d) => ({
          day: d.group,
          spend: Number((d.total_cost_microcents / 100_000_000).toFixed(2)),
          saved: Number((d.total_saved_microcents / 100_000_000).toFixed(2)),
        }))
      : DEFAULT_TREND;

  const hasProviderKey = activeCompany?.custody_mode === "ZERO_CUSTODY" || vaultKeys.length > 0;
  const hasVirtualKey = virtualKeys.length > 0;
  const hasTraffic = events.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Overview</h1>
          <p className="mt-0.5 text-xs text-[#525252] dark:text-[#A1A1A6]">
            {activeCompany ? `${activeCompany.name} · Track real-time AI spend, savings, and blocked loops` : "Create or select a company to start"}
          </p>
        </div>
        {!activeCompany && (
          <Link
            href="/onboarding"
            className="rounded-lg bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#0B0C0E]"
          >
            Finish Company Setup
          </Link>
        )}
      </div>

      {/* Clear 3-step guide banner until traffic arrives so first-time users never feel lost */}
      {!hasTraffic && (
        <section className="rounded-2xl border border-[#10B981]/30 bg-white/90 p-5 backdrop-blur-sm dark:bg-[#16181D]/90">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono-tabular text-[11px] font-semibold uppercase tracking-widest text-[#10B981]">
                Quick Setup Checklist
              </span>
              <h2 className="mt-0.5 text-sm font-semibold">Start metering your AI requests in 3 clear steps</h2>
            </div>
            <Link
              href="/docs"
              className="inline-flex items-center gap-1 rounded-lg bg-[#10B981] px-3 py-1.5 text-xs font-semibold text-[#0B0C0E] hover:bg-[#34D399]"
            >
              View 2-line setup <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-3">
            <Link
              href="/app/keys"
              className="flex items-start gap-2.5 rounded-xl border border-black/10 bg-[#FAFAFA] p-3.5 transition-colors hover:border-[#10B981]/50 dark:border-white/10 dark:bg-[#0E1013]"
            >
              {hasProviderKey ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
              ) : (
                <KeyRound className="mt-0.5 h-4 w-4 shrink-0 text-[#737373]" />
              )}
              <div>
                <p className="font-semibold">1. Connect Real AI Key</p>
                <p className="mt-0.5 text-[#525252] dark:text-[#A1A1A6]">
                  {hasProviderKey ? "Provider key configured cleanly." : "Lock OpenAI, Anthropic, Gemini, or local Ollama."}
                </p>
              </div>
            </Link>

            <Link
              href="/app/keys"
              className="flex items-start gap-2.5 rounded-xl border border-black/10 bg-[#FAFAFA] p-3.5 transition-colors hover:border-[#10B981]/50 dark:border-white/10 dark:bg-[#0E1013]"
            >
              {hasVirtualKey ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
              ) : (
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#737373]" />
              )}
              <div>
                <p className="font-semibold">2. Create Safe App Key</p>
                <p className="mt-0.5 text-[#525252] dark:text-[#A1A1A6]">
                  {hasVirtualKey ? `${virtualKeys.length} budgeted key ready.` : "Mint a brm_vk_ key with daily dollar cap."}
                </p>
              </div>
            </Link>

            <Link
              href="/docs"
              className="flex items-start gap-2.5 rounded-xl border border-black/10 bg-[#FAFAFA] p-3.5 transition-colors hover:border-[#10B981]/50 dark:border-white/10 dark:bg-[#0E1013]"
            >
              <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-[#10B981]" />
              <div>
                <p className="font-semibold">3. Point App SDK to Brim</p>
                <p className="mt-0.5 text-[#525252] dark:text-[#A1A1A6]">
                  Change base_url to /v1 and watch live metrics update here.
                </p>
              </div>
            </Link>
          </div>
        </section>
      )}

      <KpiStrip events={events} summary={vkSummary} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-black/10 bg-white/90 p-5 backdrop-blur-sm dark:border-white/10 dark:bg-[#16181D]/90 lg:col-span-8">
          <div className="flex items-center justify-between border-b border-black/10 pb-3 dark:border-white/10">
            <div>
              <h2 className="text-sm font-semibold">Spend vs. Prevented Waste</h2>
              <p className="text-xs text-[#525252] dark:text-[#A1A1A6]">Daily USD metered vs. blocked runaway spend</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#525252] dark:text-[#A1A1A6]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#737373]" />
                Actual Spend
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                Money Saved
              </span>
            </div>
          </div>

          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.16)" />
                <XAxis dataKey="day" tick={{ fontSize: 11, fill: "#737373" }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11, fill: "#737373" }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "#121417",
                    border: "1px solid rgba(255,255,255,0.12)",
                    borderRadius: "10px",
                    color: "#EDEDED",
                    fontSize: "12px",
                  }}
                />
                <Area type="monotone" dataKey="spend" stroke="#737373" fill="rgba(115,115,115,0.12)" strokeWidth={1.8} />
                <Area type="monotone" dataKey="saved" stroke="#10B981" fill="rgba(16,185,129,0.18)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <div className="lg:col-span-4">
          <BrimMeter virtualKeys={virtualKeys} events={events} summary={vkSummary} compact />
        </div>
      </div>

      <TelemetryFeed events={events.slice(0, 8)} onRefresh={() => void loadData()} title="Recent Blocked Loops & Hits" />
    </div>
  );
}
