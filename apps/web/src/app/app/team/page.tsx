"use client";

import { useCallback, useEffect, useState } from "react";
import { useBrimSession } from "@/components/app/SessionContext";
import { inviteTeamMember, listTeamMembers, TeamMember } from "@/lib/brimApi";

export default function TeamPage() {
  const { activeCompany, activeTenantId } = useBrimSession();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("DEVELOPER");
  const [error, setError] = useState<string | null>(null);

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

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setError(null);
    try {
      await inviteTeamMember({ email: email.trim(), role });
      setEmail("");
      await loadMembers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to invite member");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-medium tracking-tight sm:text-3xl">Company &amp; Team</h1>
        <p className="mt-0.5 text-xs text-[#525252] dark:text-[#A1A1A6]">
          Manage organization custody settings and member permissions
        </p>
      </div>

      {activeCompany && (
        <section className="rounded-xl border border-black/10 bg-white p-5 dark:border-white/10 dark:bg-[#19191B]">
          <h2 className="text-sm font-medium">Organization Profile</h2>
          <dl className="mt-3 grid grid-cols-1 gap-4 text-xs sm:grid-cols-3">
            <div>
              <dt className="text-[#737373] dark:text-[#85858B]">Company Name</dt>
              <dd className="mt-1 font-medium">{activeCompany.name}</dd>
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

