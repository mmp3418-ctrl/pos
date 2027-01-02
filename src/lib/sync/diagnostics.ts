import { getRealtimeChannelState } from "@/lib/pos/realtime";
import { idbGetAll, POS_EXPENSES, POS_HELD, POS_INVOICES, POS_OUTBOX, POS_PRODUCTS, POS_RETURNS } from "@/lib/pos/idb";
import { readStoreSettings, SETTINGS_STORAGE_KEY } from "@/lib/settings/storage";
import { readLocalUsers } from "@/lib/settings/users";
import { getCacheReads } from "@/lib/sync/cache-hits";
import { readAllSyncCursors } from "@/lib/sync/cursor";
import { pendingOutboxCount } from "@/lib/sync/outbox";

export type HybridTableStats = {
  rows: number;
  reads: number;
};

export type HybridSnapshot = {
  online: boolean;
  cache: Record<string, HybridTableStats>;
  pendingOutbox: number;
  lastSyncedAt: Record<string, string | null>;
  realtime: Record<string, string>;
  serviceWorker: {
    supported: boolean;
    controller: string | null;
    controlled: boolean;
  };
};

const STORE_TABLE: Record<string, string> = {
  [POS_PRODUCTS]: "products",
  [POS_INVOICES]: "sales",
  [POS_RETURNS]: "returns",
  [POS_EXPENSES]: "expenses",
  [POS_HELD]: "held_invoices",
  [POS_OUTBOX]: "outbox",
};

const DEBUG_KEY = "manzuma.hybrid-debug";

function emptyStats(): HybridTableStats {
  return { rows: 0, reads: 0 };
}

function isDebugEnabled(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  if (process.env.NODE_ENV !== "production") {
    return true;
  }
  try {
    return window.localStorage.getItem(DEBUG_KEY) === "1";
  } catch {
    return false;
  }
}

function serviceWorkerState(): HybridSnapshot["serviceWorker"] {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    return { supported: false, controller: null, controlled: false };
  }
  const controller = navigator.serviceWorker.controller;
  return {
    supported: true,
    controller: controller?.scriptURL ?? null,
    controlled: Boolean(controller),
  };
}

export async function collectHybridSnapshot(): Promise<HybridSnapshot> {
  const reads = getCacheReads();
  const cache: Record<string, HybridTableStats> = {
    products: emptyStats(),
    sales: emptyStats(),
    returns: emptyStats(),
    expenses: emptyStats(),
    held_invoices: emptyStats(),
    store_settings: emptyStats(),
    pos_users: emptyStats(),
    outbox: emptyStats(),
  };

  const stores = [POS_PRODUCTS, POS_INVOICES, POS_RETURNS, POS_EXPENSES, POS_HELD, POS_OUTBOX] as const;
  await Promise.all(
    stores.map(async (store) => {
      try {
        const rows = await idbGetAll(store);
        const table = STORE_TABLE[store] ?? store;
        cache[table] = {
          rows: rows.length,
          reads: reads[store]?.reads ?? 0,
        };
      } catch (error) {
        console.warn("hybrid cache snapshot failed", store, error instanceof Error ? error.name : "unknown");
      }
    }),
  );

  try {
    readStoreSettings();
    cache.store_settings = {
      rows: typeof window !== "undefined" && window.localStorage.getItem(SETTINGS_STORAGE_KEY) ? 1 : 0,
      reads: 0,
    };
  } catch {
    cache.store_settings = emptyStats();
  }

  try {
    cache.pos_users = { rows: readLocalUsers().length, reads: 0 };
  } catch {
    cache.pos_users = emptyStats();
  }

  const cursors = readAllSyncCursors();
  return {
    online: typeof navigator === "undefined" ? false : navigator.onLine,
    cache,
    pendingOutbox: await pendingOutboxCount(),
    lastSyncedAt: {
      products: cursors.products ?? null,
      sales: cursors.sales ?? null,
      returns: cursors.returns ?? null,
      expenses: cursors.expenses ?? null,
      held_invoices: cursors.held_invoices ?? null,
      store_settings: cursors.store_settings ?? null,
      pos_users: cursors.pos_users ?? null,
    },
    realtime: getRealtimeChannelState(),
    serviceWorker: serviceWorkerState(),
  };
}

declare global {
  interface Window {
    __POS_HYBRID__?: () => Promise<HybridSnapshot>;
  }
}

export function startHybridDiagnostics(): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  window.__POS_HYBRID__ = collectHybridSnapshot;
  if (!isDebugEnabled()) {
    return () => {
      if (window.__POS_HYBRID__ === collectHybridSnapshot) {
        delete window.__POS_HYBRID__;
      }
    };
  }
  const timer = window.setTimeout(() => {
    void collectHybridSnapshot()
      .then((snapshot) => {
        console.info("[POS hybrid]", snapshot);
      })
      .catch((error) => {
        console.warn("hybrid diagnostics failed", error instanceof Error ? error.name : "unknown");
      });
  }, 1200);
  return () => {
    window.clearTimeout(timer);
    if (window.__POS_HYBRID__ === collectHybridSnapshot) {
      delete window.__POS_HYBRID__;
    }
  };
}
