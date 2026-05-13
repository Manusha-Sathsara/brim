"use client";

import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ApiError,
  CompanyRecord,
  fetchMe,
  logoutAllSessions,
  logoutUser,
  MemberRole,
  refreshSession,
  switchCompany,
  UserProfile,
} from "@/lib/brimApi";

interface SessionContextValue {
  user: UserProfile | null;
  companies: CompanyRecord[];
  activeTenantId: string | null;
  activeCompany: CompanyRecord | null;
  role: MemberRole | string | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  selectCompany: (tenantId: string) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({
  children,
  requireAuth = true,
}: {
  children: ReactNode;
  requireAuth?: boolean;
}) {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [companies, setCompanies] = useState<CompanyRecord[]>([]);
  const [activeTenantId, setActiveTenantId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const me = await fetchMe();
      setUser(me.user);
      setCompanies(me.companies);
      setActiveTenantId(me.active_tenant_id || (me.companies[0]?.id ?? null));
    } catch {
      setUser(null);
      setCompanies([]);
      setActiveTenantId(null);
      if (requireAuth) {
        router.replace("/login");
      }
    } finally {
      setLoading(false);
    }
  }, [requireAuth, router]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const selectCompany = async (tenantId: string) => {
    const res = await switchCompany(tenantId);
    setActiveTenantId(res.active_tenant_id);
    setCompanies(res.companies);
  };

  const logout = async () => {
    await logoutUser();
    setUser(null);
    router.replace("/login");
  };

  const activeCompany = companies.find((c) => c.id === activeTenantId) ?? companies[0] ?? null;

  return (
    <SessionContext.Provider
      value={{
        user,
        companies,
        activeTenantId,
        activeCompany,
        loading,
        refresh,
        selectCompany,
        logout,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useBrimSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error("useBrimSession must be used inside SessionProvider");
  }
  return ctx;
}
