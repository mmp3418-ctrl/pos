export const SYNC_STATUS_EVENT = "manzuma.sync-status";

export type SyncUiStatus = {
  online: boolean;
  pending: number;
  flushing: boolean;
};

let flushing = false;

export function isSyncFlushing(): boolean {
  return flushing;
}

export function setSyncFlushing(next: boolean): void {
  flushing = next;
  notifySyncStatus();
}

export function notifySyncStatus(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(new Event(SYNC_STATUS_EVENT));
}

export function subscribeSyncStatus(onChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  window.addEventListener(SYNC_STATUS_EVENT, onChange);
  return () => window.removeEventListener(SYNC_STATUS_EVENT, onChange);
}

export function syncChipLabel(online: boolean, pending: number, busy: boolean): { label: string; tone: "local" | "syncing" | "online" } {
  if (busy || (online && pending > 0)) {
    return { label: "جاري المزامنة", tone: "syncing" };
  }
  if (!online) {
    return { label: "محلي", tone: "local" };
  }
  return { label: "متصل", tone: "online" };
}
