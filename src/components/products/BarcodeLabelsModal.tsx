"use client";

import { useMemo, useState } from "react";

import { Dialog } from "@/components/ui/Dialog";
import { buildCode39Bars } from "@/lib/barcode/code39";
import { setPrintProfile } from "@/lib/hardware/printerManager";
import { formatCurrency } from "@/lib/format";
import type { CatalogProduct, CatalogStore } from "@/lib/products/types";

type BarcodeLabelsModalProps = {
  open: boolean;
  store: CatalogStore;
  products: CatalogProduct[];
  initialSelectedIds?: string[];
  onClose: () => void;
};

function BarcodeSvg({ value }: { value: string }) {
  const encoded = useMemo(() => buildCode39Bars(value), [value]);

  if (!encoded) {
    return (
      <p dir="ltr" className="text-sm">
        {value}
      </p>
    );
  }

  return (
    <svg
      role="img"
      aria-label={value}
      viewBox={`0 0 ${encoded.width} 40`}
      className="h-12 w-full"
    >
      {encoded.bars.map((bar, index) => (
        <rect
          key={`${bar.x}-${index}`}
          x={bar.x}
          y={0}
          width={bar.width}
          height={40}
          fill="#000000"
        />
      ))}
    </svg>
  );
}

export function BarcodeLabelsModal({
  open,
  store,
  products,
  initialSelectedIds = [],
  onClose,
}: BarcodeLabelsModalProps) {
  const printable = products.filter((product) => product.barcode);
  const [selectedIds, setSelectedIds] = useState<string[]>(initialSelectedIds);
  const [copies, setCopies] = useState("1");
  const [error, setError] = useState<string | null>(null);
  const [printItems, setPrintItems] = useState<CatalogProduct[] | null>(null);

  if (!open) {
    return null;
  }

  const copiesCount = Number.parseInt(copies, 10);

  function toggle(productId: string) {
    setSelectedIds((current) =>
      current.includes(productId)
        ? current.filter((id) => id !== productId)
        : [...current, productId],
    );
  }

  function handlePrint() {
    if (!Number.isInteger(copiesCount) || copiesCount < 1 || copiesCount > 50) {
      setError("أدخل عدد نسخ بين 1 و 50.");
      return;
    }

    const selected = printable.filter((product) => selectedIds.includes(product.id));
    if (selected.length === 0) {
      setError("اختر صنفًا واحدًا على الأقل له باركود.");
      return;
    }

    setError(null);
    setPrintItems(selected);
    window.setTimeout(() => {
      setPrintProfile("label_printer");
      window.print();
    }, 50);
  }

  const labels = (printItems ?? []).flatMap((product) =>
    Array.from({ length: copiesCount }, (_, index) => ({
      key: `${product.id}-${index}`,
      product,
    })),
  );

  return (
    <>
      <div className="no-print">
        <Dialog title="طباعة ملصقات الباركود" open={open} onClose={onClose} wide>
          {printable.length === 0 ? (
            <p className="rounded-md border border-dashed border-border px-3 py-8 text-center text-sm text-muted">
              لا توجد أصناف بباركود جاهزة للطباعة.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="space-y-2 text-sm">
                <span className="font-medium">عدد النسخ لكل صنف</span>
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 5, 10].map((count) => (
                    <button
                      key={count}
                      type="button"
                      aria-pressed={copies === String(count)}
                      onClick={() => setCopies(String(count))}
                      className={`min-h-11 rounded-md border px-3 text-sm font-medium ${
                        copies === String(count)
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-surface text-foreground"
                      }`}
                    >
                      {count}
                    </button>
                  ))}
                </div>
                <input
                  dir="ltr"
                  inputMode="numeric"
                  value={copies}
                  onChange={(event) => setCopies(event.target.value)}
                  className="app-field"
                  aria-label="عدد النسخ"
                />
              </div>

              <div className="max-h-72 space-y-2 overflow-y-auto">
                {printable.map((product) => (
                  <label
                    key={product.id}
                    className="flex min-h-11 items-center gap-3 rounded-md border border-border bg-surface-raised px-3"
                  >
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(product.id)}
                      onChange={() => toggle(product.id)}
                    />
                    <span className="flex-1">{product.name}</span>
                    <span dir="ltr" className="text-sm text-muted">
                      {product.barcode}
                    </span>
                  </label>
                ))}
              </div>

              {error ? (
                <p role="alert" className="text-sm text-foreground font-medium">
                  {error}
                </p>
              ) : null}

              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground"
              >
                طباعة الملصقات
              </button>
            </div>
          )}
        </Dialog>
      </div>

      {printItems ? (
        <div className="barcode-labels-layer hidden print:block">
          {labels.map(({ key, product }) => (
            <article key={key} className="barcode-label">
              <p className="text-center text-sm font-semibold">{store.store_name}</p>
              <p className="mt-1 text-center text-sm font-bold">{product.name}</p>
              <p className="mt-1 text-center text-sm tabular-nums">
                {formatCurrency(
                  product.sale_price_minor,
                  store.currency_code,
                  store.locale,
                )}
              </p>
              {product.barcode ? <BarcodeSvg value={product.barcode} /> : null}
              <p dir="ltr" className="mt-1 text-center text-sm">
                {product.barcode}
              </p>
            </article>
          ))}
        </div>
      ) : null}
    </>
  );
}
