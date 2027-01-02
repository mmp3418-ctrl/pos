import { persistOfflinePosUsers, persistOfflineStoreSettings, readOfflinePosUsers, readOfflineStoreSettings } from "@/lib/offline-db";
import { readComputerSnapshot, type ComputerSnapshot } from "@/lib/offline/durable/computer-store";
import { readOutboxReplica } from "@/lib/offline/outbox";
import { requestPersistentStorage } from "@/lib/offline/durable/persistence";
import { localStoreAvailable, mutateState, readState } from "@/lib/offline/store";
import { normalizeRow } from "@/lib/offline/normalize";
import { MIRRORED_TABLES, type MirroredTable, type Row } from "@/lib/offline/tables";
import { hydratePinnedState, normalizePinnedItems, savePinnedState } from "@/lib/pos/pinned-items";
import { isLocalResetHold } from "@/lib/setup/local-reset";
import { isBlankSetting } from "@/lib/settings/reconcile";

const TABLE_FOR = {
  products: "products",
  categories: "categories",
  sales: "sales",
  sale_items: "sale_items",
  shifts: "shifts",
  returns: "sale_refunds",
  return_items: "sale_refund_items",
  debts: "customers",
  payments: "payments",
  expenses: "expenses",
} as const satisfies Record<string, MirroredTable>;

const asRows = (rows: unknown[]): Row[] =>
  rows.flatMap((row) => (row && typeof row === "object" && typeof (row as { id?: unknown }).id === "string" ? [row as Row] : []));

async function restoreMirror(snapshot: ComputerSnapshot): Promise<void> {
  if (!localStoreAvailable()) {
    return;
  }
  const state = await readState();
  const emptyTables = MIRRORED_TABLES.every((table) => state.tables[table].size === 0);
  const emptyQueue = state.queue.length === 0;
  if (!emptyTables && !emptyQueue) {
    return;
  }
  await mutateState((next) => {
    if (emptyTables) {
      for (const [key, table] of Object.entries(TABLE_FOR) as Array<[keyof typeof TABLE_FOR, MirroredTable]>) {
        if (next.tables[table].size > 0) {
          continue;
        }
        for (const row of asRows(snapshot[key])) {
          next.tables[table].set(row.id, table === "products" ? normalizeRow("products", row) : row);
        }
      }
    }
    if (emptyQueue) {
      const source = snapshot.outbox.length > 0 ? snapshot.outbox : readOutboxReplica();
      next.queue = source.filter(
        (item): item is (typeof next.queue)[number] =>
          Boolean(item && typeof item === "object" && "id" in item && "kind" in item && "effects" in item),
      );
    }
  });
}

/** Reads the computer copy first and fills any empty local stores from it. */
export async function hydrateComputerStore(): Promise<ComputerSnapshot> {
  void requestPersistentStorage();
  if (typeof navigator !== "undefined") {
    void navigator.storage?.persist?.();
  }
  const snapshot = await readComputerSnapshot();

  const pinned = await hydratePinnedState();
  if (pinned.items.length === 0 && snapshot.pinnedProductIds.length > 0) {
    savePinnedState(
      {
        items: normalizePinnedItems(snapshot.pinnedProductIds.map((product_id, sort_order) => ({ product_id, sort_order }))),
        updated_at: snapshot.saved_at || new Date().toISOString(),
        pending: false,
      },
      false,
    );
  }

  const users = await readOfflinePosUsers<{ id: string }>();
  const snapshotUsers = snapshot.users.filter(
    (user): user is { id: string } => Boolean(user && typeof user === "object" && typeof (user as { id?: unknown }).id === "string"),
  );
  if (users.length === 0 && snapshotUsers.length > 0) {
    await persistOfflinePosUsers(snapshotUsers);
  }

  const settings = await readOfflineStoreSettings<{ store_name?: string; uninitialized?: boolean }>();
  if (snapshot.storeName && (!settings?.store_name || isBlankSetting("store_name", settings.store_name))) {
    await persistOfflineStoreSettings({ ...(settings ?? {}), store_name: snapshot.storeName, uninitialized: false });
  }

  try {
    if (!isLocalResetHold()) {
      await restoreMirror(snapshot);
    }
  } catch (error) {
    console.warn("computer snapshot restore skipped", error);
  }
  return snapshot;
}
