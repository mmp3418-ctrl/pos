"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";

import { PageHeader } from "@/components/ui/PageHeader";
import { SyncStatusBar } from "@/components/offline/SyncStatusBar";
import { EnvironmentSelfCheck } from "@/components/settings/EnvironmentSelfCheck";
import { HardwareSettingsTab } from "@/components/settings/HardwareSettingsTab";
import { UsersSettingsPanel } from "@/components/settings/UsersSettingsPanel";
import {
  loadStoreSettings,
  updateStoreSettings,
  type DiscountMode,
  type LiveStoreSettings,
} from "@/lib/data/settings";
import { loadProductsModule } from "@/lib/data/inventory";
import { catalogToCsv } from "@/lib/products/csv";
import { getCurrencyScale, minorToDecimalString } from "@/lib/money";
import { milliToQtyString } from "@/lib/qty";
import {
  loadSessionLockMinutes,
  saveSessionLockMinutes,
} from "@/lib/settings/session-lock";
import { validateLogoFile } from "@/lib/uploads/logo";
import { createClient } from "@/lib/supabase/client";
import { useAppSync, useDomainSync } from "@/providers/AppSyncProvider";

type SettingsTab = "entity" | "invoices" | "hardware" | "users";

export function SettingsWorkspace({ initial }: { initial: LiveStoreSettings }) {
  const { profile } = useAppSync();
  const [tab, setTab] = useState<SettingsTab>("entity");
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [logoPending, setLogoPending] = useState(false);
  const [backupPending, setBackupPending] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const next = await loadStoreSettings(createClient());
      setForm({
        ...next,
        session_lock_minutes:
          next.session_lock_minutes > 0
            ? next.session_lock_minutes
            : loadSessionLockMinutes(),
      });
      setError(null);
    } catch {
      setError("تعذر تحديث إعدادات المتجر.");
    }
  }, []);

  useEffect(() => {
    saveSessionLockMinutes(form.session_lock_minutes);
  }, [form.session_lock_minutes]);

  useDomainSync(["settings"], refresh);

  async function saveEntity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }

    setPending(true);
    setError(null);
    setSuccess(null);

    const result = await updateStoreSettings(createClient(), {
      store_name: form.store_name,
      logo_url: form.logo_url,
      phone: form.phone,
      address: form.address,
      currency_code: form.currency_code.toUpperCase(),
      low_stock_threshold: form.low_stock_threshold,
      barcode_prefix: form.barcode_prefix.toUpperCase(),
      session_lock_minutes: form.session_lock_minutes,
    });

    saveSessionLockMinutes(form.session_lock_minutes);

    setPending(false);
    if (result.error) {
      setError(result.error);
      return;
    }

    setSuccess("تم حفظ إعدادات المنشأة.");
    await refresh();
  }

  async function saveInvoices(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }

    setPending(true);
    setError(null);
    setSuccess(null);

    const result = await updateStoreSettings(createClient(), {
      receipt_header: form.receipt_header,
      receipt_footer: form.receipt_footer,
      invoice_header: form.invoice_header,
      invoice_footer: form.invoice_footer,
      show_tax_on_invoice: form.show_tax_on_invoice,
      show_discount_on_invoice: form.show_discount_on_invoice,
      default_discount_type: form.default_discount_type,
      auto_print_receipt: form.auto_print_receipt,
      invoice_prefix: form.invoice_prefix.toUpperCase(),
      tax_rate: form.tax_rate,
    });

    setPending(false);
    if (result.error) {
      setError(result.error);
      return;
    }

    setSuccess("تم حفظ إعدادات الفواتير.");
    await refresh();
  }

  async function handleLogoChange(file: File | undefined) {
    if (!file || logoPending) {
      return;
    }

    const check = await validateLogoFile(file);
    if (!check.ok) {
      setError(check.error);
      return;
    }

    setLogoPending(true);
    setError(null);
    setSuccess(null);

    const supabase = createClient();
    const path = `logo/${Date.now()}.${check.extension}`;
    const uploaded = await supabase.storage.from("store-assets").upload(path, file, {
      cacheControl: "3600",
      upsert: true,
      contentType: check.mime,
    });

    if (uploaded.error) {
      setLogoPending(false);
      setError("تعذر رفع الشعار. تحقق من صلاحيات التخزين ثم أعد المحاولة.");
      return;
    }

    const publicUrl = supabase.storage.from("store-assets").getPublicUrl(path).data.publicUrl;
    const saved = await updateStoreSettings(supabase, { logo_url: publicUrl });
    setLogoPending(false);

    if (saved.error) {
      setError(saved.error);
      return;
    }

    setForm((current) => ({ ...current, logo_url: publicUrl }));
    setSuccess("تم تحديث الشعار.");
    await refresh();
  }

  function downloadFile(filename: string, content: string, type: string) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  async function exportBackup() {
    if (backupPending) {
      return;
    }

    setBackupPending(true);
    setError(null);
    setSuccess(null);

    try {
      const catalog = await loadProductsModule(createClient(), profile.role);
      const scale = getCurrencyScale(form.currency_code, form.locale);
      const products = catalog.products.map((product) => ({
        name: product.name,
        price: minorToDecimalString(product.sale_price_minor, scale),
        wholesale_price: minorToDecimalString(product.wholesale_price_minor, scale),
        barcode: product.barcode ?? "",
        stock_qty: milliToQtyString(product.stock_qty_milli),
      }));
      downloadFile(
        "manzuma-backup.json",
        JSON.stringify(
          {
            exported_at: new Date().toISOString(),
            settings: form,
            products,
          },
          null,
          2,
        ),
        "application/json",
      );
      downloadFile("manzuma-products.csv", catalogToCsv(products), "text/csv;charset=utf-8");
      setSuccess("تم تنزيل النسخة الاحتياطية.");
    } catch {
      setError("تعذر إنشاء النسخة الاحتياطية.");
    } finally {
      setBackupPending(false);
    }
  }

  const tabs: Array<{ id: SettingsTab; label: string }> = [
    { id: "entity", label: "إعدادات المنشأة" },
    { id: "invoices", label: "إعدادات الفواتير" },
    { id: "hardware", label: "إعدادات الأجهزة والطابعات" },
    { id: "users", label: "المستخدمون والصلاحيات" },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="الإعدادات" />
      <SyncStatusBar />
      <EnvironmentSelfCheck />

      <div className="flex flex-wrap gap-2" role="tablist" aria-label="أقسام الإعدادات">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => {
              setTab(item.id);
              setError(null);
              setSuccess(null);
            }}
            className={`min-h-11 rounded-md border px-3 text-sm font-medium ${
              tab === item.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-surface text-foreground"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {tab === "entity" ? (
        <form className="space-y-4" onSubmit={saveEntity} noValidate>
          <section className="grid gap-3 app-card md:grid-cols-2">
            <label className="space-y-2 text-sm">
              <span className="font-medium">اسم المنشأة</span>
              <input
                value={form.store_name}
                onChange={(event) =>
                  setForm((current) => ({ ...current, store_name: event.target.value }))
                }
                className="app-field"
              />
            </label>
            <label className="space-y-2 text-sm">
              <span className="font-medium">الهاتف</span>
              <input
                value={form.phone ?? ""}
                onChange={(event) =>
                  setForm((current) => ({ ...current, phone: event.target.value }))
                }
                className="app-field"
              />
            </label>
            <label className="space-y-2 text-sm md:col-span-2">
              <span className="font-medium">العنوان</span>
              <input
                value={form.address ?? ""}
                onChange={(event) =>
                  setForm((current) => ({ ...current, address: event.target.value }))
                }
                className="app-field"
              />
            </label>
            <label className="space-y-2 text-sm">
              <span className="font-medium">العملة</span>
              <input
                dir="ltr"
                value={form.currency_code}
                onChange={(event) =>
                  setForm((current) => ({ ...current, currency_code: event.target.value }))
                }
                className="app-field"
              />
            </label>
            <label className="space-y-2 text-sm">
              <span className="font-medium">حد المخزون المنخفض</span>
              <input
                dir="ltr"
                inputMode="decimal"
                value={String(form.low_stock_threshold)}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    low_stock_threshold: Number.parseFloat(event.target.value),
                  }))
                }
                className="app-field"
              />
            </label>
            <label className="space-y-2 text-sm">
              <span className="font-medium">قفل الشاشة بعد الخمول</span>
              <select
                value={String(form.session_lock_minutes)}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    session_lock_minutes: Number.parseInt(event.target.value, 10) || 0,
                  }))
                }
                className="app-field"
              >
                <option value="0">بدون قفل</option>
                <option value="5">5 دقائق</option>
                <option value="10">10 دقائق</option>
                <option value="15">15 دقيقة</option>
                <option value="30">30 دقيقة</option>
              </select>
            </label>
            <label className="space-y-2 text-sm">
              <span className="font-medium">بادئة الباركود</span>
              <input
                dir="ltr"
                value={form.barcode_prefix}
                onChange={(event) =>
                  setForm((current) => ({ ...current, barcode_prefix: event.target.value }))
                }
                className="app-field"
              />
            </label>
            <div className="space-y-2 text-sm">
              <span className="font-medium">الشعار</span>
              <div className="flex flex-wrap items-center gap-3">
                {form.logo_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={form.logo_url}
                    alt={form.store_name}
                    width={64}
                    height={64}
                    className="size-16 rounded-md border border-border object-contain"
                  />
                ) : (
                  <div className="flex size-16 items-center justify-center rounded-md border border-dashed border-border text-sm text-muted">
                    بلا شعار
                  </div>
                )}
                <label className="inline-flex min-h-11 cursor-pointer items-center rounded-md border border-border px-3 text-sm font-medium">
                  {logoPending ? "جارٍ الرفع..." : "رفع أو استبدال الشعار"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={logoPending}
                    onChange={(event) => {
                      void handleLogoChange(event.target.files?.[0]);
                      event.target.value = "";
                    }}
                  />
                </label>
              </div>
            </div>
          </section>
          {error ? (
            <p role="alert" className="text-sm font-medium text-foreground">
              {error}
            </p>
          ) : null}
          {success ? <p className="text-sm font-medium text-foreground">{success}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={pending}
              className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
            >
              {pending ? "جارٍ الحفظ..." : "حفظ إعدادات المنشأة"}
            </button>
            <button
              type="button"
              disabled={backupPending}
              onClick={() => {
                void exportBackup();
              }}
              className="inline-flex min-h-11 items-center justify-center rounded-md border border-border px-4 text-sm font-semibold disabled:opacity-60"
            >
              {backupPending ? "جارٍ التصدير..." : "نسخة احتياطية"}
            </button>
          </div>
        </form>
      ) : null}

      {tab === "invoices" ? (
        <form className="space-y-4" onSubmit={saveInvoices} noValidate>
          <section className="grid gap-3 app-card md:grid-cols-2">
            <label className="space-y-2 text-sm">
              <span className="font-medium">ترويسة إيصال 80مم</span>
              <input
                value={form.receipt_header ?? ""}
                onChange={(event) =>
                  setForm((current) => ({ ...current, receipt_header: event.target.value }))
                }
                className="app-field"
              />
            </label>
            <label className="space-y-2 text-sm">
              <span className="font-medium">تذييل إيصال 80مم</span>
              <input
                value={form.receipt_footer ?? ""}
                onChange={(event) =>
                  setForm((current) => ({ ...current, receipt_footer: event.target.value }))
                }
                className="app-field"
              />
            </label>
            <label className="space-y-2 text-sm">
              <span className="font-medium">ترويسة فاتورة A4</span>
              <input
                value={form.invoice_header ?? ""}
                onChange={(event) =>
                  setForm((current) => ({ ...current, invoice_header: event.target.value }))
                }
                className="app-field"
              />
            </label>
            <label className="space-y-2 text-sm">
              <span className="font-medium">تذييل فاتورة A4</span>
              <input
                value={form.invoice_footer ?? ""}
                onChange={(event) =>
                  setForm((current) => ({ ...current, invoice_footer: event.target.value }))
                }
                className="app-field"
              />
            </label>
            <label className="space-y-2 text-sm">
              <span className="font-medium">الخصم الافتراضي</span>
              <select
                value={form.default_discount_type}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    default_discount_type: event.target.value as DiscountMode,
                  }))
                }
                className="app-field"
              >
                <option value="amount">مبلغ ثابت</option>
                <option value="percent">نسبة مئوية</option>
              </select>
            </label>
            <label className="space-y-2 text-sm">
              <span className="font-medium">بادئة رقم الفاتورة</span>
              <input
                dir="ltr"
                value={form.invoice_prefix}
                onChange={(event) =>
                  setForm((current) => ({ ...current, invoice_prefix: event.target.value }))
                }
                className="app-field"
              />
            </label>
            <label className="space-y-2 text-sm">
              <span className="font-medium">نسبة الضريبة (0 إلى 1)</span>
              <input
                dir="ltr"
                inputMode="decimal"
                value={String(form.tax_rate)}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    tax_rate: Number.parseFloat(event.target.value),
                  }))
                }
                className="app-field"
              />
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.show_discount_on_invoice}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    show_discount_on_invoice: event.target.checked,
                  }))
                }
              />
              إظهار سطر الخصم
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.show_tax_on_invoice}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    show_tax_on_invoice: event.target.checked,
                  }))
                }
              />
              إظهار سطر الضريبة
            </label>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={form.auto_print_receipt}
                onChange={(event) =>
                  setForm((current) => ({
                    ...current,
                    auto_print_receipt: event.target.checked,
                  }))
                }
              />
              طباعة الإيصال تلقائيًا بعد البيع
            </label>
          </section>
          {error ? (
            <p role="alert" className="text-sm font-medium text-foreground">
              {error}
            </p>
          ) : null}
          {success ? <p className="text-sm font-medium text-foreground">{success}</p> : null}
          <button
            type="submit"
            disabled={pending}
            className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
          >
            {pending ? "جارٍ الحفظ..." : "حفظ إعدادات الفواتير"}
          </button>
        </form>
      ) : null}

      {tab === "hardware" ? <HardwareSettingsTab /> : null}
      {tab === "users" ? <UsersSettingsPanel actorId={profile.id} /> : null}
    </div>
  );
}
