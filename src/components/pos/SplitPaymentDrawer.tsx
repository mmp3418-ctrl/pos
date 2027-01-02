"use client";

import { useEffect, useState } from "react";

import { splitCoversTotal, splitSum } from "@/lib/pos/money";
import { DecimalInput } from "@/components/forms/DecimalInput";
import { CURRENCY_SCALE, formatMinor, parseDecimalInput } from "@/lib/pos/money";
import type { SplitTender } from "@/lib/pos/types";

type SplitPaymentDrawerProps = {
  open: boolean;
  totalMinor: number;
  pending: boolean;
  onClose: () => void;
  onConfirm: (split: SplitTender) => void;
};

export function SplitPaymentDrawer({ open, totalMinor, pending, onClose, onConfirm }: SplitPaymentDrawerProps) {
  const [cash, setCash] = useState("");
  const [card, setCard] = useState("");
  const [transfer, setTransfer] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCash("");
      setCard("");
      setTransfer("");
      setError(null);
    }
  }, [open, totalMinor]);

  if (!open) {
    return null;
  }

  const cashMinor = parseDecimalInput(cash, CURRENCY_SCALE);
  const cardMinor = parseDecimalInput(card, CURRENCY_SCALE);
  const transferMinor = parseDecimalInput(transfer, CURRENCY_SCALE);
  const split: SplitTender | null =
    cashMinor === null || cardMinor === null || transferMinor === null
      ? null
      : { cash_minor: cashMinor, card_minor: cardMinor, transfer_minor: transferMinor };
  const remaining = split ? totalMinor - splitSum(split) : totalMinor;

  function confirm() {
    if (!split) {
      setError("أدخل مبالغ صحيحة.");
      return;
    }
    if (!splitCoversTotal(split, totalMinor)) {
      setError("يجب أن يساوي مجموع التقسيم إجمالي الفاتورة.");
      return;
    }
    onConfirm(split);
  }

  return (
    <div className="fixed inset-0 z-50">
      <button type="button" aria-label="إغلاق التقسيم" className="absolute inset-0 bg-zinc-900/40" onClick={onClose} />
      <div className="absolute inset-x-0 bottom-0 max-h-[92dvh] overflow-y-auto rounded-t-2xl bg-white p-5 md:inset-y-0 md:start-auto md:end-0 md:w-[min(28rem,100%)] md:rounded-none">
        <h2 className="text-lg font-semibold">تقسيم الدفع</h2>
        <p className="mt-1 tabular-nums text-zinc-700">الإجمالي: {formatMinor(totalMinor)}</p>
        <div className="mt-4 grid gap-3">
          <label className="text-sm">
            <span className="mb-1.5 block font-medium">نقداً</span>
            <DecimalInput dir="ltr" step="0.01" scale={CURRENCY_SCALE} value={cash} onChange={setCash} className="min-h-11 w-full rounded-xl border border-zinc-300 px-3 tabular-nums outline-none focus:ring-2 focus:ring-zinc-900" />
          </label>
          <label className="text-sm">
            <span className="mb-1.5 block font-medium">بطاقة</span>
            <DecimalInput dir="ltr" step="0.01" scale={CURRENCY_SCALE} value={card} onChange={setCard} className="min-h-11 w-full rounded-xl border border-zinc-300 px-3 tabular-nums outline-none focus:ring-2 focus:ring-zinc-900" />
          </label>
          <label className="text-sm">
            <span className="mb-1.5 block font-medium">تحويل</span>
            <DecimalInput dir="ltr" step="0.01" scale={CURRENCY_SCALE} value={transfer} onChange={setTransfer} className="min-h-11 w-full rounded-xl border border-zinc-300 px-3 tabular-nums outline-none focus:ring-2 focus:ring-zinc-900" />
          </label>
        </div>
        <p className="mt-3 font-medium tabular-nums">المتبقي: {formatMinor(remaining)}</p>
        {error ? (
          <p role="alert" className="mt-2 text-sm font-medium">
            {error}
          </p>
        ) : null}
        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" onClick={onClose} className="btn-pos">
            إغلاق
          </button>
          <button type="button" disabled={pending || !split || remaining !== 0} onClick={confirm} className="btn-pos-primary">
            {pending ? "جارٍ الحفظ..." : "تأكيد التقسيم"}
          </button>
        </div>
      </div>
    </div>
  );
}
