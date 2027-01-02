import { decimal, fixed, parseFixedNumber } from "@/lib/offline/amounts";
import { readPosSession } from "@/lib/auth/pos-session";
import { instanceScoped } from "@/lib/instance";
import { isBackingOff } from "@/lib/offline/durable/backoff";
import { clearAuthSyncPause } from "@/lib/offline/auth-pause";
import { isAuthErrorText } from "@/lib/offline/remote";
import { pendingOfflineSales, updateOfflineSale } from "@/lib/pos/offline-queue";
import { readLocalSettings, writeLocalSettings } from "@/lib/settings/local-store";
import { isBrowserOffline, pingSupabaseReachability } from "@/lib/offline/connectivity";
import { scheduleBackgroundSync } from "@/lib/offline/durable/background-sync";
import { newId } from "@/lib/offline/durable/id";
import { scheduleComputerSnapshot, writeComputerSnapshot } from "@/lib/offline/durable/computer-store";
import { requestPersistentStorage } from "@/lib/offline/durable/persistence";
import { withSyncKeys } from "@/lib/offline/durable/snapshot";
import { applyEffect, revertEffect } from "@/lib/offline/effects";
import { claimMirror, ensureMirror, invalidateMirror, refreshMirror, remapIds } from "@/lib/offline/mirror";
import { holdCreatedStock, holdSoldStock } from "@/lib/pos/local-stock";
import { clearLocalResetHold } from "@/lib/setup/local-reset";
import { OPERATION_MUTATION, OperationRejected, normalizeProductFields, planOperation, type Operation, type SyncItem } from "@/lib/offline/operations";
import { flushOutboxBatch, sendFlushJob } from "@/lib/offline/flush-executor";
import { persistOutboxReplica, toOutboxRecord } from "@/lib/offline/outbox";
import { drainQueue, isFailed, isUnsynced, withDependents, type Outcome } from "@/lib/offline/queue";
import { deadline, isMissingFunction, isTransient, observe, type RemoteResponse } from "@/lib/offline/remote";
import { UNKEYED_KINDS, hasAtomicSale, sendOperation } from "@/lib/offline/sender";
import { localStoreAvailable, mutateState, readBackupQueue, readQueue, readState, stashOperation, type LocalState } from "@/lib/offline/store";
import { MIRRORED_TABLES, emptyTables, type MirroredTable } from "@/lib/offline/tables";
import { createSyncClient } from "@/lib/supabase/client";
import { emitSyncEvent } from "@/lib/sync/bus";
import { domainsForMutation } from "@/lib/sync/domains";

const NO_LOCAL_COPY = "بيانات المتجر غير محفوظة على هذا الجهاز بعد. اتصل بالإنترنت مرة واحدة لتحميلها.";
const KEEP_IDS = 1000;
const LOCK = instanceScoped("manzuma-sync-flush");

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const now = () => new Date().toISOString();

export { newId };

function announce(items: SyncItem[]): void {
  if (items.length > 0) {
    emitSyncEvent(items.flatMap((item) => domainsForMutation(OPERATION_MUTATION[item.kind])));
  }
}

function touchedTables(items: SyncItem[]): MirroredTable[] {
  const tables = new Set(items.flatMap((item) => item.effects.map((e) => e.table)));
  if (tables.has("sales")) {
    tables.add("payments").add("sale_items");
  }
  if (tables.has("purchases")) {
    tables.add("payments");
  }
  return [...tables];
}

function drop(state: LocalState, items: SyncItem[]): void {
  const ids = new Set(items.map((i) => i.id));
  for (const item of [...items].reverse()) {
    for (const effect of [...item.effects].reverse()) {
      revertEffect(state.tables, remapIds(effect, state.meta.ids));
    }
  }
  state.queue = state.queue.filter((i) => !ids.has(i.id));
  // Edits made after the dropped ones stay in effect.
  const from = Math.min(...items.map((i) => i.seq));
  const reverted = new Set(items.flatMap((i) => i.effects.filter((e) => e.set).map((e) => `${e.table}.${e.id}`)));
  for (const later of state.queue) {
    if (later.seq <= from || !isUnsynced(later)) {
      continue;
    }
    for (const effect of remapIds(later.effects, state.meta.ids)) {
      if (effect.set && reverted.has(`${effect.table}.${effect.id}`)) {
        applyEffect(state.tables, { table: effect.table, id: effect.id, set: effect.set });
      }
    }
  }
}

