import { formatMicrocentsUsd, UsageEventItem, UsageSummaryRow } from "@/lib/brimApi";

interface KpiStripProps {
  events: UsageEventItem[];
  summary: UsageSummaryRow[];
}

export function KpiStrip({ events, summary }: KpiStripProps) {
  const hasRollups = summary.length > 0;
  const totalCostMicro = hasRollups
    ? summary.reduce((acc, row) => acc + (row.total_cost_microcents || 0), 0)
    : events.reduce((acc, ev) => acc + (ev.cost_microcents || 0), 0);
  const totalSavedMicro = hasRollups
    ? summary.reduce((acc, row) => acc + (row.total_saved_microcents || 0), 0)
    : events.reduce((acc, ev) => acc + (ev.saved_microcents || 0), 0);
  const totalRequests = hasRollups
    ? summary.reduce((acc, row) => acc + (row.request_count || 0), 0)
    : events.length;
  const cacheHits = hasRollups
    ? summary.reduce((acc, row) => acc + (row.cache_hit_count || 0), 0)
    : events.filter((ev) => ev.cache_status === "HIT_EXACT" || ev.cache_status === "HIT_SEMANTIC" || ev.cache_status === "EXACT_HIT" || ev.cache_status === "SEMANTIC_HIT").length;
  const hitRatio = totalRequests > 0 ? Math.round((cacheHits / totalRequests) * 100) : 0;

  const overheads = events.map((ev) => ev.gateway_overhead_ms || 0).sort((a, b) => a - b);
  const p95Index = overheads.length > 0 ? Math.min(overheads.length - 1, Math.floor(overheads.length * 0.95)) : 0;
  const p95Ms = overheads.length > 0 ? overheads[p95Index] : 0;

  const cards = [
    {
      testId: "kpi-net-spend",
      label: "Net Spend Today",
      value: formatMicrocentsUsd(totalCostMicro),
      sub: `${totalRequests} metered requests`,
      accent: "text-[#171717] dark:text-[#EDEDED]",
    },
    {
      testId: "kpi-prevented-waste",
      label: "Prevented Waste",
      value: formatMicrocentsUsd(totalSavedMicro),
      sub: "Saved before billing",
      accent: "text-[#16A34A] dark:text-[#10B981]",
    },
    {
      testId: "kpi-cache-ratio",
      label: "Cache Hit Ratio",
      value: `${hitRatio}%`,
      sub: `${cacheHits} semantic or exact hits`,
      accent: "text-[#16A34A] dark:text-[#10B981]",
    },
    {
      testId: "kpi-p95-overhead",
      label: "P95 Overhead",
      value: `${p95Ms} ms`,
      sub: "Target under 15 ms",
      accent: p95Ms > 25 ? "text-[#F59E0B]" : "text-[#171717] dark:text-[#EDEDED]",
    },
  ];

  return (
    <section aria-label="Spend Telemetry KPIs" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => (
        <div
          key={card.testId}
          data-testid={card.testId}
          className="rounded-xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#19191B]"
        >
          <p className="text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">{card.label}</p>
          <p className={`mt-2 font-mono-tabular text-3xl font-medium tracking-tight ${card.accent}`}>
            {card.value}
          </p>
          <p className="mt-1.5 text-xs text-[#737373] dark:text-[#85858B]">{card.sub}</p>
        </div>
      ))}
    </section>
  );
}
