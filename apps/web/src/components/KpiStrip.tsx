import { formatMicrocentsUsd, UsageEventItem } from "@/lib/brimApi";

interface KpiStripProps {
  events: UsageEventItem[];
}

export function KpiStrip({ events }: KpiStripProps) {
  const totalCostMicro = events.reduce((acc, ev) => acc + (ev.cost_microcents || 0), 0);
  const totalSavedMicro = events.reduce((acc, ev) => acc + (ev.saved_microcents || 0), 0);
  const cacheHits = events.filter((ev) => ev.cache_status === "EXACT_HIT" || ev.cache_status === "SEMANTIC_HIT").length;
  const hitRatio = events.length > 0 ? Math.round((cacheHits / events.length) * 100) : 0;

  const overheads = events.map((ev) => ev.gateway_overhead_ms || 0).sort((a, b) => a - b);
  const p95Index = overheads.length > 0 ? Math.min(overheads.length - 1, Math.floor(overheads.length * 0.95)) : 0;
  const p95Ms = overheads.length > 0 ? overheads[p95Index] : 0;

  const cards = [
    {
      testId: "kpi-net-spend",
      label: "Net Spend Today",
      value: formatMicrocentsUsd(totalCostMicro),
      sub: `${events.length} metered requests`,
      accent: "text-[#F1F5F9]",
    },
    {
      testId: "kpi-prevented-waste",
      label: "Prevented Waste (Loops + Cache)",
      value: formatMicrocentsUsd(totalSavedMicro),
      sub: "Saved before upstream billing",
      accent: "text-[#10B981]",
    },
    {
      testId: "kpi-cache-ratio",
      label: "Cache Hit Ratio",
      value: `${hitRatio}%`,
      sub: `${cacheHits} semantic/exact hits`,
      accent: "text-[#10B981]",
    },
    {
      testId: "kpi-p95-overhead",
      label: "P95 Gateway Overhead",
      value: `${p95Ms} ms`,
      sub: "Target < 15 ms",
      accent: p95Ms > 25 ? "text-[#F59E0B]" : "text-[#F1F5F9]",
    },
  ];

  return (
    <section aria-label="Spend Telemetry KPIs" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {cards.map((card) => (
        <div
          key={card.testId}
          data-testid={card.testId}
          className="rounded-lg border border-[#243040] bg-[#121821] p-4"
        >
          <p className="text-xs font-medium text-[#94A3B8]">{card.label}</p>
          <p className={`mt-1.5 font-mono-tabular text-2xl font-semibold tracking-tight ${card.accent}`}>
            {card.value}
          </p>
          <p className="mt-1 text-xs text-[#94A3B8]">{card.sub}</p>
        </div>
      ))}
    </section>
  );
}
