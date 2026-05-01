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

        <QuickstartCard virtualKey="brm_vk_demo" custodyMode="ENVELOPE_VAULT" proxyBaseUrl={proxyBaseUrl} />

        <section className="rounded-xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#19191B]">
          <h2 className="text-base font-medium">Fail-Open Wrapper Behavior</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#525252] dark:text-[#A1A1A6]">
            Use <code className="font-mono-tabular">sdk/python/brim_client.py</code> for production resilience: transport errors and 5xx gateway faults fall back directly to upstream OpenAI after an 800 ms timeout, while intentional <code className="font-mono-tabular">429 LOOP_DETECTED</code> and <code className="font-mono-tabular">429 BUDGET_EXCEEDED</code> blocks are always respected.
          </p>
        </section>
      </main>
    </div>
  );
}
