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

function divRoundHalfUp(numerator: number, denominator: number): number {
  if (!Number.isInteger(numerator) || !Number.isInteger(denominator) || denominator <= 0) {
    throw new Error("Money math requires integer units.");
  }
  const sign = numerator < 0 ? -1 : 1;
  const absolute = Math.abs(numerator);
  return sign * Math.trunc((absolute + Math.trunc(denominator / 2)) / denominator);
}

export function majorToMinor(value: string | number, scale = CURRENCY_SCALE): number {
  const normalized = toWesternDigits(String(value)).trim().replace(",", ".");
  if (!normalized) {
    return 0;
  }
  const negative = normalized.startsWith("-");
  const unsigned = negative ? normalized.slice(1) : normalized;
  const [wholePart, fractionPart = ""] = unsigned.split(".");
  const whole = Number.parseInt(wholePart || "0", 10);
  const fraction = Number.parseInt(fractionPart.padEnd(scale, "0").slice(0, scale) || "0", 10);
  const minor = whole * 10 ** scale + fraction;
  return negative ? -minor : minor;
}

export function parseDecimalInput(raw: string, scale: number): number | null {
  const normalized = toWesternDigits(raw).trim().replace(",", ".");
  if (!normalized) {
    return 0;
  }
  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }
  const fraction = normalized.split(".")[1] ?? "";
  if (fraction.length > scale) {
    return null;
  }
  return majorToMinor(normalized, scale);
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
  const major = Number(minorToDecimalString(amountMinor));
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: CURRENCY_SCALE,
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
