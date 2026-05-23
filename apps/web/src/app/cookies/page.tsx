import { SiteFooter } from "@/components/SiteFooter";
import { SiteNavbar } from "@/components/SiteNavbar";

export default function CookiesPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-[#171717] dark:bg-[#0B0C0E] dark:text-[#EDEDED]">
      <SiteNavbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-14 sm:px-6">
        <span className="font-mono-tabular text-xs font-semibold uppercase tracking-widest text-[#10B981]">
          Cookie &amp; Session Policy
        </span>
        <h1 className="mt-2 text-4xl font-bold tracking-tight sm:text-5xl">
          Zero ad trackers. Strictly essential cookies only.
        </h1>
        <p className="mt-3 text-base leading-relaxed text-[#525252] dark:text-[#A1A1A6]">
          Brim does not embed third-party advertising pixels or cross-site tracking cookies. Every storage item below keeps your workspace signed in and themed reliably.
        </p>

        <div className="mt-10 overflow-hidden rounded-2xl border border-black/10 bg-white dark:border-white/10 dark:bg-[#14161A]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-black/10 bg-black/[0.02] text-xs uppercase tracking-wider text-[#737373] dark:border-white/10 dark:bg-white/[0.03] dark:text-[#85858B]">
              <tr>
                <th className="px-5 py-3.5">Identifier</th>
                <th className="px-5 py-3.5">Kind</th>
                <th className="px-5 py-3.5">Purpose</th>
                <th className="px-5 py-3.5">Retention</th>
              </tr>
