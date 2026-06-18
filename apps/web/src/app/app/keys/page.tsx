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
      const dailyMicro = Math.round(Number(dailyCapUsd || "50") * 100_000_000);
      const monthlyMicro = Math.round(Number(monthlyCapUsd || "1000") * 100_000_000);
      const minted = await createVirtualKey(null, {
        name: vkName.trim(),
        daily_cap_microcents: dailyMicro,
        monthly_cap_microcents: monthlyMicro,
        loop_max_repeats: Number(loopMax || "6"),
        loop_window_seconds: 20,
        semantic_cache_enabled: semanticCache,
        fail_open_recommended: true,
        vault_key_id: vaultId,
        model: modelName.trim() || "gpt-4o-mini",
      });
      setRawVirtualKey(minted.virtual_key);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mint virtual key");
    } finally {
      setBusy(false);
    }
  };

  const handleEditVk = async (
    vkId: string,
    patch: { name: string; daily_cap_microcents: number; monthly_cap_microcents: number; loop_max_repeats: number },
  ) => {
    setError(null);
    try {
      await updateVirtualKey(vkId, patch);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update virtual key");
    }
  };

  const handleRotateVk = async (vkId: string) => {
    setError(null);
    try {
      const rotated = await rotateVirtualKey(vkId);
      setRawVirtualKey(rotated.virtual_key);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rotate virtual key");
    }
  };

  const handleRevokeToggle = async (vkId: string, nextRevoked = true) => {
    setError(null);
    try {
      await updateVirtualKey(vkId, { is_revoked: nextRevoked });
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update key state");
    }
  };

  const handleDeleteVk = async (vkId: string) => {
    setError(null);
    try {
      await deleteVirtualKey(vkId);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete virtual key");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">API Keys &amp; Guardrails</h1>
        <p className="mt-1 text-xs text-[#525252] dark:text-[#A1A1A6]">
          How it works: Seal your real OpenAI/Anthropic key once on the left, then mint safe app keys (brm_vk_…) with daily &amp; monthly spend limits on the right.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 rounded-2xl border border-black/10 bg-white/75 p-4 text-xs backdrop-blur-sm dark:border-white/10 dark:bg-[#16181D]/75 sm:grid-cols-3">
        <div>
          <span className="font-mono-tabular font-semibold text-[#10B981]">1. Real Provider Key</span>
          <p className="mt-0.5 text-[#525252] dark:text-[#A1A1A6]">Your sk-... key stays encrypted and is never returned to client apps.</p>
        </div>
        <div>
          <span className="font-mono-tabular font-semibold text-[#10B981]">2. Safe App Key (brm_vk_)</span>
          <p className="mt-0.5 text-[#525252] dark:text-[#A1A1A6]">Use these in bots &amp; repos with hard dollar limits and loop detection.</p>
        </div>
        <div>
          <span className="font-mono-tabular font-semibold text-[#10B981]">3. Instant Controls</span>
          <p className="mt-0.5 text-[#525252] dark:text-[#A1A1A6]">Edit caps live, rotate leaked keys cleanly, or pause spend in one click.</p>
        </div>
      </div>

      {activeCompany?.custody_mode === "ZERO_CUSTODY" && (
        <div className="rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/10 px-4 py-3 text-xs text-[#B45309] dark:text-[#FBBF24]">
          This workspace uses <strong>Zero-Custody</strong> mode: vault key storage is disabled. Pass your upstream key per request via <code className="font-mono-tabular">X-Upstream-Authorization</code> or switch custody mode on the Company &amp; Team page.
        </div>
      )}

      {error && (
        <div role="alert" className="rounded-xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-2.5 text-xs text-[#EF4444]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-5">
          <section className="rounded-2xl border border-black/10 bg-white/90 p-5 backdrop-blur-sm dark:border-white/10 dark:bg-[#16181D]/90">
            <h2 className="text-sm font-semibold">1. Upstream Provider Key</h2>
            <p className="mt-0.5 text-xs text-[#525252] dark:text-[#A1A1A6]">
              Encrypted before storage; never returned in plain text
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
                    className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 text-xs outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E1013]"
                  >
                    <option value="openai">OpenAI</option>
                    <option value="anthropic">Anthropic</option>
                    <option value="gemini">Google Gemini</option>
                    <option value="groq">Groq</option>
                    <option value="azure_openai">Azure OpenAI</option>
                    <option value="ollama">Self-Hosted Ollama</option>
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
                    className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 font-mono-tabular text-xs outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E1013]"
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
                  className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-3 font-mono-tabular text-xs outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E1013]"
                />
              </div>
              <div>
                <label htmlFor="vk-base-url" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                  Custom Base URL (optional, Azure/Ollama)
                </label>
                <input
                  id="vk-base-url"
                  value={customBaseUrl}
                  onChange={(e) => setCustomBaseUrl(e.target.value)}
                  placeholder="https://api.openai.com/v1"
                  className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-3 font-mono-tabular text-xs outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E1013]"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-black/15 bg-black/[0.04] text-xs font-semibold transition-colors hover:border-[#10B981]/50 dark:border-white/15 dark:bg-white/[0.06] disabled:opacity-50"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Save Provider Key
              </button>
            </form>

            <div data-testid="vault-keys-list" className="mt-4 space-y-2 border-t border-black/10 pt-3 dark:border-white/10">
              {vaultKeys.length === 0 ? (
                <p className="text-xs text-[#737373] dark:text-[#85858B]">No vault keys stored for {activeCompany?.name}.</p>
              ) : (
                vaultKeys.map((k) => (
                  <div key={k.id} className="flex items-center justify-between gap-2 rounded-lg bg-[#FAFAFA] px-3 py-2 text-xs dark:bg-[#0E1013]">
                    <div>
                      <span className="font-medium">{k.label}</span>
                      <span className="ml-2 font-mono-tabular text-[11px] text-[#737373]">{k.masked_preview}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono-tabular text-[11px] text-[#10B981]">{k.provider}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${k.label}`}
                        onClick={() => void handleDeleteVault(k.id)}
                        className="text-[#737373] transition-colors hover:text-[#EF4444]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </section>

          <section className="rounded-2xl border border-black/10 bg-white/90 p-5 backdrop-blur-sm dark:border-white/10 dark:bg-[#16181D]/90">
            <h2 className="text-sm font-semibold">2. Mint Virtual Key (brm_vk_…)</h2>
            <form onSubmit={handleMintVk} className="mt-4 space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="mint-vault" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                    Linked Vault Key
                  </label>
                  <select
                    id="mint-vault"
                    value={selectedVaultId}
                    onChange={(e) => setSelectedVaultId(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 text-xs outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E1013]"
                  >
                    {vaultKeys.length === 0 ? (
                      <option value="">Save a vault key first</option>
                    ) : (
                      vaultKeys.map((k) => (
                        <option key={k.id} value={k.id}>
                          {k.label} ({k.provider})
                        </option>
                      ))
                    )}
                  </select>
                </div>
                <div>
                  <label htmlFor="mint-model" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                    Target Model
                  </label>
                  <input
                    id="mint-model"
                    value={modelName}
                    onChange={(e) => setModelName(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 font-mono-tabular text-xs outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E1013]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="mint-name" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                  Key Name
                </label>
                <input
                  id="mint-name"
                  value={vkName}
                  onChange={(e) => setVkName(e.target.value)}
                  className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-3 text-xs outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E1013]"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="mint-cap" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                    Daily Cap ($)
                  </label>
                  <input
                    id="mint-cap"
                    type="number"
                    value={dailyCapUsd}
                    onChange={(e) => setDailyCapUsd(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 font-mono-tabular text-xs outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E1013]"
                  />
                </div>
                <div>
                  <label htmlFor="mint-mcap" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                    Monthly ($)
                  </label>
                  <input
                    id="mint-mcap"
                    type="number"
                    value={monthlyCapUsd}
                    onChange={(e) => setMonthlyCapUsd(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 font-mono-tabular text-xs outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E1013]"
                  />
                </div>
                <div>
                  <label htmlFor="mint-loop" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                    Max Repeats
                  </label>
                  <input
                    id="mint-loop"
                    type="number"
                    value={loopMax}
                    onChange={(e) => setLoopMax(e.target.value)}
                    className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 font-mono-tabular text-xs outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E1013]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#525252] dark:text-[#A1A1A6]">
                <input
                  type="checkbox"
                  checked={semanticCache}
                  onChange={(e) => setSemanticCache(e.target.checked)}
                  className="accent-[#10B981]"
                />
                Enable instant repeat-answer cache
              </label>

              <button
                type="submit"
                disabled={busy || vaultKeys.length === 0}
                className="flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-[#10B981] text-xs font-semibold text-[#0B0C0E] transition-all hover:bg-[#34D399] disabled:opacity-50"
              >
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Mint Virtual Key
              </button>
            </form>
          </section>
        </div>

        <div className="space-y-6 lg:col-span-7">
          <BrimMeter
            virtualKeys={virtualKeys}
            events={events}
            summary={summary}
            onEdit={handleEditVk}
            onRotate={handleRotateVk}
            onRevoke={(vkId, nextRevoked) => void handleRevokeToggle(vkId, nextRevoked)}
            onDelete={handleDeleteVk}
          />
          <QuickstartCard
            virtualKey={rawVirtualKey}
            custodyMode={activeCompany?.custody_mode || "ENVELOPE_VAULT"}
            proxyBaseUrl={proxyBaseUrl}
          />
        </div>
      </div>
    </div>
  );
}
