"use client";

import { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { useBrimSession } from "@/components/app/SessionContext";
import {
  acceptTeamInvite,
  CustodyMode,
  deleteCurrentCompany,
  inviteTeamMember,
  listMyInvites,
  listTeamMembers,
  MemberRole,
  removeTeamMember,
  TeamMember,
  updateCurrentCompany,
  updateTeamMemberRole,
} from "@/lib/brimApi";

export default function TeamPage() {
  const { activeCompany, activeTenantId, role: myRole, refresh } = useBrimSession();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [myInvites, setMyInvites] = useState<Array<{ tenant_id: string; company_name: string; role: string }>>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("DEVELOPER");

  const [companyName, setCompanyName] = useState("");
  const [custodyMode, setCustodyMode] = useState<CustodyMode>("ENVELOPE_VAULT");
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (activeCompany) {
      setCompanyName(activeCompany.name);
      setCustodyMode(activeCompany.custody_mode);
      setConfirmDelete(false);
    }
  }, [activeCompany]);

  const loadMembers = useCallback(async () => {
    try {
      const invs = await listMyInvites().catch(() => []);
      setMyInvites(invs);
      if (activeTenantId) {
        setMembers(await listTeamMembers());
      }
    } catch {
      // ignore
    }
  }, [activeTenantId]);

  const handleAcceptInvite = async (tenantId: string) => {
    setError(null);
    setStatus(null);
    try {
      await acceptTeamInvite(tenantId);
      await refresh();
      await loadMembers();
      setStatus("Joined invited company workspace.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not accept invitation.");
    }
  };

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatus(null);
    try {
      await updateCurrentCompany({ name: companyName.trim(), custody_mode: custodyMode });
      await refresh();
      setStatus("Company workspace settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update workspace.");
    }
  };

  const handleDeleteCompany = async () => {
    setError(null);
    try {
      await deleteCurrentCompany();
      await refresh();
      setConfirmDelete(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete workspace.");
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setError(null);
    setStatus(null);
    try {
      await inviteTeamMember({ email: email.trim(), role });
      setEmail("");
      await loadMembers();
      setStatus("Team member added.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to invite member");
    }
  };

  const handleChangeRole = async (userId: string, nextRole: MemberRole) => {
    setError(null);
    setStatus(null);
    try {
      await updateTeamMemberRole(userId, nextRole);
      await loadMembers();
      setStatus("Member role updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update member role");
    }
  };

  const handleRemoveMember = async (userId: string) => {
    setError(null);
    setStatus(null);
    try {
      await removeTeamMember(userId);
      await loadMembers();
      setStatus("Member removed.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove member");
    }
  };

  const canManage = myRole === "OWNER" || myRole === "ADMIN";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Company &amp; Team</h1>
        <p className="mt-1 text-xs text-[#525252] dark:text-[#A1A1A6]">
          Edit company settings, change key custody mode, invite members, update roles, or remove access
        </p>
      </div>

      {status && (
        <div className="rounded-xl border border-[#10B981]/35 bg-[#10B981]/10 px-4 py-2.5 text-xs font-medium text-[#059669] dark:text-[#34D399]">
          {status}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 px-4 py-2.5 text-xs text-[#EF4444]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-black/10 bg-white/75 p-3.5 text-[11px] backdrop-blur-sm dark:border-white/10 dark:bg-[#16181D]/75 sm:grid-cols-5">
        <div><strong className="text-[#10B981]">OWNER</strong><p className="text-[#525252] dark:text-[#A1A1A6]">Full control &amp; billing</p></div>
        <div><strong className="text-[#171717] dark:text-white">ADMIN</strong><p className="text-[#525252] dark:text-[#A1A1A6]">Manage keys &amp; team</p></div>
        <div><strong className="text-[#171717] dark:text-white">FINOPS</strong><p className="text-[#525252] dark:text-[#A1A1A6]">Edit caps &amp; pause keys</p></div>
        <div><strong className="text-[#171717] dark:text-white">DEVELOPER</strong><p className="text-[#525252] dark:text-[#A1A1A6]">View keys &amp; logs</p></div>
        <div><strong className="text-[#171717] dark:text-white">AUDITOR</strong><p className="text-[#525252] dark:text-[#A1A1A6]">Read-only audit view</p></div>
      </div>

      {myInvites.length > 0 && (
        <section className="rounded-2xl border border-[#10B981]/35 bg-[#10B981]/10 p-4">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-[#059669] dark:text-[#34D399]">
            Pending Workspace Invitations
          </h2>
          <div className="mt-2 space-y-2">
            {myInvites.map((inv) => (
              <div key={inv.tenant_id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white/80 px-4 py-2.5 text-xs dark:bg-[#0E1013]">
                <span>
                  Invited to <strong>{inv.company_name}</strong> as <code className="font-mono-tabular text-[#10B981]">{inv.role}</code>
                </span>
                <button
                  type="button"
                  onClick={() => void handleAcceptInvite(inv.tenant_id)}
                  className="rounded-lg bg-[#10B981] px-3 py-1 font-semibold text-[#0B0C0E] hover:bg-[#34D399]"
                >
                  Accept Invitation
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {activeCompany && (
        <section className="rounded-2xl border border-black/10 bg-white/90 p-5 backdrop-blur-sm dark:border-white/10 dark:bg-[#16181D]/90">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Organization Settings</h2>
            <span className="font-mono-tabular text-[11px] text-[#737373] dark:text-[#85858B]">
              slug: {activeCompany.slug}
            </span>
          </div>

          <form onSubmit={handleSaveCompany} className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-12 sm:items-end">
            <div className="sm:col-span-5">
              <label htmlFor="org-name" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                Company Name
              </label>
              <input
                id="org-name"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                disabled={!canManage}
                className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-3 text-xs outline-none focus:border-[#10B981] disabled:opacity-60 dark:border-white/10 dark:bg-[#0E1013]"
              />
            </div>

            <div className="sm:col-span-4">
              <label htmlFor="org-custody" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                Key Custody Mode
              </label>
              <select
                id="org-custody"
                value={custodyMode}
                onChange={(e) => setCustodyMode(e.target.value as CustodyMode)}
                disabled={!canManage}
                className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 font-mono-tabular text-xs outline-none focus:border-[#10B981] disabled:opacity-60 dark:border-white/10 dark:bg-[#0E1013]"
              >
                <option value="ENVELOPE_VAULT">Double-Locked Vault (ENVELOPE_VAULT)</option>
                <option value="ZERO_CUSTODY">Zero Storage (ZERO_CUSTODY)</option>
                <option value="BYOC_SELF_HOSTED">Self-Hosted Runner (BYOC_SELF_HOSTED)</option>
              </select>
            </div>

            <div className="flex items-center gap-2 sm:col-span-3">
              <button
                type="submit"
                disabled={!canManage}
                className="h-9 flex-1 rounded-lg bg-[#10B981] px-3 text-xs font-semibold text-[#0B0C0E] hover:bg-[#34D399] disabled:opacity-40"
              >
                Save Company
              </button>
              {myRole === "OWNER" && (
                <button
                  type="button"
                  onClick={() => (confirmDelete ? void handleDeleteCompany() : setConfirmDelete(true))}
                  className="h-9 rounded-lg border border-[#EF4444]/40 px-3 text-xs font-medium text-[#EF4444] hover:bg-[#EF4444]/10"
                >
                  {confirmDelete ? "Confirm?" : "Delete"}
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-black/10 bg-white/90 p-5 backdrop-blur-sm dark:border-white/10 dark:bg-[#16181D]/90 lg:col-span-5">
          <h2 className="text-sm font-semibold">Invite Teammate</h2>
          <form onSubmit={handleInvite} className="mt-4 space-y-3">
            <div>
              <label htmlFor="invite-email" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                Work Email
              </label>
              <input
                id="invite-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="finops@company.com"
                className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-3 text-xs outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E1013]"
              />
            </div>
            <div>
              <label htmlFor="invite-role" className="block text-[11px] font-medium text-[#525252] dark:text-[#A1A1A6]">
                Role
              </label>
              <select
                id="invite-role"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 text-xs outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0E1013]"
              >
                <option value="ADMIN">Admin</option>
                <option value="FINOPS">FinOps</option>
                <option value="DEVELOPER">Developer</option>
                <option value="AUDITOR">Auditor</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={!canManage}
              className="h-9 w-full rounded-lg bg-[#171717] text-xs font-semibold text-white transition-colors hover:bg-black disabled:opacity-40 dark:bg-[#EDEDED] dark:text-[#0B0C0E] dark:hover:bg-white"
            >
              Add Member
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-black/10 bg-white/90 p-5 backdrop-blur-sm dark:border-white/10 dark:bg-[#16181D]/90 lg:col-span-7">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Team Members</h2>
            <span className="font-mono-tabular text-xs text-[#737373] dark:text-[#85858B]">{members.length} total</span>
          </div>
          <div className="mt-3 divide-y divide-black/10 dark:divide-white/10">
            {members.map((m) => (
              <div key={m.user_id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-[#171717] dark:text-white">
                      {m.full_name || (m.status === "INVITED" ? "Invited Teammate" : m.email.split("@")[0])}
                    </span>
                    {m.status === "INVITED" && (
                      <span className="rounded bg-[#F59E0B]/15 px-1.5 py-0.5 text-[10px] font-medium text-[#F59E0B]">
                        Pending Invite
                      </span>
                    )}
                  </div>
                  <p className="font-mono-tabular text-[11px] text-[#737373] dark:text-[#85858B]">{m.email}</p>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    aria-label={`Role for ${m.email}`}
                    value={m.role}
                    disabled={!canManage}
                    onChange={(e) => void handleChangeRole(m.user_id, e.target.value as MemberRole)}
                    className="h-8 rounded-lg border border-black/10 bg-[#FAFAFA] px-2 font-mono-tabular text-[11px] outline-none focus:border-[#10B981] disabled:opacity-60 dark:border-white/10 dark:bg-[#0E1013]"
                  >
                    {m.role === "OWNER" && <option value="OWNER">OWNER</option>}
                    <option value="ADMIN">ADMIN</option>
                    <option value="FINOPS">FINOPS</option>
                    <option value="DEVELOPER">DEVELOPER</option>
                    <option value="AUDITOR">AUDITOR</option>
                  </select>
                  {canManage && m.role !== "OWNER" && (
                    <button
                      type="button"
                      aria-label={`Remove ${m.email}`}
                      onClick={() => void handleRemoveMember(m.user_id)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-black/10 text-[#737373] transition-colors hover:border-[#EF4444] hover:text-[#EF4444] dark:border-white/10"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
