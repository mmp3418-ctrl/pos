import type { BarcodeSource, CatalogProduct, ProductDraft, ProductFieldErrors } from "./types";

const PRODUCT_UNITS = ["قطعة", "كرتون", "جالون", "ليتر", "كيلو", "علبة", "كيس", "صندوق"] as const;

const NAME_PLACEHOLDERS = new Set(["منتج بدون اسم", "بدون اسم", "صنف"]);
const CURRENCY_SCALE = 3;
const QTY_SCALE = 3;
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

function toWesternDigits(value: string): string {
  return value.replace(/[٠-٩۰-۹]/g, (digit) => {
    const arabic = ARABIC_DIGITS.indexOf(digit);
    if (arabic >= 0) {
      return String(arabic);
    }
    const persian = PERSIAN_DIGITS.indexOf(digit);
    return persian >= 0 ? String(persian) : digit;
  });
}

function normalizeNumericText(value: string): string {
  return toWesternDigits(value)
    .replace(/[٫٬,]/g, ".")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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

function roundHalfUpDiv(numerator: number, denominator: number): number {
  return Math.trunc((numerator + Math.trunc(denominator / 2)) / denominator);
}

function decimalToMinor(unsigned: string, scale: number): number | null {
  if (!/^\d+(\.\d*)?$/.test(unsigned)) {
    return null;
  }
  const [wholePart, fractionPart = ""] = unsigned.split(".");
  const whole = digitsToInt(wholePart || "0");
  const padded = `${fractionPart}${"0".repeat(scale)}`;
  let fraction = digitsToInt(padded.slice(0, scale) || "0");
  if (!Number.isInteger(whole) || !Number.isInteger(fraction)) {
    return null;
  }
  if (fractionPart.length > scale && fractionPart.charCodeAt(scale) >= 53) {
    fraction += 1;
  }
  return whole * 10 ** scale + fraction;
}

function toMinorUnits(value: string, scale: number): number | null {
  const normalized = normalizeNumericText(value);
  if (!normalized || normalized.startsWith("-")) {
    return normalized ? null : null;
  }
  const mixed = normalized.match(/^(\d+(?:\.\d+)?)\s+(\d+)\s*\/\s*(\d+)$/);
  if (mixed?.[1] && mixed[2] && mixed[3]) {
    const whole = decimalToMinor(mixed[1], scale);
    const numerator = digitsToInt(mixed[2]);
    const denominator = digitsToInt(mixed[3]);
    if (whole == null || !Number.isInteger(numerator) || !Number.isInteger(denominator) || denominator <= 0) {
      return null;
    }
    return whole + roundHalfUpDiv(numerator * 10 ** scale, denominator);
  }
  const simple = normalized.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (simple?.[1] && simple[2]) {
    const numerator = digitsToInt(simple[1]);
    const denominator = digitsToInt(simple[2]);
    if (!Number.isInteger(numerator) || !Number.isInteger(denominator) || denominator <= 0) {
      return null;
    }
    return roundHalfUpDiv(numerator * 10 ** scale, denominator);
  }
  return decimalToMinor(normalized, scale);
}

export function normalizeProductName(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeDraftBarcode(value: string): string {
  return value.replace(/[\r\n\t]+/g, "").replace(/\s+/g, " ").trim();
}

function draftBarcodeSource(value: unknown, fallback: BarcodeSource | null): BarcodeSource | null {
  return value === "generated" || value === "scanned" || value === "manual" ? value : fallback;
}

function draftUnit(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if ((PRODUCT_UNITS as readonly string[]).includes(raw)) {
    return raw;
  }
  const alias = raw.toLowerCase();
  if (raw === "لتر" || alias === "liter" || alias === "litre" || alias === "l") {
    return "ليتر";
  }
  return "قطعة";
}

export function isPlaceholderProductName(value: string): boolean {
  return NAME_PLACEHOLDERS.has(normalizeProductName(value));
}

export function parseNonNegativeAmount(
  raw: string,
  scale: number,
): { ok: true; minor: number } | { ok: false; empty: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, empty: true };
  }
  const minor = toMinorUnits(raw, scale);
  if (minor === null || minor < 0) {
    return { ok: false, empty: false };
  }
  return { ok: true, minor };
}

export function validateProductDraft(draft: ProductDraft): {
  errors: ProductFieldErrors;
  product?: Omit<CatalogProduct, "id" | "sync_status" | "last_error" | "updated_at">;
} {
  const errors: ProductFieldErrors = {};
  const name = normalizeProductName(draft.name);
  if (!name) {
    errors.name = "اسم المنتج مطلوب.";
  } else if (isPlaceholderProductName(name)) {
    errors.name = "أدخل اسم المنتج الفعلي.";
  }

  const unit = draftUnit(draft.unit);

  const price = parseNonNegativeAmount(draft.price, CURRENCY_SCALE);
  if (!price.ok) {
    errors.price = price.empty ? "السعر مطلوب." : "أدخل سعراً رقمياً صحيحاً أكبر من أو يساوي صفراً.";
  }

  const wholesale = parseNonNegativeAmount(draft.wholesale_price, CURRENCY_SCALE);
  if (!wholesale.ok) {
    errors.wholesale_price = wholesale.empty
      ? "سعر الجملة مطلوب."
      : "أدخل سعر جملة رقمياً صحيحاً أكبر من أو يساوي صفراً.";
  }

  const stock = parseNonNegativeAmount(draft.stock, QTY_SCALE);
  if (!stock.ok) {
    errors.stock = stock.empty ? "الكمية مطلوبة." : "أدخل كمية رقمية صحيحة أكبر من أو تساوي صفراً.";
  }

  const minStockRaw = (draft.min_stock ?? "").trim();
  const minStock = minStockRaw ? parseNonNegativeAmount(draft.min_stock, QTY_SCALE) : { ok: true as const, minor: 0 };
  if (!minStock.ok) {
    errors.min_stock = "أدخل حد تنبيه رقمياً صحيحاً أكبر من أو يساوي صفراً.";
  }

  const barcode = normalizeDraftBarcode(draft.barcode ?? "");
  if (barcode && barcode.length < 3) {
    errors.barcode = "الباركود قصير جداً.";
  }

  if (
    errors.name ||
    errors.price ||
    errors.wholesale_price ||
    errors.stock ||
    errors.min_stock ||
    errors.barcode ||
    !price.ok ||
    !wholesale.ok ||
    !stock.ok ||
    !minStock.ok
  ) {
    return { errors };
  }

  return {
    errors,
    product: {
      name,
      barcode: barcode || null,
      barcode_source: barcode ? draftBarcodeSource(draft.barcode_source, "manual") : null,
      unit,
      price_minor: price.minor,
      wholesale_price_minor: wholesale.minor,
      stock_milli: stock.minor,
      min_stock_milli: minStock.minor,
    },
  };
}
