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

