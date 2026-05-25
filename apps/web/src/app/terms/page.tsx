import { SiteFooter } from "@/components/SiteFooter";
import { SiteNavbar } from "@/components/SiteNavbar";

export default function TermsPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-[#171717] dark:bg-[#0B0C0E] dark:text-[#EDEDED]">
      <SiteNavbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-14 sm:px-6">
        <span className="font-mono-tabular text-xs font-semibold uppercase tracking-widest text-[#10B981]">
          Terms of Service
        </span>
        <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">
          Clear rules for running Brim
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#525252] dark:text-[#A1A1A6]">
          Effective May 2026 · Plain-language terms governing your use of the Brim spend gateway and workspace console.
        </p>

        <div className="mt-10 space-y-6">
          {[
            {
              title: "1. Workspace accounts & credentials",
              body: "You are responsible for safeguarding login credentials and keeping virtual keys scoped with appropriate daily and monthly caps. Rotate or revoke any key immediately if exposed.",
            },
            {
              title: "2. Spending caps & fail-open behavior",
              body: "Hard spending limits and runaway loop detection enforce budgets against telemetry available to the gateway. Optional fail-open SDK mode prioritizes app uptime during network outages; strict budget compliance requires keeping fail-closed enforcement enabled.",
            },
            {
              title: "3. Third-party AI providers",
              body: "Brim routes traffic to the upstream AI providers you configure (OpenAI, Anthropic, Google Gemini, Groq, Ollama, or custom endpoints). Your direct provider terms and billing agreements still govern upstream usage.",
            },
            {
              title: "4. Acceptable use & termination",
              body: "Do not use Brim to bypass rate limits unlawfully, probe unrelated tenants, or disrupt gateway infrastructure. You may export telemetry or terminate your workspace at any time.",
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
