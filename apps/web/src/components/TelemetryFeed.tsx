import { formatMicrocentsUsd, UsageEventItem } from "@/lib/brimApi";

interface TelemetryFeedProps {
  events: UsageEventItem[];
  onRefresh?: () => void;
  title?: string;
}

export function TelemetryFeed({ events, onRefresh, title = "Usage & Guardrail Stream" }: TelemetryFeedProps) {
  return (
    <section className="rounded-xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#19191B]">
      <div className="flex items-center justify-between border-b border-black/10 pb-3 dark:border-white/10">
        <div>
          <h2 className="text-sm font-medium text-[#171717] dark:text-[#EDEDED]">{title}</h2>
          <p className="text-xs text-[#525252] dark:text-[#A1A1A6]">
            Streamed over gRPC (<code className="font-mono-tabular">h2c</code>) to MongoDB rollups
          </p>
        </div>
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            className="rounded-lg border border-black/10 bg-[#F4F4F5] px-2.5 py-1 text-xs text-[#525252] hover:text-[#171717] dark:border-white/10 dark:bg-[#232325] dark:text-[#A1A1A6] dark:hover:text-[#EDEDED]"
          >
            Refresh
          </button>
        )}
      </div>

      {events.length === 0 ? (
        <p className="mt-4 text-xs text-[#525252] dark:text-[#A1A1A6]">
          No metered traffic recorded yet for this company.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-black/10 text-[11px] font-medium text-[#737373] dark:border-white/10 dark:text-[#85858B]">
              <tr>
                <th className="py-2 pr-3">Model</th>
                <th className="py-2 pr-3">Cache</th>
                <th className="py-2 pr-3">Guardrail</th>
                <th className="py-2 pr-3 text-right">Tokens</th>
                <th className="py-2 pr-3 text-right">Cost</th>
                <th className="py-2 text-right">Overhead</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-black/10 dark:divide-white/10">
              {events.map((ev) => {
                const blocked = ev.guardrail_action.includes("LOOP") || ev.guardrail_action.includes("BUDGET");
                return (
                  <tr key={ev.id} className="hover:bg-black/[0.02] dark:hover:bg-white/[0.02]">
                    <td className="py-2.5 pr-3 font-mono-tabular text-[#171717] dark:text-[#EDEDED]">{ev.model}</td>
                    <td className="py-2.5 pr-3 font-mono-tabular text-[#525252] dark:text-[#A1A1A6]">{ev.cache_status}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded px-2 py-0.5 font-mono-tabular text-[11px] font-medium ${
                          blocked
                            ? "bg-[#EF4444]/15 text-[#DC2626] dark:text-[#EF4444]"
                            : "bg-[#10B981]/15 text-[#059669] dark:text-[#34D399]"
                        }`}
                      >
                        {ev.guardrail_action.includes("LOOP")
                          ? "Blocked · Runaway Loop"
                          : ev.guardrail_action.includes("BUDGET")
                            ? "Blocked · Cap Reached"
                            : ev.cache_status.includes("HIT")
                              ? "Served Free (Cache)"
                              : "Allowed"}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-tabular text-[#525252] dark:text-[#A1A1A6]">
                      {ev.prompt_tokens + ev.completion_tokens}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-mono-tabular text-[#171717] dark:text-[#EDEDED]">
                      {formatMicrocentsUsd(ev.cost_microcents)}
                    </td>
                    <td className="py-2.5 text-right font-mono-tabular text-[#525252] dark:text-[#A1A1A6]">
                      {ev.gateway_overhead_ms} ms
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