function prepared(operation: Operation, state: LocalState, remap: boolean): Operation {
  const next = (remap ? { ...operation, payload: remapIds(operation.payload, state.meta.ids) } : operation) as Operation;
  if (next.kind === "product_create") {
    const opening = decimal(fixed(next.payload.opening_stock));
    return {
      ...next,
      payload: {
        ...next.payload,
        opening_stock: opening,
        fields: { ...normalizeProductFields(next.payload.fields), stock_qty: opening, stock: opening, quantity: opening },
      },
    };
  }
  if (next.kind === "product_update") {
    const original = next.payload.fields;
    const fields = normalizeProductFields(original, state.tables.products.get(next.payload.id));
    const name = typeof original.name === "string" ? original.name.trim() : "";
    if (name) {
      fields.name = name;
    }
    if ("stock_qty" in original || "stock" in original || "quantity" in original) {
      const qty = decimal(fixed(original.stock_qty ?? original.stock ?? original.quantity));
      fields.stock_qty = qty;
      fields.stock = qty;
      fields.quantity = qty;
    }
    return { ...next, payload: { ...next.payload, fields } };
  }
  return next;
}

type Support = { keyed: boolean; full: boolean; keyed_sales: boolean };
let confirmed: Support | null = null;

/** Null when the database could not be reached. */
async function probeSupport(): Promise<Support | null> {
  if (confirmed) {
    return confirmed;
  }
  const response = observe((await createSyncClient().rpc("sync_operation", { p_key: "", p_kind: "probe", p_payload: {} }).abortSignal(deadline())) as RemoteResponse);
  if (isTransient(response)) {
    return null;
  }
  const keyed = !isMissingFunction(response) && response.status !== 404;
  const keyedSales = keyed || (await hasAtomicSale());
  if (keyedSales === null) {
    return null;
  }
  const support = { keyed, full: keyed && (response.data as { all_operations?: unknown } | null)?.all_operations === true, keyed_sales: keyedSales };
  confirmed = keyed ? support : null;
  return support;
}

async function detectSupport(): Promise<Support> {
  const support = confirmed ?? (isBrowserOffline() ? null : await probeSupport());
  if (!support) {
    const { meta } = await readState([]);
    return { keyed: meta.keyed === true, full: meta.full === true, keyed_sales: meta.keyed === true || meta.keyed_sales === true };
  }
  if (!support.keyed) {
    // A function this device has used does not vanish; the schema cache may be reloading.
    const { meta } = await readState([]);
    if (meta.full === true) {
      return { keyed: true, full: true, keyed_sales: true };
    }
  }
  await mutateState((state) => {
    state.meta = { ...state.meta, ...support };
  });
  return support;
}

/** Whether the database accepts writes only through its sync functions. */
export async function acceptsOnlySyncFunctions(): Promise<boolean> {
  if (localStoreAvailable()) {
    return (await detectSupport()).full;
  }
  return !isBrowserOffline() && (await probeSupport())?.full === true;
}

const FULL_ONLY = new Set<SyncItem["kind"]>(["purchase_complete", "supplier_payment"]);

const repeatable = (item: SyncItem, { keyed, full, keyed_sales: keyedSales }: Support) =>
  full || (!FULL_ONLY.has(item.kind) && (keyed || !UNKEYED_KINDS.has(item.kind) || (item.kind === "sale_complete" && keyedSales)));

/** Whether sending an operation again cannot record it twice. */
export async function isRepeatable(): Promise<(item: SyncItem) => boolean> {
  const support = await detectSupport();
  return (item) => repeatable(item, support);
}

/** Sends one operation outside the queue, for sales kept by the separate sales list. */
export async function sendStandalone(item: SyncItem): Promise<Outcome> {
  const support = await detectSupport();
  return (await sendFlushJob(item, {}, support.full)).outcome;
}

async function persistQueueNow(): Promise<SyncItem[]> {
  const queue = await readQueue();
  persistOutboxReplica(queue);
  await writeComputerSnapshot({
    outbox: queue.filter((item) => item.status !== "synced").map((item) => ({ ...item, ...toOutboxRecord(item) })),
  });
  return queue;
}

