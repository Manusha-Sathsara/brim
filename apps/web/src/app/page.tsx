import { LandingPage } from "@/components/landing/LandingPage";
import { PageLoader } from "@/components/PageLoader";

import { useState } from "react";
import { BrimLogo } from "@/components/BrimLogo";
import { BrimMeter } from "@/components/BrimMeter";
import { KpiStrip } from "@/components/KpiStrip";
import { QuickstartCard } from "@/components/QuickstartCard";
import { SpikeInvestigator } from "@/components/SpikeInvestigator";
import { TelemetryFeed } from "@/components/TelemetryFeed";
import {
  createVirtualKey,
  createWorkspace,
  CustodyMode,
  fetchUsageEvents,
  fetchUsageSummary,
  issueDevToken,
  listVaultKeys,
  listVirtualKeys,
  revokeVirtualKey,
  storeVaultKey,
  TenantRecord,
  UsageEventItem,
  UsageSummaryRow,
  VaultKeySummary,
  VirtualKeySummary,
} from "@/lib/brimApi";

const CUSTODY_MODES: Array<{ mode: CustodyMode; title: string; summary: string }> = [
  {
    mode: "ZERO_CUSTODY",
    title: "Zero-Custody Pass-Through",
    summary: "Brim never stores upstream sk-... keys; forwarded via X-Upstream-Authorization in RAM only.",
  },
  {
    mode: "ENVELOPE_VAULT",
    title: "Envelope Vault (RSA-OAEP + AES-GCM)",
    summary: "Control plane wraps DEKs with KEK public key; only proxy-gateway unwraps in RAM.",
  },
  {
    mode: "BYOC_SELF_HOSTED",
    title: "Self-Hosted BYOC Proxy",
    summary: "Run Brim proxy container inside your own VPC; only metadata hashes leave your network.",
  },
];

