import { majorToMinor, minorToDecimalString } from "@/lib/money";
import { toWesternDigits } from "@/lib/utils";

/** Every stored amount and quantity is handled in thousandths, the database precision. */
export const FIXED_SCALE = 3;

/** Parses decimals, comma fractions, and Arabic digits with `Number()`. */
export function parseFixedNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== "string") {
    return null;
  }
  const normalized = toWesternDigits(value).trim().replace(/,/g, ".").replace(/٫/g, ".");
  if (!normalized) {
    return null;
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

export function fixed(value: unknown): number {
  const parsed = parseFixedNumber(value);
  if (parsed === null) {
    return 0;
  }
  return majorToMinor(parsed.toFixed(FIXED_SCALE), FIXED_SCALE);
}

export function decimal(amount: number): string {
  return minorToDecimalString(amount, FIXED_SCALE);
}

export function isDecimal(value: unknown): boolean {
  return parseFixedNumber(value) !== null;
}

/** Rounds half away from zero, like PostgreSQL round(). */
export function roundDiv(numerator: number, denominator: number): number {
  const n = BigInt(numerator);
  const d = BigInt(denominator);
  const negative = n < BigInt(0);
  const abs = negative ? -n : n;
  const rounded = Number((abs * BigInt(2) + d) / (d * BigInt(2)));
  return negative ? -rounded : rounded;
}

export function lineTotal(unitPrice: number, qty: number): number {
  return roundDiv(unitPrice * qty, 1000);
}
