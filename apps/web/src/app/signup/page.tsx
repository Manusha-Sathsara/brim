"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Eye, EyeOff, Loader2 } from "lucide-react";
import { motion } from "motion/react";
import { BrimLogo } from "@/components/BrimLogo";
import { FluidAuraBg } from "@/components/FluidAuraBg";
import { ThemeToggle } from "@/components/ThemeToggle";
import { fetchMe, registerUser } from "@/lib/brimApi";

export default function SignupPage() {
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [companyName, setCompanyName] = useState("");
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
      await registerUser({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
        company_name: companyName.trim() || undefined,
      });
      router.push("/onboarding");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create account");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-[#171717] dark:bg-[#0E0F11] dark:text-[#EDEDED]">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Link href="/"><BrimLogo /></Link>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="poly-chamfer w-full max-w-md border border-black/10 bg-white p-7 shadow-sm dark:border-white/10 dark:bg-[#16171A]">
          <h1 className="text-xl font-medium tracking-tight">Create your Brim account</h1>
          <p className="mt-1 text-sm text-[#525252] dark:text-[#A1A1A6]">
            Set up your company AI gateway in under two minutes
          </p>

          {error && (
            <div role="alert" className="mt-4 rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#EF4444]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
            <div>
              <label htmlFor="signup-name" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                Full Name
              </label>
              <input
                id="signup-name"
                type="text"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Maya Patel"
                className="mt-1 h-10 w-full rounded-lg border border-black/15 bg-[#FAFAFA] px-3 text-sm outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E0F11]"
              />
            </div>

            <div>
              <label htmlFor="signup-email" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                Work Email
              </label>
              <input
                id="signup-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="founders@acmerobotics.com"
                className="mt-1 h-10 w-full rounded-lg border border-black/15 bg-[#FAFAFA] px-3 text-sm outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E0F11]"
              />
            </div>

            <div>
              <label htmlFor="signup-password" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                Password
              </label>
              <input
                id="signup-password"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="mt-1 h-10 w-full rounded-lg border border-black/15 bg-[#FAFAFA] px-3 text-sm outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E0F11]"
              />
            </div>

            <div>
              <label htmlFor="signup-company" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                Company Name
              </label>
              <input
                id="signup-company"
                type="text"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Acme Robotics (optional)"
                className="mt-1 h-10 w-full rounded-lg border border-black/15 bg-[#FAFAFA] px-3 text-sm outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E0F11]"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="mt-2 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#171717] text-sm font-medium text-white transition-colors hover:bg-black disabled:opacity-50 dark:bg-[#EDEDED] dark:text-[#0E0F11] dark:hover:bg-white"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Create account
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#525252] dark:text-[#A1A1A6]">
            Already have an account?{" "}
            <Link href="/login" className="font-medium text-[#10B981] hover:underline">
              Log in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
