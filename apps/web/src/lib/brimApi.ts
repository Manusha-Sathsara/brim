export type CustodyMode = "ZERO_CUSTODY" | "ENVELOPE_VAULT" | "BYOC_SELF_HOSTED";

export type MemberRole = "OWNER" | "ADMIN" | "FINOPS" | "DEVELOPER" | "AUDITOR";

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
  payload_retention_enabled?: boolean;
  role?: MemberRole | string;
}

export interface AuthSessionPayload {
  access_token?: string;
  user: UserProfile;
  active_tenant_id: string | null;
  role?: MemberRole | string;
  companies: CompanyRecord[];
  exp?: number;
}

export interface TeamMember {
  user_id: string;
  full_name?: string;
  email: string;
  role: MemberRole | string;
  status?: "ACTIVE" | "INVITED";
}

export interface VaultKeySummary {
  id: string;
  provider: string;
  label: string;
  masked_preview: string;
  custom_base_url?: string | null;
  is_active: boolean;
}

export interface RoutingPolicy {
  mode: "balanced" | "economy" | "flagship";
  primary: { vault_key_id: string; model: string };
  economy?: { vault_key_id: string; model: string } | null;
  fallbacks: Array<{ vault_key_id: string; model: string; trigger_on: Array<"429" | "5xx" | "timeout"> }>;
}

export interface VirtualKeySummary {
  id: string;
  name: string;
  key_prefix: string;
  daily_cap_microcents: number;
  monthly_cap_microcents: number;
  rpm_limit?: number;
  tpm_limit?: number;
  loop_max_repeats: number;
  loop_window_seconds: number;
  semantic_cache_enabled: boolean;
  cache_ttl_seconds?: number;
  fail_open_recommended: boolean;
  routing_policy?: RoutingPolicy;
  is_revoked: boolean;
  expires_at?: string | null;
  rotated_at?: string | null;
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

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const BASE = "/api/brim";
const SYNC_CHANNEL = "brim_session_sync";

export type SessionSyncEvent = "LOGIN" | "LOGOUT" | "COMPANY_SWITCH" | "PROFILE_UPDATE" | "COMPANIES_CHANGE";

export function broadcastSessionSync(type: SessionSyncEvent): void {
  if (typeof window === "undefined") return;
  try {
    if ("BroadcastChannel" in window) {
      const ch = new BroadcastChannel(SYNC_CHANNEL);
      ch.postMessage({ type, ts: Date.now() });
      ch.close();
    }
    window.localStorage.setItem("brim_session_evt", `${type}:${Date.now()}`);
  } catch {
    // ignore storage errors in private contexts
  }
}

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
  if (
    options.method &&
    options.method.toUpperCase() === "POST" &&
    !headers.has("Idempotency-Key") &&
    path.startsWith("/api/v1/") &&
    !path.startsWith("/api/v1/auth/")
  ) {
    headers.set("Idempotency-Key", makeIdempotencyKey());
  }

  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers,
    credentials: "include",
    cache: "no-store",
  });
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = (await res.json()) as { detail?: string; title?: string };
      detail = err.detail || err.title || detail;
    } catch {
      // ignore non-json errors
    }
    throw new ApiError(detail, res.status);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

