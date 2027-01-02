import { newId } from "@/lib/pos/id";
import { idbDelete, idbGet, idbGetAll, idbPut, POS_OUTBOX } from "@/lib/pos/idb";
import { readDeviceId } from "@/lib/sync/device";
import { defaultOperation, KIND_TABLE, type SyncOperation } from "@/lib/sync/kind";
import { dropOutbox, opKeyFor, shouldReplay, sortOutbox, upsertOutbox, type OutboxOp, type SyncKind } from "@/lib/sync/outbox-logic";
import { notifySyncStatus } from "@/lib/sync/status";

export async function loadOutbox(): Promise<OutboxOp[]> {
  try {
    return sortOutbox(await idbGetAll<OutboxOp>(POS_OUTBOX));
  } catch (error) {
    console.warn("reading outbox failed", error);
    return [];
  }
}

export async function enqueueOp(
  kind: SyncKind,
  entityId: string,
  opKey = opKeyFor(kind, entityId),
  meta?: { payload?: Record<string, unknown> | null; operation?: SyncOperation },
): Promise<OutboxOp> {
  const incoming: OutboxOp = {
    op_key: opKey,
    client_op_id: newId(),
    kind,
    entity_id: entityId,
    table_name: KIND_TABLE[kind],
    operation: meta?.operation ?? defaultOperation(kind),
    payload: meta?.payload ?? null,
    device_id: readDeviceId(),
    created_at: new Date().toISOString(),
    attempts: 0,
    last_error: null,
    status: "pending",
  };
  try {
    const current = await idbGet<OutboxOp>(POS_OUTBOX, opKey);
    if (current?.client_op_id) {
      incoming.client_op_id = current.client_op_id;
    }
    const [next] = upsertOutbox(current ? [current] : [], incoming);
    const saved = next ?? incoming;
    await idbPut(POS_OUTBOX, saved);
    notifySyncStatus();
    return saved;
  } catch (error) {
    console.warn("enqueue outbox failed", error instanceof Error ? error.name : "unknown");
    return incoming;
  }
}

export async function saveOutboxOp(op: OutboxOp): Promise<void> {
  try {
    await idbPut(POS_OUTBOX, op);
  } catch (error) {
    console.warn("saving outbox failed", error instanceof Error ? error.name : "unknown");
  }
}

export async function completeOp(opKey: string): Promise<void> {
  try {
    await idbDelete(POS_OUTBOX, opKey);
    notifySyncStatus();
  } catch (error) {
    console.warn("completing outbox failed", error instanceof Error ? error.name : "unknown");
  }
}

export async function pendingOutbox(): Promise<OutboxOp[]> {
  return (await loadOutbox()).filter(shouldReplay);
}

export async function pendingOutboxCount(): Promise<number> {
  return (await pendingOutbox()).length;
}

export async function hasPendingKind(kind: OutboxOp["kind"]): Promise<boolean> {
  return (await pendingOutbox()).some((row) => row.kind === kind);
}

export { dropOutbox, opKeyFor };
