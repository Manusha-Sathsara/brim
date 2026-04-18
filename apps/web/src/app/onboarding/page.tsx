"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Check, KeyRound, Loader2, Lock, ShieldCheck } from "lucide-react";
import { BrimLogo } from "@/components/BrimLogo";
import { QuickstartCard } from "@/components/QuickstartCard";
import { ThemeToggle } from "@/components/ThemeToggle";
import { SessionProvider, useBrimSession } from "@/components/app/SessionContext";
import {
  createCompany,
  createVirtualKey,
  CustodyMode,
  listVaultKeys,
  storeVaultKey,
  switchCompany,
} from "@/lib/brimApi";

const CUSTODY_CARDS: Array<{ mode: CustodyMode; title: string; subtitle: string; badge?: string }> = [
  {
    mode: "ZERO_CUSTODY",
    title: "Zero-Custody Pass-Through",
    subtitle: "Direct routing without key storage. Forward provider secret per request.",
  },
  {
    mode: "ENVELOPE_VAULT",
    title: "Envelope Vault",
    subtitle: "Encrypted key wrapping; unwraps only in ephemeral proxy RAM.",
    badge: "Recommended",
  },
  {
    mode: "BYOC_SELF_HOSTED",
    title: "Self-Hosted BYOC",
    subtitle: "Run the gateway inside your own VPC; only hashes sync back.",
  },
];

