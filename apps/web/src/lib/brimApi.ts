export type CustodyMode = "ZERO_CUSTODY" | "ENVELOPE_VAULT" | "BYOC_SELF_HOSTED";

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
}

export interface CompanyRecord {
  id: string;
  slug: string;
  name: string;
  custody_mode: CustodyMode;
  role?: string;
}

export interface AuthSessionPayload {
  access_token?: string;
  user: UserProfile;
  active_tenant_id: string | null;
  role?: string;
  companies: CompanyRecord[];
}

export interface TeamMember {
  user_id: string;
  email: string;
  role: string;
}

export interface VaultKeySummary {
  id: string;
  provider: string;
  label: string;
  masked_preview: string;
  is_active: boolean;
}

export interface VirtualKeySummary {
  id: string;
  name: string;
  key_prefix: string;
  daily_cap_microcents: number;
  monthly_cap_microcents: number;
  loop_max_repeats: number;
  loop_window_seconds: number;
  semantic_cache_enabled: boolean;
  fail_open_recommended: boolean;
  is_revoked: boolean;
}

export interface UsageEventItem {
  id: string;
  virtual_key_id: string;
  provider: string;
  model: string;
  cache_status: string;
  guardrail_action: string;
  prompt_tokens: number;
  completion_tokens: number;
  cost_microcents: number;
  saved_microcents: number;
  gateway_overhead_ms: number;
  created_at?: string;
}

export interface UsageSummaryRow {
  group: string;
  request_count: number;
  cache_hit_count: number;
  total_cost_microcents: number;
  total_saved_microcents: number;
}

export interface RagInvestigationResult {
  status: "VERIFIED" | "INSUFFICIENT_TELEMETRY";
  answer: string;
  citations: Array<{ chunk_id: string; source_ref?: string; quote: string }>;
}

const BASE = "/api/brim";

function makeIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function apiFetch<T>(path: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (options.method && options.method.toUpperCase() === "POST" && !headers.has("Idempotency-Key") && path.startsWith("/api/v1/")) {
    headers.set("Idempotency-Key", makeIdempotencyKey());
  }

  const res = await fetch(`${BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = (await res.json()) as { detail?: string; title?: string };
      detail = err.detail || err.title || detail;
    } catch {
      // ignore non-json errors
    }
    throw new Error(detail);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export async function issueDevToken(email: string, role = "OWNER", tenantId?: string): Promise<string> {
  const res = await apiFetch<{ access_token: string }>("/dev/token", {
    method: "POST",
    body: JSON.stringify({ email, role, tenant_id: tenantId ?? null }),
  });
  return res.access_token;
}

export async function createWorkspace(
  token: string,
  payload: { slug: string; name: string; custody_mode: CustodyMode },
): Promise<TenantRecord> {
  return apiFetch<TenantRecord>("/api/v1/tenants", { method: "POST", body: JSON.stringify(payload) }, token);
}

export async function storeVaultKey(
  token: string,
  payload: { provider: string; label: string; api_key: string; custom_base_url?: string | null },
): Promise<VaultKeySummary> {
  return apiFetch<VaultKeySummary>("/api/v1/vault/keys", { method: "POST", body: JSON.stringify(payload) }, token);
}

export async function listVaultKeys(token: string): Promise<VaultKeySummary[]> {
  return apiFetch<VaultKeySummary[]>("/api/v1/vault/keys", { method: "GET" }, token);
}

export async function createVirtualKey(
  token: string,
  payload: {
    name: string;
    daily_cap_microcents: number;
    monthly_cap_microcents: number;
    loop_max_repeats: number;
    loop_window_seconds: number;
    semantic_cache_enabled: boolean;
    fail_open_recommended: boolean;
    vault_key_id: string;
    model: string;
  },
): Promise<{ id: string; name: string; virtual_key: string; key_prefix: string }> {
  const { vault_key_id, model, ...rest } = payload;
  return apiFetch(
    "/api/v1/virtual-keys",
    {
      method: "POST",
      body: JSON.stringify({
        ...rest,
        routing_policy: {
          mode: "balanced",
          primary: { vault_key_id, model },
          fallbacks: [],
        },
      }),
    },
    token,
  );
}

export async function listVirtualKeys(token: string): Promise<VirtualKeySummary[]> {
  return apiFetch<VirtualKeySummary[]>("/api/v1/virtual-keys", { method: "GET" }, token);
}

export async function revokeVirtualKey(token: string, vkId: string): Promise<void> {
  await apiFetch(`/api/v1/virtual-keys/${vkId}/revoke`, { method: "POST" }, token);
}

export async function fetchUsageEvents(token: string, limit = 25): Promise<{ events: UsageEventItem[] }> {
  return apiFetch<{ events: UsageEventItem[] }>(`/api/v1/usage/events?limit=${limit}`, { method: "GET" }, token);
}

export async function fetchUsageSummary(
  token: string,
  groupBy: "virtual_key" | "model" | "day" = "virtual_key",
): Promise<{ rollups: UsageSummaryRow[] }> {
  return apiFetch<{ rollups: UsageSummaryRow[] }>(`/api/v1/usage/summary?group_by=${groupBy}`, { method: "GET" }, token);
}

export async function indexRagContext(
  token: string,
  payload: { source_type: "ARCH_DOC" | "PR_DEPLOY" | "ANOMALY_SUMMARY"; source_ref: string; content: string },
): Promise<{ chunk_id: string; source_ref: string }> {
  return apiFetch("/api/v1/rag/docs", { method: "POST", body: JSON.stringify(payload) }, token);
}

export async function investigateSpike(token: string, question: string): Promise<RagInvestigationResult> {
  return apiFetch("/api/v1/rag/investigate", { method: "POST", body: JSON.stringify({ question, time_window_hours: 24 }) }, token);
}

export function formatMicrocentsUsd(microcents: number): string {
  const usd = microcents / 100_000_000;
  return `$${usd.toFixed(2)}`;
}
