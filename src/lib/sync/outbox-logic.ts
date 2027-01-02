export type SyncKind = "product" | "sale" | "held" | "return" | "expense" | "settings" | "user";

export type OutboxOp = {
  op_key: string;
  client_op_id: string;
  kind: SyncKind;
  entity_id: string;
  table_name: string;
  operation: "insert" | "update" | "upsert" | "delete";
  payload: Record<string, unknown> | null;
  device_id: string;
  created_at: string;
  attempts: number;
  last_error: string | null;
  status: "pending" | "syncing" | "failed";
};

export const LATEST_WINS: ReadonlySet<SyncKind> = new Set(["product", "settings", "held", "user"]);

export function sortOutbox(ops: OutboxOp[]): OutboxOp[] {
  return [...ops].sort((a, b) => a.created_at.localeCompare(b.created_at) || a.op_key.localeCompare(b.op_key));
}

export function mergePayloads(
  current: Record<string, unknown> | null,
  incoming: Record<string, unknown> | null,
): Record<string, unknown> | null {
  if (!incoming) {
    return current;
  }
  if (!current) {
    return incoming;
  }
  return { ...current, ...incoming };
}

export function upsertOutbox(existing: OutboxOp[], incoming: OutboxOp): OutboxOp[] {
  const current = existing.find((row) => row.op_key === incoming.op_key);
  if (!current) {
    return sortOutbox([...existing, incoming]);
  }
  if (!LATEST_WINS.has(incoming.kind)) {
    return existing;
  }
  return sortOutbox(
    existing.map((row) =>
      row.op_key === incoming.op_key
        ? {
            ...row,
            entity_id: incoming.entity_id,
            client_op_id: row.client_op_id || incoming.client_op_id,
            table_name: incoming.table_name || row.table_name,
            operation: incoming.operation || row.operation,
            payload: mergePayloads(row.payload, incoming.payload),
            device_id: incoming.device_id || row.device_id,
            last_error: null,
            status: "pending",
          }
        : row,
    ),
  );
}

export function dropOutbox(existing: OutboxOp[], opKey: string): OutboxOp[] {
  return existing.filter((row) => row.op_key !== opKey);
}

export function shouldReplay(op: OutboxOp): boolean {
  return Boolean(op.op_key) && (op.status === "pending" || op.status === "failed");
}

export function nextAttempt(op: OutboxOp, error: string | null): OutboxOp {
  return {
    ...op,
    attempts: op.attempts + 1,
    last_error: error,
    status: error ? "failed" : "pending",
  };
}

export function opKeyFor(kind: SyncKind, entityId: string): string {
  if (kind === "settings") {
    return "settings:store";
  }
  return `${kind}:${entityId}`;
}
