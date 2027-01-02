export const SYNC_TABLES = ["products", "sales", "returns", "expenses", "held_invoices", "store_settings", "pos_users"] as const;

export type SyncTable = (typeof SYNC_TABLES)[number];

export const SYNC_OVERLAP_MS = 120_000;

const CURSOR_KEY = "manzuma.last-synced.v1";

export function readAllSyncCursors(): Partial<Record<SyncTable, string>> {
  return { ...readAll() };
}

function readAll(): Partial<Record<SyncTable, string>> {
  if (typeof window === "undefined") {
    return {};
  }
  try {
    const parsed = JSON.parse(window.localStorage.getItem(CURSOR_KEY) ?? "{}") as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Partial<Record<SyncTable, string>>) : {};
  } catch {
    return {};
  }
}

export function readLastSyncedAt(table: SyncTable): string | null {
  const value = readAll()[table]?.trim();
  return value || null;
}

export function overlapIso(raw: string, overlapMs = SYNC_OVERLAP_MS): string {
  const time = Date.parse(raw);
  if (!Number.isFinite(time)) {
    return raw;
  }
  return new Date(Math.max(0, time - overlapMs)).toISOString();
}

export function sinceForPull(table: SyncTable, overlapMs = SYNC_OVERLAP_MS): string | null {
  const raw = readLastSyncedAt(table);
  return raw ? overlapIso(raw, overlapMs) : null;
}

export function writeLastSyncedAt(table: SyncTable, iso: string): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    const next = { ...readAll(), [table]: iso };
    window.localStorage.setItem(CURSOR_KEY, JSON.stringify(next));
  } catch (error) {
    console.warn("sync cursor could not be saved", error instanceof Error ? error.name : "unknown");
  }
}

export function bumpLastSyncedAt(table: SyncTable, timestamps: Array<string | null | undefined>): void {
  let latest = readLastSyncedAt(table) ?? "";
  for (const value of timestamps) {
    if (value && value > latest) {
      latest = value;
    }
  }
  writeLastSyncedAt(table, latest || new Date().toISOString());
}

export function shouldWipeMissing(incremental: boolean, hasPending: boolean): boolean {
  return !incremental && !hasPending;
}