async function reclaimStuckSyncing(): Promise<void> {
  await mutateState((state) => {
    state.queue = state.queue.map((item) => (item.status === "syncing" ? { ...item, status: "pending" } : item));
  });
  await persistQueueNow();
}

async function applyBatchOutcomes(outcomes: Map<string, Outcome>, done: SyncItem[]): Promise<void> {
  const at = now();
  await mutateState((state) => {
    const next: SyncItem[] = [];
    for (const item of state.queue) {
      const outcome = outcomes.get(item.id) ?? (item.idempotency_key ? outcomes.get(item.idempotency_key) : undefined);
      if (!outcome || !isUnsynced(item) || isFailed(item) || outcome.status !== "synced") {
        next.push(item);
        continue;
      }
      const synced = { ...item, status: "synced" as const, error: null, lastError: null, failedAt: null, uncertain: false, next_retry_at: null, synced_at: at, result: outcome.result ?? null };
      done.push(synced);
    }
    // Confirmed jobs leave the outbox immediately so the pending counter can fall to zero.
    state.queue = next;
  });
  await persistQueueNow();
}

function isLocallySaved(item: SyncItem): boolean {
  return Boolean(item.id && item.created_at && Array.isArray(item.effects));
}

function isAuthPausedItem(item: SyncItem): boolean {
  return item.authPaused === true || isAuthErrorText(item.error) || isAuthErrorText(item.lastError);
}

export type FlushStats = { synced: number; archived: number; interrupted: boolean };

let lastFlushStats: FlushStats = { synced: 0, archived: 0, interrupted: false };

export function readLastFlushStats(): FlushStats {
  return lastFlushStats;
}

function archivedCount(items: SyncItem[]): number {
  return items.filter((item) => item.result?.archived === true || item.result?.archived === "true").length;
}

async function flushOnce(force: boolean): Promise<FlushStats> {
  try {
    return await flushOnceBody(force);
  } finally {
    await reclaimStuckSyncing();
    await persistQueueNow();
  }
}

async function flushOnceBody(force: boolean): Promise<FlushStats> {
  const user = readPosSession()?.user;
  clearAuthSyncPause();
  await reclaimStuckSyncing();
  let queue = await readQueue();
  if (queue.some((item) => item.authPaused || isAuthPausedItem(item))) {
    await mutateState((state) => {
      state.queue = state.queue.map((item) =>
        isUnsynced(item) && isAuthPausedItem(item)
          ? { ...item, status: item.status === "syncing" ? "pending" : item.status, authPaused: false, next_retry_at: null, error: isAuthErrorText(item.error) ? null : item.error, lastError: isAuthErrorText(item.lastError) ? null : item.lastError }
          : item,
      );
    });
    queue = await readQueue();
  }
  if (!queue.some((i) => isUnsynced(i) && !isFailed(i))) {
    await persistQueueNow();
    lastFlushStats = { synced: 0, archived: 0, interrupted: false };
    return lastFlushStats;
  }
  const support = await detectSupport();
  const { full } = support;
  if (isBrowserOffline()) {
    lastFlushStats = { synced: 0, archived: 0, interrupted: true };
    return lastFlushStats;
  }
  let ids = { ...(await readState([])).meta.ids };
  const done: SyncItem[] = [];
  let idsLock = Promise.resolve();
  const startedUser = user;
  const allowed = (item: SyncItem) => {
    const session = readPosSession()?.user ?? startedUser;
    if (!session) {
      return true;
    }
    return item.actor_id === session.id || session.role === "admin";
  };
  const ready = queue.filter((item) => isUnsynced(item) && !isFailed(item) && allowed(item) && (force || !isBackingOff(item, Date.parse(now()))));
  const batched = await flushOutboxBatch(ready);
  if (batched.status === "ok" && batched.outcomes.size > 0) {
    await applyBatchOutcomes(batched.outcomes, done);
    queue = await readQueue();
    if (done.length > 0) {
      announce(done);
    }
  }

  const result = await drainQueue(queue, {
    wait,
    now,
    offline: isBrowserOffline,
    respectBackoff: !force,
    jitter: Math.random,
    repeatable: (item) => repeatable(item, support),
    allowed,
    send: async (item) => {
      const sent = await sendFlushJob(item, ids, full);
      if (sent.ids) {
        const learned = sent.ids;
        idsLock = idsLock.then(async () => {
          ids = { ...ids, ...learned };
          await mutateState((state) => {
            state.meta = { ...state.meta, ids: Object.fromEntries(Object.entries({ ...state.meta.ids, ...learned }).slice(-KEEP_IDS)) };
            for (const table of MIRRORED_TABLES) {
              state.tables[table] = new Map([...state.tables[table].values()].map((row) => {
                const next = remapIds(row, learned);
                return [next.id, next];
              }));
            }
          });
        });
        await idsLock;
      }
      return sent.outcome;
    },
    save: async (item) => {
      if (item.status === "synced") {
        done.push(item);
      }
      await mutateState((state) => {
        // A confirmed write leaves the outbox immediately; IndexedDB tables keep the business copy.
        state.queue = item.status === "synced" ? state.queue.filter((i) => i.id !== item.id) : state.queue.map((i) => (i.id === item.id ? item : i));
      });
      await persistQueueNow();
    },
  });

  if (done.length > 0) {
    const tables = touchedTables(done);
    invalidateMirror(tables);
    announce(done);
    // Hydration reads stay independent from a confirmed outbox flush.
    void refreshMirror(tables).catch((error: unknown) => console.warn("refresh after flush failed", error));
  }
  await mutateState((state) => {
    state.queue = state.queue.filter((item) => isUnsynced(item));
  });
  await reclaimStuckSyncing();
  await persistQueueNow();
  if (result.interrupted) {
    void scheduleBackgroundSync();
  }
  lastFlushStats = { synced: done.length, archived: archivedCount(done), interrupted: result.interrupted };
  return lastFlushStats;
}

