"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { SETTINGS_FIELD } from "@/components/settings/field";
import type { PaperSize, StoreSettings } from "@/lib/settings/types";

export function InvoiceSection({
  settings,
  pending,
  onSave,
}: {
  settings: StoreSettings;
  pending: boolean;
  onSave: (next: StoreSettings) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(settings.invoice);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    setDraft(settings.invoice);
  }, [settings]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || busy || pending) {
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      await onSave({ ...settings, invoice: draft });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="surface-card p-5">
      <h2 className="text-lg font-semibold">إعدادات الفواتير</h2>
      <p className="mt-1 text-sm leading-6 text-[var(--muted)]">ترويسة الفاتورة وتذييلها وعرض الضريبة والملاحظة وعرض الورق والطباعة بعد البيع.</p>
      <form className="mt-5 grid gap-4" onSubmit={(event) => void onSubmit(event)}>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">نص الترويسة</span>
          <textarea
            rows={3}
            value={draft.header_text}
            onChange={(event) => setDraft({ ...draft, header_text: event.target.value })}
            className={`${SETTINGS_FIELD} min-h-24 py-2`}
          />
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">نص التذييل</span>
          <textarea
            rows={3}
            value={draft.footer_text}
            onChange={(event) => setDraft({ ...draft, footer_text: event.target.value })}
            className={`${SETTINGS_FIELD} min-h-24 py-2`}
          />
        </label>
        <label className="grid gap-1.5 max-w-xs">
          <span className="text-sm font-medium">عرض الورق</span>
          <select
            value={draft.paper_size}
            onChange={(event) => setDraft({ ...draft, paper_size: event.target.value as PaperSize })}
            className={SETTINGS_FIELD}
          >
            <option value="80mm">حراري 80مم</option>
            <option value="A4">A4</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={draft.show_tax} onChange={(event) => setDraft({ ...draft, show_tax: event.target.checked })} />
          عرض الضريبة على الفاتورة
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={draft.show_note} onChange={(event) => setDraft({ ...draft, show_note: event.target.checked })} />
          عرض الملاحظة على الفاتورة
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={draft.auto_print_after_sale}
            onChange={(event) => setDraft({ ...draft, auto_print_after_sale: event.target.checked })}
          />
          الطباعة التلقائية بعد البيع
        </label>
        <button type="submit" className="btn-pos-primary max-w-xs" disabled={busy || pending}>
          {busy ? "جارٍ الحفظ..." : "حفظ إعدادات الفواتير"}
        </button>
      </form>
    </section>
  );
}
