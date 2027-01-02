"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { HardwareStatusStrip } from "@/components/hardware/HardwareStatusStrip";
import { PrinterStatusBadge } from "@/components/hardware/PrinterStatusBadge";
import { SETTINGS_FIELD } from "@/components/settings/field";
import {
  PRINTER_TITLES,
  probePrinters,
  readPrinterStatus,
  testPrinterConnection,
  type PrinterKind,
  type PrinterProbe,
} from "@/lib/settings/hardware-status";
import type { StoreSettings } from "@/lib/settings/types";

export function HardwareSection({
  settings,
  pending,
  onSave,
}: {
  settings: StoreSettings;
  pending: boolean;
  onSave: (next: StoreSettings) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(settings.hardware);
  const [busy, setBusy] = useState(false);
  const [testing, setTesting] = useState<PrinterKind | null>(null);
  const [printNotice, setPrintNotice] = useState<string | null>(null);
  const [probes, setProbes] = useState<PrinterProbe[]>(() => readPrinterStatus());
  const lock = useRef(false);

  useEffect(() => {
    setDraft(settings.hardware);
  }, [settings]);

  useEffect(() => {
    void probePrinters(settings).then(setProbes);
  }, [settings]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || busy || pending) {
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      await onSave({ ...settings, hardware: draft });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function runConnectionTest(kind: PrinterKind) {
    setTesting(kind);
    try {
      const result = await testPrinterConnection(kind, { ...settings, hardware: draft });
      setProbes(result.probes);
      setPrintNotice(result.notice);
    } finally {
      setTesting(null);
    }
  }

  const probeFor = (kind: PrinterKind) => probes.find((row) => row.kind === kind);

  return (
    <section className="surface-card p-5">
      <h2 className="text-lg font-semibold">إعدادات الطابعات والأجهزة</h2>
      <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
        طابعة الفواتير 80مم، طابعة الملصقات، الماسح، درج النقود، والطباعة الصامتة. يُفحص الاتصال عبر جسر سطح المكتب إن وُجد، وإلا عبر مسار المتصفح.
      </p>
      <div className="mt-4">
        <HardwareStatusStrip />
      </div>
      <form className="mt-5 grid gap-4" onSubmit={(event) => void onSubmit(event)}>
        <label className="grid gap-1.5">
          <span className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
            {PRINTER_TITLES.invoice}
            <PrinterStatusBadge status={probeFor("invoice")?.status ?? "unverified"} />
          </span>
          <input
            value={draft.invoice_printer.name}
            onChange={(event) => setDraft({ ...draft, invoice_printer: { ...draft.invoice_printer, name: event.target.value } })}
            className={SETTINGS_FIELD}
          />
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.invoice_printer.enabled}
              onChange={(event) => setDraft({ ...draft, invoice_printer: { ...draft.invoice_printer, enabled: event.target.checked } })}
            />
            تفعيل طابعة الفواتير
          </label>
          <p className="text-xs leading-5 text-[var(--muted)]">{probeFor("invoice")?.detail}</p>
          <button type="button" className="btn-pos w-fit" disabled={!draft.invoice_printer.enabled || testing !== null} onClick={() => void runConnectionTest("invoice")}>
            {testing === "invoice" ? "جارٍ الاختبار..." : "اختبار اتصال وطباعة"}
          </button>
        </label>
        <label className="grid gap-1.5">
          <span className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
            {PRINTER_TITLES.label}
            <PrinterStatusBadge status={probeFor("label")?.status ?? "unverified"} />
          </span>
          <input
            value={draft.label_printer.name}
            onChange={(event) => setDraft({ ...draft, label_printer: { ...draft.label_printer, name: event.target.value } })}
            className={SETTINGS_FIELD}
            placeholder="Xprinter XP-246B"
          />
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.label_printer.enabled}
              onChange={(event) => setDraft({ ...draft, label_printer: { ...draft.label_printer, enabled: event.target.checked } })}
            />
            تفعيل طابعة الملصقات
          </label>
          <p className="text-xs leading-5 text-[var(--muted)]">{probeFor("label")?.detail}</p>
          <button type="button" className="btn-pos w-fit" disabled={!draft.label_printer.enabled || testing !== null} onClick={() => void runConnectionTest("label")}>
            {testing === "label" ? "جارٍ الاختبار..." : "اختبار اتصال وطباعة"}
          </button>
        </label>
        <div className="grid gap-1.5">
          <span className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium">
            {PRINTER_TITLES.silent}
            <PrinterStatusBadge status={probeFor("silent")?.status ?? "unverified"} />
          </span>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={draft.silent_print} onChange={(event) => setDraft({ ...draft, silent_print: event.target.checked })} />
            الطباعة الصامتة (بدون حوار عندما يدعم الجسر ذلك)
          </label>
          <p className="text-xs leading-5 text-[var(--muted)]">{probeFor("silent")?.detail}</p>
          <button type="button" className="btn-pos w-fit" disabled={testing !== null} onClick={() => void runConnectionTest("silent")}>
            {testing === "silent" ? "جارٍ الاختبار..." : "اختبار اتصال وطباعة"}
          </button>
        </div>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">ماسح الباركود</span>
          <input
            value={draft.barcode_scanner.name}
            onChange={(event) => setDraft({ ...draft, barcode_scanner: { ...draft.barcode_scanner, name: event.target.value } })}
            className={SETTINGS_FIELD}
          />
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.barcode_scanner.enabled}
              onChange={(event) => setDraft({ ...draft, barcode_scanner: { ...draft.barcode_scanner, enabled: event.target.checked } })}
            />
            تفعيل الماسح
          </label>
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">درج النقود</span>
          <input
            value={draft.cash_drawer.name}
            onChange={(event) => setDraft({ ...draft, cash_drawer: { ...draft.cash_drawer, name: event.target.value } })}
            className={SETTINGS_FIELD}
          />
          <label className="mt-1 flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.cash_drawer.enabled}
              onChange={(event) => setDraft({ ...draft, cash_drawer: { ...draft.cash_drawer, enabled: event.target.checked } })}
            />
            تفعيل درج النقود
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={draft.cash_drawer.open_on_cash_sale}
              onChange={(event) => setDraft({ ...draft, cash_drawer: { ...draft.cash_drawer, open_on_cash_sale: event.target.checked } })}
            />
            فتح الدرج عند البيع نقداً
          </label>
        </label>
        {printNotice ? (
          <p role="status" className="text-sm leading-6 text-[var(--ink)]">
            {printNotice}
          </p>
        ) : null}
        <button type="submit" className="btn-pos-primary w-fit" disabled={busy || pending}>
          {busy ? "جارٍ الحفظ..." : "حفظ إعدادات الأجهزة"}
        </button>
      </form>
    </section>
  );
}
