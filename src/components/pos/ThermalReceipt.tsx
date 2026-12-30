"use client";

import { useEffect, useRef, useState } from "react";

import { InvoiceDocument } from "@/components/print/InvoiceDocument";
import { LargeInvoicePrint } from "@/components/print/LargeInvoicePrint";
import { printThermalReceipt } from "@/lib/hardware/printerManager";
import { formatCurrency } from "@/lib/format";
import { loadInvoiceSnapshot } from "@/lib/data/invoice-snapshot";
import type { CompletedReceipt, PosStore } from "@/lib/pos/types";
import { createClient } from "@/lib/supabase/client";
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
  const [loadedSnapshot, setLoadedSnapshot] = useState<{
    invoiceNumber: string;
    snapshot: NonNullable<CompletedReceipt["store_snapshot"]>;
  } | null>(null);
  const printedRef = useRef(false);
  const hydratedReceipt =
    !receipt.store_snapshot && loadedSnapshot?.invoiceNumber === receipt.invoice_number
      ? { ...receipt, store_snapshot: loadedSnapshot.snapshot }
      : receipt;

  useEffect(() => {
    if (receipt.store_snapshot) {
      return;
    }

    let cancelled = false;
    void loadInvoiceSnapshot(createClient(), receipt.invoice_number).then((snapshot) => {
      if (!cancelled && snapshot) {
        setLoadedSnapshot({ invoiceNumber: receipt.invoice_number, snapshot });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [receipt]);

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
        receipt={hydratedReceipt}
        onClose={() => setPreview("thermal")}
      />
    );
  }

  return (
    <div className="pos-receipt-layer fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="w-full max-w-md space-y-4">
        <InvoiceDocument store={store} receipt={hydratedReceipt} variant="thermal" />
        <div className="hidden print:block">
          <InvoiceDocument store={store} receipt={hydratedReceipt} variant="a4" />
        </div>
        {hydratedReceipt.pending_sync ? (
          <p className="no-print text-sm text-foreground">الفاتورة محفوظة محليًا وبانتظار المزامنة.</p>
        ) : null}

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
