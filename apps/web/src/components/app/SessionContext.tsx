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
  const [role, setRole] = useState<MemberRole | string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const expRef = useRef<number | null>(null);

  const refresh = useCallback(async () => {
    setError(null);
    try {
      const me = await fetchMe();
      setUser(me.user);
      setCompanies(me.companies);
      setActiveTenantId(me.active_tenant_id || (me.companies[0]?.id ?? null));
      setRole(me.role || (me.companies[0]?.role ?? null));
      expRef.current = me.exp ?? null;
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        setUser(null);
        setCompanies([]);
        setActiveTenantId(null);
        setRole(null);
        expRef.current = null;
        if (requireAuth) {
          router.replace("/login");
        }
      } else {
        setError(err instanceof Error ? err.message : "Unable to reach Brim control plane.");
      }
    } finally {
      setLoading(false);
    }
  }, [requireAuth, router]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Keep session valid seamlessly across open tabs & sliding renewal before expiry.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === "brim_session_evt") {
        void refresh();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("storage", onStorage);

    let bc: BroadcastChannel | null = null;
    if ("BroadcastChannel" in window) {
      bc = new BroadcastChannel("brim_session_sync");
      bc.onmessage = () => {
        void refresh();
      };
    }

    const slidingTimer = window.setInterval(() => {
      if (expRef.current && expRef.current * 1000 - Date.now() < 60 * 60 * 1000) {
        void refreshSession().then((res) => {
          setUser(res.user);
          setCompanies(res.companies);
          setActiveTenantId(res.active_tenant_id);
          if (res.role) setRole(res.role);
        }).catch(() => undefined);
      }
    }, 5 * 60 * 1000);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("storage", onStorage);
      bc?.close();
      window.clearInterval(slidingTimer);
    };
  }, [refresh]);

  const selectCompany = async (tenantId: string) => {
    const res = await switchCompany(tenantId);
    setActiveTenantId(res.active_tenant_id);
    setCompanies(res.companies);
    if (res.role) setRole(res.role);
  };

  const logout = async () => {
    try {
      await logoutUser();
    } finally {
      setUser(null);
      setCompanies([]);
      setActiveTenantId(null);
      setRole(null);
      router.replace("/login");
    }
  };

  const logoutAll = async () => {
    try {
      await logoutAllSessions();
    } finally {
      setUser(null);
      setCompanies([]);
      setActiveTenantId(null);
      setRole(null);
      router.replace("/login");
    }
  };

  const activeCompany = companies.find((c) => c.id === activeTenantId) ?? companies[0] ?? null;

  return (
    <SessionContext.Provider
      value={{
        user,
        companies,
        activeTenantId,
        activeCompany,
        role: role || activeCompany?.role || null,
        loading,
        error,
        refresh,
        selectCompany,
        logout,
        logoutAll,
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
