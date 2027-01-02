"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { DecimalInput } from "@/components/forms/DecimalInput";
import { cartLineTotal, formatMinor, formatQtyWithUnit, milliToQtyString, trimDecimalDisplay } from "@/lib/pos/money";
import type { CartItem, PosInvoice } from "@/lib/pos/types";
import { createReturn } from "@/lib/ops/returns";
import type { SaleReturn } from "@/lib/ops/types";
import { qtyButtonDeltaMilli, qtyInputStep } from "@/lib/products/units";

type Line = CartItem & { remaining_milli: number };

type ReturnDrawerProps = {
  open: boolean;
  sale: PosInvoice | null;
  lines: Line[];
  reprinting?: boolean;
  onClose: () => void;
  onSaved: (entry: SaleReturn) => void;
  onReprint?: (sale: PosInvoice) => void;
};

export function ReturnDrawer({ open, sale, lines, reprinting = false, onClose, onSaved, onReprint }: ReturnDrawerProps) {
  const [qty, setQty] = useState<Record<string, number>>({});
  const [draftQty, setDraftQty] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const lineKey = lines.map((line) => `${line.product_id}:${line.remaining_milli}`).join("|");

  useEffect(() => {
    if (!open) {
      return;
    }
    setError(null);
    const zeros = Object.fromEntries(lines.map((line) => [line.product_id, 0]));
    setQty(zeros);
    setDraftQty(Object.fromEntries(lines.map((line) => [line.product_id, "0"])));
  }, [open, sale?.id, lineKey, lines]);

  useEffect(() => {
    setDraftQty(Object.fromEntries(Object.entries(qty).map(([id, milli]) => [id, trimDecimalDisplay(milliToQtyString(milli))])));
  }, [qty]);

  const selected = useMemo(
    () =>
      lines
        .map((line) => ({ ...line, qty_milli: qty[line.product_id] ?? 0 }))
        .filter((line) => line.qty_milli > 0),
    [lines, qty],
  );
  const totalMinor = selected.reduce((sum, line) => sum + cartLineTotal(line), 0);

  if (!open || !sale) {
    return null;
  }

  function changeQty(productId: string, remaining: number, delta: number) {
    setQty((current) => {
      const next = Math.max(0, Math.min(remaining, (current[productId] ?? 0) + delta));
      return { ...current, [productId]: next };
    });
  }

  async function submit() {
    if (lock.current || busy || !sale) {
      return;
    }
    const currentSale = sale;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const quantities = new Map(Object.entries(qty).filter(([, value]) => value > 0));
      const result = await createReturn(currentSale, quantities);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      onSaved(result.entry);
      onClose();
    } catch (cause) {
      console.warn("create return failed", cause);
      setError("تعذر حفظ المرتجع. أُعيدت المحاولة تلقائياً عند عودة الاتصال.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50">
      <button type="button" aria-label="إغلاق المرتجع" className="absolute inset-0 bg-zinc-900/40" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="return-drawer-title"
        className="absolute inset-x-0 bottom-0 max-h-[92dvh] overflow-y-auto rounded-t-2xl bg-white p-5 md:inset-y-0 md:start-auto md:end-0 md:w-[min(32rem,100%)] md:rounded-none"
      >
        <h2 id="return-drawer-title" className="text-lg font-semibold">
          إرجاع من {sale.invoice_number}
        </h2>
        <p className="mt-1 text-sm text-zinc-600">يمكن إرجاع الكمية كاملة أو جزءاً منها. يُعاد المخزون مرة واحدة فقط.</p>
        {lines.length === 0 ? (
          <p className="mt-4 text-zinc-600">لا توجد كميات متبقية للإرجاع في هذه الفاتورة.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {lines.map((line) => {
              const current = qty[line.product_id] ?? 0;
              return (
                <li key={line.product_id} className="surface-card p-4">
                  <p className="font-medium">{line.name}</p>
                  <p className="mt-1 text-sm tabular-nums text-zinc-600">
                    المتبقي {formatQtyWithUnit(line.remaining_milli, line.unit)} · سعر الوحدة {formatMinor(line.unit_price_minor)}
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      className="btn-pos min-h-11 min-w-11"
                      disabled={busy || current <= 0}
                      onClick={() => changeQty(line.product_id, line.remaining_milli, -qtyButtonDeltaMilli(line.unit))}
                    >
                      −
                    </button>
                    <DecimalInput
                      aria-label={`كمية إرجاع ${line.name}`}
                      disabled={busy}
                      scale={3}
                      step={qtyInputStep(line.unit)}
                      value={draftQty[line.product_id] ?? trimDecimalDisplay(milliToQtyString(current))}
                      onChange={(value) => setDraftQty((currentMap) => ({ ...currentMap, [line.product_id]: value }))}
                      onCommit={(_value, minor) => {
                        if (minor == null) {
                          return;
                        }
                        setQty((currentMap) => ({
                          ...currentMap,
                          [line.product_id]: Math.max(0, Math.min(line.remaining_milli, minor)),
                        }));
                      }}
                      className="input-app min-h-11 w-20 text-center tabular-nums"
                    />
                    <button
                      type="button"
                      className="btn-pos min-h-11 min-w-11"
                      disabled={busy || current >= line.remaining_milli}
                      onClick={() => changeQty(line.product_id, line.remaining_milli, qtyButtonDeltaMilli(line.unit))}
                    >
                      +
                    </button>
                    <button
                      type="button"
                      className="btn-pos ms-auto"
                      disabled={busy}
                      onClick={() => setQty((currentMap) => ({ ...currentMap, [line.product_id]: line.remaining_milli }))}
                    >
                      الكل
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {error ? (
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error}
          </p>
        ) : null}
        <p className="mt-4 text-base font-semibold tabular-nums">إجمالي المرتجع: {formatMinor(totalMinor)}</p>
        <div className="mt-4 flex flex-col gap-2">
          {onReprint ? (
            <button type="button" className="btn-pos" disabled={busy || reprinting} onClick={() => onReprint(sale)}>
              {reprinting ? "جارٍ الطباعة..." : "إعادة طباعة"}
            </button>
          ) : null}
          <button
            type="button"
            className="btn-pos"
            disabled={busy || lines.length === 0}
            onClick={() => setQty(Object.fromEntries(lines.map((line) => [line.product_id, line.remaining_milli])))}
          >
            إرجاع كل المتبقي
          </button>
          <button type="button" className="btn-pos-primary" disabled={busy || selected.length === 0} onClick={() => void submit()}>
            {busy ? "جارٍ الحفظ..." : "تأكيد المرتجع"}
          </button>
          <button type="button" className="btn-pos" disabled={busy} onClick={onClose}>
            إلغاء
          </button>
        </div>
      </div>
    </div>
  );
}
