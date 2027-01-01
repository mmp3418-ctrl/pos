"use client";

import { useState } from "react";

import { fetchSaleDetails } from "@/lib/data/sales";
import { receiptFromSale, silentPrintReceipt } from "@/lib/print/silent-print";
import type { SaleListRow, SalesStore } from "@/lib/sales/types";
import { createClient } from "@/lib/supabase/client";

export function SalePrintButton({
  sale,
  store,
}: {
  sale: SaleListRow;
  store: SalesStore;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function reprint() {
    setPending(true);
    setError(null);
    setMessage(null);
    try {
      const details = await fetchSaleDetails(sale, store, createClient(), { localOnly: true });
      const job = await silentPrintReceipt(receiptFromSale(details), store);
      if (job.status === "printed_local") {
        setMessage("تمت إعادة الطباعة.");
      } else {
        setError(job.error);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذر تحميل الفاتورة.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void reprint()}
        disabled={pending}
        className="min-h-11 rounded-md border border-border px-3 text-sm disabled:opacity-60"
      >
        {pending ? "جارٍ الطباعة..." : "إعادة طباعة"}
      </button>
      {message ? (
        <span role="status" className="text-xs font-medium">
          {message}
        </span>
      ) : null}
      {error ? (
        <span role="alert" className="text-xs font-medium">
          {error}
        </span>
      ) : null}
    </>
  );
}
