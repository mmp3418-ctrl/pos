import { persistOfflineStoreSettings } from "@/lib/offline-db";
import { mapSettingsRow } from "@/lib/data/settings";
import { writeModuleCache } from "@/lib/cache/session-cache";
import { pullAllTables } from "@/lib/offline/mirror";
import { fetchCloudSnapshot } from "@/lib/offline/pull-snapshot";
import { isBrowserOffline, pingSupabaseReachability } from "@/lib/offline/connectivity";
import { readState } from "@/lib/offline/store";
import { scheduleComputerSnapshot } from "@/lib/offline/durable/computer-store";
import { clearLocalResetHold } from "@/lib/setup/local-reset";
import { emitSyncEvent } from "@/lib/sync/bus";
import { readPosSession } from "@/lib/auth/pos-session";

export type CloudPullResult = { ok: boolean; products: number; sales: number };

/** Pulls cloud data into IndexedDB and localStorage without dropping the local outbox. */
export async function pullFromCloud(options?: { liftHold?: boolean }): Promise<CloudPullResult> {
  if (options?.liftHold) {
    clearLocalResetHold();
  }
  if (isBrowserOffline()) {
    await pingSupabaseReachability();
  }
  if (isBrowserOffline() || !readPosSession()?.user.id) {
    return { ok: false, products: 0, sales: 0 };
  }

  const pulled = await pullAllTables();
  const snapshot = await fetchCloudSnapshot();
  if (snapshot?.settings) {
    const mapped = mapSettingsRow(snapshot.settings);
    await persistOfflineStoreSettings(mapped);
    writeModuleCache("settings", mapped);
  }

  const state = await readState();
  scheduleComputerSnapshot({
    products: [...state.tables.products.values()],
    categories: [...state.tables.categories.values()],
    sales: [...state.tables.sales.values()],
    sale_items: [...state.tables.sale_items.values()],
    shifts: [...state.tables.shifts.values()],
    returns: [...state.tables.sale_refunds.values()],
    return_items: [...state.tables.sale_refund_items.values()],
    debts: [...state.tables.customers.values()],
    payments: [...state.tables.payments.values()],
    expenses: [...state.tables.expenses.values()],
    sessionUser: readPosSession()?.user ?? null,
    outbox: state.queue.filter((item) => item.status !== "synced"),
  });
  // Concrete domains refresh the screens without retriggering another full cloud pull.
  emitSyncEvent(["products", "categories", "sales", "customers", "suppliers", "purchases", "shifts", "expenses", "settings", "reports"]);
  return { ok: pulled, products: state.tables.products.size, sales: state.tables.sales.size };
}
