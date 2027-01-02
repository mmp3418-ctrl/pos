"use client";

import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";

import { BarcodePreview } from "@/components/products/BarcodePreview";
import { setScanTarget, subscribeScan } from "@/lib/hardware/scan-bus";
import { loadLocalCatalog, toDraft, upsertProductFromDraft } from "@/lib/products/catalog";
import { generateProductBarcode } from "@/lib/products/generate-barcode";
import { normalizeBarcode } from "@/lib/products/barcode";
import { DecimalInput } from "@/components/forms/DecimalInput";
import type { CatalogProduct, ProductDraft, ProductFieldErrors } from "@/lib/products/types";
import { DEFAULT_PRODUCT_UNIT, PRODUCT_UNITS, qtyInputStep } from "@/lib/products/units";

const EMPTY: ProductDraft = {
  name: "",
  unit: DEFAULT_PRODUCT_UNIT,
  price: "",
  wholesale_price: "",
  stock: "",
  min_stock: "0",
  barcode: "",
  barcode_source: "",
};

const FIELD_CLASS = "input-app";

function sourceBadge(source: ProductDraft["barcode_source"]): string | null {
  if (source === "generated") {
    return "مولَّد";
  }
  if (source === "scanned") {
    return "ممسوح";
  }
  if (source === "manual") {
    return "يدوي";
  }
  return null;
}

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
  const [scanStatus, setScanStatus] = useState<string | null>(null);
  const [scanMode, setScanMode] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [pending, setPending] = useState(false);
  const lock = useRef(false);
  const barcodeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(toDraft(selected));
    setErrors({});
    setNotice(null);
    setScanStatus(null);
    setScanMode(false);
  }, [selected]);

  useEffect(() => {
    if (!scanMode) {
      setScanTarget("global");
      return;
    }
    setScanTarget("product-form");
    barcodeRef.current?.focus();
    const stop = subscribeScan((entry) => {
      const code = normalizeBarcode(entry.code);
      if (!code) {
        return;
      }
      setDraft((current) => ({ ...current, barcode: code, barcode_source: "scanned" }));
      setErrors((current) => ({ ...current, barcode: undefined }));
      setScanStatus(`تم تأكيد الباركود: ${code}`);
    });
    return () => {
      stop();
      setScanTarget("global");
    };
  }, [scanMode]);

  function update<K extends keyof ProductDraft>(key: K, value: ProductDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function confirmBarcode(raw: string, source: ProductDraft["barcode_source"] = draft.barcode_source || "manual") {
    const code = normalizeBarcode(raw);
    setDraft((current) => ({ ...current, barcode: code, barcode_source: code ? source || "manual" : "" }));
    if (code) {
      setScanStatus(`تم تأكيد الباركود: ${code}`);
    }
  }

  function onBarcodeKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key !== "Enter") {
      return;
    }
    event.preventDefault();
    confirmBarcode(event.currentTarget.value, scanMode ? "scanned" : draft.barcode_source || "manual");
  }

  async function onGenerate() {
    if (generating || pending) {
      return;
    }
    setGenerating(true);
    try {
      const used = (await loadLocalCatalog())
        .filter((product) => product.id !== selected?.id)
        .map((product) => product.barcode ?? "")
        .filter(Boolean);
      const result = await generateProductBarcode(used);
      setDraft((current) => ({ ...current, barcode: result.code, barcode_source: "generated" }));
      setErrors((current) => ({ ...current, barcode: undefined }));
      setScanStatus(result.via === "local" ? "تم توليد باركود محلي (EAN-13)." : "تم توليد الباركود.");
    } catch (error) {
      console.warn("barcode generate failed", error);
      setErrors((current) => ({ ...current, barcode: "تعذر توليد الباركود." }));
    } finally {
      setGenerating(false);
    }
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
      const result = await upsertProductFromDraft(
        { ...draft, barcode: normalizeBarcode(draft.barcode) },
        selected?.id,
      );
      if ("errors" in result) {
        setErrors(result.errors);
        return;
      }
      setErrors({});
      setDraft(toDraft(result.product));
      setScanMode(false);
      setScanStatus(null);
      setNotice(result.product.sync_status === "synced" ? "تم حفظ المنتج ومزامنته." : "تم حفظ المنتج على هذا الجهاز. ستتم المزامنة تلقائياً.");
      onSaved(result.product);
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  const badge = sourceBadge(draft.barcode_source);

  return (
    <section className="surface-card p-5">
      <h2 className="text-lg font-semibold">{selected ? "تعديل المنتج" : "إضافة منتج"}</h2>
      <p className="mt-1 text-sm leading-6 text-[var(--muted)]">أدخل الاسم والوحدة والسعر وسعر الجملة والكمية والباركود. الكسور مثل 1/2 تُحوَّل عند الخروج من الحقل.</p>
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
        <div className="grid gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium">الباركود</span>
            {badge ? (
              <span className={`status-badge ${draft.barcode_source === "scanned" ? "badge-success" : "badge-warning"}`}>
                {badge}
              </span>
            ) : null}
          </div>
          <input
            ref={barcodeRef}
            name="barcode"
            value={draft.barcode}
            dir="ltr"
            autoComplete="off"
            inputMode="numeric"
            className={`${FIELD_CLASS} text-start font-mono tracking-wide ${scanMode ? "ring-2 ring-[var(--accent)]" : ""}`}
            onChange={(event) => {
              const value = event.target.value;
              setDraft((current) => ({ ...current, barcode: value, barcode_source: "manual" }));
            }}
            onKeyDown={onBarcodeKeyDown}
            aria-label="الباركود"
          />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-pos min-h-10" disabled={generating || pending} onClick={() => void onGenerate()}>
              {generating ? "جارٍ التوليد..." : "توليد باركود"}
            </button>
            <button
              type="button"
              className={scanMode ? "btn-pos-primary min-h-10" : "btn-pos min-h-10"}
              aria-pressed={scanMode}
              disabled={pending}
              onClick={() => {
                setScanMode((current) => !current);
                setScanStatus((currentMode) => (scanMode ? currentMode : "امسح الباركود الآن. سيُكتب مباشرة في الحقل."));
              }}
            >
              {scanMode ? "إيقاف المسح المباشر" : "مسح مباشر"}
            </button>
          </div>
          {scanStatus ? (
            <p role="status" className="text-sm leading-6 text-[var(--success)]">
              {scanStatus}
            </p>
          ) : null}
          {errors.barcode ? <span className="text-sm text-red-700">{errors.barcode}</span> : null}
          <BarcodePreview value={draft.barcode} />
        </div>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">وحدة القياس</span>
          <select
            name="unit"
            value={draft.unit}
            onChange={(event) => update("unit", event.target.value)}
            className={FIELD_CLASS}
          >
            {PRODUCT_UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {unit}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">السعر</span>
          <DecimalInput
            name="price"
            step="0.01"
            scale={3}
            value={draft.price}
            onChange={(value) => update("price", value)}
            className={`${FIELD_CLASS} text-start tabular-nums`}
            required
          />
          {errors.price ? <span className="text-sm text-red-700">{errors.price}</span> : null}
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">سعر الجملة / التكلفة</span>
          <DecimalInput
            name="wholesale_price"
            step="0.01"
            scale={3}
            value={draft.wholesale_price}
            onChange={(value) => update("wholesale_price", value)}
            className={`${FIELD_CLASS} text-start tabular-nums`}
            required
          />
          {errors.wholesale_price ? <span className="text-sm text-red-700">{errors.wholesale_price}</span> : null}
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">الكمية ({draft.unit})</span>
          <DecimalInput
            name="stock"
            step={qtyInputStep(draft.unit)}
            scale={3}
            value={draft.stock}
            onChange={(value) => update("stock", value)}
            className={`${FIELD_CLASS} text-start tabular-nums`}
            required
          />
          {errors.stock ? <span className="text-sm text-red-700">{errors.stock}</span> : null}
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">حد التنبيه ({draft.unit})</span>
          <DecimalInput
            name="min_stock"
            step={qtyInputStep(draft.unit)}
            scale={3}
            value={draft.min_stock}
            onChange={(value) => update("min_stock", value)}
            className={`${FIELD_CLASS} text-start tabular-nums`}
          />
          {errors.min_stock ? <span className="text-sm text-red-700">{errors.min_stock}</span> : null}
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
                setScanStatus(null);
                setScanMode(false);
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
