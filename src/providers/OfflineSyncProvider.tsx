"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { Toast } from "@/components/ui/Toast";
import { readPosSession } from "@/lib/auth/pos-session";
import {
  CONNECTIVITY_EVENT,
  isBrowserOffline,
  pingSupabaseReachability,
  reportConnectivity,
} from "@/lib/offline/connectivity";
import { onBackgroundSync, scheduleBackgroundSync, schedulePeriodicSync } from "@/lib/offline/durable/background-sync";
import { discardOperation, forceSyncNow, readLastSyncAt, retryFailedOperations, retryOperation, type ForceSyncResult } from "@/lib/offline/engine";
import { pullFromCloud } from "@/lib/offline/cloud-pull";
import { ensureMirror } from "@/lib/offline/mirror";
import type { SyncItem } from "@/lib/offline/operations";
import { countQueue, isUnsynced } from "@/lib/offline/queue";
import {
  flushEverything,
  getReconnectSyncStatus,
  RECONNECT_SYNC_EVENT,
  runReconnectSync,
} from "@/lib/offline/reconnect-sync";
import { readQueue, subscribeQueue } from "@/lib/offline/store";
import { hydrateHeldCarts } from "@/lib/pos/held-carts";
import { hydrateOfflineSales, OFFLINE_QUEUE_EVENT, pendingOfflineSales } from "@/lib/pos/offline-queue";
import { isAbandonedSetup, readLocalSettings, subscribeLocalSettings } from "@/lib/settings/local-store";
import { subscribeSync } from "@/lib/sync/bus";
import { useAppSync } from "@/providers/AppSyncProvider";

const FLUSH_INTERVAL_MS = 20_000;
const OFFLINE_PROBE_MS = 8000;
const RECONNECT_FLUSH_MS = 80;

type OfflineSyncContextValue = {
  online: boolean;
  pending: number;
  failed: number;
  items: SyncItem[];
  legacySales: number;
  legacyFailed: number;
  settingsPending: boolean;
  settingsFailed: boolean;
  syncing: boolean;
  message: string | null;
  lastSyncAt: string | null;
  syncNow: () => Promise<void>;
  forceSync: () => Promise<ForceSyncResult>;
  pullCloud: () => Promise<void>;
  retry: (id: string) => Promise<void>;
  retryFailed: () => Promise<void>;
  discard: (id: string) => Promise<void>;
};

const OfflineSyncContext = createContext<OfflineSyncContextValue | null>(null);

