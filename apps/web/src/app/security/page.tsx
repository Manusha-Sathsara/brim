import { Check, Lock, ShieldCheck } from "lucide-react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteNavbar } from "@/components/SiteNavbar";
import { SECURITY_MODES } from "@/components/landing/SecurityShowcase";

export default function SecurityPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-[#171717] dark:bg-[#0B0C0E] dark:text-[#EDEDED]">
      <SiteNavbar />

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-14 sm:px-6">
        <div className="max-w-3xl">
          <span className="inline-flex items-center rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-1 font-mono-tabular text-xs font-semibold uppercase tracking-widest text-[#059669] dark:text-[#34D399]">
            Security &amp; Privacy Architecture
          </span>
          <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">
            Keep complete ownership of your AI keys
          </h1>
          <p className="mt-4 text-base leading-relaxed text-[#525252] dark:text-[#A1A1A6] sm:text-lg">
            Whether you never share keys at all or hand out team-safe virtual keys with hard dollar limits, Brim is engineered so one customer can never read another customer&apos;s data.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-6 md:grid-cols-3">
          {SECURITY_MODES.map((mode) => {
            const Illustration = mode.Illustration;
            return (
              <div
                key={mode.name}
                className="flex flex-col justify-between rounded-2xl border border-black/10 bg-white p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#10B981]/45 dark:border-white/10 dark:bg-[#14161A]"
              >
                <div>
                  <span className="font-mono-tabular text-[11px] font-semibold uppercase tracking-widest text-[#059669] dark:text-[#34D399]">
                    {mode.tag}
                  </span>
                  <div className="mt-4">
                    <Illustration />
                  </div>
                  <h2 className="mt-4 text-xl font-bold tracking-tight">{mode.headline}</h2>
                  <p className="mt-2 text-sm leading-relaxed text-[#525252] dark:text-[#A1A1A6]">{mode.summary}</p>
                </div>
                <p className="mt-5 border-t border-black/10 pt-3 font-mono-tabular text-[11px] text-[#737373] dark:border-white/10 dark:text-[#85858B]">
                  {mode.techNote}
                </p>
              </div>
            );
          })}
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="poly-chamfer border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#19191B]">
            <KeyRound className="h-5 w-5 text-[#10B981]" />
            <h2 className="mt-3 text-sm font-medium">Zero-Custody Pass-Through</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#525252] dark:text-[#A1A1A6]">
              Send upstream credentials per call via <code className="font-mono-tabular">X-Upstream-Authorization</code>. Secrets remain strictly in volatile RAM.
            </p>
          </div>
          <div className="poly-chamfer border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#19191B]">
            <Lock className="h-5 w-5 text-[#10B981]" />
            <h2 className="mt-3 text-sm font-medium">Split Envelope Vault</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#525252] dark:text-[#A1A1A6]">
              Control Plane holds only the RSA-OAEP public KEK to wrap DEKs; only <code className="font-mono-tabular">proxy-gateway</code> unwraps with tenant AAD verification.
            </p>
          </div>
          <div className="poly-chamfer border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#19191B]">
            <ShieldCheck className="h-5 w-5 text-[#10B981]" />
            <h2 className="mt-3 text-sm font-medium">PostgreSQL FORCE RLS</h2>
            <p className="mt-1.5 text-xs leading-relaxed text-[#525252] dark:text-[#A1A1A6]">
              16-way tenant-hash partitioned vector tables enforce row-level tenant isolation on every semantic cache and RAG query.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
