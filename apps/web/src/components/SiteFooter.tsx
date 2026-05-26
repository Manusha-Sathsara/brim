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
