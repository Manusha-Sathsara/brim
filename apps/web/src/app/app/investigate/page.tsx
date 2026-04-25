"use client";

import { SpikeInvestigator } from "@/components/SpikeInvestigator";

export default function InvestigatePage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Spike Assistant</h1>
        <p className="mt-0.5 text-xs text-[#525252] dark:text-[#A1A1A6]">
          Correlate recent deploys and anomaly summaries with verbatim citations
        </p>
      </div>
      <SpikeInvestigator />
    </div>
  );
}
