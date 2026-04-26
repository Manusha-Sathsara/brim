"use client";

import { useCallback, useEffect, useState } from "react";
import { TelemetryFeed } from "@/components/TelemetryFeed";
import { useBrimSession } from "@/components/app/SessionContext";
import { fetchUsageEvents, UsageEventItem } from "@/lib/brimApi";

type FilterMode = "ALL" | "BLOCKED" | "CACHE";

export default function LogsPage() {
  const { activeTenantId } = useBrimSession();
  const [events, setEvents] = useState<UsageEventItem[]>([]);
  const [filter, setFilter] = useState<FilterMode>("ALL");

  const loadEvents = useCallback(async () => {
    if (!activeTenantId) return;
    try {
      const res = await fetchUsageEvents(null, 100);
      setEvents(res.events);
    } catch {
      // ignore empty state
    }
  }, [activeTenantId]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const filtered = events.filter((ev) => {
    if (filter === "BLOCKED") {
      return ev.guardrail_action.includes("LOOP") || ev.guardrail_action.includes("BUDGET");
    }
    if (filter === "CACHE") {
      return ev.cache_status.includes("HIT");
    }
    return true;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Live Traffic</h1>
          <p className="mt-0.5 text-xs text-[#525252] dark:text-[#A1A1A6]">
            Inspect metered completions, cache hits, and blocked loop events
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-black/10 bg-[#F4F4F5] p-0.5 text-xs dark:border-white/10 dark:bg-[#19191B]">
          {(
            [
              { id: "ALL", label: "All" },
              { id: "BLOCKED", label: "Blocked" },
              { id: "CACHE", label: "Cache Hits" },
            ] as Array<{ id: FilterMode; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`rounded-md px-3 py-1 font-medium ${
                filter === tab.id
                  ? "bg-white text-[#171717] shadow-xs dark:bg-[#232325] dark:text-[#EDEDED]"
                  : "text-[#525252] dark:text-[#A1A1A6]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      <TelemetryFeed events={filtered} onRefresh={() => void loadEvents()} />
    </div>
  );
}
