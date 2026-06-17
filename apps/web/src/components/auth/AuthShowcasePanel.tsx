"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { ShieldCheck, Sparkles, Zap } from "lucide-react";
import { BrimLogo } from "@/components/BrimLogo";
import { FluidAuraBg } from "@/components/FluidAuraBg";

export function AuthShowcasePanel({ mode }: { mode: "login" | "signup" }) {
  return (
    <div className="relative hidden flex-col justify-between overflow-hidden border-r border-white/10 bg-[#0B0C0E] p-10 text-[#EDEDED] lg:flex lg:col-span-5">
      <FluidAuraBg variant="auth" />

      <div className="relative z-10">
        <Link href="/" className="mb-8 inline-block text-white transition-transform hover:scale-[1.02]">
          <BrimLogo />
        </Link>
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#10B981]/35 bg-[#10B981]/10 px-3 py-1 font-mono-tabular text-[11px] font-semibold uppercase tracking-widest text-[#34D399]">
            <Sparkles className="h-3 w-3" />
            Brim Spend Gateway
          </span>
        </div>
        <h2 className="mt-5 text-3xl font-bold tracking-tight text-white">
          {mode === "signup"
            ? "Stop runaway AI bills before they happen."
            : "Welcome back to your spend command center."}
        </h2>
        <p className="mt-3 text-sm leading-relaxed text-[#A1A1A6]">
          Enforce hard daily and monthly caps, share revocable keys across engineers, and cache repeated questions automatically.
        </p>
      </div>

      {/* Animated SVG Containment Core Illustration matching the 3D Brim vessel */}
      <div className="relative z-10 my-8 flex items-center justify-center">
        <motion.div
          animate={{ y: [0, -8, 0] }}
          transition={{ duration: 4.2, repeat: Infinity, ease: "easeInOut" }}
          className="relative flex h-64 w-52 flex-col items-center justify-between rounded-2xl border border-[#10B981]/40 bg-[#121619]/85 p-4 shadow-[0_0_65px_rgba(16,185,129,0.22)] backdrop-blur-md"
        >
          <div className="h-3 w-full rounded-md bg-gradient-to-r from-[#262a32] via-[#474e5c] to-[#262a32]" />
          <div className="relative my-2 flex w-full flex-1 items-end overflow-hidden rounded-xl border border-white/15 bg-[#090B0D] p-2">
            <motion.div
              animate={{ height: ["64%", "74%", "64%"] }}
              transition={{ duration: 3.6, repeat: Infinity, ease: "easeInOut" }}
              className="w-full rounded-lg border-t-2 border-[#6EE7B7] bg-gradient-to-t from-[#059669]/90 via-[#10B981]/75 to-[#34D399]/60 shadow-[0_0_24px_rgba(16,185,129,0.5)]"
            />
            <div className="absolute inset-x-3 top-3 flex items-center justify-between font-mono-tabular text-[10px]">
              <span className="text-[#A1A1A6]">CAP</span>
              <span className="text-[#34D399]">ACTIVE</span>
            </div>
          </div>
          <div className="h-3 w-full rounded-md bg-gradient-to-r from-[#22252c] via-[#3f4653] to-[#22252c]" />
        </motion.div>
      </div>

      <div className="relative z-10 space-y-3 border-t border-white/10 pt-6 text-xs text-[#A1A1A6]">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-4 w-4 text-[#10B981]" />
          <span>Multi-tab HttpOnly session cookie stays signed in cleanly</span>
        </div>
        <div className="flex items-center gap-2.5">
          <Zap className="h-4 w-4 text-[#10B981]" />
          <span>Instant kill-switch &amp; key rotation across any model provider</span>
        </div>
      </div>
    </div>
  );
}
