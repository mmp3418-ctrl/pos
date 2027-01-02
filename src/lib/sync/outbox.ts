import { idbDelete, idbGet, idbGetAll, idbPut, POS_OUTBOX } from "@/lib/pos/idb";
import { dropOutbox, opKeyFor, shouldReplay, sortOutbox, upsertOutbox, type OutboxOp, type SyncKind } from "@/lib/sync/outbox-logic";

export async function loadOutbox(): Promise<OutboxOp[]> {
  try {
    return sortOutbox(await idbGetAll<OutboxOp>(POS_OUTBOX));
  } catch (error) {
    console.warn("reading outbox failed", error);
    return [];
  }
}

export async function enqueueOp(kind: SyncKind, entityId: string, opKey = opKeyFor(kind, entityId)): Promise<OutboxOp> {
  const incoming: OutboxOp = {
    op_key: opKey,
    kind,
    entity_id: entityId,
    created_at: new Date().toISOString(),
    attempts: 0,
    last_error: null,
    status: "pending",
  };
  try {
    const current = await idbGet<OutboxOp>(POS_OUTBOX, opKey);
    const [next] = upsertOutbox(current ? [current] : [], incoming);
    const saved = next ?? incoming;
    await idbPut(POS_OUTBOX, saved);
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
