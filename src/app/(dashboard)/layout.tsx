import { Suspense } from "react";

import { DashboardChrome } from "@/components/layout/dashboard-chrome";
import { getDashboardSession } from "@/lib/auth/session";
import { loadLiveShellState } from "@/lib/data/session";
import { createClient } from "@/lib/supabase/server";
import { AppSyncProvider } from "@/providers/AppSyncProvider";
import { HardwareProvider } from "@/providers/HardwareProvider";

async function DashboardLayoutInner({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getDashboardSession();
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const email =
    typeof claimsData?.claims?.email === "string"
      ? claimsData.claims.email
      : null;
  const live = await loadLiveShellState(supabase, session.profile.id, email);

  return (
    <AppSyncProvider
      initialStoreSettings={live.storeSettings}
      initialProfile={
        live.profile ?? {
          id: session.profile.id,
          full_name: session.profile.full_name,
          username: email?.split("@")[0] || "user",
          email,
          role: session.profile.role,
          is_active: session.profile.is_active,
        }
      }
      initialShift={live.activeShift}
    >
      <HardwareProvider>
        <DashboardChrome session={session}>{children}</DashboardChrome>
      </HardwareProvider>
    </AppSyncProvider>
  );
}

function DashboardLayoutFallback() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-background p-6 text-foreground">
      <p className="text-sm text-muted">جارٍ تحميل لوحة التحكم...</p>
    </div>
  );
}

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense fallback={<DashboardLayoutFallback />}>
      <DashboardLayoutInner>{children}</DashboardLayoutInner>
    </Suspense>
  );
}
