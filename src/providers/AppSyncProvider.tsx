"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useRouter } from "next/navigation";

import { signOutAndLeave } from "@/lib/auth/pos-auth";
import { readPosSession } from "@/lib/auth/pos-session";
import { writeShellCache } from "@/lib/cache/session-cache";
import { saveSessionLockMinutes } from "@/lib/settings/session-lock";
import {
  DEFAULT_COLOR_MODE,
  applyColorMode,
  applyStoreTheme,
  isThemePalette,
  loadLocalColorMode,
  resolveStoreTheme,
  saveLocalColorMode,
  saveLocalTheme,
  subscribeColorMode,
  type ColorMode,
} from "@/lib/settings/theme";
import {
  SETUP_PATH,
  hydrateLocalSetupFlag,
  markLocalSetupFlag,
} from "@/lib/setup/state";
import { loadLiveShellState } from "@/lib/data/session";
import type { LiveProfile } from "@/lib/data/session";
import {
  loadFreshStoreSettings,
  withSettingsDefaults,
  writeSettingsColumns,
  type LiveStoreSettings,
} from "@/lib/data/settings";
import type { LiveShift } from "@/lib/data/shifts";
import { DASHBOARD_ROUTES } from "@/lib/navigation/routes";
import { createClient } from "@/lib/supabase/client";
import { domainsOverlap, emitSyncEvent, subscribeSync } from "@/lib/sync/bus";
import { tableToDomains, type SyncDomain } from "@/lib/sync/domains";

type AppSyncContextValue = {
  storeSettings: LiveStoreSettings;
  profile: LiveProfile;
  activeShift: LiveShift | null;
  colorMode: ColorMode;
  setColorMode: (mode: ColorMode) => void;
  emitSyncEvent: typeof emitSyncEvent;
};

const AppSyncContext = createContext<AppSyncContextValue | null>(null);

const REALTIME_TABLES = [
  "store_settings",
  "profiles",
  "products",
  "categories",
  "sales",
  "customers",
  "suppliers",
  "purchases",
  "shifts",
  "expenses",
  "payments",
] as const;

type AppSyncProviderProps = {
  initialStoreSettings: LiveStoreSettings;
  initialProfile: LiveProfile;
  initialShift: LiveShift | null;
  children: React.ReactNode;
};

