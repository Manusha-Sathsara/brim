"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { BrimMeter } from "@/components/BrimMeter";
import { QuickstartCard } from "@/components/QuickstartCard";
import { useBrimSession } from "@/components/app/SessionContext";
import {
  createVirtualKey,
  deleteVaultKey,
  deleteVirtualKey,
  fetchUsageEvents,
  fetchUsageSummary,
  listVaultKeys,
  listVirtualKeys,
  rotateVirtualKey,
  storeVaultKey,
  updateVirtualKey,
  UsageEventItem,
  UsageSummaryRow,
  VaultKeySummary,
  VirtualKeySummary,
} from "@/lib/brimApi";

export default function KeysPage() {
  const { activeCompany, activeTenantId } = useBrimSession();
  const proxyBaseUrl = process.env.NEXT_PUBLIC_PROXY_BASE_URL || "http://localhost:8000/v1";

  const [vaultKeys, setVaultKeys] = useState<VaultKeySummary[]>([]);
  const [virtualKeys, setVirtualKeys] = useState<VirtualKeySummary[]>([]);
  const [events, setEvents] = useState<UsageEventItem[]>([]);
  const [summary, setSummary] = useState<UsageSummaryRow[]>([]);
  const [rawVirtualKey, setRawVirtualKey] = useState("");

  const [provider, setProvider] = useState("openai");
  const [label, setLabel] = useState("openai-primary");
  const [apiKey, setApiKey] = useState("");
  const [customBaseUrl, setCustomBaseUrl] = useState("");

  const [selectedVaultId, setSelectedVaultId] = useState("");
  const [vkName, setVkName] = useState("support-bot-prod");
  const [modelName, setModelName] = useState("gpt-4o-mini");
  const [dailyCapUsd, setDailyCapUsd] = useState("50");
  const [monthlyCapUsd, setMonthlyCapUsd] = useState("1000");
  const [loopMax, setLoopMax] = useState("6");
  const [semanticCache, setSemanticCache] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    if (!activeTenantId) return;
    try {
      const [vaults, vks, evs, sum] = await Promise.all([
        listVaultKeys(),
        listVirtualKeys(),
        fetchUsageEvents(null, 25),
        fetchUsageSummary(null, "virtual_key"),
      ]);
      setVaultKeys(vaults);
      if (vaults.length > 0 && !vaults.some((v) => v.id === selectedVaultId)) {
        setSelectedVaultId(vaults[0].id);
      }
      setVirtualKeys(vks);
      setEvents(evs.events);
      setSummary(sum.rollups);
    } catch {
      // ignore if workspace is ZERO_CUSTODY without vault
    }
  }, [activeTenantId, selectedVaultId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleStoreVault = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await storeVaultKey(null, {
        provider,
        label: label.trim(),
        api_key: apiKey.trim(),
        custom_base_url: customBaseUrl.trim() || undefined,
      });
      setApiKey("");
      setCustomBaseUrl("");
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to store vault key");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteVault = async (keyId: string) => {
    setError(null);
    try {
      await deleteVaultKey(keyId);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove provider key");
    }
  };

  const handleMintVk = async (e: React.FormEvent) => {
    e.preventDefault();
    const vaultId = selectedVaultId || vaultKeys[0]?.id;
    if (!vaultId) return;
    setBusy(true);
    setError(null);
    try {
      const capMicro = Math.round(Number(dailyCapUsd || "50") * 100_000_000);
      const minted = await createVirtualKey(null, {
        name: vkName.trim(),
        daily_cap_microcents: capMicro,
        monthly_cap_microcents: capMicro * 20,
        loop_max_repeats: Number(loopMax || "6"),
        loop_window_seconds: 20,
        semantic_cache_enabled: true,
        fail_open_recommended: true,
        vault_key_id: vaultKeys[0].id,
        model: "gpt-4o-mini",
      });
      setRawVirtualKey(minted.virtual_key);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mint virtual key");
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (vkId: string) => {
    setError(null);
    try {
      await revokeVirtualKey(null, vkId);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke key");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">API Keys &amp; Guardrails</h1>
        <p className="mt-0.5 text-xs text-[#525252] dark:text-[#A1A1A6]">
          Manage wrapped provider keys, Virtual Key spend caps, and SDK snippets
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-2.5 text-xs text-[#EF4444]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#19191B]">
            <h2 className="text-sm font-medium">1. Upstream Provider Key</h2>
            <p className="mt-0.5 text-xs text-[#525252] dark:text-[#A1A1A6]">
              Encrypted before storage; never returned by any GET API
            </p>
            <form onSubmit={handleStoreVault} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="vk-provider" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                    Provider
                  </label>
                  <select
                    id="vk-provider"
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 text-xs dark:border-white/10 dark:bg-[#141415]"
                  >
                    <option value="openai">OpenAI</option>
                    <option value="anthropic">Anthropic</option>
                    <option value="gemini">Gemini</option>
                    <option value="groq">Groq</option>
                    <option value="mock">Mock LLM</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="vk-label" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                    Key Label
                  </label>
                  <input
                    id="vk-label"
                    value={label}
                    onChange={(e) => setLabel(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 font-mono-tabular text-xs dark:border-white/10 dark:bg-[#141415]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="vk-secret" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                  Upstream API Key
                </label>
                <input
                  id="vk-secret"
                  type="password"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="sk-..."
                  className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-3 font-mono-tabular text-xs dark:border-white/10 dark:bg-[#141415]"
                />
              </div>
              <button
                type="submit"
                disabled={busy || !apiKey.trim()}
                className="inline-flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-black/10 bg-[#F4F4F5] text-xs font-medium hover:border-[#10B981] disabled:opacity-40 dark:border-white/10 dark:bg-[#232325]"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Encrypt &amp; Store Key
              </button>
            </form>

            <div data-testid="vault-keys-list" className="mt-3 space-y-1.5">
              {vaultKeys.map((k) => (
                <div
                  key={k.id}
                  className="flex items-center justify-between rounded-lg border border-black/10 bg-[#FAFAFA] px-3 py-2 text-xs dark:border-white/10 dark:bg-[#141415]"
                >
                  <span className="font-medium">{k.label}</span>
                  <code className="font-mono-tabular text-[#10B981]">{k.masked_preview}</code>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#19191B]">
            <h2 className="text-sm font-medium">2. Mint Virtual Key</h2>
            <form onSubmit={handleMintVk} className="mt-4 space-y-3">
              <div className="grid grid-cols-3 gap-2.5">
                <div className="col-span-2">
                  <label htmlFor="mint-name" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                    Virtual Key Name
                  </label>
                  <input
                    id="mint-name"
                    value={vkName}
                    onChange={(e) => setVkName(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 font-mono-tabular text-xs dark:border-white/10 dark:bg-[#141415]"
                  />
                </div>
                <div>
                  <label htmlFor="mint-cap" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                    Daily Cap (USD)
                  </label>
                  <input
                    id="mint-cap"
                    type="number"
                    min="1"
                    value={dailyCapUsd}
                    onChange={(e) => setDailyCapUsd(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 font-mono-tabular text-xs dark:border-white/10 dark:bg-[#141415]"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2 text-xs text-[#525252] dark:text-[#A1A1A6]">
                <span>Loop limit:</span>
                <input
                  type="number"
                  min="2"
                  value={loopMax}
                  onChange={(e) => setLoopMax(e.target.value)}
                  className="w-14 rounded border border-black/10 bg-[#FAFAFA] px-2 py-0.5 font-mono-tabular text-xs dark:border-white/10 dark:bg-[#141415]"
                />
                <span>calls / 20s</span>
              </div>
              <button
                type="submit"
                disabled={busy || vaultKeys.length === 0}
                className="h-9 w-full rounded-lg bg-[#10B981] text-xs font-medium text-[#0E0F11] hover:bg-[#10B981]/90 disabled:opacity-40"
              >
                Mint Virtual Key
              </button>
            </form>
          </section>
        </div>

        <div className="space-y-6 lg:col-span-7">
          <BrimMeter virtualKeys={virtualKeys} events={events} summary={summary} onRevoke={handleRevoke} />
          <QuickstartCard
            virtualKey={rawVirtualKey}
            custodyMode={activeCompany?.custody_mode ?? "ENVELOPE_VAULT"}
            proxyBaseUrl={proxyBaseUrl}
          />
        </div>
      </div>
    </div>
  );
}
