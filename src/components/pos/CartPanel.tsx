"use client";

import { useEffect, useState } from "react";

import { DecimalInput } from "@/components/forms/DecimalInput";
import { cartLineTotal, formatMinor, formatQtyWithUnit, milliToQtyString, trimDecimalDisplay } from "@/lib/pos/money";
import type { CartItem, CartTotals } from "@/lib/pos/types";
import { qtyButtonDeltaMilli, qtyInputStep } from "@/lib/products/units";

type CartPanelProps = {
  items: CartItem[];
  totals: CartTotals;
  busy: boolean;
  heldCount: number;
  notice: string | null;
  onQty: (productId: string, deltaMilli: number) => void;
  onSetQty: (productId: string, qtyMilli: number) => void;
  onRemove: (productId: string) => void;
  onCash: () => void;
  onCard: () => void;
  onTransfer: () => void;
  onSplit: () => void;
  onClear: () => void;
  onHold: () => void;
  onOpenHeld: () => void;
};

export function CartPanel({
  items,
  totals,
  busy,
  heldCount,
  notice,
  onQty,
  onSetQty,
  onRemove,
  onCash,
  onCard,
  onTransfer,
  onSplit,
  onClear,
  onHold,
  onOpenHeld,
}: CartPanelProps) {
  const empty = items.length === 0;
  const payDisabled = busy || empty;
  const [draftQty, setDraftQty] = useState<Record<string, string>>({});

  useEffect(() => {
    setDraftQty(Object.fromEntries(items.map((item) => [item.product_id, trimDecimalDisplay(milliToQtyString(item.qty_milli))])));
  }, [items]);

  return (
    <aside className="flex h-full min-h-0 w-full flex-col border-[var(--border)] bg-[var(--card)] md:border-s">
      <div className="border-b border-[var(--border)] px-4 py-3">
        <h2 className="text-lg font-semibold leading-7">السلة</h2>
      </div>

      {empty ? (
        <p className="flex-1 px-4 py-8 text-[var(--muted)]">السلة فارغة. أضف صنفاً من المثبتات أو الشبكة.</p>
      ) : (
        <ul className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {items.map((item) => (
            <li key={item.product_id} className="surface-card p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="min-w-0 flex-1 text-base font-semibold leading-7 text-[var(--ink)]">{item.name}</p>
                <button
                  type="button"
                  onClick={() => onRemove(item.product_id)}
                  disabled={busy}
                  className="min-h-10 shrink-0 rounded-xl border border-[var(--border)] px-3 text-sm disabled:opacity-50"
                >
                  حذف
                </button>
              </div>
              <p className="mt-2 text-sm tabular-nums text-[var(--muted)]">
                سعر الوحدة: {formatMinor(item.unit_price_minor)} · {formatQtyWithUnit(item.qty_milli, item.unit)}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    aria-label="إنقاص الكمية"
                    disabled={busy}
                    onClick={() => onQty(item.product_id, -qtyButtonDeltaMilli(item.unit))}
                    className="grid size-11 place-items-center rounded-xl border border-[var(--border)] text-lg disabled:opacity-50"
                  >
                    −
                  </button>
                  <DecimalInput
                    aria-label={`كمية ${item.name}`}
                    disabled={busy}
                    scale={3}
                    step={qtyInputStep(item.unit)}
                    value={draftQty[item.product_id] ?? trimDecimalDisplay(milliToQtyString(item.qty_milli))}
                    onChange={(value) => setDraftQty((current) => ({ ...current, [item.product_id]: value }))}
                    onCommit={(_value, minor) => {
                      if (minor != null) {
                        onSetQty(item.product_id, minor);
                      }
                    }}
                    className="input-app min-h-11 w-20 text-center tabular-nums"
                  />
                  <button
                    type="button"
                    aria-label="زيادة الكمية"
                    disabled={busy}
                    onClick={() => onQty(item.product_id, qtyButtonDeltaMilli(item.unit))}
                    className="grid size-11 place-items-center rounded-xl border border-[var(--border)] text-lg disabled:opacity-50"
                  >
                    +
                  </button>
                </div>
                <p className="text-base font-semibold tabular-nums">{formatMinor(cartLineTotal(item))}</p>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="space-y-3 border-t border-[var(--border)] p-4">
        <div className="flex items-center justify-between text-base">
          <span>الإجمالي</span>
          <span className="font-semibold tabular-nums">{formatMinor(totals.totalMinor)}</span>
        </div>
        {notice ? (
          <p role="status" className="text-sm font-medium text-[var(--ink)]">
            {notice}
          </p>
        ) : null}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <button type="button" disabled={payDisabled} onClick={onCash} className="btn-pos-primary">
            نقداً
          </button>
          <button type="button" disabled={payDisabled} onClick={onCard} className="btn-pos-primary">
            بطاقة
          </button>
          <button type="button" disabled={payDisabled} onClick={onTransfer} className="btn-pos-primary">
            تحويل
          </button>
          <button type="button" disabled={payDisabled} onClick={onSplit} className="btn-pos">
            تقسيم
          </button>
          <button type="button" disabled={busy || empty} onClick={onClear} className="btn-pos">
            إلغاء
          </button>
          <button
            type="button"
            disabled={busy || (empty && heldCount === 0)}
            onClick={() => {
              if (empty) {
                onOpenHeld();
                return;
              }
              onHold();
            }}
            className="btn-pos relative"
          >
            تعليق الفاتورة
            {heldCount > 0 ? (
              <span
                onClick={(event) => {
                  event.preventDefault();
                  event.stopPropagation();
                  onOpenHeld();
                }}
                className="ms-2 inline-flex min-w-6 justify-center rounded-full bg-[var(--primary)] px-1.5 text-xs tabular-nums text-[var(--primary-ink)]"
              >
                {heldCount}
              </span>
            ) : null}
          </button>
        </div>
      </div>
    </aside>
  );
}
