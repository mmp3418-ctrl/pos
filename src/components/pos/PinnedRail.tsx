"use client";

import { Pin, Settings2 } from "lucide-react";

import { Icon } from "@/components/ui/Icon";
import { formatCurrency } from "@/lib/format";
import { PINNED_LIMIT, type PinnedRef } from "@/lib/pos/pinned-items";
import type { PosProduct } from "@/lib/pos/types";
import { cn } from "@/lib/utils";

type PinnedRailProps = {
  items: PinnedRef[];
  products: PosProduct[];
  currency: string;
  locale: string;
  lowStockThreshold: number;
  disabled?: boolean;
  onAdd: (product: PosProduct) => void;
  onEdit: () => void;
};

export function PinnedRail({
  items,
  products,
  currency,
  locale,
  lowStockThreshold,
  disabled,
  onAdd,
  onEdit,
}: PinnedRailProps) {
  const byId = new Map(products.map((product) => [product.id, product]));
  const rows = items
    .map((item) => ({ item, product: byId.get(item.product_id) }))
    .filter((row): row is { item: PinnedRef; product: PosProduct } => Boolean(row.product));

  return (
    <aside
      aria-label="الأصناف المثبتة"
      className="flex max-h-28 min-w-0 shrink-0 flex-col gap-1.5 overflow-hidden rounded-xl border border-zinc-200/80 bg-white px-3 py-2"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-zinc-900">
          <Icon icon={Pin} size="sm" />
          الأصناف المثبتة
          <span className="tabular-nums font-medium text-zinc-600">
            {items.length}/{PINNED_LIMIT}
          </span>
        </h2>
        <button type="button" onClick={onEdit} className="btn-ghost min-h-9 px-2 text-xs">
          <Icon icon={Settings2} size="sm" />
          تعديل
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="truncate text-xs text-zinc-600">ثبّت أصنافًا لإضافتها بنقرة واحدة.</p>
      ) : (
        <ul className="flex min-h-0 gap-1.5 overflow-x-auto overflow-y-hidden pb-0.5">
          {rows.map(({ product }) => {
            const outOfStock = product.stock_qty <= 0;
            const lowStock = !outOfStock && product.stock_qty <= lowStockThreshold;
            return (
              <li key={product.id} className="shrink-0">
                <button
                  type="button"
                  disabled={disabled || outOfStock}
                  onClick={() => onAdd(product)}
                  title={product.name}
                  className="flex h-10 max-w-44 items-center gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50 px-2.5 text-start transition-[border-color] duration-150 hover:border-zinc-400 focus-visible:ring-2 focus-visible:ring-zinc-900/15 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="min-w-0 truncate text-sm font-medium text-zinc-900">{product.name}</span>
                  <span className="shrink-0 tabular-nums text-xs font-semibold text-zinc-800">
                    {formatCurrency(product.sale_price_minor, currency, locale)}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-medium tabular-nums",
                      outOfStock
                        ? "bg-zinc-200 text-zinc-900"
                        : lowStock
                          ? "bg-amber-100 text-zinc-900"
                          : "bg-zinc-100 text-zinc-800",
                    )}
                  >
                    {outOfStock ? "نفد" : product.stock_qty}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </aside>
  );
}
