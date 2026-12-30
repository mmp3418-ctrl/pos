"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

import { DashboardChrome } from "@/components/layout/dashboard-chrome";
import type { DashboardSession } from "@/lib/auth/session";
import {
  readShellCache,
  readShellCookieFromDocument,
  subscribeSessionCache,
  writeShellCache,
} from "@/lib/cache/session-cache";
import { idbGet, IDB_KEYS } from "@/lib/cache/idb";
import { loadLiveShellState } from "@/lib/data/session";
import type { LiveProfile } from "@/lib/data/session";
import {
  DEFAULT_STORE_SETTINGS,
  type LiveStoreSettings,
} from "@/lib/data/settings";
import type { LiveShift } from "@/lib/data/shifts";
import { createClient } from "@/lib/supabase/client";
import { AppSyncProvider } from "@/providers/AppSyncProvider";
import { HardwareProvider } from "@/providers/HardwareProvider";
import { OfflineSyncProvider } from "@/providers/OfflineSyncProvider";

type ShellState = {
  storeSettings: LiveStoreSettings;
  profile: LiveProfile;
  activeShift: LiveShift | null;
};

const FALLBACK_SHELL: ShellState = {
  storeSettings: {
    ...DEFAULT_STORE_SETTINGS,
    store_name: "",
  },
  profile: {
    id: "",
    full_name: null,
    username: "",
    email: null,
    role: "cashier",
    is_active: true,
  },
  activeShift: null,
};

function toSession(state: ShellState): DashboardSession {
  return {
    profile: {
      id: state.profile.id,
      full_name: state.profile.full_name,
      role: state.profile.role,
      is_active: state.profile.is_active,
    },
    store: {
      store_name: state.storeSettings.store_name,
      logo_url: state.storeSettings.logo_url,
      currency_code: state.storeSettings.currency_code,
    },
    activeShift: state.activeShift
      ? {
          id: state.activeShift.id,
          opened_at: state.activeShift.opened_at,
          status: state.activeShift.status,
        }
      : null,
  };
}

function asShellState(value: unknown): ShellState | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const shell = value as Partial<ShellState>;
  if (!shell.profile?.id || !shell.storeSettings) {
    return null;
  }

  return shell as ShellState;
}

function getCachedShell(): ShellState | null {
  return (
    asShellState(readShellCache<ShellState>()) ??
    asShellState(readShellCookieFromDocument())
  );
}

export function DashboardShell({
  children,
  initialShell = null,
}: {
  children: React.ReactNode;
  initialShell?: ShellState | null;
}) {
  const router = useRouter();
  const cached = useSyncExternalStore(
    subscribeSessionCache,
    getCachedShell,
    () => initialShell,
  );
  const [live, setLive] = useState<ShellState | null>(null);
  const shell = live ?? cached ?? initialShell ?? FALLBACK_SHELL;

  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      const cachedShell = asShellState(await idbGet(IDB_KEYS.shell));
      if (!cancelled && cachedShell) {
        if (!getCachedShell()) {
          writeShellCache(cachedShell);
        }
        setLive((current) => current ?? cachedShell);
      }

      try {
        const supabase = createClient();
        const { data } = await supabase.auth.getClaims();
        const userId = data?.claims?.sub;
        const email =
          typeof data?.claims?.email === "string" ? data.claims.email : null;

        if (!userId || typeof userId !== "string") {
          if (!getCachedShell() && !(await idbGet(IDB_KEYS.shell))) {
            router.replace("/login");
          }
          return;
        }

        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          return;
        }

        const nextLive = await loadLiveShellState(supabase, userId, email);
        if (cancelled) {
          return;
        }

        if (!nextLive.profile) {
          return;
        }

        if (!nextLive.profile.is_active) {
          await supabase.auth.signOut();
          router.replace("/login");
          return;
        }

        const next: ShellState = {
          storeSettings: nextLive.storeSettings,
          profile: nextLive.profile,
          activeShift: nextLive.activeShift,
        };
        setLive(next);
        writeShellCache(next);
      } catch {
        // Keep the last cached shell when the network is unavailable.
      }
    }

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, [router]);

  const session = useMemo(() => toSession(shell), [shell]);

  return (
    <AppSyncProvider
      key={shell.profile.id || "pending"}
      initialStoreSettings={shell.storeSettings}
      initialProfile={shell.profile}
      initialShift={shell.activeShift}
    >
      <HardwareProvider>
        <OfflineSyncProvider>
          <DashboardChrome session={session}>{children}</DashboardChrome>
        </OfflineSyncProvider>
      </HardwareProvider>
    </AppSyncProvider>
  );
}
