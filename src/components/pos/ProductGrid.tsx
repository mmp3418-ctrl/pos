"use client";

import type { PosProduct } from "@/lib/pos/types";
import { formatMinor, formatQtyWithUnit } from "@/lib/pos/money";

type ProductGridProps = {
  products: PosProduct[];
  search: string;
  disabled: boolean;
  loading: boolean;
  error: string | null;
  onSearch?: (value: string) => void;
  onAdd: (product: PosProduct) => void;
  onTogglePin: (product: PosProduct) => void;
};

export function ProductGrid({
  products,
  search,
  disabled,
  loading,
  error,
  onSearch,
  onAdd,
  onTogglePin,
}: ProductGridProps) {
  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 p-4">
      {onSearch ? (
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium">بحث عن صنف</span>
          <input
            value={search}
            onChange={(event) => onSearch(event.target.value)}
            placeholder="الاسم أو الباركود"
            className="input-app"
          />
        </label>
      ) : null}
      {loading ? <p className="text-[var(--muted)]">جارٍ تحميل الأصناف...</p> : null}
      {error ? (
        <p role="alert" className="text-sm font-medium text-[var(--ink)]">
          {error}
        </p>
      ) : null}
      {!loading && products.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] p-6 text-[var(--muted)]">لا توجد أصناف مطابقة.</p>
      ) : (
        <ul className="grid min-h-0 auto-rows-max grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3 xl:grid-cols-4">
          {products.map((product) => (
            <li key={product.id}>
              <div className="flex h-full flex-col surface-card p-3">
                <button
                  type="button"
                  disabled={disabled || !product.is_active || product.stock_milli <= 0}
                  onClick={() => onAdd(product)}
                  className="min-h-16 flex-1 text-start disabled:opacity-50"
                >
                  <p className="text-sm font-semibold leading-6 text-[var(--ink)]">{product.name}</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">{product.unit}</p>
                  <p className="mt-1 font-medium tabular-nums">{formatMinor(product.sale_price_minor)}</p>
                  <p className="mt-1 text-xs tabular-nums text-[var(--muted)]">المتوفر: {formatQtyWithUnit(product.stock_milli, product.unit)}</p>
                </button>
                <button
                  type="button"
                  aria-pressed={product.is_pinned}
                  onClick={() => onTogglePin(product)}
                  className="mt-2 min-h-10 rounded-xl border border-[var(--border)] text-sm"
                >
                  {product.is_pinned ? "إلغاء التثبيت" : "تثبيت"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
