"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { BrimLogo } from "@/components/BrimLogo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { fetchMe, loginUser } from "@/lib/brimApi";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-[#171717] dark:bg-[#0E0F11] dark:text-[#EDEDED]">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Link href="/"><BrimLogo /></Link>
        <ThemeToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-16">
        <div className="poly-chamfer w-full max-w-md border border-black/10 bg-white p-7 shadow-sm dark:border-white/10 dark:bg-[#16171A]">
          <h1 className="text-xl font-medium tracking-tight">Log in to Brim</h1>
          <p className="mt-1 text-sm text-[#525252] dark:text-[#A1A1A6]">
            Access your company AI budgets and guardrails
          </p>

          {error && (
            <div role="alert" className="mt-4 rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 px-3 py-2 text-xs text-[#EF4444]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-5 space-y-4">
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
                className="mt-1.5 h-10 w-full rounded-lg border border-black/15 bg-[#FAFAFA] px-3 text-sm outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E0F11]"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-black/15 bg-[#FAFAFA] px-3 text-sm outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E0F11]"
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#171717] text-sm font-medium text-white transition-colors hover:bg-black disabled:opacity-50 dark:bg-[#EDEDED] dark:text-[#0E0F11] dark:hover:bg-white"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Log in
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-[#525252] dark:text-[#A1A1A6]">
            New to Brim?{" "}
            <Link href="/signup" className="font-medium text-[#10B981] hover:underline">
              Create your account
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
