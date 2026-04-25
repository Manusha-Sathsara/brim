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

