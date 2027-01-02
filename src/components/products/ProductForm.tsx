"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { toDraft, upsertProductFromDraft } from "@/lib/products/catalog";
import type { CatalogProduct, ProductDraft, ProductFieldErrors } from "@/lib/products/types";

const EMPTY: ProductDraft = { name: "", price: "", wholesale_price: "", stock: "" };

const FIELD_CLASS =
  "min-h-11 rounded-xl border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-zinc-900";

export function ProductForm({
  selected,
  onSaved,
  onClear,
}: {
  selected: CatalogProduct | null;
  onSaved: (product: CatalogProduct) => void;
  onClear: () => void;
}) {
  const [draft, setDraft] = useState<ProductDraft>(EMPTY);
  const [errors, setErrors] = useState<ProductFieldErrors>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    setDraft(toDraft(selected));
    setErrors({});
    setNotice(null);
  }, [selected]);

  function update<K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || pending) {
      return;
    }
    lock.current = true;
    setPending(true);
    setNotice(null);
    try {
      const result = await upsertProductFromDraft(draft, selected?.id);
      if ("errors" in result) {
        setErrors(result.errors);
        return;
      }
      setErrors({});
      setDraft(toDraft(result.product));
      setNotice(result.product.sync_status === "synced" ? "تم حفظ المنتج ومزامنته." : "تم حفظ المنتج على هذا الجهاز. ستتم المزامنة تلقائياً.");
      onSaved(result.product);
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5">
      <h2 className="text-lg font-semibold">{selected ? "تعديل المنتج" : "إضافة منتج"}</h2>
      <p className="mt-1 text-sm leading-6 text-zinc-600">أدخل الاسم والسعر وسعر الجملة والكمية فقط.</p>
      <form className="mt-5 grid gap-4" onSubmit={(event) => void onSubmit(event)}>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">اسم المنتج</span>
          <input
            name="name"
            value={draft.name}
            onChange={(event) => update("name", event.target.value)}
            className={FIELD_CLASS}
            required
            autoComplete="off"
          />
          {errors.name ? <span className="text-sm text-red-700">{errors.name}</span> : null}
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">السعر</span>
          <input
            name="price"
            inputMode="decimal"
            dir="ltr"
            value={draft.price}
            onChange={(event) => update("price", event.target.value)}
            className={`${FIELD_CLASS} text-start tabular-nums`}
            required
          />
          {errors.price ? <span className="text-sm text-red-700">{errors.price}</span> : null}
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">سعر الجملة</span>
          <input
            name="wholesale_price"
            inputMode="decimal"
            dir="ltr"
            value={draft.wholesale_price}
            onChange={(event) => update("wholesale_price", event.target.value)}
            className={`${FIELD_CLASS} text-start tabular-nums`}
            required
          />
          {errors.wholesale_price ? <span className="text-sm text-red-700">{errors.wholesale_price}</span> : null}
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">الكمية</span>
          <input
            name="stock"
            inputMode="decimal"
            dir="ltr"
            value={draft.stock}
            onChange={(event) => update("stock", event.target.value)}
            className={`${FIELD_CLASS} text-start tabular-nums`}
            required
          />
          {errors.stock ? <span className="text-sm text-red-700">{errors.stock}</span> : null}
        </label>
        {notice ? (
          <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
            {notice}
          </p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={pending} className="btn-pos-primary min-w-32">
            {pending ? "جارٍ الحفظ..." : "حفظ"}
          </button>
          {selected ? (
            <button
              type="button"
              disabled={pending}
              className="btn-pos"
              onClick={() => {
                setDraft(EMPTY);
                setErrors({});
                setNotice(null);
                onClear();
              }}
            >
              منتج جديد
            </button>
          ) : null}
        </div>
      </form>
    </section>
  );
}
