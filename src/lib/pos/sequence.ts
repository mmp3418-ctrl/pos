export const SEQUENCE_STORAGE_KEY = "manzuma.doc-sequence.v1";

export type DocumentSequences = {
  invoice: number;
  returnDoc: number;
};

function asCount(value: unknown, fallback: number): number {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number.parseInt(value, 10) : Number.NaN;
  if (!Number.isInteger(parsed) || parsed < 1) {
    return fallback;
  }
  return parsed;
}

export function defaultSequences(): DocumentSequences {
  return { invoice: 1, returnDoc: 1 };
}

export function parseSequences(value: unknown): DocumentSequences {
  const row = value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  return {
    invoice: asCount(row?.invoice, 1),
    returnDoc: asCount(row?.returnDoc ?? row?.return, 1),
  };
}

export function bumpSequence(current: number): { used: number; next: number } {
  const used = asCount(current, 1);
  return { used, next: used + 1 };
}

export function formatDocumentNumber(n: number): string {
  return String(asCount(n, 1));
}

export function readDocumentSequences(): DocumentSequences {
  if (typeof window === "undefined") {
    return defaultSequences();
  }
  try {
    const raw = window.localStorage.getItem(SEQUENCE_STORAGE_KEY);
    return raw ? parseSequences(JSON.parse(raw)) : defaultSequences();
  } catch (error) {
    console.warn("document sequences could not be read", error);
    return defaultSequences();
  }
}

function writeDocumentSequences(next: DocumentSequences): DocumentSequences {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SEQUENCE_STORAGE_KEY, JSON.stringify(next));
    } catch (error) {
      console.warn("document sequences could not be saved", error);
    }
  }
  return next;
}

export function nextInvoiceNumber(): string {
  const current = readDocumentSequences();
  const bumped = bumpSequence(current.invoice);
  writeDocumentSequences({ ...current, invoice: bumped.next });
  return formatDocumentNumber(bumped.used);
}

export function nextReturnNumber(): string {
  const current = readDocumentSequences();
  const bumped = bumpSequence(current.returnDoc);
  writeDocumentSequences({ ...current, returnDoc: bumped.next });
  return formatDocumentNumber(bumped.used);
}

export function resetDocumentSequences(): DocumentSequences {
  return writeDocumentSequences(defaultSequences());
}
