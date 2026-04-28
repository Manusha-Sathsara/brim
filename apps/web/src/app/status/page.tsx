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

