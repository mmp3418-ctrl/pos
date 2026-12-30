"use client";

import { useState } from "react";

import { simulateBarcodeScan } from "@/lib/hardware/barcodeScanner";
import { openCashDrawer } from "@/lib/hardware/cashDrawer";
import { printLargeDocument, printThermalReceipt } from "@/lib/hardware/printerManager";

export function HardwareTestPanel() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="no-print fixed bottom-[max(1rem,env(safe-area-inset-bottom))] start-3 z-20 min-h-11 rounded-lg border border-border bg-surface px-3 text-sm text-muted"
      >
        اختبار الأجهزة
      </button>
    );
  }

  return (
    <>
    <aside className="no-print fixed bottom-[max(1rem,env(safe-area-inset-bottom))] start-3 z-30 w-[min(20rem,calc(100vw-1.5rem))] rounded-lg border border-border bg-surface p-3 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">قائمة تحقق الأجهزة</h2>
        <button type="button" onClick={() => setOpen(false)} className="min-h-11 px-2 text-sm">
          إغلاق
        </button>
      </div>
      <div className="grid gap-2">
        <button
          type="button"
          className="min-h-11 rounded-md border border-border px-3 text-sm"
          onClick={() => {
            void printThermalReceipt(["اختبار إيصال", "إيصال حراري"]).then((result) => setMessage(result.message));
          }}
        >
          طباعة إيصال
        </button>
        <button
          type="button"
          className="min-h-11 rounded-md border border-border px-3 text-sm"
          onClick={() => {
            void printLargeDocument().then((result) => setMessage(result.message));
          }}
        >
          طباعة مستند
        </button>
        <button
          type="button"
          className="min-h-11 rounded-md border border-border px-3 text-sm"
          onClick={() => {
            void openCashDrawer().then((result) => setMessage(result.message));
          }}
        >
          فتح الدرج
        </button>
        <button
          type="button"
          className="min-h-11 rounded-md border border-border px-3 text-sm"
          onClick={() => {
            simulateBarcodeScan("1234567890123");
            setMessage("تمت محاكاة مسح الباركود.");
          }}
        >
          محاكاة باركود
        </button>
      </div>
      {message ? <p className="mt-2 text-sm text-muted">{message}</p> : null}
    </aside>
    <article className="large-invoice hidden print:block">
      <h1>تقرير اختبار المستند</h1>
      <p>منظومة المتجر</p>
    </article>
    </>
  );
}
