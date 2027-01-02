"use client";

import { formatMinor, formatQty } from "@/lib/pos/money";
import type { CatalogProduct } from "@/lib/products/types";

function syncHint(status: CatalogProduct["sync_status"]): string | null {
  if (status === "failed") {
    return "بانتظار إعادة المحاولة";
  }
  if (status === "pending" || status === "syncing") {
    return "محفوظ محلياً";
  }
  return null;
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
    <section className="surface-card p-5">
      <h2 className="text-lg font-semibold">الأصناف</h2>
      {loading ? <p className="mt-4 text-sm text-[var(--muted)]">جارٍ تحميل المنتجات...</p> : null}
      {error ? (
        <p role="alert" className="mt-4 rounded-xl bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}
      {!loading && products.length === 0 ? (
        <p className="mt-4 text-sm leading-6 text-[var(--muted)]">لا توجد منتجات بعد. أضف المنتج الأول من النموذج.</p>
      ) : null}
      {products.length > 0 ? (
        <ul className="mt-4 divide-y divide-[var(--border)]">
          {products.map((product) => {
            const active = product.id === selectedId;
            const hint = syncHint(product.sync_status);
            return (
              <li key={product.id}>
                <button
                  type="button"
                  onClick={() => onEdit(product)}
                  className={`flex w-full flex-col gap-1 rounded-xl px-2 py-3 text-start ${active ? "bg-[var(--workspace)]" : ""}`}
                >
                  <span className="font-medium text-[var(--ink)]">{product.name}</span>
                  <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-[var(--muted)]">
                    <span>السعر {formatMinor(product.price_minor)}</span>
                    <span>الجملة {formatMinor(product.wholesale_price_minor)}</span>
                    <span>الكمية {formatQty(product.stock_milli)}</span>
                    {hint ? <span>{hint}</span> : null}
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
