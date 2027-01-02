import { instanceScoped } from "@/lib/instance";

export const CART_SIZE_STORAGE_KEY = instanceScoped("manzuma.pos.cart-size.v1");

export const CART_WIDTH_MIN = 22;
export const CART_WIDTH_MAX = 46;
export const CART_HEIGHT_MIN = 60;
export const CART_HEIGHT_MAX = 100;

export const CART_WIDTH_PRESETS = [
  { id: "compact", label: "مضغوط", rem: 24 },
  { id: "regular", label: "عادي", rem: 30 },
  { id: "wide", label: "واسع", rem: 38 },
] as const;

export const CART_HEIGHT_PRESETS = [
  { id: "short", label: "منخفض", pct: 70 },
  { id: "regular", label: "عادي", pct: 88 },
  { id: "full", label: "كامل", pct: 100 },
] as const;

export type CartSize = {
  widthRem: number;
  heightPct: number;
};

export const DEFAULT_CART_SIZE: CartSize = { widthRem: 30, heightPct: 100 };

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function normalizeCartSize(value: Partial<CartSize> | null | undefined): CartSize {
  return {
    widthRem: clamp(Math.round(Number(value?.widthRem) || DEFAULT_CART_SIZE.widthRem), CART_WIDTH_MIN, CART_WIDTH_MAX),
    heightPct: clamp(Math.round(Number(value?.heightPct) || DEFAULT_CART_SIZE.heightPct), CART_HEIGHT_MIN, CART_HEIGHT_MAX),
  };
}

export function readCartSize(): CartSize {
  if (typeof window === "undefined") {
    return DEFAULT_CART_SIZE;
  }
  try {
    const raw = window.localStorage.getItem(CART_SIZE_STORAGE_KEY);
    return normalizeCartSize(raw ? (JSON.parse(raw) as Partial<CartSize>) : null);
  } catch (error) {
    console.warn("cart size could not be read", error);
    return DEFAULT_CART_SIZE;
  }
}

export function writeCartSize(size: CartSize): CartSize {
  const next = normalizeCartSize(size);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CART_SIZE_STORAGE_KEY, JSON.stringify(next));
    } catch (error) {
      console.warn("cart size could not be saved", error);
    }
  }
  return next;
}
