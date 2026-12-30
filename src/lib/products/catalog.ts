import type { AppDb } from "@/lib/data/db";
import { getCurrencyScale, majorToMinor } from "@/lib/money";
import { qtyToMilli } from "@/lib/qty";
import type { UserRole } from "@/types/database";

import type { CatalogCategory, CatalogProduct, CatalogStore } from "./types";

function asNumber(value: string | number | null | undefined): number {
  if (typeof value === "number") {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    return Number(value);
  }

  return 0;
}

function isMissingColumn(message: string | undefined, column: string): boolean {
  return Boolean(message?.includes(column) && message.includes("does not exist"));
}

export async function loadProductsModule(
  supabase: AppDb,
  role: UserRole,
): Promise<{
  store: CatalogStore;
  categories: CatalogCategory[];
  products: CatalogProduct[];
}> {
  const isAdmin = role === "admin";

  const storeWithLogo = await supabase
    .from("store_settings")
    .select("store_name, logo_url, currency_code, locale")
    .eq("id", true)
    .maybeSingle();

  const storeFallback = storeWithLogo.error
    ? await supabase
        .from("store_settings")
        .select("store_name, currency_code, locale")
        .eq("id", true)
        .maybeSingle()
    : null;

  const storeRow = storeWithLogo.data
    ? storeWithLogo.data
    : storeFallback?.data
      ? { ...storeFallback.data, logo_url: null }
      : null;

  const categoriesWithStatus = await supabase
    .from("categories")
    .select("id, name, is_active")
    .order("name");

  const categoriesFallback = isMissingColumn(
    categoriesWithStatus.error?.message,
    "is_active",
  )
    ? await supabase.from("categories").select("id, name").order("name")
    : null;

  const categoryRows = categoriesFallback
    ? (categoriesFallback.data ?? []).map((category) => ({
        ...category,
        is_active: true,
      }))
    : (categoriesWithStatus.data ?? []);

  const categoriesError =
    categoriesFallback?.error ??
    (categoriesFallback ? null : categoriesWithStatus.error);

  let productsQuery = supabase
    .from("products")
    .select(
      "id, category_id, name, barcode, cost_price, sale_price, stock_qty, min_stock_alert, is_active",
    )
    .order("name")
    .limit(1000);

  if (!isAdmin) {
    productsQuery = productsQuery.eq("is_active", true);
  }

  const productsResult = await productsQuery;

  if (categoriesError || productsResult.error) {
    throw new Error(
      categoriesError?.message ||
        productsResult.error?.message ||
        "تعذر تحميل الأصناف والتصنيفات.",
    );
  }

  const currency = storeRow?.currency_code ?? "LYD";
  const locale = storeRow?.locale ?? "ar-LY";
  const scale = getCurrencyScale(currency, locale);
  const categories: CatalogCategory[] = isAdmin
    ? categoryRows
    : categoryRows.filter((category) => category.is_active);

  return {
    store: {
      store_name: storeRow?.store_name ?? "متجر المنظومة",
      logo_url: storeRow?.logo_url ?? null,
      currency_code: currency,
      locale,
    },
    categories,
    products: (productsResult.data ?? []).map((product) => ({
      id: product.id,
      category_id: product.category_id,
      name: product.name,
      barcode: product.barcode,
      cost_price_minor: isAdmin ? majorToMinor(asNumber(product.cost_price), scale) : 0,
      sale_price_minor: majorToMinor(asNumber(product.sale_price), scale),
      stock_qty_milli: qtyToMilli(asNumber(product.stock_qty)),
      min_stock_alert_milli: qtyToMilli(asNumber(product.min_stock_alert)),
      is_active: product.is_active,
    })),
  };
}
