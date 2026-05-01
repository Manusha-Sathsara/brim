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

