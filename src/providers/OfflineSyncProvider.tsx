"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  CONNECTIVITY_EVENT,
  getConnectivityState,
  pingSupabaseReachability,
} from "@/lib/offline/connectivity";
import {
  getReconnectSyncStatus,
  RECONNECT_SYNC_EVENT,
  runReconnectSync,
} from "@/lib/offline/reconnect-sync";
import { hydrateHeldCarts } from "@/lib/pos/held-carts";
import { hydrateOfflineSales, OFFLINE_QUEUE_EVENT } from "@/lib/pos/offline-queue";
import { useAppSync } from "@/providers/AppSyncProvider";

type OfflineSyncContextValue = {
  online: boolean;
  pending: number;
  syncing: boolean;
  message: string | null;
  syncNow: () => Promise<void>;
};

const OfflineSyncContext = createContext<OfflineSyncContextValue | null>(null);

export function OfflineSyncProvider({ children }: { children: React.ReactNode }) {
  const { profile } = useAppSync();
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const refreshLocalState = useCallback(() => {
    const connectivity = getConnectivityState();
    const sync = getReconnectSyncStatus();
    setOnline(connectivity.online);
    setPending(sync.pending);
    setSyncing(sync.running);
    setMessage(sync.message);
  }, []);

  const syncNow = useCallback(async () => {
    if (!profile.id) {
      return;
    }

    await runReconnectSync({
      userId: profile.id,
      email: profile.email,
      role: profile.role,
    });
    refreshLocalState();
  }, [profile.email, profile.id, profile.role, refreshLocalState]);

  useEffect(() => {
    void hydrateHeldCarts();
    void hydrateOfflineSales().then(() => refreshLocalState());
    void pingSupabaseReachability().then(() => refreshLocalState());
  }, [refreshLocalState]);

  useEffect(() => {
    function onQueue() {
      refreshLocalState();
    }

    function onConnectivity() {
      refreshLocalState();
    }

    function onSync() {
      refreshLocalState();
    }

    async function recover() {
      const reachable = await pingSupabaseReachability();
      refreshLocalState();
      if (reachable) {
        await syncNow();
      }
    }

    function onOnline() {
      void recover();
    }

    function onVisible() {
      if (document.visibilityState === "visible") {
        void recover();
      }
    }

    window.addEventListener(OFFLINE_QUEUE_EVENT, onQueue);
    window.addEventListener(CONNECTIVITY_EVENT, onConnectivity);
    window.addEventListener(RECONNECT_SYNC_EVENT, onSync);
    window.addEventListener("online", onOnline);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);

    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void pingSupabaseReachability().then((reachable) => {
          refreshLocalState();
          if (reachable && getReconnectSyncStatus().pending > 0) {
            void syncNow();
          }
        });
      }
    }, 20000);

    return () => {
      window.removeEventListener(OFFLINE_QUEUE_EVENT, onQueue);
      window.removeEventListener(CONNECTIVITY_EVENT, onConnectivity);
      window.removeEventListener(RECONNECT_SYNC_EVENT, onSync);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(interval);
    };
  }, [refreshLocalState, syncNow]);

  const value = useMemo(
    () => ({ online, pending, syncing, message, syncNow }),
    [message, online, pending, syncNow, syncing],
  );

  return (
    <OfflineSyncContext.Provider value={value}>{children}</OfflineSyncContext.Provider>
  );
}

export function useOfflineSync(): OfflineSyncContextValue {
  const value = useContext(OfflineSyncContext);
  if (!value) {
    throw new Error("useOfflineSync must be used within OfflineSyncProvider.");
  }
  return value;
}
