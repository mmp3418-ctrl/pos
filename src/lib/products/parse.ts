import type { BarcodeSource, CatalogProduct, ProductDraft, ProductFieldErrors } from "./types";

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

function toMinorUnits(value: string, scale: number): number | null {
  const normalized = toWesternDigits(value).trim().replace(",", ".");
  if (!normalized) {
    return null;
  }
  if (!/^\d+(\.\d+)?$/.test(normalized)) {
    return null;
  }
  const fraction = normalized.split(".")[1] ?? "";
  if (fraction.length > scale) {
    return null;
  }
  const [wholePart, fractionPart = ""] = normalized.split(".");
  const whole = Number.parseInt(wholePart || "0", 10);
  const minorFraction = Number.parseInt(fractionPart.padEnd(scale, "0").slice(0, scale) || "0", 10);
  return whole * 10 ** scale + minorFraction;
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
  if (minor === null) {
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

  const barcode = normalizeDraftBarcode(draft.barcode ?? "");
  if (barcode && barcode.length < 3) {
    errors.barcode = "الباركود قصير جداً.";
  }

  if (errors.name || errors.price || errors.wholesale_price || errors.stock || errors.barcode || !price.ok || !wholesale.ok || !stock.ok) {
    return { errors };
  }

  return {
    errors,
    product: {
      name,
      barcode: barcode || null,
      barcode_source: barcode ? draftBarcodeSource(draft.barcode_source, "manual") : null,
      price_minor: price.minor,
      wholesale_price_minor: wholesale.minor,
      stock_milli: stock.minor,
    },
  };
}
