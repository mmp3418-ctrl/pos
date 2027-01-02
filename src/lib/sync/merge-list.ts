type Syncish = { id: string; sync_status?: string };

export function isUnsynced(row: Syncish): boolean {
  return Boolean(row.sync_status && row.sync_status !== "synced");
}

export function isLocalNewer(local?: { updated_at?: string }, remote?: { updated_at?: string }): boolean {
  const left = local?.updated_at?.trim();
  const right = remote?.updated_at?.trim();
  if (!left || !right) {
    return false;
  }
  return left > right;
}

export function mergeRemoteRecords<T extends Syncish>(local: T[], remote: T[], wipeMissing: boolean): T[] {
  const byId = new Map(remote.map((row) => [row.id, row]));
  for (const row of local) {
    if (wipeMissing) {
      continue;
    }
    if (isUnsynced(row) || !byId.has(row.id)) {
      byId.set(row.id, row);
    }
  }
  return [...byId.values()];
}

export const OPERATIONAL_TABLES = ["products", "sales", "held_invoices", "returns", "expenses"] as const;

export type OperationalCounts = Record<(typeof OPERATIONAL_TABLES)[number], number>;

export function shouldApplyAuthoritativeEmpty(counts: OperationalCounts | null): boolean {
  if (!counts) {
    return false;
  }
  return OPERATIONAL_TABLES.every((table) => counts[table] === 0);
}

export function shouldWipeForEmptyRemote(emptyRemote: boolean, pendingOperational: number, alreadyWipedThisSession: boolean): boolean {
  if (!emptyRemote) {
    return false;
  }
  if (pendingOperational > 0 && alreadyWipedThisSession) {
    return false;
  }
  return true;
}