function OnboardingWizardInner() {
  const router = useRouter();
  const { activeCompany, loading, refresh } = useBrimSession();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [companyName, setCompanyName] = useState("");
  const [custodyMode, setCustodyMode] = useState<CustodyMode>("ENVELOPE_VAULT");
  const [provider, setProvider] = useState("openai");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [vkName, setVkName] = useState("support-bot-prod");
  const [dailyCap, setDailyCap] = useState("50");
  const [mintedKey, setMintedKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && activeCompany && !companyName) {
      setCompanyName(activeCompany.name);
      setCustodyMode(activeCompany.custody_mode);
      setStep(2);
    }
  }, [activeCompany, companyName, loading]);

  const handleStep1 = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await createCompany({ name: companyName.trim(), custody_mode: custodyMode });
      await switchCompany(created.id);
      await refresh();
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create company");
    } finally {
      setBusy(false);
    }
  };

  const handleStep2 = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (custodyMode === "ENVELOPE_VAULT") {
        const existing = await listVaultKeys();
        if (apiKeyInput.trim()) {
          await storeVaultKey(null, {
            provider,
            label: `${provider}-primary`,
            api_key: apiKeyInput.trim(),
          });
          setApiKeyInput("");
        } else if (existing.length === 0) {
          throw new Error("Enter an upstream provider API key (or switch to Zero-Custody Pass-Through).");
        }
      }
      setStep(3);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save key setting");
    } finally {
      setBusy(false);
    }
  };

  const handleStep3 = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (custodyMode === "ENVELOPE_VAULT") {
        const vaultKeys = await listVaultKeys();
        if (vaultKeys.length > 0) {
          const capMicro = Math.round(Number(dailyCap || "50") * 100_000_000);
          const vk = await createVirtualKey(null, {
            name: vkName.trim(),
            daily_cap_microcents: capMicro,
            monthly_cap_microcents: capMicro * 20,
            loop_max_repeats: 6,
            loop_window_seconds: 20,
            semantic_cache_enabled: true,
            fail_open_recommended: true,
            vault_key_id: vaultKeys[0].id,
            model: "gpt-4o-mini",
          });
          setMintedKey(vk.virtual_key);
          return;
        }
      }
      router.push("/app");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mint virtual key");
    } finally {
      setBusy(false);
    }
  };

  const proxyBaseUrl = process.env.NEXT_PUBLIC_PROXY_BASE_URL || "http://localhost:8000/v1";

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#171717] dark:bg-[#0E0F11] dark:text-[#EDEDED]">
      <header className="mx-auto flex max-w-4xl items-center justify-between px-4 py-5 sm:px-6">
        <Link href="/"><BrimLogo /></Link>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <Link href="/app" className="text-xs text-[#525252] hover:underline dark:text-[#A1A1A6]">
            Skip to dashboard
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pb-16 pt-4 sm:px-6">
        {/* Horizontal 3-Step Indicator */}
        <ol className="mb-8 flex items-center justify-between border-b border-black/10 pb-4 text-xs dark:border-white/10">
          {[
            { num: 1, label: "1. Company" },
            { num: 2, label: "2. Key Custody" },
            { num: 3, label: "3. First API Key" },
          ].map((s) => {
            const done = step > s.num;
            const active = step === s.num;
            return (
              <li
                key={s.num}
                className={`flex items-center gap-1.5 font-medium ${
                  active
                    ? "text-[#171717] dark:text-[#EDEDED]"
                    : done
                      ? "text-[#10B981]"
                      : "text-[#737373] dark:text-[#85858B]"
                }`}
              >
                {done && <Check className="h-3.5 w-3.5" />}
                <span>{s.label}</span>
              </li>
            );
          })}
        </ol>

        {error && (
          <div role="alert" className="mb-5 rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-2.5 text-xs text-[#EF4444]">
            {error}
          </div>
        )}

        {step === 1 && (
          <form onSubmit={handleStep1} className="poly-chamfer border border-black/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#16171A]">
            <h1 className="text-xl font-medium">Name your company</h1>
            <p className="mt-1 text-sm text-[#525252] dark:text-[#A1A1A6]">
              Your team will share API budgets, Virtual Keys, and spike reports here.
            </p>
            <div className="mt-5">
              <label htmlFor="onboard-company" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                Company Name
              </label>
              <input
                id="onboard-company"
                required
                minLength={2}
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                placeholder="Acme Robotics"
                className="mt-1.5 h-10 w-full rounded-lg border border-black/15 bg-[#FAFAFA] px-3 text-sm outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E0F11]"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="mt-6 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#171717] text-sm font-medium text-white dark:bg-[#EDEDED] dark:text-[#0E0F11]"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Continue
            </button>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={handleStep2} className="poly-chamfer border border-black/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#16171A]">
            <h1 className="text-xl font-medium">Select your custody architecture</h1>
            <p className="mt-1 text-sm text-[#525252] dark:text-[#A1A1A6]">
              Decide how Brim accesses upstream LLM providers for {activeCompany?.name || "your company"}.
            </p>

            <div className="mt-5 space-y-2.5">
              {CUSTODY_CARDS.map((card) => {
                const selected = custodyMode === card.mode;
                return (
                  <button
                    key={card.mode}
                    type="button"
                    onClick={() => setCustodyMode(card.mode)}
                    className={`flex w-full items-start justify-between rounded-xl border p-4 text-left transition-colors ${
                      selected
                        ? "border-[#10B981] bg-[#10B981]/5"
                        : "border-black/10 bg-[#FAFAFA] dark:border-white/10 dark:bg-[#0E0F11]"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2 text-sm font-medium">
                        {card.mode === "ZERO_CUSTODY" ? (
                          <KeyRound className="h-4 w-4 text-[#10B981]" />
                        ) : card.mode === "ENVELOPE_VAULT" ? (
                          <Lock className="h-4 w-4 text-[#10B981]" />
                        ) : (
                          <ShieldCheck className="h-4 w-4 text-[#10B981]" />
                        )}
                        <span>{card.title}</span>
                      </div>
                      <p className="mt-1 text-xs text-[#525252] dark:text-[#A1A1A6]">{card.subtitle}</p>
                    </div>
                    {card.badge && (
                      <span className="rounded border border-black/10 px-2 py-0.5 text-[10px] font-medium dark:border-white/15">
                        {card.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {custodyMode === "ENVELOPE_VAULT" && (
              <div className="mt-5 grid grid-cols-1 gap-3 border-t border-black/10 pt-5 dark:border-white/10 sm:grid-cols-3">
                <div>
                  <label htmlFor="onboard-provider" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                    Provider
                  </label>
                  <select
                    id="onboard-provider"
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border border-black/15 bg-[#FAFAFA] px-2.5 text-sm dark:border-white/10 dark:bg-[#0E0F11]"
                  >
                    <option value="openai">OpenAI</option>
                    <option value="anthropic">Anthropic</option>
                    <option value="gemini">Gemini</option>
                    <option value="mock">Mock LLM</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="onboard-secret" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                    Upstream API Key
                  </label>
                  <input
                    id="onboard-secret"
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder="sk-..."
                    className="mt-1 h-10 w-full rounded-lg border border-black/15 bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-white/10 dark:bg-[#0E0F11]"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={busy}
              className="mt-6 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#171717] text-sm font-medium text-white dark:bg-[#EDEDED] dark:text-[#0E0F11]"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Continue
            </button>
          </form>
        )}

        {step === 3 && !mintedKey && (
          <form onSubmit={handleStep3} className="poly-chamfer border border-black/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-[#16171A]">
            <h1 className="text-xl font-medium">Mint your first API key</h1>
            <p className="mt-1 text-sm text-[#525252] dark:text-[#A1A1A6]">
              Set a hard daily budget and arm Brim&apos;s Loop Breaker (6 calls / 20s).
            </p>
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <label htmlFor="onboard-vk" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                  Key Name
                </label>
                <input
                  id="onboard-vk"
                  value={vkName}
                  onChange={(e) => setVkName(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-black/15 bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-white/10 dark:bg-[#0E0F11]"
                />
              </div>
              <div>
                <label htmlFor="onboard-cap" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                  Daily Cap (USD)
                </label>
                <input
                  id="onboard-cap"
                  type="number"
                  min="1"
                  value={dailyCap}
                  onChange={(e) => setDailyCap(e.target.value)}
                  className="mt-1 h-10 w-full rounded-lg border border-black/15 bg-[#FAFAFA] px-3 font-mono-tabular text-sm dark:border-white/10 dark:bg-[#0E0F11]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="mt-6 inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#10B981] text-sm font-medium text-[#0E0F11]"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Key &amp; Generate Snippet
            </button>
          </form>
        )}

        {step === 3 && mintedKey && (
          <div className="space-y-4">
            <QuickstartCard virtualKey={mintedKey} custodyMode={custodyMode} proxyBaseUrl={proxyBaseUrl} />
            <Link
              href="/app"
              className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#171717] text-sm font-medium text-white dark:bg-[#EDEDED] dark:text-[#0E0F11]"
            >
              Open Overview Dashboard
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <SessionProvider requireAuth>
      <OnboardingWizardInner />
    </SessionProvider>
  );
}
