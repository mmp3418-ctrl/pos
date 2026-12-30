"use client";

import { formatCurrency } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { PosCategory, PosProduct } from "@/lib/pos/types";

type ProductCatalogProps = {
  categories: PosCategory[];
  products: PosProduct[];
  selectedCategoryId: string | "all";
  search: string;
  currency: string;
  locale: string;
  disabled?: boolean;
  onCategoryChange: (categoryId: string | "all") => void;
  onSearchChange: (value: string) => void;
  onAddProduct: (product: PosProduct) => void;
};

export function ProductCatalog({
  categories,
  products,
  selectedCategoryId,
  search,
  currency,
  locale,
  disabled,
  onCategoryChange,
  onSearchChange,
  onAddProduct,
}: ProductCatalogProps) {
  return (
    <section className="flex min-h-0 flex-col gap-4 app-card">
      <div className="space-y-2">
        <label htmlFor="pos-search" className="block text-sm font-medium">
          بحث بالاسم أو الباركود
        </label>
        <input
          id="pos-search"
          value={search}
          disabled={disabled}
          onChange={(event) => onSearchChange(event.target.value)}
          className="app-field"
          placeholder="اسم الصنف أو الباركود"
        />
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => onCategoryChange("all")}
          className={cn(
            "min-h-11 shrink-0 rounded-md px-3 text-sm font-medium",
            selectedCategoryId === "all"
              ? "bg-primary text-primary-foreground"
              : "border border-border bg-surface-raised text-foreground",
          )}
        >
          الكل
        </button>
        {categories.map((category) => (
          <button
            key={category.id}
            type="button"
            onClick={() => onCategoryChange(category.id)}
            className={cn(
              "min-h-11 shrink-0 rounded-md px-3 text-sm font-medium",
              selectedCategoryId === category.id
                ? "bg-primary text-primary-foreground"
                : "border border-border bg-surface-raised text-foreground",
            )}
          >
            {category.name}
          </button>
        ))}
      </div>

      {products.length === 0 ? (
        <div className="rounded-md border border-dashed border-border px-4 py-10 text-center text-sm text-muted">
          لا توجد أصناف مطابقة.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {products.map((product) => {
            const outOfStock = product.stock_qty <= 0;

            return (
              <button
                key={product.id}
                type="button"
                disabled={disabled || outOfStock}
                onClick={() => onAddProduct(product)}
                className="rounded-lg border border-border bg-surface-raised p-3 text-start transition-colors hover:border-primary disabled:cursor-not-allowed disabled:opacity-60"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium text-foreground">{product.name}</p>
                  <span className="text-sm tabular-nums text-muted">
                    {product.stock_qty}
                  </span>
                </div>
                <p className="mt-2 text-sm tabular-nums text-foreground">
                  {formatCurrency(product.sale_price_minor, currency, locale)}
                </p>
                {product.barcode ? (
                  <p dir="ltr" className="mt-1 text-sm text-muted">
                    {product.barcode}
                  </p>
                ) : null}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
