import { isBackingOff, nextRetry } from "@/lib/offline/durable/backoff";
import { applyEffect } from "@/lib/offline/effects";
import type { SyncItem } from "@/lib/offline/operations";
import type { MirroredTable, Row, Tables } from "@/lib/offline/tables";

export const isUnsynced = (item: SyncItem) => item.status !== "synced";
export const isFailed = (item: SyncItem) => item.status === "failed" || item.status === "conflict";

export function inOrder(items: SyncItem[]): SyncItem[] {
  return [...items].sort((a, b) => a.seq - b.seq);
}

/** Records touched by an operation. */
function touched(item: SyncItem): string[] {
  return [...item.refs, ...item.effects.map((effect) => effect.id)];
}

/** Records whose later operations must wait for this one. */
function guarded(item: SyncItem): string[] {
  const keys = [...item.creates, ...item.effects.filter((e) => e.set && Object.keys(e.set).length > 0).map((e) => e.id)];
  if (item.kind === "sale_complete" || item.kind === "expense_create") {
    keys.push(`close:${item.payload.shift_id}`);
  }
  if (item.kind === "sale_refund") {
    keys.push(item.payload.sale_id);
  }
  if (item.kind === "customer_payment") {
    keys.push(item.payload.customer_id);
  }
  if (item.kind === "purchase_complete" && item.payload.supplier_id) {
    keys.push(item.payload.supplier_id);
  }
  if (item.kind === "supplier_payment") {
    keys.push(item.payload.supplier_id);
  }
  return keys;
}

function needs(item: SyncItem): string[] {
  return item.kind === "shift_close" ? [...touched(item), `close:${item.payload.id}`] : touched(item);
}

export type Outcome =
  | { status: "synced"; result?: Record<string, unknown> | null }
  /** `final` ends this run without further attempts. */
  | { status: "retry"; error: string; uncertain?: boolean; final?: boolean; auth?: boolean }
  | { status: "failed" | "conflict"; error: string; uncertain?: boolean };

export type DrainHandlers = {
  send: (item: SyncItem) => Promise<Outcome>;
  save: (item: SyncItem) => Promise<void>;
  /** Whether a repeated send of this operation is safe. */
  repeatable?: (item: SyncItem) => boolean;
  /** True once the connection is gone and nothing more should be attempted. */
  offline?: () => boolean;
  /** Whether the signed-in account may send this operation. */
  allowed: (item: SyncItem) => boolean;
  wait: (ms: number) => Promise<void>;
  now: () => string;
  /** Stop at an operation whose backoff has not passed. */
  respectBackoff?: boolean;
  jitter?: () => number;
  /** Unused: outbox flush continues through session errors when anon RPCs are enabled. */
  authPaused?: () => boolean;
  onAuthPause?: () => void;
};

const PRODUCT_KINDS = new Set<SyncItem["kind"]>([
  "product_create",
  "product_update",
  "stock_adjust",
  "category_create",
  "category_rename",
  "category_delete",
]);
const INDEPENDENT_OF_PRODUCT = new Set<SyncItem["kind"]>(["sale_complete", "sale_refund", "shift_open", "shift_close"]);

const MAX_ATTEMPTS = 3;
export const DRAIN_CONCURRENCY = 5;

/**
 * Sends independent operations in small concurrent batches. A rejected or
 * delayed operation holds back later ones that touch the same records only.
 */
export async function drainQueue(items: SyncItem[], handlers: DrainHandlers): Promise<{ synced: number; interrupted: boolean }> {
  const held = new Set<string>();
  const heldByProduct = new Set<string>();
  const inflight = new Set<string>();
  const hold = (item: SyncItem) => {
    const keys = guarded(item);
    if (PRODUCT_KINDS.has(item.kind)) {
      keys.forEach((id) => heldByProduct.add(id));
      return;
    }
    keys.forEach((id) => held.add(id));
  };
  const heldBlocked = (item: SyncItem) =>
    needs(item).some((id) => held.has(id) || (heldByProduct.has(id) && !INDEPENDENT_OF_PRODUCT.has(item.kind)));
  const blocked = (item: SyncItem) => heldBlocked(item) || needs(item).some((id) => inflight.has(id));
  let synced = 0;
  let interrupted = false;
  let saveChain = Promise.resolve();
  const save = (item: SyncItem) => {
    saveChain = saveChain.then(() => handlers.save(item));
    return saveChain;
  };

  const sendOne = async (original: SyncItem) => {
    guarded(original).forEach((id) => inflight.add(id));
    try {
      if (original.status === "syncing" && handlers.repeatable && !handlers.repeatable(original)) {
        await save({ ...original, status: "conflict", uncertain: true, error: "توقّف الإرسال في منتصفه وقد تكون العملية سُجّلت. راجع السجل قبل إعادة المحاولة." });
        hold(original);
        return;
      }

      let item: SyncItem = { ...original, status: "syncing", error: null };
      await save(item);
      let outcome: Outcome = { status: "retry", error: "" };
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
        if (attempt > 0) {
          await handlers.wait(400 * 2 ** (attempt - 1));
          if (handlers.offline?.()) {
            break;
          }
        }
        item = { ...item, attempts: item.attempts + 1 };
        try {
          outcome = await handlers.send(item);
        } catch (error) {
          console.error("sending a queued operation failed", item.kind, error);
          const safe = handlers.repeatable?.(item) ?? false;
          outcome = { status: "retry", error: "تعذر إكمال الإرسال. ستتم إعادة المحاولة تلقائيًا.", uncertain: !safe };
        }
        if (outcome.status !== "retry" || outcome.uncertain || (outcome.final && !outcome.auth)) {
          break;
        }
        if (outcome.auth) {
          break;
        }
      }

      if (outcome.status === "synced") {
        synced += 1;
        await save({ ...item, status: "synced", error: null, lastError: null, failedAt: null, authPaused: false, uncertain: false, next_retry_at: null, synced_at: handlers.now(), result: outcome.result ?? null });
      } else if (outcome.status === "retry") {
        await save({
          ...item,
          ...nextRetry(item, handlers.now(), handlers.jitter?.() ?? 0),
          status: outcome.uncertain ? "conflict" : "pending",
          error: outcome.error,
          uncertain: outcome.uncertain === true,
        });
        interrupted = true;
        hold(item);
      } else {
        await save({
          ...item,
          status: outcome.status,
          error: outcome.error,
          lastError: outcome.error,
          failedAt: handlers.now(),
          uncertain: outcome.uncertain === true,
          next_retry_at: null,
        });
        hold(item);
      }
    } finally {
      guarded(original).forEach((id) => inflight.delete(id));
    }
  };

  const remaining = inOrder(items).filter(isUnsynced);
  while (remaining.length > 0) {
    if (handlers.offline?.()) {
      return { synced, interrupted: true };
    }

    const batch: SyncItem[] = [];
    for (let index = 0; index < remaining.length && batch.length < DRAIN_CONCURRENCY; ) {
      const original = remaining[index];
      if (isFailed(original) || !handlers.allowed(original) || heldBlocked(original)) {
        hold(original);
        remaining.splice(index, 1);
        continue;
      }
      if (blocked(original)) {
        index += 1;
        continue;
      }
      if (handlers.respectBackoff && isBackingOff(original, Date.parse(handlers.now()))) {
        interrupted = true;
        hold(original);
        remaining.splice(index, 1);
        continue;
      }
      batch.push(original);
      remaining.splice(index, 1);
      guarded(original).forEach((id) => inflight.add(id));
    }

    if (batch.length === 0) {
      break;
    }
    batch.forEach((item) => guarded(item).forEach((id) => inflight.delete(id)));
    await Promise.all(batch.map((item) => sendOne(item)));
  }

  await saveChain;
  return { synced, interrupted };
}

