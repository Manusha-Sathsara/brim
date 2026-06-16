"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";
import { motion } from "motion/react";
import { BrimLogo } from "@/components/BrimLogo";
import { FluidAuraBg } from "@/components/FluidAuraBg";
import { ThemeToggle } from "@/components/ThemeToggle";
import { AuthShowcasePanel } from "@/components/auth/AuthShowcasePanel";
import { fetchMe, loginUser } from "@/lib/brimApi";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetchMe()
      .then((me) => {
        router.replace(me.companies.length === 0 ? "/onboarding" : "/app");
      })
      .catch(() => undefined);
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const session = await loginUser({ email: email.trim(), password });
      if (session.companies.length === 0) {
        router.push("/onboarding");
      } else {
        router.push("/app");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid email or password");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-screen grid-cols-1 bg-[#FAFAFA] text-[#171717] dark:bg-[#0E0F11] dark:text-[#EDEDED] lg:grid-cols-12">
      <AuthShowcasePanel mode="login" />

      <div className="relative flex flex-col overflow-hidden lg:col-span-7">
        <FluidAuraBg variant="dashboard" className="opacity-70" />
        <header className="relative z-10 flex w-full items-center justify-between px-6 py-5 lg:justify-end">
          <Link href="/" className="lg:hidden"><BrimLogo /></Link>
          <ThemeToggle />
        </header>

        <main className="relative z-10 flex flex-1 items-center justify-center px-4 pb-16 sm:px-8">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="w-full max-w-md rounded-2xl border border-black/10 bg-white/95 p-8 shadow-xl backdrop-blur-md dark:border-white/10 dark:bg-[#14161A]/95"
          >
            <h1 className="text-2xl font-bold tracking-tight">Log in to Brim</h1>
            <p className="mt-1.5 text-sm text-[#525252] dark:text-[#A1A1A6]">
              Access your company AI budgets, keys, and live telemetry
            </p>

            {error && (
              <div role="alert" className="mt-4 rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#EF4444]">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                  Work Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="founders@acmerobotics.com"
                  className="mt-1.5 h-10 w-full rounded-lg border border-black/15 bg-[#FAFAFA] px-3 text-sm outline-none transition-colors focus:border-[#10B981] dark:border-white/10 dark:bg-[#0B0C0E]"
                />
              </div>
              <div>
                <label htmlFor="login-password" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                  Password
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="login-password"
                    type={showPw ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="h-10 w-full rounded-lg border border-black/15 bg-[#FAFAFA] px-3 pr-10 text-sm outline-none transition-colors focus:border-[#10B981] dark:border-white/10 dark:bg-[#0B0C0E]"
                  />
                  <button
                    type="button"
                    aria-label={showPw ? "Hide password" : "Show password"}
                    onClick={() => setShowPw((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#737373] hover:text-[#171717] dark:hover:text-white"
                  >
                    {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="group flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-[#10B981] text-sm font-semibold text-[#0B0C0E] shadow-[0_8px_24px_rgba(16,185,129,0.28)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#34D399] disabled:opacity-50"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Log in</span>
                {!busy && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />}
              </button>
            </form>

            <p className="mt-6 text-center text-xs text-[#525252] dark:text-[#A1A1A6]">
              New to Brim?{" "}
              <Link href="/signup" className="font-semibold text-[#10B981] hover:underline">
                Create a free account
              </Link>
            </p>
          </motion.div>
        </main>
      </div>
    </div>
  );
}
