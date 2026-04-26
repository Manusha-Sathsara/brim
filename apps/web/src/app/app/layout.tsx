import { ReactNode } from "react";
import { DashboardShell } from "@/components/app/DashboardShell";
import { SessionProvider } from "@/components/app/SessionContext";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <SessionProvider requireAuth>
      <DashboardShell>{children}</DashboardShell>
    </SessionProvider>
  );
}