// Operations the database records in one transaction, under a key it stores.
const ATOMIC_ROOT: Partial<Record<SyncItem["kind"], MirroredTable>> = {
  sale_complete: "sales",
  customer_payment: "payments",
  purchase_complete: "purchases",
  sale_refund: "sale_refunds",
};

export const rootTable = (item: SyncItem): MirroredTable | undefined => ATOMIC_ROOT[item.kind];

/** The database row an atomic operation produced, when `rows` already holds it. */
export function recordedRoot(item: SyncItem, rows: readonly Row[]): Row | undefined {
  const table = rootTable(item);
  const root = table && item.effects.find((e) => e.table === table && e.insert);
  if (!root) {
    return undefined;
  }
  const key = item.idempotency_key || item.id;
  const payloadId = item.kind === "sale_complete" ? item.payload.id : undefined;
  return rows.find((row) => row.id === root.id || row.id === item.id || row.id === payloadId || row.idempotency_key === key || row.client_sync_id === key);
}

/** A sale is already on the server when its lines are present, even if the sale id changed. */
export function recordedSaleLines(item: SyncItem, saleItems: readonly Row[]): boolean {
  if (item.kind !== "sale_complete") {
    return false;
  }
  const saleIds = new Set([item.id, item.payload.id, item.idempotency_key, item.client_sync_id].filter((value): value is string => Boolean(value)));
  return saleItems.some((row) => typeof row.sale_id === "string" && saleIds.has(row.sale_id));
}

/**
 * Replaces tables with database rows and reapplies operations the database
 * had not confirmed when those rows were read. `recorded` names operations
 * whose result the rows already contain.
 */
export function rebase(
  tables: Tables,
  fresh: Partial<Record<MirroredTable, Row[]>>,
  items: SyncItem[],
  confirmedBefore: ReadonlySet<string>,
  recorded: ReadonlySet<string> = new Set(),
): void {
  const names = Object.keys(fresh) as MirroredTable[];
  const applied = new Set(recorded);
  for (const item of items) {
    const table = rootTable(item);
    const rows = table ? fresh[table] : undefined;
    if (rows && !confirmedBefore.has(item.id) && recordedRoot(item, rows)) {
      applied.add(item.id);
    }
    if (!applied.has(item.id) && !confirmedBefore.has(item.id) && fresh.sale_items && recordedSaleLines(item, fresh.sale_items)) {
      applied.add(item.id);
    }
  }
  for (const name of names) {
    tables[name] = new Map((fresh[name] ?? []).map((row) => [row.id, row]));
  }
  for (const item of inOrder(items)) {
    if (confirmedBefore.has(item.id) || applied.has(item.id)) {
      continue;
    }
    for (const effect of item.effects) {
      if (names.includes(effect.table)) {
        applyEffect(tables, effect);
      }
    }
  }
}

/** The operation and every later unsynced one that depends on records it created. */
export function withDependents(items: SyncItem[], id: string): SyncItem[] {
  const ordered = inOrder(items).filter(isUnsynced);
  const root = ordered.find((item) => item.id === id);
  if (!root) {
    return [];
  }
  const created = new Set(root.creates);
  const chosen = [root];
  for (const item of ordered) {
    if (item.seq > root.seq && touched(item).some((ref) => created.has(ref))) {
      chosen.push(item);
      item.creates.forEach((ref) => created.add(ref));
    }
  }
  return chosen;
}

export function countQueue(items: SyncItem[]): { pending: number; failed: number } {
  const failed = items.filter(isFailed).length;
  const pending = items.filter((item) => (item.status === "pending" || item.status === "syncing") && !isFailed(item)).length;
  return { pending, failed };
}
