"use client";

import { useEffect, useState } from "react";
import { Check, KeyRound, LogOut, Shield } from "lucide-react";
import { useBrimSession } from "@/components/app/SessionContext";
import { changePassword, updateProfile } from "@/lib/brimApi";

export default function ProfilePage() {
  const { user, refresh, logoutAll } = useBrimSession();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [confirmPasswordForEmail, setConfirmPasswordForEmail] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (user) {
      setFullName(user.full_name || "");
      setEmail(user.email || "");
    }
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    setError(null);
    const emailChanged = user && email.trim().toLowerCase() !== user.email.toLowerCase();
    try {
      await updateProfile({
        full_name: fullName.trim(),
        email: email.trim(),
        current_password: emailChanged ? confirmPasswordForEmail : undefined,
      });
      setConfirmPasswordForEmail("");
      await refresh();
      setStatus("Profile details updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update profile.");
    } finally {
      setBusy(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    setError(null);
    try {
      await changePassword({ current_password: currentPassword, new_password: newPassword });
      setCurrentPassword("");
      setNewPassword("");
      setStatus("Password updated across your session.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update password.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Profile &amp; Session Security</h1>
        <p className="mt-1 text-xs text-[#525252] dark:text-[#A1A1A6]">
          Update your display name, email address, password, and active browser sessions
        </p>
      </div>

      {status && (
        <div className="flex items-center gap-2 rounded-xl border border-[#10B981]/35 bg-[#10B981]/10 px-4 py-2.5 text-xs font-medium text-[#059669] dark:text-[#34D399]">
          <Check className="h-4 w-4" />
          {status}
        </div>
      )}
      {error && (
        <div role="alert" className="rounded-xl border border-[#EF4444]/35 bg-[#EF4444]/10 px-4 py-2.5 text-xs text-[#EF4444]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-black/10 bg-white/90 p-6 backdrop-blur-sm dark:border-white/10 dark:bg-[#16181D]/90">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[#10B981]" />
            <h2 className="text-base font-semibold">Account Identity</h2>
          </div>
          <form onSubmit={handleSaveProfile} className="mt-4 space-y-4">
            <div>
              <label htmlFor="profile-name" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                Full Name
              </label>
              <input
                id="profile-name"
                required
                minLength={2}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-3 text-sm outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0D0E11]"
              />
            </div>
            <div>
              <label htmlFor="profile-email" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                Work Email
              </label>
              <input
                id="profile-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-3 text-sm outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0D0E11]"
              />
            </div>
            {user && email.trim().toLowerCase() !== user.email.toLowerCase() && (
              <div>
                <label htmlFor="profile-confirm-pw" className="block text-xs font-medium text-[#F59E0B]">
                  Confirm Current Password to Change Email
                </label>
                <input
                  id="profile-confirm-pw"
                  type="password"
                  required
                  value={confirmPasswordForEmail}
                  onChange={(e) => setConfirmPasswordForEmail(e.target.value)}
                  className="mt-1.5 h-10 w-full rounded-lg border border-[#F59E0B]/40 bg-[#FAFAFA] px-3 text-sm outline-none focus:border-[#10B981] dark:bg-[#0D0E11]"
                />
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className="h-10 rounded-lg bg-[#10B981] px-4 text-xs font-semibold text-[#0B0C0E] transition-all hover:bg-[#34D399] disabled:opacity-50"
            >
              Save Profile
            </button>
          </form>
        </section>

        <section className="rounded-2xl border border-black/10 bg-white/90 p-6 backdrop-blur-sm dark:border-white/10 dark:bg-[#16181D]/90">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#10B981]" />
            <h2 className="text-base font-semibold">Password &amp; Active Devices</h2>
          </div>
          <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
            <div>
              <label htmlFor="cur-pw" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                Current Password
              </label>
              <input
                id="cur-pw"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-3 text-sm outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0D0E11]"
              />
            </div>
            <div>
              <label htmlFor="new-pw" className="block text-xs font-medium text-[#525252] dark:text-[#A1A1A6]">
                New Password (8+ characters)
              </label>
              <input
                id="new-pw"
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="mt-1.5 h-10 w-full rounded-lg border border-black/10 bg-[#FAFAFA] px-3 text-sm outline-none focus:border-[#10B981] dark:border-white/10 dark:bg-[#0D0E11]"
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="h-10 rounded-lg border border-black/15 bg-black/[0.04] px-4 text-xs font-semibold transition-colors hover:border-[#10B981]/50 dark:border-white/15 dark:bg-white/[0.05] disabled:opacity-50"
            >
              Update Password
            </button>
          </form>

          <div className="mt-6 border-t border-black/10 pt-5 dark:border-white/10">
            <p className="text-xs text-[#525252] dark:text-[#A1A1A6]">
              Immediately revoke cookies and API sessions across all browsers and open tabs.
            </p>
            <button
              type="button"
              onClick={() => void logoutAll()}
              className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#EF4444]/40 bg-[#EF4444]/10 px-3.5 text-xs font-semibold text-[#EF4444] transition-colors hover:bg-[#EF4444]/20"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out all devices
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