export default function BrimDashboardPage() {
  const proxyBaseUrl = process.env.NEXT_PUBLIC_PROXY_BASE_URL || "http://localhost/v1";

  const [token, setToken] = useState<string | null>(null);
  const [tenant, setTenant] = useState<TenantRecord | null>(null);
  const [custodyMode, setCustodyMode] = useState<CustodyMode>("ENVELOPE_VAULT");
  const [slug, setSlug] = useState("acme-labs");
  const [workspaceName, setWorkspaceName] = useState("Acme AI");

  const [vaultProvider, setVaultProvider] = useState("openai");
  const [vaultLabel, setVaultLabel] = useState("openai-primary");
  const [vaultSecret, setVaultSecret] = useState("");
  const [vaultKeys, setVaultKeys] = useState<VaultKeySummary[]>([]);

  const [vkName, setVkName] = useState("support-bot-prod");
  const [dailyCapUsd, setDailyCapUsd] = useState("50");
  const [loopMaxRepeats, setLoopMaxRepeats] = useState("6");
  const [semanticCacheEnabled, setSemanticCacheEnabled] = useState(true);
  const [failOpenEnabled, setFailOpenEnabled] = useState(true);
  const [virtualKeys, setVirtualKeys] = useState<VirtualKeySummary[]>([]);
  const [rawVirtualKey, setRawVirtualKey] = useState("");

  const [events, setEvents] = useState<UsageEventItem[]>([]);
  const [summary, setSummary] = useState<UsageSummaryRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refreshTelemetry = async (activeToken: string) => {
    const [vkRes, evRes, sumRes] = await Promise.all([
      listVirtualKeys(activeToken),
      fetchUsageEvents(activeToken),
      fetchUsageSummary(activeToken, "virtual_key"),
    ]);
    setVirtualKeys(vkRes);
    setEvents(evRes.events);
    setSummary(sumRes.rollups);
  };

  const handleCreateWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const bootstrapToken = await issueDevToken("cto@brim.dev", "OWNER");
      const created = await createWorkspace(bootstrapToken, {
        slug: slug.trim(),
        name: workspaceName.trim(),
        custody_mode: custodyMode,
      });
      const scopedToken = await issueDevToken("cto@brim.dev", "OWNER", created.id);
      setToken(scopedToken);
      setTenant(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create workspace");
    } finally {
      setBusy(false);
    }
  };

  const handleStoreVaultKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !vaultSecret.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await storeVaultKey(token, {
        provider: vaultProvider,
        label: vaultLabel.trim(),
        api_key: vaultSecret.trim(),
      });
      setVaultSecret("");
      setVaultKeys(await listVaultKeys(token));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to store vault key");
    } finally {
      setBusy(false);
    }
  };

  const handleMintVirtualKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || vaultKeys.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      const dailyMicrocents = Math.round(Number(dailyCapUsd || "50") * 100_000_000);
      const minted = await createVirtualKey(token, {
        name: vkName.trim(),
        daily_cap_microcents: dailyMicrocents,
        monthly_cap_microcents: dailyMicrocents * 20,
        loop_max_repeats: Number(loopMaxRepeats || "6"),
        loop_window_seconds: 20,
        semantic_cache_enabled: semanticCacheEnabled,
        fail_open_recommended: failOpenEnabled,
        vault_key_id: vaultKeys[0].id,
        model: "gpt-4o-mini",
      });
      setRawVirtualKey(minted.virtual_key);
      await refreshTelemetry(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to mint virtual key");
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (vkId: string) => {
    if (!token) return;
    setError(null);
    try {
      await revokeVirtualKey(token, vkId);
      await refreshTelemetry(token);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to revoke virtual key");
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0F14]">
      <header className="border-b border-[#243040] bg-[#121821]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <BrimLogo />
          <div className="flex items-center gap-3">
            {tenant ? (
              <span
                data-testid="active-workspace-badge"
                className="rounded border border-[#10B981]/40 bg-[#10B981]/10 px-3 py-1 font-mono-tabular text-xs text-[#10B981]"
              >
                {tenant.slug} · {tenant.custody_mode}
              </span>
            ) : (
              <span className="rounded border border-[#243040] bg-[#0B0F14] px-3 py-1 text-xs text-[#94A3B8]">
                No active workspace
              </span>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-6">
        <KpiStrip events={events} summary={summary} />

        {error && (
          <div role="alert" className="rounded-lg border border-[#EF4444]/50 bg-[#EF4444]/10 px-4 py-3 text-xs text-[#EF4444]">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Column: Flow 1 Onboarding + Custody + Virtual Key Minter */}
          <div className="space-y-6 lg:col-span-5">
            <section className="rounded-lg border border-[#243040] bg-[#121821] p-5">
              <h2 className="text-sm font-semibold text-[#F1F5F9]">1. Workspace &amp; Key Custody</h2>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                Choose how Brim handles your upstream LLM credentials
              </p>

              <form onSubmit={handleCreateWorkspace} className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ws-slug" className="block text-[11px] font-medium text-[#94A3B8]">
                      Workspace Slug
                    </label>
                    <input
                      id="ws-slug"
                      value={slug}
                      onChange={(e) => setSlug(e.target.value)}
                      className="mt-1 w-full rounded border border-[#243040] bg-[#0B0F14] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F1F5F9] focus:border-[#10B981] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label htmlFor="ws-name" className="block text-[11px] font-medium text-[#94A3B8]">
                      Workspace Name
                    </label>
                    <input
                      id="ws-name"
                      value={workspaceName}
                      onChange={(e) => setWorkspaceName(e.target.value)}
                      className="mt-1 w-full rounded border border-[#243040] bg-[#0B0F14] px-2.5 py-1.5 text-xs text-[#F1F5F9] focus:border-[#10B981] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  {CUSTODY_MODES.map((item) => {
                    const selected = custodyMode === item.mode;
                    return (
                      <button
                        key={item.mode}
                        type="button"
                        onClick={() => setCustodyMode(item.mode)}
                        className={`w-full rounded border p-3 text-left transition-colors ${
                          selected
                            ? "border-[#10B981] bg-[#10B981]/10"
                            : "border-[#243040] bg-[#0B0F14] hover:border-[#94A3B8]/50"
                        }`}
                      >
                        <div className="text-xs font-semibold text-[#F1F5F9]">{item.title}</div>
                        <div className="mt-0.5 text-[11px] text-[#94A3B8]">{item.summary}</div>
                      </button>
                    );
                  })}
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#0B0F14] hover:bg-[#10B981]/90 disabled:opacity-40"
                >
                  Create Workspace
                </button>
              </form>
            </section>

            <section className="rounded-lg border border-[#243040] bg-[#121821] p-5">
              <h2 className="text-sm font-semibold text-[#F1F5F9]">2. Envelope Vault Key</h2>
              <p className="mt-0.5 text-xs text-[#94A3B8]">
                Plaintext keys are wrapped immediately and never returned by any GET API
              </p>

              <form onSubmit={handleStoreVaultKey} className="mt-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="vault-provider" className="block text-[11px] font-medium text-[#94A3B8]">
                      Provider
                    </label>
                    <select
                      id="vault-provider"
                      value={vaultProvider}
                      onChange={(e) => setVaultProvider(e.target.value)}
                      className="mt-1 w-full rounded border border-[#243040] bg-[#0B0F14] px-2.5 py-1.5 text-xs text-[#F1F5F9]"
                    >
                      <option value="openai">OpenAI</option>
                      <option value="anthropic">Anthropic</option>
                      <option value="gemini">Gemini</option>
                      <option value="groq">Groq</option>
                      <option value="mock">Mock LLM</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="vault-label" className="block text-[11px] font-medium text-[#94A3B8]">
                      Key Label
                    </label>
                    <input
                      id="vault-label"
                      value={vaultLabel}
                      onChange={(e) => setVaultLabel(e.target.value)}
                      className="mt-1 w-full rounded border border-[#243040] bg-[#0B0F14] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F1F5F9]"
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="vault-secret" className="block text-[11px] font-medium text-[#94A3B8]">
                    Upstream API Key
                  </label>
                  <input
                    id="vault-secret"
                    type="password"
                    value={vaultSecret}
                    onChange={(e) => setVaultSecret(e.target.value)}
                    placeholder="sk-..."
                    className="mt-1 w-full rounded border border-[#243040] bg-[#0B0F14] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F1F5F9]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={!token || busy || custodyMode !== "ENVELOPE_VAULT" || !vaultSecret.trim()}
                  className="w-full rounded border border-[#243040] bg-[#1A222E] px-4 py-2 text-xs font-semibold text-[#F1F5F9] hover:border-[#10B981] disabled:opacity-40"
                >
                  Encrypt &amp; Store Key
                </button>
              </form>

              <div data-testid="vault-keys-list" className="mt-3 space-y-1.5">
                {vaultKeys.map((k) => (
                  <div
                    key={k.id}
                    className="flex items-center justify-between rounded border border-[#243040] bg-[#0B0F14] px-3 py-2 text-xs"
                  >
                    <span className="font-medium text-[#F1F5F9]">{k.label}</span>
                    <code className="font-mono-tabular text-[#10B981]">{k.masked_preview}</code>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-lg border border-[#243040] bg-[#121821] p-5">
              <h2 className="text-sm font-semibold text-[#F1F5F9]">3. Virtual Key &amp; Guardrails</h2>
              <form onSubmit={handleMintVirtualKey} className="mt-4 space-y-3">
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="col-span-2">
                    <label htmlFor="vk-name" className="block text-[11px] font-medium text-[#94A3B8]">
                      Virtual Key Name
                    </label>
                    <input
                      id="vk-name"
                      value={vkName}
                      onChange={(e) => setVkName(e.target.value)}
                      className="mt-1 w-full rounded border border-[#243040] bg-[#0B0F14] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F1F5F9]"
                    />
                  </div>
                  <div>
                    <label htmlFor="vk-cap" className="block text-[11px] font-medium text-[#94A3B8]">
                      Daily Cap (USD)
                    </label>
                    <input
                      id="vk-cap"
                      type="number"
                      min="1"
                      value={dailyCapUsd}
                      onChange={(e) => setDailyCapUsd(e.target.value)}
                      className="mt-1 w-full rounded border border-[#243040] bg-[#0B0F14] px-2.5 py-1.5 font-mono-tabular text-xs text-[#F1F5F9]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 text-xs text-[#94A3B8]">
                  <label className="flex items-center gap-1.5">
                    <span>Loop limit:</span>
                    <input
                      type="number"
                      min="2"
                      value={loopMaxRepeats}
                      onChange={(e) => setLoopMaxRepeats(e.target.value)}
                      className="w-12 rounded border border-[#243040] bg-[#0B0F14] px-1.5 py-0.5 font-mono-tabular text-xs text-[#F1F5F9]"
                    />
                    <span>/ 20s</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={semanticCacheEnabled}
                      onChange={(e) => setSemanticCacheEnabled(e.target.checked)}
                    />
                    <span>Semantic Cache</span>
                  </label>
                  <label className="flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={failOpenEnabled}
                      onChange={(e) => setFailOpenEnabled(e.target.checked)}
                    />
                    <span>Fail-Open</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={!token || vaultKeys.length === 0 || busy}
                  className="w-full rounded bg-[#10B981] px-4 py-2 text-xs font-semibold text-[#0B0F14] hover:bg-[#10B981]/90 disabled:opacity-40"
                >
                  Mint Virtual Key
                </button>
              </form>
            </section>
          </div>

          {/* Right Column: Brim Meter + Quickstart + RAG Spike Investigator + Telemetry */}
          <div className="space-y-6 lg:col-span-7">
            <BrimMeter
              virtualKeys={virtualKeys}
              events={events}
              summary={summary}
              onRevoke={handleRevoke}
            />
            <QuickstartCard
              virtualKey={rawVirtualKey}
              custodyMode={tenant?.custody_mode ?? custodyMode}
              proxyBaseUrl={proxyBaseUrl}
            />
            <SpikeInvestigator token={token} />
            <TelemetryFeed
              events={events}
              onRefresh={() => {
                if (token) void refreshTelemetry(token);
              }}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
