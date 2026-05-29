import { QuickstartCard } from "@/components/QuickstartCard";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteNavbar } from "@/components/SiteNavbar";

export default function DocsPage() {
  const proxyBaseUrl = process.env.NEXT_PUBLIC_PROXY_BASE_URL || "http://localhost:8000/v1";

  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-[#171717] dark:bg-[#0B0C0E] dark:text-[#EDEDED]">
      <SiteNavbar />

      <main className="mx-auto w-full max-w-4xl flex-1 space-y-8 px-4 py-14 sm:px-6">
        <div>
          <span className="font-mono-tabular text-xs font-semibold uppercase tracking-widest text-[#10B981]">
            Documentation
          </span>
          <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">
            Connect Brim in two lines
          </h1>
          <p className="mt-3 text-base text-[#525252] dark:text-[#A1A1A6]">
            Keep your existing OpenAI, Anthropic, or Gemini code—just point the base URL to your Brim gateway.
          </p>
        </div>

        <QuickstartCard virtualKey="brm_vk_demo" custodyMode="ENVELOPE_VAULT" proxyBaseUrl={proxyBaseUrl} />

        <section className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#14161A]">
          <h2 className="text-xl font-bold tracking-tight">Stay online even during outages (Fail-Open SDK)</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#525252] dark:text-[#A1A1A6]">
            Use <code className="font-mono-tabular">sdk/python/brim_client.py</code> when uptime matters most: network drops or 5xx faults automatically fall back to your direct AI provider after 800 ms, while deliberate <code className="font-mono-tabular">429 LOOP_DETECTED</code> and <code className="font-mono-tabular">429 BUDGET_EXCEEDED</code> safety blocks are always enforced.
          </p>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
