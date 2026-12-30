"use client";

import { FormEvent, useState } from "react";

import { Dialog } from "@/components/ui/Dialog";
import { formatCurrency } from "@/lib/format";
import { getCurrencyScale, minorToDecimalString, parseMoneyInput } from "@/lib/money";

type SplitBillSheetProps = {
  open: boolean;
  totalMinor: number;
  currency: string;
  locale: string;
  pending: boolean;
  onClose: () => void;
  onConfirm: (parts: {
    cashMinor: number;
    cardMinor: number;
    transferMinor: number;
  }) => void;
};

export function SplitBillSheet({
  open,
  totalMinor,
  currency,
  locale,
  pending,
  onClose,
  onConfirm,
}: SplitBillSheetProps) {
  const scale = getCurrencyScale(currency, locale);
  const [cashInput, setCashInput] = useState("0");
  const [cardInput, setCardInput] = useState("0");
  const [transferInput, setTransferInput] = useState(
    minorToDecimalString(totalMinor, scale),
  );
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return null;
  }

  const cashMinor = parseMoneyInput(cashInput, scale);
  const cardMinor = parseMoneyInput(cardInput, scale);
  const transferMinor = parseMoneyInput(transferInput, scale);
  const allocated =
    cashMinor !== null && cardMinor !== null && transferMinor !== null
      ? cashMinor + cardMinor + transferMinor
      : null;
  const remaining = allocated === null ? null : totalMinor - allocated;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }

    if (cashMinor === null || cardMinor === null || transferMinor === null) {
      setError("أدخل مبالغ صحيحة دون تجاوز دقة العملة.");
      return;
    }

    if (cashMinor < 0 || cardMinor < 0 || transferMinor < 0) {
      setError("لا يمكن إدخال مبلغ سالب.");
      return;
    }

    const usedMethods = [cashMinor, cardMinor, transferMinor].filter(
      (value) => value > 0,
    ).length;
    if (usedMethods < 2) {
      setError("وزّع المبلغ على طريقتين على الأقل.");
      return;
    }

    if (cashMinor + cardMinor + transferMinor !== totalMinor) {
      setError("مجموع التقسيم يجب أن يساوي إجمالي الفاتورة.");
      return;
    }

    setError(null);
    onConfirm({ cashMinor, cardMinor, transferMinor });
  }

  return (
    <Dialog title="تقسيم الفاتورة" open={open} onClose={onClose}>
      <form className="grid gap-3" onSubmit={handleSubmit} noValidate>
        <p className="text-sm text-muted">
          الإجمالي {formatCurrency(totalMinor, currency, locale)}
        </p>
        {(
          [
            ["نقداً", cashInput, setCashInput],
            ["بطاقة", cardInput, setCardInput],
            ["تحويل", transferInput, setTransferInput],
          ] as const
        ).map(([label, value, setter]) => (
          <label key={label} className="space-y-2 text-sm">
            <span className="font-medium">{label}</span>
            <input
              dir="ltr"
              inputMode="decimal"
              value={value}
              disabled={pending}
              onChange={(event) => setter(event.target.value)}
              className="app-field"
            />
          </label>
        ))}
        <p className="text-sm tabular-nums">
          المتبقي:{" "}
          {remaining === null
            ? "—"
            : formatCurrency(remaining, currency, locale)}
        </p>
        {error ? (
          <p role="alert" className="text-sm font-medium text-foreground">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          {pending ? "جارٍ الإتمام..." : "تأكيد التقسيم"}
        </button>
      </form>
    </Dialog>
  );
}
