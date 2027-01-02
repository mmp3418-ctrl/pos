import { isOnline } from "@/lib/offline/connectivity";
import { deadline, isMissingFunction, observe } from "@/lib/offline/remote";
import { fetchSettingsRow } from "@/lib/settings/canonical-row";
import { createSyncClient } from "@/lib/supabase/client";
import {
  hydratePinnedState,
  loadPinnedState,
  mergePinnedState,
  normalizePinnedItems,
  savePinnedState,
  type PinnedState,
} from "@/lib/pos/pinned-items";
import { scheduleComputerSnapshot } from "@/lib/offline/durable/computer-store";

let inflight: Promise<PinnedState> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let lastSyncedIds: string[] | null = null;

function missing(code: string | undefined, status: number): boolean {
  return code === "PGRST202" || code === "PGRST204" || code === "42703" || code === "42883" || status === 404;
}

async function pushSettings(state: PinnedState): Promise<boolean> {
  const client = createSyncClient();
  const ids = state.items.map((item) => item.product_id);
  const response = observe(
    await client
      .rpc("upsert_store_settings_sync", {
        p_payload: { id: "default", pinned_product_ids: ids, pinned_pos_items: state.items },
      })
      .abortSignal(deadline()),
  );
  if (response.error) {
    if (missing(response.error.code, response.status) || isMissingFunction(response)) {
      return false;
    }
    throw new Error(response.error.message ?? "تعذر حفظ المثبتات في إعدادات المتجر.");
  }
  return true;
}

async function pushProduct(id: string, pinned: boolean, sort: number | null): Promise<void> {
  const client = createSyncClient();
  const response = observe(
    await client
      .rpc("upsert_product_sync", {
        p_payload: { id, pinned, pinned_sort: sort },
      })
      .abortSignal(deadline()),
  );
  if (response.error && !missing(response.error.code, response.status) && !isMissingFunction(response)) {
    throw new Error(response.error.message ?? "تعذر مزامنة تثبيت الصنف.");
  }
}

async function pushProducts(state: PinnedState, previous: string[] | null): Promise<void> {
  const current = new Set(state.items.map((item) => item.product_id));
  for (const id of previous ?? []) {
    if (!current.has(id)) {
      await pushProduct(id, false, null);
    }
  }
  for (const item of state.items) {
    await pushProduct(item.product_id, true, item.sort_order);
  }
}

async function pullSettings(): Promise<PinnedState | null> {
  const client = createSyncClient();
  const response = observe(await fetchSettingsRow(client, "*", { signal: deadline() }));
  if (response.error) {
    return null;
  }
  if (!response.data || typeof response.data !== "object") {
    return null;
  }
  const row = response.data as { pinned_pos_items?: unknown; pinned_product_ids?: unknown; updated_at?: unknown };
  const items = Array.isArray(row.pinned_pos_items)
    ? row.pinned_pos_items
    : Array.isArray(row.pinned_product_ids)
      ? row.pinned_product_ids.map((product_id, sort_order) => ({ product_id, sort_order }))
      : null;
  if (!items) {
    return null;
  }
  return {
    items: normalizePinnedItems(items),
    updated_at: typeof row.updated_at === "string" ? row.updated_at : "",
    pending: false,
  };
}

async function runSync(): Promise<PinnedState> {
  const local = await hydratePinnedState();
  scheduleComputerSnapshot({ pinnedProductIds: local.items.map((item) => item.product_id) });
  if (lastSyncedIds === null && !local.pending) {
    lastSyncedIds = local.items.map((item) => item.product_id);
  }
  if (!isOnline()) {
    return local;
  }

  try {
    if (local.pending) {
      await pushSettings(local);
      await pushProducts(local, lastSyncedIds);
      const saved = { ...local, pending: false };
      savePinnedState(saved, false);
      lastSyncedIds = saved.items.map((item) => item.product_id);
      return saved;
    }
    const remote = await pullSettings();
    if (!remote) {
      return local;
    }
    const merged = mergePinnedState(local, remote);
    if (merged.items.length === 0 && local.items.length > 0) {
      return local;
    }
    if (JSON.stringify(merged.items) !== JSON.stringify(local.items)) {
      savePinnedState({ ...merged, pending: false }, false);
    }
    lastSyncedIds = loadPinnedState().items.map((item) => item.product_id);
    return loadPinnedState();
  } catch (error) {
    console.warn("pinned items sync skipped", error);
    return loadPinnedState();
  }
}

export function syncPinnedItems(): Promise<PinnedState> {
  inflight ??= runSync().finally(() => {
    inflight = null;
  });
  return inflight;
}

export function schedulePinnedSync(): void {
  if (timer) {
    clearTimeout(timer);
  }
  timer = setTimeout(() => {
    timer = null;
    void syncPinnedItems();
  }, 80);
}
