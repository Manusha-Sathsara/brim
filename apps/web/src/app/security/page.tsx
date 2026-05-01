import Link from "next/link";
import { KeyRound, Lock, ShieldCheck } from "lucide-react";
import { BrimLogo } from "@/components/BrimLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function SecurityPage() {
  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#171717] dark:bg-[#0E0F11] dark:text-[#EDEDED]">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <Link href="/"><BrimLogo /></Link>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link href="/signup" className="rounded-lg bg-[#171717] px-3.5 py-1.5 text-xs font-medium text-white dark:bg-[#EDEDED] dark:text-[#0E0F11]">
            Start free
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-4 py-10 sm:px-6">
        <h1 className="text-3xl font-medium tracking-tight">Security &amp; Key Custody</h1>
        <p className="text-sm text-[#525252] dark:text-[#A1A1A6]">
          How Brim enforces strict LLM spending limits without exposing customer provider keys or cross-tenant telemetry.
        </p>

