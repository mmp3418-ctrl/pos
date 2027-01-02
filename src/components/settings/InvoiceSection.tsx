"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";

import { ReceiptPreview } from "@/components/receipt/ReceiptPreview";
import { SETTINGS_FIELD } from "@/components/settings/field";
import { buildReceipt, samplePreviewSale } from "@/lib/pos/receipt";
import { printReceiptPayload } from "@/lib/settings/print";
import {
  CURRENCY_OPTIONS,
  type CurrencyCode,
  type InvoiceSettings,
  type OrganizationSettings,
  type PaperSize,
  type StoreSettings,
} from "@/lib/settings/types";
import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";

export function InvoiceSection({
  settings,
  pending,
  onSave,
}: {
  settings: StoreSettings;
  pending: boolean;
  onSave: (next: StoreSettings) => Promise<boolean>;
}) {
  const [orgDraft, setOrgDraft] = useState<OrganizationSettings>(settings.organization);
  const [draft, setDraft] = useState(settings.invoice);
  const [busy, setBusy] = useState(false);
  const [printing, setPrinting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const lock = useRef(false);
  const printLock = useRef(false);
  const toastTimer = useRef(0);
  const dirty = useRef(false);

  useEffect(() => {
    if (dirty.current) {
      return;
    }
    setOrgDraft(settings.organization);
    setDraft(settings.invoice);
  }, [settings]);

  function patchOrg(patch: Partial<OrganizationSettings>) {
    dirty.current = true;
    setOrgDraft((current) => ({ ...current, ...patch }));
  }

  function patchInvoice(patch: Partial<InvoiceSettings>) {
    dirty.current = true;
    setDraft((current) => ({ ...current, ...patch }));
  }

  useEffect(() => {
    return () => window.clearTimeout(toastTimer.current);
  }, []);

  const liveSettings = useMemo<StoreSettings>(
    () => ({ ...settings, organization: orgDraft, invoice: draft }),
    [settings, orgDraft, draft],
  );
  const receipt = useMemo(() => buildReceipt(samplePreviewSale(), liveSettings), [liveSettings]);

  function showToast(message: string) {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3_500);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || busy || pending) {
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      const saved = await onSave({
        ...settings,
        organization: {
          ...orgDraft,
          store_name: orgDraft.store_name.trim() || DEFAULT_STORE_NAME,
          phone: orgDraft.phone.trim(),
          address: orgDraft.address.trim(),
          tax_number: orgDraft.tax_number.trim(),
        },
        invoice: draft,
      });
      if (saved) {
        dirty.current = false;
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function onTestPrint() {
    if (printLock.current || printing) {
      return;
    }
    printLock.current = true;
    setPrinting(true);
    try {
      const result = await printReceiptPayload(receipt, liveSettings);
      showToast("error" in result ? result.error : result.message);
    } catch (cause) {
      console.warn("preview test print failed", cause);
      showToast("تعذر الصامت؛ تم فتح طباعة المتصفح");
    } finally {
      printLock.current = false;
      setPrinting(false);
    }
  }

  return (
    <section className="surface-card p-5">
      <h2 className="text-lg font-semibold">إعدادات الفواتير</h2>
      <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
        بيانات المنشأة وترويسة الفاتورة وتذييلها وعرض الضريبة والملاحظة وعرض الورق. المعاينة الحرارية تتحدّث فوراً.
      </p>
      <div className="mt-5 grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_21rem]">
        <form className="grid gap-4" onSubmit={(event) => void onSubmit(event)}>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1.5 md:col-span-2">
              <span className="text-sm font-medium">اسم المنشأة</span>
              <input
                name="store_name"
                value={orgDraft.store_name}
                onChange={(event) => patchOrg({ store_name: event.target.value })}
                className={SETTINGS_FIELD}
                required
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-sm font-medium">رقم الهاتف</span>
              <input
                name="phone"
                inputMode="tel"
                value={orgDraft.phone}
                onChange={(event) => patchOrg({ phone: event.target.value })}
                className={SETTINGS_FIELD}
                placeholder="091xxxxxxx"
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-sm font-medium">الرقم الضريبي</span>
              <input
                name="tax_number"
                value={orgDraft.tax_number}
                onChange={(event) => patchOrg({ tax_number: event.target.value })}
                className={SETTINGS_FIELD}
              />
            </label>
            <label className="grid gap-1.5 md:col-span-2">
              <span className="text-sm font-medium">العنوان</span>
              <input
                name="address"
                value={orgDraft.address}
                onChange={(event) => patchOrg({ address: event.target.value })}
                className={SETTINGS_FIELD}
              />
            </label>
            <label className="grid gap-1.5">
              <span className="text-sm font-medium">العملة</span>
              <select
                name="currency"
                value={orgDraft.currency}
                onChange={(event) => patchOrg({ currency: event.target.value as CurrencyCode })}
                className={SETTINGS_FIELD}
              >
                {CURRENCY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">نص الترويسة</span>
            <textarea
              rows={3}
              value={draft.header_text}
              onChange={(event) => patchInvoice({ header_text: event.target.value })}
              className={`${SETTINGS_FIELD} min-h-24 py-2`}
            />
          </label>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">نص التذييل</span>
            <textarea
              rows={3}
              value={draft.footer_text}
              onChange={(event) => patchInvoice({ footer_text: event.target.value })}
              className={`${SETTINGS_FIELD} min-h-24 py-2`}
            />
          </label>
          <label className="grid gap-1.5 max-w-xs">
            <span className="text-sm font-medium">عرض الورق</span>
            <select
              value={draft.paper_size}
              onChange={(event) => patchInvoice({ paper_size: event.target.value as PaperSize })}
              className={SETTINGS_FIELD}
            >
              <option value="80mm">حراري 80مم</option>
              <option value="58mm">حراري 58مم</option>
              <option value="A4">A4</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.show_tax} onChange={(event) => patchInvoice({ show_tax: event.target.checked })} />
            عرض الضريبة على الفاتورة
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.show_note} onChange={(event) => patchInvoice({ show_note: event.target.checked })} />
            عرض الملاحظة على الفاتورة
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.auto_print_after_sale}
              onChange={(event) => patchInvoice({ auto_print_after_sale: event.target.checked })}
            />
            الطباعة التلقائية بعد البيع
          </label>
          <button type="submit" className="btn-pos-primary max-w-xs" disabled={busy || pending}>
            {busy ? "جارٍ الحفظ..." : "حفظ إعدادات الفواتير"}
          </button>
        </form>
        <aside className="h-fit rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 xl:sticky xl:top-4">
          <h3 className="text-base font-semibold">معاينة الإيصال</h3>
          <p className="mt-1 text-sm leading-6 text-[var(--muted)]">أصناف تجريبية للعرض. الطباعة تستخدم نفس مسار الفاتورة الحقيقي.</p>
          <div className="receipt-stage mt-4">
            <ReceiptPreview receipt={receipt} />
          </div>
          <button type="button" className="btn-pos-primary mt-4 w-full" disabled={printing} onClick={() => void onTestPrint()}>
            {printing ? "جارٍ الطباعة..." : "طباعة تجريبية"}
          </button>
          {toast ? (
            <p role="status" className="mt-3 text-sm leading-6 text-[var(--ink)]">
              {toast}
            </p>
          ) : null}
        </aside>
      </div>
    </section>
  );
}
