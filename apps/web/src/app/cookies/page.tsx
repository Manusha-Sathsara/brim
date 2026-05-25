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
            </thead>
            <tbody className="divide-y divide-black/10 dark:divide-white/10">
              <tr>
                <td className="px-5 py-4 font-mono-tabular font-medium">brim_session</td>
                <td className="px-5 py-4 text-xs">HttpOnly Cookie (SameSite=Lax)</td>
                <td className="px-5 py-4 text-[#525252] dark:text-[#A1A1A6]">Keeps you logged in cleanly across browser tabs without exposing your token to page scripts.</td>
                <td className="px-5 py-4 font-mono-tabular text-xs">8 hours (sliding)</td>
              </tr>
              <tr>
                <td className="px-5 py-4 font-mono-tabular font-medium">theme</td>
                <td className="px-5 py-4 text-xs">Local Storage</td>
                <td className="px-5 py-4 text-[#525252] dark:text-[#A1A1A6]">Remembers your Dark or Light appearance preference.</td>
                <td className="px-5 py-4 font-mono-tabular text-xs">Persistent until cleared</td>
              </tr>
              <tr>
                <td className="px-5 py-4 font-mono-tabular font-medium">brim_session_evt</td>
                <td className="px-5 py-4 text-xs">Local Storage / BroadcastChannel</td>
                <td className="px-5 py-4 text-[#525252] dark:text-[#A1A1A6]">Notifies open Brim tabs when you log out or switch company workspaces.</td>
                <td className="px-5 py-4 font-mono-tabular text-xs">Session signal only</td>
              </tr>
            </tbody>
          </table>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
