"use client";

import { formatMinor } from "@/lib/pos/money";
import type { HeldInvoice } from "@/lib/pos/types";

type HeldDrawerProps = {
  open: boolean;
  invoices: HeldInvoice[];
  onClose: () => void;
  onResume: (invoice: HeldInvoice) => void;
  onDiscard: (id: string) => void;
};

export function HeldDrawer({ open, invoices, onClose, onResume, onDiscard }: HeldDrawerProps) {
  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50">
      <button type="button" aria-label="إغلاق المعلّقات" className="absolute inset-0 bg-zinc-900/40" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 max-h-[92dvh] overflow-y-auto rounded-t-2xl bg-white p-5 md:inset-y-0 md:start-auto md:end-0 md:w-[min(28rem,100%)] md:rounded-none">
        <h2 className="text-lg font-semibold">الفواتير المعلّقة</h2>
        {invoices.length === 0 ? (
          <p className="mt-4 text-zinc-600">لا توجد فواتير معلّقة.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {invoices.map((invoice) => (
              <li key={invoice.id} className="rounded-2xl border border-zinc-200 p-4">
                <p className="text-sm text-zinc-600">{new Date(invoice.created_at).toLocaleString("ar")}</p>
                <p className="mt-1 font-medium">
                  {invoice.items.length} أصناف · <span className="tabular-nums">{formatMinor(invoice.total_minor)}</span>
                </p>
                <p className="mt-2 truncate text-sm text-zinc-700">{invoice.items.map((item) => item.name).join("، ")}</p>
                <div className="mt-3 flex gap-2">
                  <button type="button" onClick={() => onResume(invoice)} className="btn-pos-primary flex-1">
                    استئناف
                  </button>
                  <button type="button" onClick={() => onDiscard(invoice.id)} className="btn-pos">
                    حذف
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={onClose} className="btn-pos mt-5 w-full">
          إغلاق
        </button>
      </div>
    </div>
  );
}
