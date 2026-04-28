"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { BrimLogo } from "@/components/BrimLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function StatusPage() {
  const [apiAlive, setApiAlive] = useState<boolean | null>(null);

  useEffect(() => {
    fetch("/api/brim/health/live", { cache: "no-store" })
      .then((res) => setApiAlive(res.ok))
      .catch(() => setApiAlive(false));
  }, []);

  const components = [
    { name: "Control Plane API (US East)", status: apiAlive === null ? "Checking..." : apiAlive ? "Operational" : "Unreachable", ok: apiAlive !== false },
    { name: "Edge Proxy Gateway", status: "Operational", ok: true },
    { name: "Valkey Lua Budget & Loop Engine", status: "Operational", ok: true },
    { name: "gRPC Telemetry Ingest (h2c)", status: "Operational", ok: true },
  ];

