export const SCANNER_GAP_MS = 60;
export const SCANNER_MIN_LEN = 4;
export const SCANNER_PREFIXES = ["*", "!", "]"];

export type ScanBuffer = {
  chars: string;
  lastAt: number;
  maxGap: number;
  startedAt: number;
};

export type ScanIngest = {
  buffer: ScanBuffer;
  emit?: string;
  consume: boolean;
};

export function emptyScanBuffer(): ScanBuffer {
  return { chars: "", lastAt: 0, maxGap: 0, startedAt: 0 };
}

export function isScannerPrefix(char: string): boolean {
  return SCANNER_PREFIXES.includes(char);
}

export function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== "object") {
    return false;
  }
  const el = target as { tagName?: string; isContentEditable?: boolean };
  const tag = (el.tagName || "").toUpperCase();
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || Boolean(el.isContentEditable);
}

function stripPrefix(value: string): string {
  return value.length > 0 && isScannerPrefix(value[0]) ? value.slice(1) : value;
}

function isBurst(buffer: ScanBuffer, now: number): boolean {
  if (buffer.chars.length < SCANNER_MIN_LEN) {
    return false;
  }
  if (buffer.maxGap > 0) {
    return buffer.maxGap <= SCANNER_GAP_MS;
  }
  return now - buffer.startedAt <= buffer.chars.length * SCANNER_GAP_MS;
}

export function ingestScanKey(buffer: ScanBuffer, key: string, now: number, inEditable: boolean): ScanIngest {
  if (key === "Shift" || key === "Control" || key === "Alt" || key === "Meta") {
    return { buffer, consume: false };
  }
  if (key === "Enter" || key === "Tab") {
    const prefixed = buffer.chars.length > 1 && isScannerPrefix(buffer.chars[0]);
    if (isBurst(buffer, now) || prefixed) {
      const code = stripPrefix(buffer.chars).trim();
      return { buffer: emptyScanBuffer(), emit: code || undefined, consume: true };
    }
    return { buffer: emptyScanBuffer(), consume: false };
  }
  if (key.length !== 1) {
    return { buffer, consume: false };
  }
  const gap = buffer.lastAt ? now - buffer.lastAt : 0;
  if (buffer.chars && gap > SCANNER_GAP_MS * 2) {
    if (inEditable && !isScannerPrefix(key)) {
      return { buffer: emptyScanBuffer(), consume: false };
    }
    return { buffer: { chars: key, lastAt: now, maxGap: 0, startedAt: now }, consume: false };
  }
  if (!buffer.chars && inEditable && !isScannerPrefix(key)) {
    return { buffer: { chars: key, lastAt: now, maxGap: 0, startedAt: now }, consume: false };
  }
  const maxGap = buffer.chars ? Math.max(buffer.maxGap, gap) : 0;
  const next: ScanBuffer = {
    chars: buffer.chars + key,
    lastAt: now,
    maxGap,
    startedAt: buffer.startedAt || now,
  };
  const consume = next.chars.length >= 3 && (next.maxGap === 0 || next.maxGap <= SCANNER_GAP_MS);
  return { buffer: next, consume };
}
