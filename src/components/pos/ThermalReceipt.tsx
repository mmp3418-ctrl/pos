"use client";

import { useEffect, useRef, useState } from "react";

import { InvoiceDocument } from "@/components/print/InvoiceDocument";
import { LargeInvoicePrint } from "@/components/print/LargeInvoicePrint";
import { printThermalReceipt } from "@/lib/hardware/printerManager";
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
  autoPrint?: boolean;
};

export function ThermalReceipt({
  store,
  receipt,
  onPrint,
  onNewSale,
  onClose,
  secondaryLabel = "بيع جديد",
  autoPrint = false,
}: ThermalReceiptProps) {
  const { storeSettings } = useAppSync();
  const secondaryAction = onNewSale ?? onClose;
  const [preview, setPreview] = useState<"thermal" | "a4">("thermal");
  const printedRef = useRef(false);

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

  useEffect(() => {
    if (!autoPrint || printedRef.current) {
      return;
    }

    printedRef.current = true;
    if (onPrint) {
      onPrint();
      return;
    }

    void printThermalReceipt([
      storeSettings.store_name,
      receipt.invoice_number,
      formatCurrency(receipt.total_minor, storeSettings.currency_code, storeSettings.locale),
    ]);
  }, [
    autoPrint,
    onPrint,
    receipt.invoice_number,
    receipt.total_minor,
    storeSettings.currency_code,
    storeSettings.locale,
    storeSettings.store_name,
  ]);

  if (preview === "a4") {
    return (
      <LargeInvoicePrint
        store={store}
        receipt={receipt}
        onClose={() => setPreview("thermal")}
      />
    );
  }

  return (
    <div className="pos-receipt-layer fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md space-y-4">
        <InvoiceDocument store={store} receipt={receipt} variant="thermal" />
        <div className="hidden print:block">
          <InvoiceDocument store={store} receipt={receipt} variant="a4" />
        </div>

        <div className="no-print flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={() => {
              void handleThermalPrint();
            }}
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground"
          >
            طباعة الإيصال
          </button>
          <button
            type="button"
            onClick={() => setPreview("a4")}
            className="inline-flex min-h-11 flex-1 items-center justify-center rounded-md border border-border bg-surface px-4 text-sm font-semibold text-foreground"
          >
            معاينة فاتورة A4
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
