"use client";

import { useCallback, useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import { useBrimSession } from "@/components/app/SessionContext";
import {
  CustodyMode,
  deleteCurrentCompany,
  inviteTeamMember,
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
    if (!activeTenantId) return;
    try {
      setMembers(await listTeamMembers());
    } catch {
      // ignore
    }
  }, [activeTenantId]);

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
            <div>
              <dt className="text-[#737373] dark:text-[#85858B]">Identifier</dt>
              <dd className="mt-1 font-mono-tabular">{activeCompany.slug}</dd>
            </div>
            <div>
              <dt className="text-[#737373] dark:text-[#85858B]">Key Custody Mode</dt>
              <dd className="mt-1 font-mono-tabular text-[#10B981]">{activeCompany.custody_mode}</dd>
            </div>
          </dl>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="rounded-xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#19191B] lg:col-span-5">
          <h2 className="text-sm font-medium">Invite Teammate</h2>
          {error && <p className="mt-2 text-xs text-[#EF4444]">{error}</p>}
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
                className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-3 text-xs dark:border-white/10 dark:bg-[#141415]"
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
                className="mt-1 h-9 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-2.5 text-xs dark:border-white/10 dark:bg-[#141415]"
              >
                <option value="ADMIN">Admin</option>
                <option value="FINOPS">FinOps</option>
                <option value="DEVELOPER">Developer</option>
                <option value="AUDITOR">Auditor</option>
              </select>
            </div>
            <button
              type="submit"
              className="h-9 w-full rounded-lg bg-[#171717] text-xs font-medium text-white dark:bg-[#EDEDED] dark:text-[#0E0F11]"
            >
              Add Member
            </button>
          </form>
        </section>

        <section className="rounded-xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#19191B] lg:col-span-7">
          <h2 className="text-sm font-medium">Team Members</h2>
          <div className="mt-3 divide-y divide-black/10 dark:divide-white/10">
            {members.map((m) => (
              <div key={m.user_id} className="flex items-center justify-between py-2.5 text-xs">
                <span className="font-mono-tabular">{m.email || m.user_id.slice(0, 8)}</span>
                <span className="rounded border border-black/10 px-2 py-0.5 font-mono-tabular text-[11px] dark:border-white/10">
                  {m.role}
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
