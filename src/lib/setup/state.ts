import { clearSessionCache } from "@/lib/cache/session-cache";
import { clearCachedShells, kvGet, kvSet } from "@/lib/offline-db";

export const SETUP_PATH = "/setup";
export const SETUP_COOKIE = "manzuma_setup";
const SETUP_STORAGE_KEY = "manzuma.setup-completed.v1";
const SETUP_IDB_KEY = "setup.completed";

export function parseSetupFlag(value: unknown): boolean | null {
  if (value === true || value === "1") {
    return true;
  }
  if (value === false || value === "0") {
    return false;
  }
  return null;
}

/** The database flag wins; stores without the column count as configured. */
export function resolveSetupCompleted(fromDb: unknown, local: boolean | null): boolean {
  return parseSetupFlag(fromDb) ?? local ?? true;
}

/**
 * Without the setup functions a pending database flag can only be settled
 * on this device, so a completed local flag satisfies it.
 */
export function resolveUntrackedSetup(fromDb: unknown, local: boolean | null): boolean {
  const stored = parseSetupFlag(fromDb);
  if (stored === null) {
    return local ?? true;
  }
  return stored || local === true;
}

export function loadLocalSetupFlag(): boolean | null {
  if (typeof window === "undefined") {
    return null;
  }

  try {
    return parseSetupFlag(window.localStorage.getItem(SETUP_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function markLocalSetupFlag(completed: boolean): void {
  const value = completed ? "1" : "0";
  document.cookie = `${SETUP_COOKIE}=${value}; Path=/; Max-Age=31536000; SameSite=Lax`;
  try {
    window.localStorage.setItem(SETUP_STORAGE_KEY, value);
  } catch (error) {
    console.warn("setup flag kept in cookie and IndexedDB only", error);
  }
}

export async function saveLocalSetupFlag(completed: boolean): Promise<void> {
  markLocalSetupFlag(completed);
  if (completed) {
    clearSessionCache();
    await clearCachedShells();
  }
  await kvSet(SETUP_IDB_KEY, completed);
}

export async function hydrateLocalSetupFlag(): Promise<boolean | null> {
  const local = loadLocalSetupFlag();
  if (local !== null) {
    return local;
  }

  const stored = parseSetupFlag(await kvGet<boolean>(SETUP_IDB_KEY));
  if (stored !== null) {
    markLocalSetupFlag(stored);
  }
  return stored;
}
