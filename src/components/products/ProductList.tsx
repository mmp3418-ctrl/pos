"use client";

import { formatMinor, formatQtyWithUnit } from "@/lib/pos/money";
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

const ROW = "grid grid-cols-[minmax(7rem,1.5fr)_minmax(6rem,1fr)_4.5rem_5.5rem_5.5rem_6.5rem] items-center gap-2 px-2 py-3 text-start";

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
        <div className="mt-4 overflow-x-auto">
          <div className="min-w-[32rem]" role="table">
            <div className={`${ROW} border-b border-[var(--border)] text-xs font-medium text-[var(--muted)]`} role="row">
              <span role="columnheader">الصنف</span>
              <span role="columnheader">الباركود</span>
              <span role="columnheader">الوحدة</span>
              <span role="columnheader">السعر</span>
              <span role="columnheader">الجملة</span>
              <span role="columnheader">الكمية</span>
            </div>
            <ul className="divide-y divide-[var(--border)]">
              {products.map((product) => {
                const active = product.id === selectedId;
                const hint = syncHint(product.sync_status);
                return (
                  <li key={product.id} role="row">
                    <button
                      type="button"
                      onClick={() => onEdit(product)}
                      className={`${ROW} w-full rounded-xl ${active ? "bg-[var(--workspace)]" : ""}`}
                    >
                      <span className="min-w-0" role="cell">
                        <span className="block truncate font-medium text-[var(--ink)]">{product.name}</span>
                        {hint ? <span className="mt-0.5 block text-xs text-[var(--muted)]">{hint}</span> : null}
                      </span>
                      <span className="truncate font-mono text-xs tracking-wide text-[var(--ink)]" dir="ltr" role="cell">
                        {product.barcode || "—"}
                      </span>
                      <span role="cell">{product.unit}</span>
                      <span className="tabular-nums" role="cell">
                        {formatMinor(product.price_minor)}
                      </span>
                      <span className="tabular-nums" role="cell">
                        {formatMinor(product.wholesale_price_minor)}
                      </span>
                      <span className={`tabular-nums ${product.min_stock_milli > 0 && product.stock_milli <= product.min_stock_milli ? "text-[var(--danger)]" : ""}`} role="cell">
                        {formatQtyWithUnit(product.stock_milli, product.unit)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : null}
    </section>
  );
}
