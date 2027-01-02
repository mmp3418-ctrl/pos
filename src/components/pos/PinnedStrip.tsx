"use client";

import type { PosProduct } from "@/lib/pos/types";
import { formatMinor, formatQtyWithUnit } from "@/lib/pos/money";

type PinnedStripProps = {
  products: PosProduct[];
  disabled: boolean;
  onAdd: (product: PosProduct) => void;
  onUnpin: (productId: string) => void;
};

export function PinnedStrip({ products, disabled, onAdd, onUnpin }: PinnedStripProps) {
  return (
    <section className="border-b border-[var(--border)] bg-[var(--glass)] px-3 py-2" aria-label="الأصناف المثبتة">
      <div className="flex items-center gap-2">
        <h2 className="shrink-0 text-xs font-semibold text-[var(--muted)]">المثبتات</h2>
        {products.length === 0 ? (
          <p className="truncate text-xs text-[var(--muted)]">ثبّت الأصناف المستخدمة كثيراً من الشبكة أدناه.</p>
        ) : (
          <ul className="flex min-w-0 flex-1 gap-2 overflow-x-auto pb-0.5">
            {products.map((product) => (
              <li key={product.id} className="shrink-0">
                <div className="flex items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--card)] ps-1 pe-1">
                  <button
                    type="button"
                    disabled={disabled || !product.is_active || product.stock_milli <= 0}
                    onClick={() => onAdd(product)}
                    className="min-h-9 max-w-48 truncate px-2 text-start text-sm font-medium disabled:opacity-50"
                    title={`${product.name} · ${formatMinor(product.sale_price_minor)} · المتاح ${formatQtyWithUnit(product.stock_milli, product.unit)}`}
                  >
                    {product.name}
                  </button>
                  <button
                    type="button"
                    aria-label={`إلغاء تثبيت ${product.name}`}
                    onClick={() => onUnpin(product.id)}
                    className="grid size-8 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--surface)]"
                  >
                    ×
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
