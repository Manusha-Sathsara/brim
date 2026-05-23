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
