import { writeModuleCache, writeShellCache } from "@/lib/cache/session-cache";
import { loadLiveShellState } from "@/lib/data/session";
import { loadPosCatalog } from "@/lib/data/pos";
import { loadProductsModule } from "@/lib/data/inventory";
import { completeSaleInstant } from "@/lib/data/pos";
import { isNetworkCheckoutFailure } from "@/lib/pos/checkout-network";
import {
  pendingOfflineSales,
  removeOfflineSale,
  updateOfflineSale,
  type QueuedOfflineSale,
} from "@/lib/pos/offline-queue";
import { persistOfflineProducts, normalizeCatalogProducts } from "@/lib/offline-db";
import { isBrowserOffline, pingSupabaseReachability } from "@/lib/offline/connectivity";
import { createClient } from "@/lib/supabase/client";
import { emitSyncEvent } from "@/lib/sync/bus";
import type { UserRole } from "@/types/database";

export const RECONNECT_SYNC_EVENT = "manzuma.offline.sync";

export type ReconnectSyncStatus = {
  running: boolean;
  pending: number;
  message: string | null;
};

let running = false;
let lastStatus: ReconnectSyncStatus = {
  running: false,
  pending: 0,
  message: null,
};

function notify(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(new Event(RECONNECT_SYNC_EVENT));
}

function setStatus(patch: Partial<ReconnectSyncStatus>): void {
  lastStatus = {
    ...lastStatus,
    pending: pendingOfflineSales().length,
    ...patch,
  };
  notify();
}

export function getReconnectSyncStatus(): ReconnectSyncStatus {
  return {
    ...lastStatus,
    pending: pendingOfflineSales().length,
  };
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function replaySale(sale: QueuedOfflineSale): Promise<"ok" | "retry" | "fail"> {
  updateOfflineSale(sale.id, { status: "syncing", error: null });

  try {
    const { data, error } = await completeSaleInstant(
      createClient(),
      {
        p_shift_id: sale.shift_id,
        p_discount: sale.discount,
        p_payment_method: sale.payment_method,
        p_items: sale.items,
        p_customer_id: null,
      },
      {
        p_customer_id: null,
        p_shift_id: sale.shift_id,
        p_discount: sale.discount,
        p_paid_amount: sale.paid_amount,
        p_payment_method: sale.payment_method,
        p_items: sale.items,
      },
      { idempotencyKey: sale.idempotency_key || sale.id, snapshot: sale.snapshot },
    );

    if (error || !data) {
      if (isNetworkCheckoutFailure(error)) {
        updateOfflineSale(sale.id, { status: "pending", error: error ?? null });
        return "retry";
      }
      updateOfflineSale(sale.id, {
        status: "failed",
        error: error ?? "تعذر مزامنة الفاتورة.",
      });
      return "fail";
    }

    removeOfflineSale(sale.id);
    return "ok";
  } catch (syncError: unknown) {
    const message =
      syncError instanceof Error ? syncError.message : "تعذر مزامنة الفاتورة.";
    if (isNetworkCheckoutFailure(message)) {
      updateOfflineSale(sale.id, { status: "pending", error: message });
      return "retry";
    }
    updateOfflineSale(sale.id, { status: "failed", error: message });
    return "fail";
  }
}

let drainPromise: Promise<void> | null = null;

export async function drainOfflineSalesQueue(): Promise<void> {
  if (drainPromise) {
    return drainPromise;
  }

  drainPromise = drainOfflineSalesQueueInner().finally(() => {
    drainPromise = null;
  });
  return drainPromise;
}

async function drainOfflineSalesQueueInner(): Promise<void> {
  const queued = pendingOfflineSales();
  const seen = new Set<string>();

  for (const sale of queued) {
    const key = sale.idempotency_key || sale.id;
    if (seen.has(key)) {
      removeOfflineSale(sale.id);
      continue;
    }
    seen.add(key);

    let attempt = 0;
    let result: "ok" | "retry" | "fail" = "retry";
    while (attempt < 3 && result === "retry") {
      result = await replaySale(sale);
      if (result === "retry") {
        attempt += 1;
        if (attempt < 3) {
          await wait(400 * 2 ** (attempt - 1));
        }
      }
    }

    if (result === "retry") {
      break;
    }
  }
}

export async function refreshOfflineCatalogs(input: {
  userId: string;
  email?: string | null;
  role: UserRole;
}): Promise<void> {
  const supabase = createClient();
  const [posCatalog, productsCatalog, shell] = await Promise.all([
    loadPosCatalog(supabase),
    loadProductsModule(supabase, input.role),
    loadLiveShellState(supabase, input.userId, input.email),
  ]);

  writeModuleCache("pos", posCatalog);
  writeModuleCache("products", productsCatalog);
  void persistOfflineProducts(normalizeCatalogProducts(posCatalog));

  if (shell.profile) {
    writeShellCache({
      storeSettings: shell.storeSettings,
      profile: shell.profile,
      activeShift: shell.activeShift,
    });
    writeModuleCache("settings", shell.storeSettings);
  }
}

export async function runReconnectSync(input: {
  userId: string;
  email?: string | null;
  role: UserRole;
}): Promise<ReconnectSyncStatus> {
  if (running) {
    return getReconnectSyncStatus();
  }

  if (isBrowserOffline()) {
    const reachable = await pingSupabaseReachability();
    if (!reachable) {
      setStatus({
        running: false,
        message:
          pendingOfflineSales().length > 0
            ? "لا يوجد اتصال. الفواتير المحلية بانتظار المزامنة."
            : "لا يوجد اتصال. يتم العرض من النسخة المحلية.",
      });
      return getReconnectSyncStatus();
    }
  } else {
    const reachable = await pingSupabaseReachability();
    if (!reachable) {
      setStatus({
        running: false,
        message: "تعذر الوصول إلى الخادم. ستتم إعادة المحاولة تلقائيًا.",
      });
      return getReconnectSyncStatus();
    }
  }

  running = true;
  setStatus({ running: true, message: "جارٍ المزامنة..." });

  try {
    await drainOfflineSalesQueue();
    await refreshOfflineCatalogs(input);
    emitSyncEvent("all");
    const remaining = pendingOfflineSales().length;
    setStatus({
      running: false,
      pending: remaining,
      message:
        remaining > 0
          ? `فواتير بانتظار المزامنة: ${remaining}`
          : null,
    });
  } catch {
    setStatus({
      running: false,
      message: "تعذر إكمال المزامنة. أعد المحاولة.",
    });
  } finally {
    running = false;
  }

  return getReconnectSyncStatus();
}