let flushing: Promise<void> | null = null;
let again = false;
let forced = false;
let flushStartedAt = 0;
const FLUSH_WATCHDOG_MS = 45_000;

async function exclusive(run: () => Promise<void>): Promise<void> {
  if (!navigator.locks) {
    return run();
  }
  let granted = false;
  try {
    await navigator.locks.request(LOCK, () => {
      granted = true;
      return run();
    });
  } catch (error) {
    if (granted) {
      throw error;
    }
    console.warn("sync lock unavailable", error);
    await run();
  }
}

function releaseStuckFlush(): void {
  if (flushing && Date.now() - flushStartedAt > FLUSH_WATCHDOG_MS) {
    console.warn("sync flush watchdog released a stuck lock");
    flushing = null;
    forced = false;
    again = false;
  }
}

/** Sends queued operations in order. Only one tab sends at a time. `force` skips the backoff. */
export function flushQueue(options?: { force?: boolean }): Promise<void> {
  if (!localStoreAvailable() || isBrowserOffline()) {
    return Promise.resolve();
  }
  forced ||= options?.force === true;
  releaseStuckFlush();
  if (flushing) {
    again = true;
    return flushing;
  }
  const run = async () => {
    do {
      again = false;
      const force = forced;
      forced = false;
      const { interrupted } = await flushOnce(force);
      if (interrupted && !forced) {
        break;
      }
    } while (again && !isBrowserOffline());
  };
  flushStartedAt = Date.now();
  flushing = (async () => {
    try {
      await exclusive(run);
    } catch (error: unknown) {
      console.error("flushing the sync queue failed", error);
    } finally {
      flushing = null;
      forced = false;
      again = false;
      flushStartedAt = 0;
      try {
        await reclaimStuckSyncing();
        await persistQueueNow();
      } catch (error: unknown) {
        console.warn("reclaiming syncing jobs failed", error);
      }
    }
  })();
  return flushing;
}

export type Submitted = { error: string | null; item: SyncItem | null };

type Build = (id: string, at: string, state: LocalState) => Operation;

