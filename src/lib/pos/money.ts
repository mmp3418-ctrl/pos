const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export const CURRENCY_SCALE = 3;
export const QTY_SCALE = 3;
export const QTY_UNIT = 10 ** QTY_SCALE;

export function toWesternDigits(value: string): string {
  return value.replace(/[٠-٩۰-۹]/g, (digit) => {
    const arabic = ARABIC_DIGITS.indexOf(digit);
    if (arabic >= 0) {
      return String(arabic);
    }
    const persian = PERSIAN_DIGITS.indexOf(digit);
    return persian >= 0 ? String(persian) : digit;
  });
}

export function normalizeNumericText(value: string): string {
  return toWesternDigits(value)
    .replace(/[٫٬,]/g, ".")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function divRoundHalfUp(numerator: number, denominator: number): number {
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator) || denominator <= 0) {
    throw new Error("Money math requires integer units.");
  }
  const sign = numerator < 0 ? -1 : 1;
  const absolute = Math.abs(numerator);
  return sign * Math.trunc((absolute + Math.trunc(denominator / 2)) / denominator);
}

function digitsToInt(value: string): number {
  let total = 0;
  for (const char of value) {
    const digit = char.charCodeAt(0) - 48;
    if (digit < 0 || digit > 9) {
      return Number.NaN;
    }
    total = total * 10 + digit;
  }
  return total;
}

function decimalToMinor(unsigned: string, scale: number): number | null {
  if (!/^\d+(\.\d*)?$/.test(unsigned)) {
    return null;
  }
  const [wholePart, fractionPart = ""] = unsigned.split(".");
  const factor = 10 ** scale;
  const whole = digitsToInt(wholePart || "0");
  if (!Number.isInteger(whole)) {
    return null;
  }
  const padded = `${fractionPart}${"0".repeat(scale)}`;
  const kept = padded.slice(0, scale);
  const remainder = fractionPart.slice(scale);
  let fraction = digitsToInt(kept || "0");
  if (!Number.isInteger(fraction)) {
    return null;
  }
  if (remainder !== "" && remainder.charCodeAt(0) >= 53) {
    fraction += 1;
  }
  return whole * factor + fraction;
}

function fractionToMinor(unsigned: string, scale: number): number | null {
  const mixed = unsigned.match(/^(\d+(?:\.\d+)?)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed?.[1] && mixed[2] && mixed[3]) {
    const wholeMinor = decimalToMinor(mixed[1], scale);
    const numerator = digitsToInt(mixed[2]);
    const denominator = digitsToInt(mixed[3]);
    if (wholeMinor == null || !Number.isInteger(numerator) || !Number.isInteger(denominator) || denominator <= 0) {
      return null;
    }
    return wholeMinor + divRoundHalfUp(numerator * 10 ** scale, denominator);
  }
  const simple = unsigned.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (simple?.[1] && simple[2]) {
    const numerator = digitsToInt(simple[1]);
    const denominator = digitsToInt(simple[2]);
    if (!Number.isInteger(numerator) || !Number.isInteger(denominator) || denominator <= 0) {
      return null;
    }
    return divRoundHalfUp(numerator * 10 ** scale, denominator);
  }
  return null;
}

function unsignedToMinor(unsigned: string, scale: number): number | null {
  return fractionToMinor(unsigned, scale) ?? decimalToMinor(unsigned, scale);
}

export function majorToMinor(value: string | number, scale = CURRENCY_SCALE): number {
  const normalized = normalizeNumericText(String(value));
  if (!normalized) {
    return 0;
  }
  const negative = normalized.startsWith("-");
  const unsigned = negative ? normalized.slice(1).trim() : normalized;
  const minor = unsignedToMinor(unsigned, scale);
  if (minor == null || !Number.isFinite(minor)) {
    return 0;
  }
  return negative ? -minor : minor;
}

export function parseDecimalInput(raw: string, scale: number): number | null {
  const normalized = normalizeNumericText(raw);
  if (!normalized) {
    return 0;
  }
  if (normalized.startsWith("-")) {
    return null;
  }
  return unsignedToMinor(normalized, scale);
}

export function parseNumericToMinor(
  raw: string,
  scale: number,
): { ok: true; minor: number; display: string } | { ok: false; empty: boolean } {
  const normalized = normalizeNumericText(raw);
  if (!normalized) {
    return { ok: false, empty: true };
  }
  if (normalized.startsWith("-")) {
    return { ok: false, empty: false };
  }
  const minor = unsignedToMinor(normalized, scale);
  if (minor == null || minor < 0 || !Number.isInteger(minor)) {
    return { ok: false, empty: false };
  }
  return { ok: true, minor, display: trimDecimalDisplay(minorToDecimalString(minor, scale)) };
}

export function minorToDecimalString(amountMinor: number, scale = CURRENCY_SCALE): string {
  if (!Number.isInteger(amountMinor) || scale < 0) {
    throw new Error("Currency amounts must be integer minor units.");
  }
  const sign = amountMinor < 0 ? "-" : "";
  const absolute = Math.abs(amountMinor);
  const factor = 10 ** scale;
  const whole = Math.trunc(absolute / factor);
  const fraction = String(absolute % factor).padStart(scale, "0");
  return scale === 0 ? `${sign}${whole}` : `${sign}${whole}.${fraction}`;
}

export function minorToNumeric(amountMinor: number, scale = CURRENCY_SCALE): number {
  return Number(minorToDecimalString(amountMinor, scale));
}

export function trimDecimalDisplay(value: string): string {
  if (!value.includes(".")) {
    return value;
  }
  return value.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "") || "0";
}

export function qtyToMilli(value: string | number): number {
  return majorToMinor(value, QTY_SCALE);
}

export function milliToQtyString(qtyMilli: number): string {
  return minorToDecimalString(qtyMilli, QTY_SCALE);
}

export function lineTotalMinor(unitPriceMinor: number, qtyMilli: number): number {
  return divRoundHalfUp(unitPriceMinor * qtyMilli, QTY_UNIT);
}

export function formatMinor(amountMinor: number, locale = "ar-LY"): string {
  const major = minorToNumeric(amountMinor);
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 2,
    maximumFractionDigits: CURRENCY_SCALE,
  }).format(major);
}

export function formatQty(qtyMilli: number, locale = "ar-LY"): string {
  const major = Number(milliToQtyString(qtyMilli));
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 0,
    maximumFractionDigits: QTY_SCALE,
  }).format(major);
}

export function formatQtyWithUnit(qtyMilli: number, unit?: string | null, locale = "ar-LY"): string {
  const qty = formatQty(qtyMilli, locale);
  const label = unit?.trim();
  return label ? `${qty} ${label}` : qty;
}

export function cartLineTotal(item: { unit_price_minor: number; qty_milli: number }): number {
  return lineTotalMinor(item.unit_price_minor, item.qty_milli);
}

export function computeCartTotals(items: Array<{ unit_price_minor: number; qty_milli: number }>): {
  subtotalMinor: number;
  totalMinor: number;
} {
  const subtotalMinor = items.reduce((sum, item) => sum + cartLineTotal(item), 0);
  return { subtotalMinor, totalMinor: subtotalMinor };
}

export function splitSum(split: { cash_minor: number; card_minor: number; transfer_minor: number }): number {
  return split.cash_minor + split.card_minor + split.transfer_minor;
}

export function splitCoversTotal(
  split: { cash_minor: number; card_minor: number; transfer_minor: number },
  totalMinor: number,
): boolean {
  return split.cash_minor >= 0 && split.card_minor >= 0 && split.transfer_minor >= 0 && splitSum(split) === totalMinor && totalMinor > 0;
}
