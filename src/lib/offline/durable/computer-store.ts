import { instanceScoped } from "@/lib/instance";
import { kvGet, kvSet } from "@/lib/offline-db";
import { requestPersistentStorage } from "@/lib/offline/durable/persistence";

export const COMPUTER_STORE_KEY = instanceScoped("manzuma.computer.v1");
const IDB_KEY = "computer.snapshot";

export type ComputerSnapshot = {
  storeName: string;
  pinnedProductIds: string[];
  sessionUser: unknown;
  products: unknown[];
  categories: unknown[];
  sales: unknown[];
  sale_items: unknown[];
  shifts: unknown[];
  returns: unknown[];
  return_items: unknown[];
  debts: unknown[];
  payments: unknown[];
  expenses: unknown[];
  users: unknown[];
  outbox: unknown[];
  saved_at: string;
  cleared_at: string;
};

const emptySnapshot = (): ComputerSnapshot => ({
  storeName: "",
  pinnedProductIds: [],
  sessionUser: null,
  products: [],
  categories: [],
  sales: [],
  sale_items: [],
  shifts: [],
  returns: [],
  return_items: [],
  debts: [],
  payments: [],
  expenses: [],
  users: [],
  outbox: [],
  saved_at: "",
  cleared_at: "",
});

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");

const CATALOG_KEYS = [
  "products",
  "categories",
  "sales",
  "sale_items",
  "shifts",
  "returns",
  "return_items",
  "debts",
  "payments",
  "expenses",
  "users",
] as const;

export function parseComputerSnapshot(raw: unknown): ComputerSnapshot {
  if (!raw || typeof raw !== "object") {
    return emptySnapshot();
  }
  const row = raw as Partial<ComputerSnapshot>;
  return {
    storeName: text(row.storeName),
    pinnedProductIds: list(row.pinnedProductIds).filter((id): id is string => typeof id === "string" && id.length > 0),
    sessionUser: row.sessionUser ?? null,
    products: list(row.products),
    categories: list(row.categories),
    sales: list(row.sales),
    sale_items: list(row.sale_items),
    shifts: list(row.shifts),
    returns: list(row.returns),
    return_items: list(row.return_items),
    debts: list(row.debts),
    payments: list(row.payments),
    expenses: list(row.expenses),
    users: list(row.users),
    outbox: list(row.outbox),
    saved_at: text(row.saved_at),
    cleared_at: text(row.cleared_at),
  };
}

/** A later empty remote copy must not erase a saved local name or a non-empty list. */
function remoteClearedAfter(local: ComputerSnapshot, remote: Partial<ComputerSnapshot>): boolean {
  const cleared = text(remote.cleared_at);
  return Boolean(cleared) && cleared >= local.cleared_at && cleared >= local.saved_at;
}

export function keepLocalSnapshot(local: ComputerSnapshot, remote: Partial<ComputerSnapshot>): ComputerSnapshot {
  const next = parseComputerSnapshot({ ...local, ...remote, saved_at: remote.saved_at || local.saved_at });
  if (local.storeName && !text(remote.storeName)) {
    next.storeName = local.storeName;
  }
  if (!remoteClearedAfter(local, remote)) {
    const keys = ["pinnedProductIds", ...CATALOG_KEYS, "outbox"] as const;
    for (const key of keys) {
      const incoming = remote[key];
      if (Array.isArray(incoming) && incoming.length === 0 && local[key].length > 0) {
        next[key] = local[key] as never;
      }
    }
  }
  if (local.sessionUser && remote.sessionUser == null) {
    next.sessionUser = local.sessionUser;
  }
  if (!next.cleared_at && local.cleared_at) {
    next.cleared_at = local.cleared_at;
  }
  return next;
}

function readLocal(): ComputerSnapshot | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(COMPUTER_STORE_KEY);
    return raw ? parseComputerSnapshot(JSON.parse(raw)) : null;
  } catch (error) {
    console.warn("computer snapshot unreadable", error);
    return null;
  }
}

function newer(a: ComputerSnapshot, b: ComputerSnapshot): ComputerSnapshot {
  return (Date.parse(a.saved_at) || 0) >= (Date.parse(b.saved_at) || 0) ? a : b;
}

export async function readComputerSnapshot(): Promise<ComputerSnapshot> {
  const local = readLocal();
  const stored = parseComputerSnapshot(await kvGet(IDB_KEY));
  if (!local) {
    return stored;
  }
  const latest = newer(local, stored);
  const older = latest === local ? stored : local;
  return keepLocalSnapshot(older, latest);
}

function applyLocalPatch(current: ComputerSnapshot, patch: Partial<ComputerSnapshot>): ComputerSnapshot {
  const next = parseComputerSnapshot({ ...current, ...patch, saved_at: patch.saved_at || new Date().toISOString() });
  if (!next.storeName && current.storeName) {
    next.storeName = current.storeName;
  }
  if (!text(patch.cleared_at)) {
    for (const key of CATALOG_KEYS) {
      if (Array.isArray(patch[key]) && patch[key]!.length === 0 && current[key].length > 0) {
        next[key] = current[key] as never;
      }
    }
  }
  if (current.sessionUser && patch.sessionUser == null && "sessionUser" in patch) {
    next.sessionUser = current.sessionUser;
  }
  return next;
}

export async function writeComputerSnapshot(patch: Partial<ComputerSnapshot>): Promise<ComputerSnapshot> {
  const current = await readComputerSnapshot();
  const next = applyLocalPatch(current, patch);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(COMPUTER_STORE_KEY, JSON.stringify(next));
    } catch (error) {
      console.warn("computer snapshot could not use localStorage", error);
    }
  }
  await kvSet(IDB_KEY, next);
  void requestPersistentStorage();
  if (typeof navigator !== "undefined") {
    void navigator.storage?.persist?.();
  }
  return next;
}

let scheduled: ReturnType<typeof setTimeout> | null = null;
let pendingPatch: Partial<ComputerSnapshot> = {};

export function scheduleComputerSnapshot(patch: Partial<ComputerSnapshot>): void {
  pendingPatch = { ...pendingPatch, ...patch };
  if (scheduled) {
    clearTimeout(scheduled);
  }
  scheduled = setTimeout(() => {
    scheduled = null;
    const next = pendingPatch;
    pendingPatch = {};
    void writeComputerSnapshot(next);
  }, 120);
}

/** Writes empty operational lists without restoring the previous non-empty copy. */
export async function clearComputerOperationalSnapshot(): Promise<ComputerSnapshot> {
  if (scheduled) {
    clearTimeout(scheduled);
    scheduled = null;
  }
  pendingPatch = {};
  const current = await readComputerSnapshot();
  const at = new Date().toISOString();
  const next = parseComputerSnapshot({
    ...current,
    products: [],
    sales: [],
    sale_items: [],
    shifts: [],
    returns: [],
    return_items: [],
    debts: [],
    payments: [],
    expenses: [],
    outbox: [],
    saved_at: at,
    cleared_at: at,
  });
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(COMPUTER_STORE_KEY, JSON.stringify(next));
    } catch (error) {
      console.warn("computer snapshot could not use localStorage", error);
    }
  }
  await kvSet(IDB_KEY, next);
  return next;
}