/** Without local storage, databases that accept writes only through functions are called directly. */
async function sendDirectly(build: Build, actorId: string, id: string): Promise<Submitted | null> {
  if (isBrowserOffline() || !(await probeSupport())?.full) {
    return null;
  }
  const at = now();
  const empty: LocalState = { tables: emptyTables(), queue: [], meta: { owner: null, pulled_at: null, seq: 0, columns: {}, ids: {} } };
  const operation = prepared(build(id, at, empty), empty, false);
  const item = withSyncKeys({ ...operation, id, seq: 0, label: "", actor_id: actorId, status: "syncing", attempts: 1, error: null, created_at: at, creates: [], refs: [], effects: [] } as SyncItem);
  const { outcome } = await sendOperation(item, {}, true);
  if (outcome.status !== "synced") {
    return { error: outcome.error, item: null };
  }
  const done = { ...item, status: "synced", result: outcome.result ?? null } as SyncItem;
  announce([done]);
  return { error: null, item: done };
}

function queued(operation: Operation, plan: ReturnType<typeof planOperation>, id: string, seq: number, actorId: string, at: string): SyncItem {
  return withSyncKeys({ ...operation, ...plan, id, seq, actor_id: actorId, status: "pending", attempts: 0, error: null, created_at: at } as SyncItem);
}

const FLUSH_DEBOUNCE_MS = 80;
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleFlush(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
  }
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushQueue({ force: true });
  }, FLUSH_DEBOUNCE_MS);
}

function afterEnqueue(): void {
  void requestPersistentStorage();
  void scheduleBackgroundSync();
  void readState()
    .then((state) => {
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
        outbox: state.queue.filter((item) => item.status !== "synced").map((item) => ({ ...item, ...toOutboxRecord(item) })),
      });
      persistOutboxReplica(state.queue);
    })
    .catch((error: unknown) => console.warn("computer snapshot skipped", error));
  scheduleFlush();
}

/** Keeps a self-contained operation in the backup copies while the main store is unusable. */
async function stash(build: Build, user: NonNullable<ReturnType<typeof readPosSession>>["user"], id: string): Promise<Submitted | null> {
  const saved = await readBackupQueue();
  const state: LocalState = { tables: emptyTables(), queue: saved.items, meta: { owner: null, pulled_at: null, columns: {}, ...saved.meta } };
  claimMirror(state, user.id);
  const existing = saved.items.find((item) => item.id === id);
  if (existing) {
    return { error: null, item: existing };
  }
  const at = now();
  try {
    const operation = prepared(build(id, at, state), state, true);
    const plan = planOperation(state.tables, operation, { id, actor: user, now: at, newId });
    const item = queued(operation, plan, id, saved.meta.seq + 1, user.id, at);
    if (!(await stashOperation(item))) {
      return null;
    }
    afterEnqueue();
    return { error: null, item };
  } catch (error) {
    if (error instanceof OperationRejected) {
      return { error: error.message, item: null };
    }
    console.error("saving operation to backup storage failed", error);
    return null;
  }
}

/**
 * Applies an operation locally and queues it, then flushes in the background.
 * Returns null when no local copy is available and the caller should use the
 * database directly.
 */
