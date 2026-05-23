import { CheckCircle2, FileCheck2, Globe, Lock } from "lucide-react";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteNavbar } from "@/components/SiteNavbar";

export default function CompliancePage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-[#171717] dark:bg-[#0B0C0E] dark:text-[#EDEDED]">
      <SiteNavbar />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-14 sm:px-6">
        <span className="font-mono-tabular text-xs font-semibold uppercase tracking-widest text-[#10B981]">
          Compliance &amp; Governance
        </span>
        <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">
          Built for strict security teams from day one
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-[#525252] dark:text-[#A1A1A6]">
          Keep finance, legal, and engineering aligned with database-enforced company isolation, immutable audit trails, and self-hosted deployment options.
        </p>

        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
          {[
            {
              icon: Lock,
              title: "Strict Company Data Separation",
              desc: "Every workspace row is locked at the database engine layer so queries from one company can never read or leak data from another—even in shared clusters.",
            },
            {
              icon: FileCheck2,
              title: "Tamper-Evident Audit Chain",
              desc: "Key creation, cap updates, role changes, and emergency kill-switches are hash-linked sequentially so security teams can verify event integrity anytime.",
            },
            {
              icon: Globe,
              title: "Regional & Private Hosting",
              desc: "Run Brim locally with Docker Compose or deploy inside your own private VPC via BYOC mode to satisfy strict data residency policies.",
            },
            {
              icon: CheckCircle2,
              title: "Role-Based Access Control",
              desc: "Separate privileges across Owners, Admins, Finance (FinOps), Developers, and Auditors—blocking unauthorized key rotation or budget overrides.",
            },
          ].map((card) => {
            const Icon = card.icon;
            return (
              <div
                key={card.title}
                className="rounded-2xl border border-black/10 bg-white p-6 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#10B981]/40 dark:border-white/10 dark:bg-[#14161A]"
              >
                <Icon className="h-5 w-5 text-[#10B981]" />
                <h2 className="mt-3 text-lg font-bold tracking-tight">{card.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-[#525252] dark:text-[#A1A1A6]">{card.desc}</p>
              </div>
            );
          })}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
