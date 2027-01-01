import { instanceScoped } from "@/lib/instance";
import type { OperationKind, SyncItem } from "@/lib/offline/operations";

export const OUTBOX_STORAGE_KEY = instanceScoped("manzuma.outbox.v1");

export type OutboxRecord = {
  id: string;
  kind: string;
  idempotency_key: string;
  entity: string;
  op: string;
  payload: unknown;
  attempts: number;
  updated_at: string;
  status: SyncItem["status"] | "pending";
  retry_count?: number;
  next_retry_at?: string | null;
  error: string | null;
  lastError?: string | null;
  failedAt?: string | null;
  authPaused?: boolean;
};

const ENTITY: Record<OperationKind, string> = {
  product_create: "products",
  product_update: "products",
  category_create: "categories",
  category_rename: "categories",
  category_delete: "categories",
  stock_adjust: "products",
  shift_open: "shifts",
  shift_close: "shifts",
  sale_complete: "sales",
  sale_refund: "returns",
  customer_create: "debts",
  customer_update: "debts",
  customer_payment: "payments",
  expense_create: "expenses",
  supplier_create: "suppliers",
  supplier_payment: "payments",
  purchase_complete: "purchases",
};

export function toOutboxRecord(item: SyncItem): OutboxRecord {
  return {
    id: item.id,
    kind: item.kind,
    idempotency_key: item.idempotency_key || item.id,
    entity: ENTITY[item.kind],
    op: item.kind === "sale_complete" ? "create_sale_atomic" : item.kind,
    payload: item.payload,
    attempts: item.attempts,
    updated_at: item.synced_at || item.next_retry_at || item.created_at,
    status: item.status,
    retry_count: item.retry_count,
    next_retry_at: item.next_retry_at,
    error: item.error,
    lastError: item.lastError ?? item.error,
    failedAt: item.failedAt ?? null,
    ...(item.authPaused === true ? { authPaused: true } : {}),
  };
}

function extraOutboxRecords(): OutboxRecord[] {
  if (typeof window === "undefined") {
    return [];
  }
  const extras: OutboxRecord[] = [];
  try {
    const settingsRaw = window.localStorage.getItem(instanceScoped("manzuma.store-settings.v1"));
    const settings = settingsRaw ? (JSON.parse(settingsRaw) as { pending_db_sync?: boolean; pending?: unknown; updated_at?: string; db_error?: string | null; sync?: { idempotency_key?: string; retry_count?: number; status?: string; lastError?: string | null; failedAt?: string | null } }) : null;
    if (settings?.pending_db_sync) {
      const failed = settings.sync?.status === "failed";
      extras.push({
        id: "settings-default",
        kind: "settings_update",
        idempotency_key: settings.sync?.idempotency_key || "settings-default",
        entity: "store_settings",
        op: "upsert_store_settings_sync",
        payload: settings.pending ?? {},
        attempts: settings.sync?.retry_count ?? 0,
        updated_at: settings.updated_at || new Date().toISOString(),
        status: failed ? "failed" : "pending",
        error: failed ? settings.sync?.lastError ?? settings.db_error ?? null : null,
        lastError: failed ? settings.sync?.lastError ?? settings.db_error ?? null : null,
        failedAt: failed ? settings.sync?.failedAt ?? null : null,
      });
    }
  } catch (error) {
    console.warn("settings outbox skipped", error);
  }
  try {
    const pinnedRaw = window.localStorage.getItem(instanceScoped("manzuma.pos.pinned-items.v1"));
    const pinned = pinnedRaw ? (JSON.parse(pinnedRaw) as { pending?: boolean; items?: unknown; updated_at?: string }) : null;
    if (pinned?.pending) {
      extras.push({
        id: "pinned-items",
        kind: "pinned_update",
        idempotency_key: `pinned:${pinned.updated_at || "local"}`,
        entity: "pinned_items",
        op: "upsert_store_settings_sync",
        payload: pinned.items ?? [],
        attempts: 0,
        updated_at: pinned.updated_at || new Date().toISOString(),
        status: "pending",
        error: null,
      });
    }
  } catch (error) {
    console.warn("pinned outbox skipped", error);
  }
  return extras;
}

export function persistOutboxReplica(items: SyncItem[]): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(
      OUTBOX_STORAGE_KEY,
      JSON.stringify([
        ...items.filter((item) => item.status !== "synced").map((item) => ({ ...item, ...toOutboxRecord(item) })),
        ...extraOutboxRecords(),
      ]),
    );
  } catch (error) {
    console.warn("outbox replica could not use localStorage", error);
  }
}

export function persistOutboxExtras(): void {
  const queue = readOutboxReplica().filter(
    (item): item is SyncItem => Boolean(item && typeof item === "object" && "effects" in item && "kind" in item),
  );
  persistOutboxReplica(queue);
}

export function readOutboxReplica(): unknown[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(OUTBOX_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.warn("outbox replica unreadable", error);
    return [];
  }
}
