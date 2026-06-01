import Link from "next/link";
import { BrimLogo } from "@/components/BrimLogo";

export function SiteFooter() {
  return (
    <footer className="border-t border-white/10 bg-[#0B0C0E] text-[#EDEDED]">
      <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-4">
            <BrimLogo />
            <p className="mt-4 max-w-xs text-sm leading-relaxed text-[#A1A1A6]">
              Real-time AI spending limits, loop detection, and smart caching sitting safely in front of every AI request.
            </p>
            <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-[#10B981]/30 bg-[#10B981]/10 px-3 py-1 text-xs font-medium text-[#34D399]">
              <span className="h-2 w-2 rounded-full bg-[#10B981] animate-pulse" />
              All gateway nodes healthy
            </div>
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-4 md:col-span-8">
            <div className="space-y-2.5 text-sm">
              <p className="font-semibold text-white">Product</p>
              <Link href="/#playground" className="block text-[#A1A1A6] transition-colors hover:text-[#10B981]">
                Live playground
              </Link>
              <Link href="/#architecture" className="block text-[#A1A1A6] transition-colors hover:text-[#10B981]">
                How it works
              </Link>
              <Link href="/#pricing" className="block text-[#A1A1A6] transition-colors hover:text-[#10B981]">
                Pricing
              </Link>
              <Link href="/docs" className="block text-[#A1A1A6] transition-colors hover:text-[#10B981]">
                Quickstart docs
              </Link>
            </div>

            <div className="space-y-2.5 text-sm">
              <p className="font-semibold text-white">Trust</p>
              <Link href="/security" className="block text-[#A1A1A6] transition-colors hover:text-[#10B981]">
                Security model
              </Link>
              <Link href="/compliance" className="block text-[#A1A1A6] transition-colors hover:text-[#10B981]">
                Compliance
              </Link>
              <Link href="/status" className="block text-[#A1A1A6] transition-colors hover:text-[#10B981]">
                System status
              </Link>
            </div>

            <div className="space-y-2.5 text-sm">
              <p className="font-semibold text-white">Legal &amp; Policy</p>
              <Link href="/privacy" className="block text-[#A1A1A6] transition-colors hover:text-[#10B981]">
                Privacy Policy
              </Link>
              <Link href="/terms" className="block text-[#A1A1A6] transition-colors hover:text-[#10B981]">
                Terms of Service
              </Link>
              <Link href="/cookies" className="block text-[#A1A1A6] transition-colors hover:text-[#10B981]">
                Cookie Policy
              </Link>
            </div>

            <div className="space-y-2.5 text-sm">
              <p className="font-semibold text-white">Workspace</p>
              <Link href="/login" className="block text-[#A1A1A6] transition-colors hover:text-[#10B981]">
                Log in
              </Link>
              <Link href="/signup" className="block text-[#A1A1A6] transition-colors hover:text-[#10B981]">
                Start free
              </Link>
              <Link href="/app" className="block text-[#A1A1A6] transition-colors hover:text-[#10B981]">
                Console dashboard
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col items-start justify-between gap-4 border-t border-white/10 pt-6 text-xs text-[#85858B] sm:flex-row sm:items-center">
          <p>&copy; {new Date().getFullYear()} Brim Systems. Built for predictable production AI spend.</p>
          <div className="flex flex-wrap items-center gap-4">
            <Link href="/privacy" className="hover:text-[#EDEDED]">Privacy</Link>
            <Link href="/terms" className="hover:text-[#EDEDED]">Terms</Link>
            <Link href="/cookies" className="hover:text-[#EDEDED]">Cookies</Link>
            <Link href="/compliance" className="hover:text-[#EDEDED]">Compliance</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
