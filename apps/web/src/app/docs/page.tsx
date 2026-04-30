import Link from "next/link";
import { BrimLogo } from "@/components/BrimLogo";
import { QuickstartCard } from "@/components/QuickstartCard";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function DocsPage() {
  const proxyBaseUrl = process.env.NEXT_PUBLIC_PROXY_BASE_URL || "http://localhost:8000/v1";

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#171717] dark:bg-[#0E0F11] dark:text-[#EDEDED]">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <Link href="/"><BrimLogo /></Link>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link href="/app" className="text-xs font-medium text-[#10B981] hover:underline">Open Dashboard</Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-8 px-4 py-10 sm:px-6">
        <div>
          <h1 className="text-3xl font-medium tracking-tight">Quickstart Documentation</h1>
          <p className="mt-1 text-sm text-[#525252] dark:text-[#A1A1A6]">
            Route any OpenAI-compatible client through Brim in two lines of configuration.
          </p>
        </div>