export async function submitOperation(build: Build, options?: { id?: string; standalone?: boolean; ownFallback?: boolean }): Promise<Submitted | null> {
  const user = readPosSession()?.user;
  if (!user) {
    return null;
  }
  const id = options?.id ?? newId();
  if (!(await ensureMirror())) {
    if (isBrowserOffline() && options?.standalone && !localStoreAvailable()) {
      return stash(build, user, id);
    }
    if (!isBrowserOffline() || !localStoreAvailable()) {
      return sendDirectly(build, user.id, id);
    }
    // Operations that need no earlier records can still wait in the queue.
    if (!options?.standalone) {
      return options?.ownFallback ? null : { error: NO_LOCAL_COPY, item: null };
    }
    try {
      await mutateState((state) => {
        claimMirror(state, user.id);
        state.meta = { ...state.meta, local_only: true };
      });
    } catch (error) {
      console.error("preparing local storage failed", error);
      return (await stash(build, user, id)) ?? { error: "تعذر حفظ العملية على هذا الجهاز. تحقق من مساحة التخزين.", item: null };
    }
  }
  const at = now();
  let item: SyncItem;
  let fresh: SyncItem | null = null;
  try {
    item = await mutateState((state) => {
      fresh = null;
      claimMirror(state, user.id);
      const existing = state.queue.find((i) => i.id === id);
      if (existing && isFailed(existing) && !existing.uncertain) {
        // Submitting the same operation again retries it.
        const again: SyncItem = { ...existing, status: "pending", error: null, next_retry_at: null };
        state.queue = state.queue.map((i) => (i.id === id ? again : i));
        return again;
      }
      if (existing) {
        return existing;
      }
      const built = build(id, at, state);
      // A screen opened before a sync may still hold a local id.
      const operation = prepared(built, state, true);
      const plan = planOperation(state.tables, operation, { id, actor: user, now: at, newId });
      const seq = Math.max(state.meta.seq, state.queue.at(-1)?.seq ?? 0) + 1;
      state.meta = { ...state.meta, seq };
      const next = queued(operation, plan, id, seq, user.id, at);
      state.queue.push(next);
      fresh = next;
      return next;
    });
  } catch (error) {
    if (error instanceof OperationRejected) {
      return { error: error.message, item: null };
    }
    console.error("saving operation locally failed", error);
    const unsaved = fresh as SyncItem | null;
    if (unsaved && (await stashOperation(unsaved))) {
      afterEnqueue();
      return { error: null, item: unsaved };
    }
    return { error: "تعذر حفظ العملية على هذا الجهاز. تحقق من مساحة التخزين.", item: null };
  }
  afterEnqueue();
  if (item.kind === "sale_complete") {
    void holdSoldStock(item.payload.items.map((line) => ({ product_id: line.product_id, qty: parseFixedNumber(line.qty ?? line.quantity) ?? 0 }))).catch((error: unknown) =>
      console.warn("holding sold stock failed", error),
    );
  }
  if (item.kind === "product_create" || item.kind === "product_update" || item.kind === "stock_adjust" || item.kind === "sale_refund") {
    const ids = item.kind === "product_create" || item.kind === "product_update"
      ? [item.payload.id]
      : item.kind === "stock_adjust"
        ? [item.payload.product_id]
        : item.effects.filter((effect) => effect.table === "products").map((effect) => effect.id);
    for (const id of ids) {
      if (id) {
        void holdCreatedStock(id).catch((error: unknown) => console.warn("holding product stock failed", error));
      }
    }
  }
  if (isUnsynced(item)) {
    announce([item]);
  }
  return { error: null, item };
}

export async function retryOperation(id: string): Promise<void> {
  await mutateState((state) => {
    state.queue = state.queue.map((i) =>
      i.id === id && isLocallySaved(i) && isUnsynced(i) && i.status !== "syncing"
        ? { ...i, status: "pending", error: null, lastError: null, failedAt: null, authPaused: false, uncertain: false, attempts: 0, retry_count: 0, next_retry_at: null }
        : i,
    );
  });
  await persistQueueNow();
  if (isBrowserOffline()) {
    await pingSupabaseReachability();
  }
  await flushQueue({ force: true });
}

/** After a new sign-in, clear the auth pause and send the saved outbox immediately. */
export async function resumeAuthPausedOutbox(): Promise<void> {
  clearAuthSyncPause();
  await mutateState((state) => {
    state.queue = state.queue.map((item) =>
      isUnsynced(item) && isAuthPausedItem(item)
        ? { ...item, status: item.status === "failed" || item.status === "conflict" ? "pending" : item.status === "syncing" ? "pending" : item.status, error: null, lastError: null, failedAt: null, authPaused: false, attempts: 0, retry_count: 0, next_retry_at: null }
        : item,
    );
  });
  await persistQueueNow();
  const settings = readLocalSettings();
  if (settings?.pending_db_sync && (isAuthErrorText(settings.db_error) || isAuthErrorText(settings.sync?.lastError))) {
    await writeLocalSettings({
      ...settings,
      db_error: null,
      sync: { idempotency_key: settings.sync?.idempotency_key || "settings-default", client_sync_id: settings.sync?.client_sync_id || settings.sync?.idempotency_key || "settings-default", status: "pending", retry_count: 0, next_retry_at: null, lastError: null, failedAt: null },
    });
  }
  for (const sale of pendingOfflineSales()) {
    if (isAuthErrorText(sale.error)) {
      updateOfflineSale(sale.id, { status: "pending", error: null, next_retry_at: null, retry_count: 0 });
    }
  }
  if (isBrowserOffline()) {
    await pingSupabaseReachability();
  }
  await flushQueue({ force: true });
}

