"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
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
  listVirtualKeys,
  UsageEventItem,
  UsageSummaryRow,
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
  const [virtualKeys, setVirtualKeys] = useState<VirtualKeySummary[]>([]);
  const [events, setEvents] = useState<UsageEventItem[]>([]);
  const [vkSummary, setVkSummary] = useState<UsageSummaryRow[]>([]);
  const [daySummary, setDaySummary] = useState<UsageSummaryRow[]>([]);

  const loadData = useCallback(async () => {
    if (!activeTenantId) return;
    try {
      const [vks, evs, vkSum, daySum] = await Promise.all([
        listVirtualKeys(),
        fetchUsageEvents(null, 25),
        fetchUsageSummary(null, "virtual_key"),
        fetchUsageSummary(null, "day"),
      ]);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Overview</h1>
          <p className="mt-0.5 text-xs text-[#525252] dark:text-[#A1A1A6]">
            {activeCompany ? `${activeCompany.name} · ${activeCompany.custody_mode}` : "Create or select a company to start"}
          </p>
        </div>
        {!activeCompany && (
          <Link
            href="/onboarding"
            className="rounded-lg bg-[#10B981] px-4 py-2 text-xs font-medium text-[#0E0F11]"
          >
            Finish Company Setup
          </Link>
        )}
      </div>

      <KpiStrip events={events} summary={vkSummary} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#19191B] lg:col-span-8">
          <div className="flex items-center justify-between border-b border-black/10 pb-3 dark:border-white/10">
            <div>
              <h2 className="text-sm font-medium">Spend vs. Prevented Waste</h2>
              <p className="text-xs text-[#525252] dark:text-[#A1A1A6]">Daily USD metered vs. blocked spend</p>
            </div>
            <div className="flex items-center gap-4 text-xs text-[#525252] dark:text-[#A1A1A6]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#737373]" />
                Spend
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                Prevented Waste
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
