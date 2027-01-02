export const PRODUCT_UNITS = ["قطعة", "كرتون", "جالون", "ليتر", "كيلو", "علبة", "كيس", "صندوق"] as const;

export type ProductUnit = (typeof PRODUCT_UNITS)[number];

export const DEFAULT_PRODUCT_UNIT: ProductUnit = "قطعة";

const FRACTIONAL_UNITS = new Set<ProductUnit>(["ليتر", "كيلو", "جالون"]);

const UNIT_ALIASES: Record<string, ProductUnit> = {
  لتر: "ليتر",
  liter: "ليتر",
  litre: "ليتر",
  l: "ليتر",
  piece: "قطعة",
  pcs: "قطعة",
  carton: "كرتون",
  gallon: "جالون",
  kg: "كيلو",
  kilo: "كيلو",
  box: "صندوق",
};

export function isProductUnit(value: string): value is ProductUnit {
  return (PRODUCT_UNITS as readonly string[]).includes(value);
}

export function normalizeProductUnit(value: unknown, fallback: ProductUnit = DEFAULT_PRODUCT_UNIT): ProductUnit {
  const raw = typeof value === "string" ? value.trim() : "";
  if (isProductUnit(raw)) {
    return raw;
  }
  const alias = UNIT_ALIASES[raw.toLowerCase()];
  return alias ?? fallback;
}

export function isFractionalUnit(unit: string | null | undefined): boolean {
  return FRACTIONAL_UNITS.has(normalizeProductUnit(unit));
}

export function qtyInputStep(unit: string | null | undefined): "0.001" | "any" {
  return isFractionalUnit(unit) ? "0.001" : "any";
}

export function qtyButtonDeltaMilli(unit: string | null | undefined): number {
  return isFractionalUnit(unit) ? 100 : 1000;
}

export function defaultCartAddMilli(stockLeft: number, unit: string | null | undefined): number {
  if (stockLeft <= 0) {
    return 0;
  }
  if (stockLeft >= 1000) {
    return 1000;
  }
  return isFractionalUnit(unit) ? stockLeft : 0;
}
