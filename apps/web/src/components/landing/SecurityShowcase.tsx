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

export function VaultCustodyIllustration() {
  return (
    <svg viewBox="0 0 240 110" fill="none" className="h-24 w-full rounded-lg bg-[#0B0C0E]/5 p-2 dark:bg-black/30">
      <rect x="20" y="24" width="84" height="62" rx="10" stroke="#10B981" strokeWidth="1.5" fill="#10B981" fillOpacity="0.08" />
      <circle cx="62" cy="50" r="11" stroke="#10B981" strokeWidth="1.5" />
      <path d="M62 54v8" stroke="#10B981" strokeWidth="2" strokeLinecap="round" />
      <text x="62" y="77" textAnchor="middle" fill="#10B981" fontSize="8" fontFamily="monospace">DOUBLE LOCKED</text>
      <path d="M110 55H142" stroke="#10B981" strokeWidth="2" />
      <rect x="146" y="30" width="76" height="50" rx="8" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.5" />
      <text x="184" y="53" textAnchor="middle" fill="currentColor" fontSize="8.5" fontFamily="monospace">MEMORY ONLY</text>
      <text x="184" y="65" textAnchor="middle" fill="#10B981" fontSize="8" fontFamily="monospace">WIPED IN 9ms</text>
    </svg>
  );
}

export function PrivateRunnerIllustration() {
  return (
    <svg viewBox="0 0 240 110" fill="none" className="h-24 w-full rounded-lg bg-[#0B0C0E]/5 p-2 dark:bg-black/30">
      <rect x="22" y="18" width="196" height="74" rx="10" stroke="currentColor" strokeOpacity="0.3" strokeDasharray="4 4" strokeWidth="1.5" />
      <text x="120" y="33" textAnchor="middle" fill="#85858B" fontSize="8" fontFamily="monospace">YOUR OWN CLOUD / SERVER</text>
      <rect x="38" y="42" width="74" height="36" rx="6" stroke="#10B981" strokeWidth="1.4" fill="#10B981" fillOpacity="0.1" />
      <text x="75" y="64" textAnchor="middle" fill="currentColor" fontSize="8.5" fontFamily="monospace">Brim Node</text>
      <path d="M116 60H136" stroke="#10B981" strokeWidth="1.8" />
      <rect x="138" y="42" width="64" height="36" rx="6" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.4" />
      <text x="170" y="64" textAnchor="middle" fill="currentColor" fontSize="8.5" fontFamily="monospace">Local AI</text>
    </svg>
  );
}

export const SECURITY_MODES = [
  {
    name: "Keep Your Own Key",
    tag: "ZERO STORAGE",
    headline: "Your AI key stays completely with you",
    summary:
      "Send your OpenAI or Anthropic key per request. Brim checks limits and never saves your key to any database.",
    techNote: "Memory-only pass-through · zero secret persistence",
    Illustration: ZeroCustodyIllustration,
  },
  {
    name: "Double-Locked Vault",
    tag: "MOST POPULAR",
    headline: "Team-safe virtual keys without leaks",
    summary:
      "Lock your real provider key once and hand engineers safe Brim keys with dollar limits you can pause in one click.",
    techNote: "Two-key envelope encryption · unsealed only in RAM",
    Illustration: VaultCustodyIllustration,
  },
  {
    name: "Run Inside Your Cloud",
    tag: "SELF-HOSTED",
    headline: "Zero prompts leave your private network",
    summary:
      "Deploy our lightweight proxy inside your own AWS, Azure, or local server and send Brim only tiny usage counts.",
    techNote: "Local container deployment · strict data isolation",
    Illustration: PrivateRunnerIllustration,
  },
];

export function SecurityShowcase() {
  return (
    <section
      id="security"
      className="poly-section-top-left -mt-10 bg-white pb-24 pt-24 text-[#171717] dark:bg-[#14161A] dark:text-[#EDEDED]"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <span className="inline-flex items-center rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-1 font-mono-tabular text-[11px] font-semibold uppercase tracking-widest text-[#059669] dark:text-[#34D399]">
              Your Keys · Your Control
            </span>
            <h2 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">
              Never trust a middleman blindly
            </h2>
            <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#525252] dark:text-[#A1A1A6] sm:text-lg">
              Pick how much Brim ever touches—from holding zero keys at all to running everything inside your own cloud.
            </p>
          </div>
          <Link
            href="/security"
            className="group inline-flex items-center gap-1.5 text-sm font-semibold text-[#059669] transition-colors hover:text-[#10B981] dark:text-[#34D399]"
          >
            Read full security guide
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
          </Link>
        </div>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
          {SECURITY_MODES.map((mode) => {
            const Illustration = mode.Illustration;
            return (
              <div
                key={mode.name}
                className="group flex flex-col justify-between rounded-2xl border border-black/10 bg-[#FAFAFA] p-6 transition-all duration-300 hover:-translate-y-1 hover:border-[#10B981]/45 hover:shadow-[0_14px_34px_rgba(16,185,129,0.1)] dark:border-white/10 dark:bg-[#0E1013]"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-tabular text-[11px] font-semibold tracking-wider text-[#059669] dark:text-[#34D399]">
                      {mode.tag}
                    </span>
                    <span className="text-xs font-medium text-[#737373] dark:text-[#85858B]">{mode.name}</span>
                  </div>
                  <div className="mt-4">
                    <Illustration />
                  </div>
                  <h3 className="mt-4 text-xl font-bold tracking-tight">{mode.headline}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-[#525252] dark:text-[#A1A1A6]">{mode.summary}</p>
                </div>
                <p className="mt-5 border-t border-black/8 pt-3 font-mono-tabular text-[11px] text-[#737373] dark:border-white/10 dark:text-[#85858B]">
                  {mode.techNote}
                </p>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