export async function registerUser(payload: {
  full_name: string;
  email: string;
  password: string;
  company_name?: string;
  custody_mode?: CustodyMode;
}): Promise<AuthSessionPayload> {
  const res = await apiFetch<AuthSessionPayload>("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  broadcastSessionSync("LOGIN");
  return res;
}

export async function loginUser(payload: {
  email: string;
  password: string;
  tenant_id?: string;
}): Promise<AuthSessionPayload> {
  const res = await apiFetch<AuthSessionPayload>("/api/v1/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  broadcastSessionSync("LOGIN");
  return res;
}

export async function refreshSession(token?: string | null): Promise<AuthSessionPayload> {
  return apiFetch<AuthSessionPayload>("/api/v1/auth/refresh", { method: "POST" }, token);
}

export async function logoutUser(): Promise<void> {
  await apiFetch("/api/v1/auth/logout", { method: "POST" });
  broadcastSessionSync("LOGOUT");
}

export async function logoutAllSessions(): Promise<void> {
  await apiFetch("/api/v1/auth/logout-all", { method: "POST" });
  broadcastSessionSync("LOGOUT");
}

export async function fetchMe(token?: string | null): Promise<AuthSessionPayload> {
  return apiFetch<AuthSessionPayload>("/api/v1/auth/me", { method: "GET" }, token);
}

export async function updateProfile(
  payload: { full_name?: string; email?: string; current_password?: string },
  token?: string | null,
): Promise<AuthSessionPayload> {
  const res = await apiFetch<AuthSessionPayload>(
    "/api/v1/auth/me",
    { method: "PATCH", body: JSON.stringify(payload) },
    token,
  );
  broadcastSessionSync("PROFILE_UPDATE");
  return res;
}

export async function listMyInvites(
  token?: string | null,
): Promise<Array<{ tenant_id: string; company_name: string; role: string }>> {
  return apiFetch<Array<{ tenant_id: string; company_name: string; role: string }>>(
    "/api/v1/tenants/my-invites",
    { method: "GET" },
    token,
  );
}

export async function acceptTeamInvite(tenantId: string, token?: string | null): Promise<void> {
  await apiFetch("/api/v1/tenants/invites/accept", { method: "POST", body: JSON.stringify({ tenant_id: tenantId }) }, token);
  broadcastSessionSync("COMPANIES_CHANGE");
}

export async function changePassword(
  payload: { current_password: string; new_password: string },
  token?: string | null,
): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>(
    "/api/v1/auth/change-password",
    { method: "POST", body: JSON.stringify(payload) },
    token,
  );
}

export async function switchCompany(tenantId: string, token?: string | null): Promise<AuthSessionPayload> {
  const res = await apiFetch<AuthSessionPayload>(
    "/api/v1/auth/switch-company",
    { method: "POST", body: JSON.stringify({ tenant_id: tenantId }) },
    token,
  );
  broadcastSessionSync("COMPANY_SWITCH");
  return res;
}

export async function createCompany(
  payload: { name: string; slug?: string; custody_mode: CustodyMode },
  token?: string | null,
): Promise<CompanyRecord> {
  const res = await apiFetch<CompanyRecord>("/api/v1/tenants", { method: "POST", body: JSON.stringify(payload) }, token);
  broadcastSessionSync("COMPANIES_CHANGE");
  return res;
}

export async function updateCurrentCompany(
  payload: { name?: string; custody_mode?: CustodyMode; payload_retention_enabled?: boolean },
  token?: string | null,
): Promise<CompanyRecord> {
  const res = await apiFetch<CompanyRecord>(
    "/api/v1/tenants/current",
    { method: "PATCH", body: JSON.stringify(payload) },
    token,
  );
  broadcastSessionSync("COMPANIES_CHANGE");
  return res;
}

export async function deleteCurrentCompany(token?: string | null): Promise<void> {
  await apiFetch("/api/v1/tenants/current", { method: "DELETE" }, token);
  broadcastSessionSync("COMPANIES_CHANGE");
}

export async function listCompanies(token?: string | null): Promise<CompanyRecord[]> {
  return apiFetch<CompanyRecord[]>("/api/v1/tenants", { method: "GET" }, token);
}

export async function listTeamMembers(token?: string | null): Promise<TeamMember[]> {
  return apiFetch<TeamMember[]>("/api/v1/tenants/members", { method: "GET" }, token);
}

export async function inviteTeamMember(
  payload: { email: string; role: string },
  token?: string | null,
): Promise<TeamMember> {
  return apiFetch<TeamMember>("/api/v1/tenants/members", { method: "POST", body: JSON.stringify(payload) }, token);
}

export async function updateTeamMemberRole(
  userId: string,
  role: MemberRole,
  token?: string | null,
): Promise<TeamMember> {
  return apiFetch<TeamMember>(
    `/api/v1/tenants/members/${encodeURIComponent(userId)}`,
    { method: "PATCH", body: JSON.stringify({ role }) },
    token,
  );
}

export async function removeTeamMember(userId: string, token?: string | null): Promise<void> {
  await apiFetch(`/api/v1/tenants/members/${encodeURIComponent(userId)}`, { method: "DELETE" }, token);
}

export async function storeVaultKey(
  token: string | null | undefined,
  payload: { provider: string; label: string; api_key: string; custom_base_url?: string | null },
): Promise<VaultKeySummary> {
  return apiFetch<VaultKeySummary>("/api/v1/vault/keys", { method: "POST", body: JSON.stringify(payload) }, token);
}

export async function listVaultKeys(token?: string | null): Promise<VaultKeySummary[]> {
  return apiFetch<VaultKeySummary[]>("/api/v1/vault/keys", { method: "GET" }, token);
}

export async function updateVaultKey(
  keyId: string,
  payload: { label?: string; api_key?: string; custom_base_url?: string | null },
  token?: string | null,
): Promise<VaultKeySummary> {
  return apiFetch<VaultKeySummary>(
    `/api/v1/vault/keys/${encodeURIComponent(keyId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    token,
  );
}

export async function deleteVaultKey(keyId: string, token?: string | null): Promise<void> {
  await apiFetch(`/api/v1/vault/keys/${encodeURIComponent(keyId)}`, { method: "DELETE" }, token);
}

export async function createVirtualKey(
  token: string | null | undefined,
  payload: {
    name: string;
    daily_cap_microcents: number;
    monthly_cap_microcents: number;
    rpm_limit?: number;
    tpm_limit?: number;
    loop_max_repeats: number;
    loop_window_seconds: number;
    semantic_cache_enabled: boolean;
    cache_ttl_seconds?: number;
    fail_open_recommended: boolean;
    expires_at?: string | null;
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

export async function listVirtualKeys(token?: string | null): Promise<VirtualKeySummary[]> {
  return apiFetch<VirtualKeySummary[]>("/api/v1/virtual-keys", { method: "GET" }, token);
}

export async function updateVirtualKey(
  vkId: string,
  payload: Partial<{
    name: string;
    daily_cap_microcents: number;
    monthly_cap_microcents: number;
    rpm_limit: number;
    tpm_limit: number;
    loop_max_repeats: number;
    loop_window_seconds: number;
    semantic_cache_enabled: boolean;
    cache_ttl_seconds: number;
    fail_open_recommended: boolean;
    expires_at: string | null;
    is_revoked: boolean;
  }>,
  token?: string | null,
): Promise<VirtualKeySummary> {
  return apiFetch<VirtualKeySummary>(
    `/api/v1/virtual-keys/${encodeURIComponent(vkId)}`,
    { method: "PATCH", body: JSON.stringify(payload) },
    token,
  );
}

export async function rotateVirtualKey(
  vkId: string,
  token?: string | null,
): Promise<VirtualKeySummary & { virtual_key: string }> {
  return apiFetch<VirtualKeySummary & { virtual_key: string }>(
    `/api/v1/virtual-keys/${encodeURIComponent(vkId)}/rotate`,
    { method: "POST" },
    token,
  );
}

export async function revokeVirtualKey(token: string | null | undefined, vkId: string): Promise<void> {
  await apiFetch(`/api/v1/virtual-keys/${encodeURIComponent(vkId)}/revoke`, { method: "POST" }, token);
}

export async function deleteVirtualKey(vkId: string, token?: string | null): Promise<void> {
  await apiFetch(`/api/v1/virtual-keys/${encodeURIComponent(vkId)}`, { method: "DELETE" }, token);
}

export async function fetchUsageEvents(token?: string | null, limit = 50): Promise<{ events: UsageEventItem[] }> {
  return apiFetch<{ events: UsageEventItem[] }>(`/api/v1/usage/events?limit=${limit}`, { method: "GET" }, token);
}

export async function fetchUsageSummary(
  token?: string | null,
  groupBy: "virtual_key" | "model" | "day" = "virtual_key",
): Promise<{ rollups: UsageSummaryRow[] }> {
  return apiFetch<{ rollups: UsageSummaryRow[] }>(`/api/v1/usage/summary?group_by=${groupBy}`, { method: "GET" }, token);
}

export async function indexRagContext(
  token: string | null | undefined,
  payload: { source_type: "ARCH_DOC" | "PR_DEPLOY" | "ANOMALY_SUMMARY"; source_ref: string; content: string },
): Promise<{ chunk_id: string; source_ref: string }> {
  return apiFetch("/api/v1/rag/docs", { method: "POST", body: JSON.stringify(payload) }, token);
}

export async function investigateSpike(
  token: string | null | undefined,
  question: string,
): Promise<RagInvestigationResult> {
  return apiFetch("/api/v1/rag/investigate", { method: "POST", body: JSON.stringify({ question, time_window_hours: 24 }) }, token);
}

export function formatMicrocentsUsd(microcents: number): string {
  const usd = microcents / 100_000_000;
  return `$${usd.toFixed(2)}`;
}
