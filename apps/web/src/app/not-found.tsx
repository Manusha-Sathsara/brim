import Link from "next/link";
import { BrimLogo } from "@/components/BrimLogo";
import { ThemeToggle } from "@/components/ThemeToggle";

export default function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-[#171717] dark:bg-[#0E0F11] dark:text-[#EDEDED]">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Link href="/"><BrimLogo /></Link>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 flex-col items-center justify-center px-4 pb-20 text-center">
        {/* Geometric wireframe Brim vessel */}
        <svg
          width="112"
          height="112"
          viewBox="0 0 112 112"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="mb-6 text-[#525252] dark:text-[#85858B]"
        >
          <ellipse cx="56" cy="24" rx="34" ry="8" stroke="currentColor" strokeWidth="1.5" />
          <path d="M22 24L31 86C31 90 42 93 56 93C70 93 81 90 81 86L90 24" stroke="currentColor" strokeWidth="1.5" />
          <path d="M25 46L87 46M28 66L84 66M39 29L43 91M73 29L69 91" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1" />
          <line x1="20" y1="16" x2="92" y2="16" stroke="#10B981" strokeWidth="2" strokeLinecap="round" />
        </svg>

        <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">404 — Page not found</h1>
        <p className="mt-2 max-w-md text-sm text-[#525252] dark:text-[#A1A1A6]">
          The page you requested doesn&apos;t exist or has been moved.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="rounded-lg bg-[#171717] px-4 py-2 text-sm font-medium text-white dark:bg-[#EDEDED] dark:text-[#0E0F11]"
          >
            Back to Home
          </Link>
          <Link
            href="/app"
            className="rounded-lg border border-black/15 px-4 py-2 text-sm font-medium dark:border-white/15"
          >
            Open Dashboard
          </Link>
        </div>
      </main>
    </div>
  );
}
