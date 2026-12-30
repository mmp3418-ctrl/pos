"use client";

import { formatCurrency } from "@/lib/format";
import { lineTotalMinor } from "@/lib/pos/cart-math";
import type { DiscountMode } from "@/lib/pos/discount";
import type { CartItem, HeldCart } from "@/lib/pos/types";
import type { PaymentMethod } from "@/types/database";

type CartPanelProps = {
  items: CartItem[];
  heldCarts: HeldCart[];
  discountInput: string;
  discountMode: DiscountMode;
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
  currency: string;
  locale: string;
  disabled?: boolean;
  checkoutPending: boolean;
  error: string | null;
  priceWarning: string | null;
  stockByProductId: Record<string, number>;
  onIncrease: (productId: string) => void;
  onDecrease: (productId: string) => void;
  onRemove: (productId: string) => void;
  onDiscountChange: (value: string) => void;
  onDiscountModeChange: (mode: DiscountMode) => void;
  onHold: () => void;
  onResume: (cartId: string) => void;
  onPay: (method: Extract<PaymentMethod, "cash" | "card" | "transfer">) => void;
  onSplit: () => void;
  onCancel: () => void;
  onOpenDrawer: () => void;
};

export function CartPanel({
  items,
  heldCarts,
  discountInput,
  discountMode,
  subtotalMinor,
  discountMinor,
  totalMinor,
  currency,
  locale,
  disabled,
  checkoutPending,
  error,
  priceWarning,
  stockByProductId,
  onIncrease,
  onDecrease,
  onRemove,
  onDiscountChange,
  onDiscountModeChange,
  onHold,
  onResume,
  onPay,
  onSplit,
  onCancel,
  onOpenDrawer,
}: CartPanelProps) {
  const actionsDisabled = Boolean(disabled) || checkoutPending;

  return (
    <aside className="flex min-h-0 flex-col gap-3 app-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">السلة</h2>
        <button
          type="button"
          disabled={actionsDisabled || items.length === 0}
          onClick={onHold}
          className="min-h-11 rounded-md border border-border px-3 text-sm font-medium disabled:opacity-60"
        >
          تعليق السلة
        </button>
      </div>

      {items.length === 0 ? (
        <p className="rounded-md border border-dashed border-border px-3 py-6 text-center text-sm text-muted">
          السلة فارغة. امسح باركودًا أو اختر صنفًا.
        </p>
      ) : (
        <ul className="space-y-2">
          {items.map((item) => (
            <li key={item.product_id} className="rounded-md border border-border bg-surface-raised p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{item.name}</p>
                  <p className="text-sm tabular-nums text-muted">
                    {formatCurrency(item.unit_price_minor, currency, locale)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={actionsDisabled}
                  onClick={() => onRemove(item.product_id)}
                  className="text-sm font-medium text-foreground disabled:opacity-60"
                >
                  حذف
                </button>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={actionsDisabled}
                    onClick={() => onDecrease(item.product_id)}
                    className="inline-flex size-11 items-center justify-center rounded-md border border-border disabled:opacity-60"
                  >
                    -
                  </button>
                  <span className="min-w-8 text-center tabular-nums">{item.qty}</span>
                  <button
                    type="button"
                    disabled={
                      actionsDisabled || item.qty >= (stockByProductId[item.product_id] ?? 0)
                    }
                    onClick={() => onIncrease(item.product_id)}
                    className="inline-flex size-11 items-center justify-center rounded-md border border-border disabled:opacity-60"
                  >
                    +
                  </button>
                </div>
                <p className="font-medium tabular-nums">
                  {formatCurrency(lineTotalMinor(item.unit_price_minor, item.qty), currency, locale)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}

      {heldCarts.length > 0 ? (
        <div className="space-y-2">
          <p className="text-sm font-medium">السلال المعلّقة</p>
          {heldCarts.map((cart, index) => (
            <button
              key={cart.id}
              type="button"
              disabled={actionsDisabled}
              onClick={() => onResume(cart.id)}
              className="flex min-h-11 w-full items-center justify-between rounded-md border border-border px-3 text-sm disabled:opacity-60"
            >
              <span>سلة معلّقة {index + 1}</span>
              <span className="text-muted">{cart.items.length} أصناف</span>
            </button>
          ))}
        </div>
      ) : null}

      <div className="flex items-center gap-2">
        <div
          className="inline-flex shrink-0 overflow-hidden rounded-md border border-border"
          role="group"
          aria-label="نوع الخصم"
        >
          <button
            type="button"
            disabled={actionsDisabled}
            aria-pressed={discountMode === "percent"}
            aria-label="خصم بنسبة مئوية"
            onClick={() => onDiscountModeChange("percent")}
            className={`min-h-9 px-2 text-sm font-medium disabled:opacity-60 ${
              discountMode === "percent"
                ? "bg-primary text-primary-foreground"
                : "bg-surface text-foreground"
            }`}
          >
            % نسبة
          </button>
          <button
            type="button"
            disabled={actionsDisabled}
            aria-pressed={discountMode === "amount"}
            aria-label="خصم بمبلغ ثابت"
            onClick={() => onDiscountModeChange("amount")}
            className={`min-h-9 px-2 text-sm font-medium disabled:opacity-60 ${
              discountMode === "amount"
                ? "bg-primary text-primary-foreground"
                : "bg-surface text-foreground"
            }`}
          >
            مبلغ {currency}
          </button>
        </div>
        <input
          dir="ltr"
          inputMode="decimal"
          value={discountInput}
          disabled={actionsDisabled}
          aria-label={discountMode === "percent" ? "نسبة الخصم" : "مبلغ الخصم"}
          onChange={(event) => onDiscountChange(event.target.value)}
          className="app-field min-h-9 min-w-0 flex-1 tabular-nums"
        />
      </div>

      <dl className="space-y-1.5 text-sm">
        <div className="flex justify-between gap-3">
          <dt>المجموع الفرعي</dt>
          <dd className="tabular-nums">{formatCurrency(subtotalMinor, currency, locale)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>الخصم</dt>
          <dd className="tabular-nums">{formatCurrency(discountMinor, currency, locale)}</dd>
        </div>
        <div className="flex justify-between gap-3 font-semibold">
          <dt>الإجمالي</dt>
          <dd className="tabular-nums">{formatCurrency(totalMinor, currency, locale)}</dd>
        </div>
      </dl>

      {priceWarning ? (
        <p role="status" className="text-sm text-foreground">
          {priceWarning}
        </p>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm font-medium text-foreground">
          {error}
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          disabled={actionsDisabled || items.length === 0}
          onClick={() => onPay("cash")}
          className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          دفع نقداً
        </button>
        <button
          type="button"
          disabled={actionsDisabled || items.length === 0}
          onClick={() => onPay("card")}
          className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          دفع بطاقة
        </button>
        <button
          type="button"
          disabled={actionsDisabled || items.length === 0}
          onClick={() => onPay("transfer")}
          className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          دفع تحويل
        </button>
        <button
          type="button"
          disabled={actionsDisabled || items.length === 0}
          onClick={onSplit}
          className="inline-flex min-h-11 items-center justify-center rounded-md border border-border bg-surface px-3 text-sm font-semibold disabled:opacity-60"
        >
          تقسيم الفاتورة
        </button>
        <button
          type="button"
          disabled={actionsDisabled || items.length === 0}
          onClick={onCancel}
          className="inline-flex min-h-11 items-center justify-center rounded-md border border-border bg-surface px-3 text-sm font-semibold disabled:opacity-60"
        >
          إلغاء الفاتورة
        </button>
        <button
          type="button"
          disabled={checkoutPending}
          onClick={onOpenDrawer}
          className="inline-flex min-h-11 items-center justify-center rounded-md border border-border bg-surface px-3 text-sm font-semibold disabled:opacity-60"
        >
          فتح الدرج
        </button>
      </div>
    </aside>
  );
}
