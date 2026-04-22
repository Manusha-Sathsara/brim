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