export type ForceSyncResult = {
  ok: boolean;
  synced: number;
  archived: number;
  pending: number;
  failed: number;
  at: string;
};

const LAST_SYNC_KEY = instanceScoped("manzuma.last-sync-at");

export function readLastSyncAt(): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    return window.localStorage.getItem(LAST_SYNC_KEY);
  } catch (error) {
    console.warn("last sync time unreadable", error);
    return null;
  }
}

function writeLastSyncAt(at: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(LAST_SYNC_KEY, at);
  } catch (error) {
    console.warn("last sync time not stored", error);
  }
}

/** Resets attempts, retry times, and a stuck flush lock, then flushes immediately. */
export async function forceSyncNow(): Promise<ForceSyncResult> {
  clearLocalResetHold();
  clearAuthSyncPause();
  releaseStuckFlush();
  await reclaimStuckSyncing();
  await mutateState((state) => {
    state.queue = state.queue.map((item) =>
      isUnsynced(item)
        ? { ...item, status: "pending", error: null, lastError: null, failedAt: null, authPaused: false, uncertain: false, attempts: 0, retry_count: 0, next_retry_at: null }
        : item,
    );
  });
  await persistQueueNow();
  const settings = readLocalSettings();
  if (settings?.pending_db_sync) {
    await writeLocalSettings({
      ...settings,
      db_error: null,
      sync: {
        idempotency_key: settings.sync?.idempotency_key || "settings-default",
        client_sync_id: settings.sync?.client_sync_id || settings.sync?.idempotency_key || "settings-default",
        status: "pending",
        retry_count: 0,
        next_retry_at: null,
        lastError: null,
        failedAt: null,
      },
    });
  }
  for (const sale of pendingOfflineSales()) {
    updateOfflineSale(sale.id, { status: "pending", error: null, next_retry_at: null, retry_count: 0 });
  }
  if (isBrowserOffline()) {
    await pingSupabaseReachability();
  }
  await flushQueue({ force: true });
  const queue = await readQueue();
  const pending = queue.filter((item) => isUnsynced(item) && !isFailed(item)).length + pendingOfflineSales().filter((sale) => sale.status !== "failed").length;
  const failed = queue.filter(isFailed).length + pendingOfflineSales().filter((sale) => sale.status === "failed").length;
  const stats = readLastFlushStats();
  const at = now();
  const ok = pending === 0 && failed === 0 && !isBrowserOffline();
  if (ok) {
    writeLastSyncAt(at);
  }
  return { ok, synced: stats.synced, archived: stats.archived, pending, failed, at };
}

export async function retryFailedOperations(): Promise<void> {
  await mutateState((state) => {
    state.queue = state.queue.map((item) =>
      isFailed(item) ? { ...item, status: "pending", error: null, lastError: null, failedAt: null, uncertain: false, next_retry_at: null } : item,
    );
  });
  await persistQueueNow();
  const settings = readLocalSettings();
  if (settings?.pending_db_sync && settings.sync?.status === "failed") {
    await writeLocalSettings({
      ...settings,
      sync: { ...settings.sync, status: "pending", lastError: null, failedAt: null, next_retry_at: null },
    });
  }
  for (const sale of pendingOfflineSales()) {
    if (sale.status === "failed") {
      updateOfflineSale(sale.id, { status: "pending", error: null, next_retry_at: null });
    }
  }
  if (isBrowserOffline()) {
    await pingSupabaseReachability();
  }
  await flushQueue({ force: true });
}

/** Removes a failed operation and those built on it, undoing their local effect. */
export async function discardOperation(id: string): Promise<void> {
  const dropped = await mutateState((state) => {
    const group = withDependents(state.queue, id);
    if (!group[0] || !isLocallySaved(group[0]) || !isUnsynced(group[0]) || group[0].status === "syncing") {
      return [];
    }
    drop(state, group);
    return group;
  });
  invalidateMirror(MIRRORED_TABLES);
  announce(dropped);
  await persistQueueNow();
  await flushQueue();
}
