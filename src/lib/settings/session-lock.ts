const STORAGE_KEY = "manzuma.session-lock-minutes.v1";
export const SESSION_LOCK_EVENT = "manzuma.session-lock.changed";

export function loadSessionLockMinutes(): number {
  if (typeof window === "undefined") {
    return 0;
  }

  const raw = window.localStorage.getItem(STORAGE_KEY);
  const parsed = Number.parseInt(raw ?? "0", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function saveSessionLockMinutes(minutes: number): void {
  if (typeof window === "undefined") {
    return;
  }

  const safe = Number.isFinite(minutes) && minutes > 0 ? Math.floor(minutes) : 0;
  window.localStorage.setItem(STORAGE_KEY, String(safe));
  window.dispatchEvent(new Event(SESSION_LOCK_EVENT));
}