export function AppSyncProvider({
  initialStoreSettings,
  initialProfile,
  initialShift,
  children,
}: AppSyncProviderProps) {
  const router = useRouter();
  const [storeSettings, setStoreSettings] = useState(() =>
    withSettingsDefaults(initialStoreSettings),
  );
  const [profile, setProfile] = useState(initialProfile);
  const [activeShift, setActiveShift] = useState(initialShift);
  const refreshTimer = useRef<number | null>(null);
  const localColorMode = useSyncExternalStore(subscribeColorMode, loadLocalColorMode, () => null);
  const colorMode = localColorMode ?? storeSettings.color_mode ?? DEFAULT_COLOR_MODE;
  const { setup_completed: setupCompleted, setup_tracked: setupTracked } = storeSettings;

  useEffect(() => {
    // This device's choice wins; the store default seeds devices without one.
    applyColorMode(loadLocalColorMode() ?? colorMode);
  }, [colorMode]);

  const setColorMode = useCallback(
    (mode: ColorMode) => {
      saveLocalColorMode(mode);
      applyColorMode(mode);
      if (profile.role === "admin") {
        void writeSettingsColumns(createClient(), { color_mode: mode });
      }
    },
    [profile.role],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const local = await hydrateLocalSetupFlag();
      const completed = setupTracked ? setupCompleted : (local ?? setupCompleted);
      if (cancelled || completed) {
        return;
      }

      // Cached settings can predate a finished setup, so confirm with the database.
      const fresh = navigator.onLine ? await loadFreshStoreSettings(createClient()) : null;
      if (cancelled || !fresh) {
        return;
      }
      if (fresh.setup_completed) {
        setStoreSettings(fresh);
        return;
      }
      markLocalSetupFlag(false);
      window.location.replace(SETUP_PATH);
    })();
    return () => {
      cancelled = true;
    };
  }, [setupCompleted, setupTracked]);

  useEffect(() => {
    if (!profile.id || !readPosSession()) {
      return;
    }

    writeShellCache({ storeSettings, profile, activeShift });
    if (storeSettings.session_lock_minutes > 0) {
      saveSessionLockMinutes(storeSettings.session_lock_minutes);
    }
    const theme = resolveStoreTheme(
      storeSettings.theme_palette,
      storeSettings.theme_accent,
    );
    applyStoreTheme(theme);
    if (isThemePalette(storeSettings.theme_palette)) {
      saveLocalTheme(theme);
    }
  }, [activeShift, profile, storeSettings]);

  useEffect(() => {
    for (const href of DASHBOARD_ROUTES) {
      router.prefetch(href, { kind: "full" });
    }
  }, [router]);

  const refreshShell = useCallback(async () => {
    const next = await loadLiveShellState(createClient(), profile.id);

    if (!next.profile) {
      return;
    }
    if (!next.profile.is_active) {
      await signOutAndLeave();
      return;
    }

    setProfile(next.profile);
    setStoreSettings(next.storeSettings);
    setActiveShift(next.activeShift);
  }, [profile.id]);

  const scheduleShellRefresh = useCallback(() => {
    if (refreshTimer.current) {
      window.clearTimeout(refreshTimer.current);
    }

    refreshTimer.current = window.setTimeout(() => {
      void refreshShell();
    }, 250);
  }, [refreshShell]);

  useEffect(() => {
    return subscribeSync((domains) => {
      if (
        domainsOverlap(
          ["settings", "profiles", "shifts", "expenses", "sales", "all"],
          domains,
        )
      ) {
        scheduleShellRefresh();
      }
    });
  }, [scheduleShellRefresh]);

  useEffect(() => {
    const supabase = createClient();
    let channel = supabase.channel("app-sync");
    const pendingDomains = new Set<SyncDomain>();
    let realtimeTimer: number | null = null;

    function queueRealtime(table: string) {
      for (const domain of tableToDomains(table)) {
        pendingDomains.add(domain);
      }

      if (realtimeTimer) {
        window.clearTimeout(realtimeTimer);
      }

      realtimeTimer = window.setTimeout(() => {
        const domains = [...pendingDomains];
        pendingDomains.clear();
        realtimeTimer = null;
        emitSyncEvent(domains);
      }, 250);
    }

    function attachChannel() {
      channel = supabase.channel(`app-sync-${Date.now()}`);
      for (const table of REALTIME_TABLES) {
        channel.on(
          "postgres_changes",
          { event: "*", schema: "public", table },
          () => {
            queueRealtime(table);
          },
        );
      }
      void channel.subscribe();
    }

    attachChannel();

    function resync() {
      emitSyncEvent("all");
    }

    function reattach() {
      void supabase.removeChannel(channel);
      attachChannel();
      resync();
    }

    function onVisibility() {
      if (document.visibilityState === "visible") {
        resync();
      }
    }

    window.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", reattach);
    window.addEventListener("focus", onVisibility);

    return () => {
      window.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", reattach);
      window.removeEventListener("focus", onVisibility);
      if (refreshTimer.current) {
        window.clearTimeout(refreshTimer.current);
      }
      if (realtimeTimer) {
        window.clearTimeout(realtimeTimer);
      }
      void supabase.removeChannel(channel);
    };
  }, []);

  const value = useMemo<AppSyncContextValue>(
    () => ({
      storeSettings,
      profile,
      activeShift,
      colorMode,
      setColorMode,
      emitSyncEvent,
    }),
    [activeShift, colorMode, profile, setColorMode, storeSettings],
  );

  return <AppSyncContext.Provider value={value}>{children}</AppSyncContext.Provider>;
}

export function useAppSync(): AppSyncContextValue {
  const value = useContext(AppSyncContext);
  if (!value) {
    throw new Error("useAppSync must be used within AppSyncProvider.");
  }
  return value;
}

export function useDomainSync(
  domains: SyncDomain[],
  refetchFn: () => void | Promise<void>,
): void {
  const refetchRef = useRef(refetchFn);
  const domainKey = domains.join("|");

  useEffect(() => {
    refetchRef.current = refetchFn;
  }, [refetchFn]);

  useEffect(() => {
    const watched = domainKey.split("|") as SyncDomain[];

    void refetchRef.current();

    return subscribeSync((incoming) => {
      if (domainsOverlap(watched, incoming)) {
        void refetchRef.current();
      }
    });
  }, [domainKey]);
}
