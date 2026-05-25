import { SiteFooter } from "@/components/SiteFooter";
import { SiteNavbar } from "@/components/SiteNavbar";

export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-[#171717] dark:bg-[#0B0C0E] dark:text-[#EDEDED]">
      <SiteNavbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-14 sm:px-6">
        <span className="font-mono-tabular text-xs font-semibold uppercase tracking-widest text-[#10B981]">
          Privacy Policy
        </span>
        <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">
          Your prompts belong to you
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#525252] dark:text-[#A1A1A6]">
          Effective May 2026 · Brim minimizes data collection by design so you can enforce AI spending limits without handing over customer conversations.
        </p>

        <div className="mt-10 space-y-6">
          {[
            {
              title: "1. What information we store",
              body: "When you sign up, we store your account profile (full name, work email, hashed password), workspace memberships, and encrypted API configurations. Usage telemetry records token counts, model names, latency, and cost metrics.",
            },
            {
              title: "2. Prompt & response handling",
              body: "By default, Brim does not train models on your prompts or responses. When payload retention is disabled (default), prompt contents are processed in memory and only token cost totals and safety actions are written to your workspace ledger.",
            },
            {
              title: "3. Upstream key custody",
              body: "In Keep Your Own Key (Zero-Custody) mode, upstream AI keys never touch our disk. In Double-Locked Vault mode, keys are sealed with per-tenant authenticated encryption and unsealed only during an active API request.",
            },
            {
              title: "4. Your privacy rights & data deletion",
              body: "Workspace owners can delete API keys, revoke virtual tokens, remove team members, or delete an entire company workspace from the Company & Team settings page at any time.",
            },
          ].map((sec) => (
            <section
              key={sec.title}
              className="rounded-2xl border border-black/10 bg-white p-6 dark:border-white/10 dark:bg-[#14161A]"
            >
              <h2 className="text-lg font-semibold tracking-tight">{sec.title}</h2>
              <p className="mt-2 text-sm leading-relaxed text-[#525252] dark:text-[#A1A1A6]">{sec.body}</p>
            </section>
          ))}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
