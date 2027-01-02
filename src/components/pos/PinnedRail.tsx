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
    <aside aria-label="الأصناف المثبتة" className="flex min-w-0 shrink-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-1.5 text-base font-semibold text-zinc-900">
          <Icon icon={Pin} size="sm" />
          الأصناف المثبتة
          <span className="tabular-nums font-medium text-zinc-600">
            {items.length}/{PINNED_LIMIT}
          </span>
        </h2>
        <button type="button" onClick={onEdit} className="btn-ghost min-h-11 px-3 text-sm">
          <Icon icon={Settings2} size="sm" />
          تعديل المثبتات
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-zinc-300 px-4 py-4 text-sm text-zinc-600">
          ثبّت حتى {PINNED_LIMIT} أصناف لإضافتها بنقرة واحدة.
        </p>
      ) : (
        <ul className="flex gap-3 overflow-x-auto pb-1">
          {rows.map(({ product }) => {
            const outOfStock = product.stock_qty <= 0;
            const lowStock = !outOfStock && product.stock_qty <= lowStockThreshold;
            return (
              <li key={product.id} className="w-48 shrink-0 sm:w-52">
                <button
                  type="button"
                  disabled={disabled || outOfStock}
                  onClick={() => onAdd(product)}
                  className="flex min-h-28 w-full flex-col justify-between gap-3 rounded-2xl border border-zinc-200/80 bg-white p-4 text-start shadow-xs transition-[border-color] duration-150 hover:border-zinc-400 focus-visible:ring-2 focus-visible:ring-zinc-900/15 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="line-clamp-2 text-base font-semibold text-zinc-900">{product.name}</span>
                  <span className="flex w-full items-end justify-between gap-2">
                    <span className="tabular-nums text-sm font-semibold text-zinc-900">
                      {formatCurrency(product.sale_price_minor, currency, locale)}
                    </span>
                    <span
                      className={cn(
                        "rounded-md px-2 py-1 text-xs font-medium tabular-nums",
                        outOfStock
                          ? "bg-zinc-200 text-zinc-900"
                          : lowStock
                            ? "bg-amber-100 text-zinc-900"
                            : "bg-zinc-100 text-zinc-800",
                      )}
                    >
                      {outOfStock ? "نفد" : lowStock ? `منخفض ${product.stock_qty}` : product.stock_qty}
                    </span>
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
