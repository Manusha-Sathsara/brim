"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { BrimMeter } from "@/components/BrimMeter";
import { QuickstartCard } from "@/components/QuickstartCard";
import { useBrimSession } from "@/components/app/SessionContext";
import {
  createVirtualKey,
  fetchUsageEvents,
  fetchUsageSummary,
  listVaultKeys,
  listVirtualKeys,
  revokeVirtualKey,
  storeVaultKey,
  UsageEventItem,
  UsageSummaryRow,
  VaultKeySummary,
  VirtualKeySummary,
} from "@/lib/brimApi";

export default function KeysPage() {
  const { activeCompany, activeTenantId } = useBrimSession();
  const proxyBaseUrl = process.env.NEXT_PUBLIC_PROXY_BASE_URL || "http://localhost:8000/v1";

  const [vaultKeys, setVaultKeys] = useState<VaultKeySummary[]>([]);
  const [virtualKeys, setVirtualKeys] = useState<VirtualKeySummary[]>([]);
  const [events, setEvents] = useState<UsageEventItem[]>([]);
  const [summary, setSummary] = useState<UsageSummaryRow[]>([]);
  const [rawVirtualKey, setRawVirtualKey] = useState("");

  const [provider, setProvider] = useState("openai");
  const [label, setLabel] = useState("openai-primary");
  const [apiKey, setApiKey] = useState("");

