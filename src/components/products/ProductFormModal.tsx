"use client";

import { FormEvent, useMemo, useState } from "react";

import { Dialog } from "@/components/ui/Dialog";
import {
  getCurrencyScale,
  minorToDecimalString,
  parseMoneyInput,
} from "@/lib/money";
import { saveProduct } from "@/lib/data/inventory";
import type { CatalogCategory, CatalogProduct, CatalogStore } from "@/lib/products/types";
import { milliToQtyString, parseQtyInput } from "@/lib/qty";
import { createClient } from "@/lib/supabase/client";
import { normalizeBarcodeInput } from "@/lib/format";

type ProductFormModalProps = {
  open: boolean;
  store: CatalogStore;
  categories: CatalogCategory[];
  product: CatalogProduct | null;
  userId: string;
  onClose: () => void;
  onSaved: () => void;
};

type FormState = {
  name: string;
  categoryId: string;
  barcode: string;
  costPrice: string;
  salePrice: string;
  stockQty: string;
  minStockAlert: string;
  isActive: boolean;
};

function buildInitialState(
  product: CatalogProduct | null,
  scale: number,
): FormState {
  if (!product) {
    return {
      name: "",
      categoryId: "",
      barcode: "",
      costPrice: minorToDecimalString(0, scale),
      salePrice: minorToDecimalString(0, scale),
      stockQty: "0",
      minStockAlert: "0",
      isActive: true,
    };
  }

  return {
    name: product.name,
    categoryId: product.category_id ?? "",
    barcode: product.barcode ?? "",
    costPrice: minorToDecimalString(product.cost_price_minor, scale),
    salePrice: minorToDecimalString(product.sale_price_minor, scale),
    stockQty: milliToQtyString(product.stock_qty_milli),
    minStockAlert: milliToQtyString(product.min_stock_alert_milli),
    isActive: product.is_active,
  };
}

export function ProductFormModal({
  open,
  store,
  categories,
  product,
  userId,
  onClose,
  onSaved,
}: ProductFormModalProps) {
  const scale = getCurrencyScale(store.currency_code, store.locale);
  const initial = useMemo(
    () => buildInitialState(product, scale),
    [product, scale],
  );
  const [form, setForm] = useState<FormState>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  if (!open) {
    return null;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }

    const name = form.name.trim();
    if (!name) {
      setError("أدخل اسم الصنف.");
      return;
    }

    const costMinor = parseMoneyInput(form.costPrice, scale);
    const saleMinor = parseMoneyInput(form.salePrice, scale);
    const minAlertMilli = parseQtyInput(form.minStockAlert);
    const stockMilli = product ? product.stock_qty_milli : parseQtyInput(form.stockQty);

    if (costMinor === null || saleMinor === null) {
      setError("أدخل أسعارًا صحيحة دون تجاوز دقة العملة.");
      return;
    }

    if (minAlertMilli === null || stockMilli === null) {
      setError("أدخل كميات صحيحة بحد أقصى ثلاث خانات عشرية.");
      return;
    }

    const barcode = form.barcode.trim()
      ? normalizeBarcodeInput(form.barcode)
      : null;

    setPending(true);
    setError(null);

    const payload = {
      name,
      category_id: form.categoryId || null,
      barcode,
      cost_price: minorToDecimalString(costMinor, scale),
      sale_price: minorToDecimalString(saleMinor, scale),
      min_stock_alert: milliToQtyString(minAlertMilli),
      is_active: form.isActive,
    };

    const result = await saveProduct(createClient(), {
      productId: product?.id ?? null,
      userId,
      payload,
      openingStock: product ? undefined : milliToQtyString(stockMilli),
    });
    setPending(false);

    if (result.error) {
      setError(result.error);
      if (result.error.includes("تم إنشاء الصنف")) {
        onSaved();
      }
      return;
    }

    onSaved();
    onClose();
  }

  return (
    <Dialog
      title={product ? "تعديل صنف" : "صنف جديد"}
      open={open}
      onClose={onClose}
    >
      <form className="grid gap-3" onSubmit={handleSubmit} noValidate>
        <label className="space-y-2 text-sm">
          <span className="font-medium">اسم الصنف</span>
          <input
            value={form.name}
            onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
            className="app-field"
          />
        </label>

        <label className="space-y-2 text-sm">
          <span className="font-medium">التصنيف</span>
          <select
            value={form.categoryId}
            onChange={(event) =>
              setForm((current) => ({ ...current, categoryId: event.target.value }))
            }
            className="app-field"
          >
            <option value="">بدون تصنيف</option>
            {categories
              .filter((category) => category.is_active || category.id === form.categoryId)
              .map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
          </select>
        </label>

        <label className="space-y-2 text-sm">
          <span className="font-medium">الباركود</span>
          <input
            dir="ltr"
            value={form.barcode}
            onChange={(event) =>
              setForm((current) => ({ ...current, barcode: event.target.value }))
            }
            className="app-field"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-2 text-sm">
            <span className="font-medium">سعر التكلفة</span>
            <input
              dir="ltr"
              inputMode="decimal"
              value={form.costPrice}
              onChange={(event) =>
                setForm((current) => ({ ...current, costPrice: event.target.value }))
              }
              className="app-field"
            />
          </label>
          <label className="space-y-2 text-sm">
            <span className="font-medium">سعر البيع</span>
            <input
              dir="ltr"
              inputMode="decimal"
              value={form.salePrice}
              onChange={(event) =>
                setForm((current) => ({ ...current, salePrice: event.target.value }))
              }
              className="app-field"
            />
          </label>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-2 text-sm">
            <span className="font-medium">الكمية الافتتاحية</span>
            <input
              dir="ltr"
              inputMode="decimal"
              value={form.stockQty}
              disabled={Boolean(product)}
              onChange={(event) =>
                setForm((current) => ({ ...current, stockQty: event.target.value }))
              }
              className="app-field disabled:opacity-60"
            />
          </label>
          <label className="space-y-2 text-sm">
            <span className="font-medium">حد تنبيه المخزون</span>
            <input
              dir="ltr"
              inputMode="decimal"
              value={form.minStockAlert}
              onChange={(event) =>
                setForm((current) => ({ ...current, minStockAlert: event.target.value }))
              }
              className="app-field"
            />
          </label>
        </div>

        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(event) =>
              setForm((current) => ({ ...current, isActive: event.target.checked }))
            }
          />
          الصنف نشط
        </label>

        {product ? (
          <p className="text-sm text-muted">
            تعديل الكمية يتم من شاشة تسوية المخزون حتى تبقى حركة المخزون موثّقة.
          </p>
        ) : null}

        {error ? (
          <p role="alert" className="text-sm text-foreground font-medium">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          {pending ? "جارٍ الحفظ..." : "حفظ الصنف"}
        </button>
      </form>
    </Dialog>
  );
}
