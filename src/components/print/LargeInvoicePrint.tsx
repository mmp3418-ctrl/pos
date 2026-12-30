"use client";

import { InvoiceDocument } from "@/components/print/InvoiceDocument";
import { printLargeDocument } from "@/lib/hardware/printerManager";
import type { CompletedReceipt, PosStore } from "@/lib/pos/types";

type LargeInvoicePrintProps = {
  store: PosStore;
  receipt: CompletedReceipt;
  onClose?: () => void;
};

export function LargeInvoicePrint({ store, receipt, onClose }: LargeInvoicePrintProps) {
  return (
    <div className="pos-receipt-layer large-invoice-layer fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-4xl space-y-4">
        <div className="no-print flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold text-white">معاينة فاتورة A4</h2>
        </div>
        <InvoiceDocument store={store} receipt={receipt} variant="a4" />
        <div className="no-print flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => {
              void printLargeDocument();
            }}
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground"
          >
            طباعة فاتورة A4
          </button>
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-border bg-surface px-4 text-sm font-semibold text-foreground"
            >
              إغلاق المعاينة
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
