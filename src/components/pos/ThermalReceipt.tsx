"use client";

import { useState } from "react";

import { InvoiceDocument } from "@/components/print/InvoiceDocument";
import { printLargeDocument, printThermalReceipt } from "@/lib/hardware/printerManager";
import { formatCurrency } from "@/lib/format";
import type { CompletedReceipt, PosStore } from "@/lib/pos/types";
import { useAppSync } from "@/providers/AppSyncProvider";

type ThermalReceiptProps = {
  store: PosStore;
  receipt: CompletedReceipt;
  onPrint?: () => void;
  onNewSale?: () => void;
  onClose?: () => void;
  secondaryLabel?: string;
};

export function ThermalReceipt({
  store,
  receipt,
  onPrint,
  onNewSale,
  onClose,
  secondaryLabel = "بيع جديد",
}: ThermalReceiptProps) {
  const { storeSettings } = useAppSync();
  const secondaryAction = onNewSale ?? onClose;
  const [preview, setPreview] = useState<"thermal" | "a4">("thermal");

  async function handleThermalPrint() {
    if (onPrint) {
      onPrint();
      return;
    }

    await printThermalReceipt([
      storeSettings.store_name,
      receipt.invoice_number,
      formatCurrency(receipt.total_minor, storeSettings.currency_code, storeSettings.locale),
    ]);
  }

  return (
    <div className="pos-receipt-layer fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className={`w-full space-y-4 ${preview === "a4" ? "max-w-3xl" : "max-w-md"}`}>
        <div className={preview === "a4" ? "hidden print:hidden" : undefined}>
          <InvoiceDocument store={store} receipt={receipt} variant="thermal" />
        </div>
        <div className={preview === "thermal" ? "hidden print:block" : undefined}>
          <InvoiceDocument store={store} receipt={receipt} variant="a4" />
        </div>

        <div className="no-print flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => {
              setPreview("thermal");
              void handleThermalPrint();
            }}
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground"
          >
            طباعة الإيصال
          </button>
          <button
            type="button"
            onClick={() => {
              setPreview("a4");
              void printLargeDocument();
            }}
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-border bg-surface px-4 text-sm font-semibold text-foreground"
          >
            طباعة مستند
          </button>
          {secondaryAction ? (
            <button
              type="button"
              onClick={secondaryAction}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-border bg-surface px-4 text-sm font-semibold text-foreground"
            >
              {secondaryLabel}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
