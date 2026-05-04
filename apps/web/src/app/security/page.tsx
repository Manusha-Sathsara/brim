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