export function OfflineSyncProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAppSync();
  const [online, setOnline] = useState(true);
  const [items, setItems] = useState<SyncItem[]>([]);
  const [legacySales, setLegacySales] = useState(0);
  const [legacyFailed, setLegacyFailed] = useState(0);
  const [settingsPending, setSettingsPending] = useState(false);
  const [settingsFailed, setSettingsFailed] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const readTicket = useRef(0);

  const refreshLocalState = useCallback(() => {
    const sync = getReconnectSyncStatus();
    setOnline(!isBrowserOffline());
    setSyncing(sync.running);
    setMessage(sync.message);
    setLastSyncAt(readLastSyncAt());
    const sales = pendingOfflineSales();
    setLegacySales(sales.filter((sale) => sale.status !== "failed").length);
    setLegacyFailed(sales.filter((sale) => sale.status === "failed").length);
    const settings = readLocalSettings();
    // The flag is also raised while an ordinary save is in flight.
    setSettingsPending(Boolean(settings?.pending_db_sync && settings.db_error && settings.sync?.status !== "failed" && !isAbandonedSetup(settings)));
    setSettingsFailed(Boolean(settings?.pending_db_sync && settings.sync?.status === "failed" && !isAbandonedSetup(settings)));
    const ticket = ++readTicket.current;
    readQueue()
      .then((queue) => {
        if (ticket === readTicket.current) {
          const user = readPosSession()?.user;
          setItems(queue.filter((item) => isUnsynced(item) && (user?.role === "admin" || item.actor_id === user?.id)));
        }
      })
      .catch((error: unknown) => console.warn("reading the sync queue failed", error));
  }, []);

  const syncNow = useCallback(async () => {
    if (isBrowserOffline()) {
      await pingSupabaseReachability();
    }
    await flushEverything({ force: true });
    refreshLocalState();
    if (profile.id) {
      void runReconnectSync({ userId: profile.id, role: profile.role });
    }
  }, [profile.id, profile.role, refreshLocalState]);

  const forceSync = useCallback(async () => {
    const result = await forceSyncNow();
    await flushEverything({ force: true });
    await pullFromCloud({ liftHold: true }).catch((error: unknown) => console.warn("cloud pull after force sync failed", error));
    refreshLocalState();
    const queue = await readQueue();
    const pending = queue.filter((item) => isUnsynced(item) && item.status !== "failed" && item.status !== "conflict").length + pendingOfflineSales().filter((sale) => sale.status !== "failed").length;
    const failed = queue.filter((item) => item.status === "failed" || item.status === "conflict").length + pendingOfflineSales().filter((sale) => sale.status === "failed").length;
    const settings = readLocalSettings();
    const settingsWaiting = Boolean(settings?.pending_db_sync);
    const at = result.at;
    if (pending === 0 && failed === 0 && !settingsWaiting && result.ok) {
      setLastSyncAt(at);
      const stamp = new Date(at).toLocaleString("ar-LY");
      const archived = result.archived > 0 ? ` · مؤرشف: ${result.archived}` : "";
      setToast(result.synced > 0 ? `نجح — تمت مزامنة ${result.synced} عنصر${archived} · ${stamp}` : `نجح — لا توجد عناصر معلقة · ${stamp}`);
    } else if (failed > 0) {
      setMessage(`المزامنة لم تكتمل — فشلت: ${failed}${pending > 0 ? ` · بالانتظار: ${pending}` : ""}${result.archived > 0 ? ` · مؤرشف: ${result.archived}` : ""}`);
    } else {
      setMessage(`المزامنة جزئية — بالانتظار: ${pending + (settingsWaiting ? 1 : 0)}${result.archived > 0 ? ` · مؤرشف: ${result.archived}` : ""}`);
    }
    return { ...result, ok: pending === 0 && failed === 0 && !settingsWaiting && result.ok, pending, failed };
  }, [refreshLocalState]);

  const pullCloud = useCallback(async () => {
    const result = await pullFromCloud({ liftHold: true });
    refreshLocalState();
    if (result.ok) {
      setToast("نجح — تم سحب البيانات من السحابة");
    } else {
      setMessage("تعذر سحب البيانات من السحابة. أعد المحاولة.");
    }
  }, [refreshLocalState]);

  useEffect(() => {
    if (!profile.id) {
      return;
    }
    let wasOffline = isBrowserOffline();

    let flushTimer: number | null = null;
    const flush = () => {
      if (flushTimer) {
        window.clearTimeout(flushTimer);
      }
      flushTimer = window.setTimeout(() => {
        flushTimer = null;
        flushEverything().catch((error: unknown) => console.warn("sync failed", error));
      }, RECONNECT_FLUSH_MS);
    };

    async function check() {
      const reachable = await pingSupabaseReachability();
      if (!reachable) {
        wasOffline = true;
        void scheduleBackgroundSync();
        return;
      }
      if (wasOffline) {
        wasOffline = false;
        await syncNow();
        await pullFromCloud().catch((error: unknown) => console.warn("cloud pull after reconnect failed", error));
        return;
      }
      flush();
      void pullFromCloud().catch((error: unknown) => console.warn("cloud pull failed", error));
      void ensureMirror().catch((error: unknown) => console.warn("local copy refresh failed", error));
    }

    function onConnectivity() {
      refreshLocalState();
      if (isBrowserOffline()) {
        wasOffline = true;
      } else if (wasOffline) {
        wasOffline = false;
        void syncNow();
        void pullFromCloud().catch((error: unknown) => console.warn("cloud pull after reconnect failed", error));
      }
    }
    function onOffline() {
      wasOffline = true;
      reportConnectivity(false);
      refreshLocalState();
    }
    function onOnline() {
      wasOffline = true;
      flush();
      void check();
      void pullFromCloud().catch((error: unknown) => console.warn("cloud pull after online failed", error));
    }
    function onFocus() {
      if (document.visibilityState === "visible") {
        flush();
        void check();
      }
    }
    function onVisibility() {
      if (document.visibilityState === "visible") {
        flush();
        void check();
        void pullFromCloud().catch((error: unknown) => console.warn("cloud pull after visibility failed", error));
      } else {
        // The browser may freeze this page; let the service worker carry on.
        void scheduleBackgroundSync();
      }
    }
    function onPageShow() {
      refreshLocalState();
      flush();
      void check();
    }
    const stopBackground = onBackgroundSync(async () => (await pingSupabaseReachability()) && flushEverything({ force: true }));
    void schedulePeriodicSync();

    void import("@/lib/offline/durable/computer-hydrate").then(({ hydrateComputerStore }) => hydrateComputerStore());
    void import("@/lib/offline/durable/persistence").then(({ requestPersistentStorage }) => requestPersistentStorage());
    void hydrateHeldCarts();
    void hydrateOfflineSales()
      .catch((error: unknown) => console.warn("reading saved sales failed", error))
      .then(() => {
        refreshLocalState();
        flush();
        void pullFromCloud().catch((error: unknown) => console.warn("startup cloud pull failed", error));
        return check();
      })
      .catch((error: unknown) => console.warn("connection check failed", error));

    const stopQueue = subscribeQueue(refreshLocalState);
    const stopSettings = subscribeLocalSettings(refreshLocalState);
    const stopRealtime = subscribeSync(() => {
      flush();
    });
    window.addEventListener(OFFLINE_QUEUE_EVENT, refreshLocalState);
    window.addEventListener(CONNECTIVITY_EVENT, onConnectivity);
    window.addEventListener(RECONNECT_SYNC_EVENT, refreshLocalState);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);
    const interval = window.setInterval(() => {
      if (navigator.onLine !== false) {
        void check();
      }
    }, FLUSH_INTERVAL_MS);
    const probe = window.setInterval(() => {
      if (isBrowserOffline() && navigator.onLine) {
        void check();
      }
    }, OFFLINE_PROBE_MS);

    return () => {
      stopQueue();
      stopSettings();
      stopRealtime();
      stopBackground();
      if (flushTimer) {
        window.clearTimeout(flushTimer);
      }
      window.removeEventListener(OFFLINE_QUEUE_EVENT, refreshLocalState);
      window.removeEventListener(CONNECTIVITY_EVENT, onConnectivity);
      window.removeEventListener(RECONNECT_SYNC_EVENT, refreshLocalState);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(interval);
      window.clearInterval(probe);
    };
  }, [profile.id, refreshLocalState, syncNow]);

  const value = useMemo(() => {
    const counts = countQueue(items);
    return {
      online,
      pending: counts.pending + legacySales + (settingsPending ? 1 : 0),
      failed: counts.failed + legacyFailed + (settingsFailed ? 1 : 0),
      items,
      legacySales,
      legacyFailed,
      settingsPending,
      settingsFailed,
      syncing: syncing || items.some((item) => item.status === "syncing"),
      message,
      lastSyncAt,
      syncNow,
      forceSync,
      pullCloud,
      retry: retryOperation,
      retryFailed: async () => {
        await retryFailedOperations();
        await flushEverything({ force: true });
      },
      discard: discardOperation,
    };
  }, [forceSync, items, lastSyncAt, legacyFailed, legacySales, message, online, pullCloud, settingsFailed, settingsPending, syncNow, syncing]);

  return (
    <OfflineSyncContext.Provider value={value}>
      {children}
      <Toast message={toast} onClose={() => setToast(null)} />
    </OfflineSyncContext.Provider>
  );
}

export function useOfflineSync(): OfflineSyncContextValue {
  const value = useContext(OfflineSyncContext);
  if (!value) {
    throw new Error("useOfflineSync must be used within OfflineSyncProvider.");
  }
  return value;
}
