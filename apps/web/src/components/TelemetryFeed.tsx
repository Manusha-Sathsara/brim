import { formatMicrocentsUsd, UsageEventItem } from "@/lib/brimApi";

interface TelemetryFeedProps {
  events: UsageEventItem[];
  onRefresh: () => void;
}

export function TelemetryFeed({ events, onRefresh }: TelemetryFeedProps) {
  return (
    <section className="rounded-lg border border-[#243040] bg-[#121821] p-5">
      <div className="flex items-center justify-between border-b border-[#243040] pb-3">
        <div>
          <h2 className="text-sm font-semibold text-[#F1F5F9]">Usage &amp; Guardrail Stream</h2>
          <p className="text-xs text-[#94A3B8]">
            Async Protobuf gRPC (<code className="font-mono-tabular">h2c</code>) telemetry persisted to MongoDB rollups
          </p>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="rounded border border-[#243040] bg-[#1A222E] px-2.5 py-1 text-xs text-[#94A3B8] hover:text-[#F1F5F9]"
        >
          Refresh
        </button>
      </div>

      {events.length === 0 ? (
        <p className="mt-4 text-xs text-[#94A3B8]">
          No metered traffic recorded yet. Run your Quickstart snippet against <code className="font-mono-tabular">/v1/chat/completions</code> to see traces within 2 seconds.
        </p>
      ) : (
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#243040] text-[11px] uppercase tracking-wider text-[#94A3B8]">
              <tr>
                <th className="py-2 pr-3">Model</th>
                <th className="py-2 pr-3">Cache</th>
                <th className="py-2 pr-3">Guardrail</th>
                <th className="py-2 pr-3 text-right">Tokens</th>
                <th className="py-2 pr-3 text-right">Cost</th>
                <th className="py-2 text-right">Overhead</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#243040]">
              {events.map((ev) => {
                const blocked = ev.guardrail_action.includes("LOOP") || ev.guardrail_action.includes("BUDGET");
                return (
                  <tr key={ev.id} className="hover:bg-[#1A222E]/50">
                    <td className="py-2 pr-3 font-mono-tabular text-[#F1F5F9]">{ev.model}</td>
                    <td className="py-2 pr-3 font-mono-tabular text-[#94A3B8]">{ev.cache_status}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono-tabular text-[11px] ${
                          blocked
                            ? "bg-[#EF4444]/15 text-[#EF4444]"
                            : "bg-[#10B981]/15 text-[#10B981]"
                        }`}
                      >
                        {ev.guardrail_action}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right font-mono-tabular text-[#94A3B8]">
                      {ev.prompt_tokens + ev.completion_tokens}
                    </td>
                    <td className="py-2 pr-3 text-right font-mono-tabular text-[#F1F5F9]">
                      {formatMicrocentsUsd(ev.cost_microcents)}
                    </td>
                    <td className="py-2 text-right font-mono-tabular text-[#94A3B8]">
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
