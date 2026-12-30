"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

import { SessionLockOverlay } from "@/components/auth/SessionLockOverlay";
import { HardwareTestPanel } from "@/components/hardware/HardwareTestPanel";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import type { DashboardSession } from "@/lib/auth/session";
import { DASHBOARD_ROUTES } from "@/lib/navigation/routes";
import { useAppSync } from "@/providers/AppSyncProvider";

export function DashboardChrome({
  session,
  children,
}: {
  session: DashboardSession;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { profile } = useAppSync();
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);

  useEffect(() => {
    for (const href of DASHBOARD_ROUTES) {
      router.prefetch(href, { kind: "full" });
    }
  }, [router]);

  return (
    <div className="flex min-h-dvh overflow-x-hidden bg-background text-foreground">
      <Sidebar
        role={session.profile.role}
        store={session.store}
        isMobileOpen={isMobileNavOpen}
        onClose={() => setIsMobileNavOpen(false)}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar session={session} onOpenMenu={() => setIsMobileNavOpen(true)} />
        <main className="min-w-0 flex-1 overflow-x-hidden p-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:p-6">
          {children}
        </main>
      </div>
      <HardwareTestPanel />
      <SessionLockOverlay username={profile.username} />
    </div>
  );
}
