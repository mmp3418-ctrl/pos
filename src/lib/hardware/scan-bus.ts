export const SCAN_EVENT = "manzuma.h600-scan";
export const SCAN_STORAGE_KEY = "manzuma.h600-last-scan.v1";

export type ScanTarget = "global" | "product-form";

let scanTarget: ScanTarget = "global";

export function setScanTarget(target: ScanTarget) {
  scanTarget = target;
}

export function getScanTarget(): ScanTarget {
  return scanTarget;
}

export type LastScan = {
  code: string;
  at: string;
  source: string;
};

export function readLastScan(): LastScan | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(SCAN_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as LastScan;
    return parsed.code ? parsed : null;
  } catch {
    return null;
  }
}

export function publishScan(code: string, source = "hid_keyboard"): LastScan | null {
  const trimmed = code.trim();
  if (!trimmed) {
    return null;
  }
  const entry: LastScan = { code: trimmed, at: new Date().toISOString(), source };
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(SCAN_STORAGE_KEY, JSON.stringify(entry));
    } catch {
      /* ignore quota */
    }
    window.dispatchEvent(new CustomEvent(SCAN_EVENT, { detail: entry }));
  }
  return entry;
}

export function subscribeScan(onScan: (entry: LastScan) => void): () => void {
  function handle(event: Event) {
    const detail = (event as CustomEvent<LastScan>).detail;
    if (detail?.code) {
      onScan(detail);
    }
  }
  window.addEventListener(SCAN_EVENT, handle);
  return () => window.removeEventListener(SCAN_EVENT, handle);
}
