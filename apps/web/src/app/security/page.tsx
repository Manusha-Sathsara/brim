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

        <section className="mt-14 rounded-2xl border border-black/10 bg-white p-7 dark:border-white/10 dark:bg-[#14161A]">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="h-6 w-6 text-[#10B981]" />
            <h2 className="text-2xl font-bold tracking-tight">Built-in workspace protections</h2>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
            {[
              {
                title: "Strict database company isolation",
                plain: "Every query sets an active workspace filter directly inside PostgreSQL so no bug or API filter mistake can ever mix two companies' logs or cache entries.",
                spec: "PostgreSQL FORCE ROW LEVEL SECURITY + 16-way tenant-hash vector partitions",
              },
              {
                title: "Two-step hardware-style key locking",
                plain: "The admin dashboard locks your provider secret using a one-way public key—even someone reading the control dashboard database cannot view your real API key.",
                spec: "RSA-OAEP key wrapping + per-tenant AES-GCM AAD verification in proxy RAM",
              },
              {
                title: "Automatic session cleanup & logout everywhere",
                plain: "Signing out invalidates your token immediately across every browser tab and server node, not just by clearing browser storage.",
                spec: "HttpOnly SameSite=Lax cookies + JWT JTI revocation & user-wide revocation timestamp",
              },
              {
                title: "Tamper-evident security trail",
                plain: "Every key rotation, cap update, or team role change appends a cryptographically linked log entry you can audit anytime.",
                spec: "Hash-chained append-only audit_logs protected by SQL immutability triggers",
              },
            ].map((item) => (
              <div key={item.title} className="rounded-xl border border-black/10 bg-[#FAFAFA] p-5 dark:border-white/10 dark:bg-[#0E1013]">
                <div className="flex items-center gap-2 text-base font-bold">
                  <Lock className="h-4 w-4 text-[#10B981]" />
                  <span>{item.title}</span>
                </div>
                <p className="mt-2 text-sm leading-relaxed text-[#525252] dark:text-[#A1A1A6]">{item.plain}</p>
                <p className="mt-3 flex items-center gap-1.5 font-mono-tabular text-[11px] text-[#737373] dark:text-[#85858B]">
                  <Check className="h-3.5 w-3.5 text-[#10B981]" />
                  {item.spec}
                </p>
              </div>
            ))}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
