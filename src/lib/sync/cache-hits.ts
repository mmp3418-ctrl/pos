const reads: Record<string, number> = {};
const lastRows: Record<string, number> = {};

export function noteCacheRead(store: string, rowCount: number): void {
  reads[store] = (reads[store] ?? 0) + 1;
  lastRows[store] = rowCount;
}

export function getCacheReads(): Record<string, { reads: number; lastRows: number }> {
  const keys = new Set([...Object.keys(reads), ...Object.keys(lastRows)]);
  const snapshot: Record<string, { reads: number; lastRows: number }> = {};
  for (const key of keys) {
    snapshot[key] = { reads: reads[key] ?? 0, lastRows: lastRows[key] ?? 0 };
  }
  return snapshot;
}
