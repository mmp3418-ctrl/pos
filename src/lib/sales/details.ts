import type { AppDb } from "@/lib/data/db";
import { getCurrencyScale, majorToMinor } from "@/lib/money";
import { qtyToMilli } from "@/lib/qty";
import { createClient } from "@/lib/supabase/client";

import { logHttp400 } from "@/lib/offline/remote";

import { isMissingColumn, isMissingRelation } from "./schema";
import type { SaleDetailItem, SaleDetails, SaleListRow, SalesStore } from "./types";

function asNumber(value: string | number | null | undefined): number {
  if (typeof value === "number") {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    return Number(value);
  }

  return 0;
}

type SaleItemQueryRow = {
  id: string;
  product_id: string;
  qty: string | number;
  unit_price: string | number;
  line_total?: string | number | null;
  total?: string | number | null;
  refunded_qty?: string | number | null;
};

type RefundItemQueryRow = {
  sale_item_id?: string | null;
  product_id?: string | null;
  qty?: string | number | null;
  quantity?: string | number | null;
};

export async function fetchSaleDetails(
  sale: SaleListRow,
  store: SalesStore,
  supabase: AppDb = createClient(),
): Promise<SaleDetails> {
  const scale = getCurrencyScale(store.currency_code, store.locale);

  const canonicalItems = await supabase
    .from("sale_items")
    .select("id, product_id, qty, unit_price, line_total, refunded_qty")
    .eq("sale_id", sale.id)
    .order("created_at");

  const withoutRefunded =
    canonicalItems.error && isMissingColumn(canonicalItems.error, "refunded_qty")
      ? await supabase
          .from("sale_items")
          .select("id, product_id, qty, unit_price, line_total")
          .eq("sale_id", sale.id)
          .order("created_at")
      : canonicalItems;

  const fallbackItems =
    withoutRefunded.error &&
    (isMissingColumn(withoutRefunded.error, "line_total") ||
      isMissingColumn(withoutRefunded.error, "created_at"))
      ? await supabase
          .from("sale_items")
          .select("id, product_id, qty, unit_price, total")
          .eq("sale_id", sale.id)
      : withoutRefunded.error
        ? null
        : withoutRefunded;

  const itemsResult = fallbackItems ?? canonicalItems;

  if (itemsResult.error) {
    throw new Error("تعذر تحميل بنود الفاتورة.");
  }

  const items = (itemsResult.data ?? []) as SaleItemQueryRow[];
  const productIds = [...new Set(items.map((item) => item.product_id))];
  const productsResult =
    productIds.length > 0
      ? await supabase.from("products").select("id, name").in("id", productIds)
      : { data: [], error: null };

  if (productsResult.error) {
    throw new Error("تعذر تحميل أسماء الأصناف.");
  }

  const refundsResult = await supabase
    .from("sale_refunds")
    .select("id")
    .eq("sale_id", sale.id);

  if (refundsResult.error && !isMissingRelation(refundsResult.error, "sale_refunds", refundsResult.status)) {
    logHttp400("sale_refunds", { status: refundsResult.status, error: refundsResult.error });
    throw new Error("تعذر تحميل مرتجعات الفاتورة.");
  }

  const refundIds = refundsResult.error
    ? []
    : (refundsResult.data ?? []).map((refund) => refund.id);
  const refundItemsCanonical =
    refundIds.length > 0
      ? await supabase
          .from("sale_refund_items")
          .select("sale_item_id, product_id, qty")
          .in("refund_id", refundIds)
      : { data: [], error: null, status: 200 };
  const refundItemsResult =
    refundItemsCanonical.error &&
    (isMissingColumn(refundItemsCanonical.error, "sale_item_id") ||
      isMissingColumn(refundItemsCanonical.error, "qty"))
      ? await supabase
          .from("sale_refund_items")
          .select("product_id, quantity")
          .in("refund_id", refundIds)
      : refundItemsCanonical;

  if (
    refundItemsResult.error &&
    !isMissingRelation(refundItemsResult.error, "sale_refund_items", "status" in refundItemsResult ? refundItemsResult.status : undefined)
  ) {
    logHttp400("sale_refund_items", { status: "status" in refundItemsResult ? refundItemsResult.status : undefined, error: refundItemsResult.error });
    throw new Error("تعذر تحميل كميات المرتجع.");
  }

  const productNameById = Object.fromEntries(
    (productsResult.data ?? []).map((product) => [product.id, product.name]),
  );
  const refundedByItemId = new Map<string, number>();

  const unmatchedByProduct = new Map<string, number>();
  if (!refundItemsResult.error) {
    for (const item of (refundItemsResult.data ?? []) as RefundItemQueryRow[]) {
      const qtyMilli = qtyToMilli(asNumber(item.qty ?? item.quantity));
      if (item.sale_item_id) {
        refundedByItemId.set(
          item.sale_item_id,
          (refundedByItemId.get(item.sale_item_id) ?? 0) + qtyMilli,
        );
      } else if (item.product_id) {
        unmatchedByProduct.set(
          item.product_id,
          (unmatchedByProduct.get(item.product_id) ?? 0) + qtyMilli,
        );
      }
    }
  }

  const detailItems: SaleDetailItem[] = items.map((item) => {
    const qtyMilli = qtyToMilli(asNumber(item.qty));
    const fromRefunds = refundedByItemId.get(item.id) ?? 0;
    const leftover = unmatchedByProduct.get(item.product_id) ?? 0;
    const allocated = Math.min(qtyMilli, leftover);
    if (allocated > 0) {
      unmatchedByProduct.set(item.product_id, leftover - allocated);
    }
    const fromColumn = qtyToMilli(asNumber(item.refunded_qty));
    const refundedQtyMilli = Math.max(fromRefunds + allocated, fromColumn);
    const lineTotal = item.line_total ?? item.total ?? 0;

    return {
      id: item.id,
      product_id: item.product_id,
      name: productNameById[item.product_id] ?? "صنف غير متاح",
      qty_milli: qtyMilli,
      refunded_qty_milli: refundedQtyMilli,
      remaining_qty_milli: Math.max(0, qtyMilli - refundedQtyMilli),
      unit_price_minor: majorToMinor(asNumber(item.unit_price), scale),
      line_total_minor: majorToMinor(asNumber(lineTotal), scale),
    };
  });

  return { sale, items: detailItems };
}
