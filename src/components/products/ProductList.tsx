"use client";

import { formatMinor, formatQty } from "@/lib/pos/money";
import type { CatalogProduct } from "@/lib/products/types";

function syncLabel(status: CatalogProduct["sync_status"]): string {
  if (status === "synced") {
    return "متزامن";
  }
  if (status === "syncing") {
    return "جارٍ المزامنة";
  }
  if (status === "failed") {
    return "بانتظار إعادة المحاولة";
  }
  return "محفوظ محلياً";
}

export function ProductList({
  products,
  selectedId,
  loading,
  error,
  onEdit,
}: {
  products: CatalogProduct[];
  selectedId: string | null;
  loading: boolean;
  error: string | null;
  onEdit: (product: CatalogProduct) => void;
}) {
  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5">
      <h2 className="text-lg font-semibold">المنتجات</h2>
      {loading ? <p className="mt-4 text-sm text-zinc-600">جارٍ تحميل المنتجات...</p> : null}
      {error ? (
        <p role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      {!loading && products.length === 0 ? (
        <p className="mt-4 text-sm leading-6 text-zinc-600">لا توجد منتجات بعد. أضف المنتج الأول من النموذج.</p>
      ) : null}
      {products.length > 0 ? (
        <ul className="mt-4 divide-y divide-zinc-200">
          {products.map((product) => {
            const active = product.id === selectedId;
            return (
              <li key={product.id}>
                <button
                  type="button"
                  onClick={() => onEdit(product)}
                  className={`flex w-full flex-col gap-1 px-2 py-3 text-start ${active ? "bg-zinc-50" : ""}`}
                >
                  <span className="font-medium text-zinc-900">{product.name}</span>
                  <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-zinc-600">
                    <span>السعر {formatMinor(product.price_minor)}</span>
                    <span>الجملة {formatMinor(product.wholesale_price_minor)}</span>
                    <span>الكمية {formatQty(product.stock_milli)}</span>
                    <span>{syncLabel(product.sync_status)}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </section>
  );
}
