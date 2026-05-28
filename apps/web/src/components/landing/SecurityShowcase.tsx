"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";

export function ZeroCustodyIllustration() {
  return (
    <svg viewBox="0 0 240 110" fill="none" className="h-24 w-full rounded-lg bg-[#0B0C0E]/5 p-2 dark:bg-black/30">
      <rect x="14" y="34" width="54" height="42" rx="8" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
      <text x="41" y="59" textAnchor="middle" fill="currentColor" fontSize="9" fontFamily="monospace">Your App</text>
      <path d="M72 55H100" stroke="#10B981" strokeWidth="2" strokeDasharray="3 3" />
      <rect x="102" y="28" width="44" height="54" rx="8" stroke="#10B981" strokeWidth="1.5" fill="#10B981" fillOpacity="0.1" />
      <text x="124" y="52" textAnchor="middle" fill="#10B981" fontSize="8" fontFamily="monospace">PASS</text>
      <text x="124" y="64" textAnchor="middle" fill="#10B981" fontSize="8" fontFamily="monospace">0 SAVE</text>
      <path d="M150 55H176" stroke="#10B981" strokeWidth="2" />
      <rect x="178" y="34" width="48" height="42" rx="8" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
      <text x="202" y="59" textAnchor="middle" fill="currentColor" fontSize="9" fontFamily="monospace">OpenAI</text>
    </svg>
  );
}

