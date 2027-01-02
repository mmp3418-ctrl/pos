import { clearSessionCache } from "@/lib/cache/session-cache";
import { instanceScoped } from "@/lib/instance";
import { clearOperationalOfflineStores, persistOfflineHeldCarts, persistOfflineSalesQueue } from "@/lib/offline-db";
import { clearComputerOperationalSnapshot } from "@/lib/offline/durable/computer-store";
import { persistOutboxReplica } from "@/lib/offline/outbox";
import { localStoreAvailable, mutateState } from "@/lib/offline/store";
import { saveHeldCarts } from "@/lib/pos/held-carts";
import { saveOfflineSales } from "@/lib/pos/offline-queue";

export const LOCAL_RESET_HOLD_KEY = instanceScoped("manzuma.local-reset-hold");

const OPERATIONAL_TABLES = [
  "products",
  "sales",
  "sale_items",
  "shifts",
  "sale_refunds",
  "sale_refund_items",
  "customers",
  "payments",
  "expenses",
  "stock_movements",
] as const;

const OPERATIONAL_KEYS = [
  instanceScoped("manzuma.outbox.v1"),
  instanceScoped("manzuma.pos.offline-sales.v1"),
  instanceScoped("manzuma.pos.held-carts.v1"),
  instanceScoped("manzuma.pos.last-receipt.v1"),
];

export function isLocalResetHold(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(LOCAL_RESET_HOLD_KEY) === "1";
  } catch (error) {
    console.warn("local reset hold unreadable", error);
    return false;
  }
}

export function setLocalResetHold(active: boolean): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    if (active) {
      window.localStorage.setItem(LOCAL_RESET_HOLD_KEY, "1");
    } else {
      window.localStorage.removeItem(LOCAL_RESET_HOLD_KEY);
    }
  } catch (error) {
    console.warn("local reset hold not stored", error);
  }
}

export function clearLocalResetHold(): void {
  setLocalResetHold(false);
}

/** Clears local operational data, keeps the signed-in session, and reloads so counters start at zero. */
export async function clearOperationalLocalDataAndReload(): Promise<void> {
  setLocalResetHold(true);
  if (localStoreAvailable()) {
    try {
      await mutateState((state) => {
        for (const table of OPERATIONAL_TABLES) {
          state.tables[table] = new Map();
        }
        state.queue = [];
        state.meta = {
          ...state.meta,
          pulled_at: new Date().toISOString(),
          local_only: true,
          seq: 0,
          ids: {},
        };
      });
    } catch (error) {
      console.warn("clearing the local mirror failed", error);
    }
  }
  await clearOperationalOfflineStores();
  saveHeldCarts([]);
  saveOfflineSales([]);
  await persistOfflineHeldCarts([]);
  await persistOfflineSalesQueue([]);
  persistOutboxReplica([]);
  await clearComputerOperationalSnapshot();
  for (const key of OPERATIONAL_KEYS) {
    try {
      window.localStorage.removeItem(key);
    } catch (error) {
      console.warn("clearing a local operational key failed", key, error);
    }
  }
  clearSessionCache();
  window.location.reload();
}
