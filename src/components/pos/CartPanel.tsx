"use client";

import { formatCurrency, PAYMENT_METHOD_LABELS } from "@/lib/format";
import { lineTotalMinor } from "@/lib/pos/cart-math";
import type { CartItem, HeldCart, PosCustomer } from "@/lib/pos/types";
import type { PaymentMethod } from "@/types/database";

const PAYMENT_OPTIONS: Array<{ value: PaymentMethod; label: string }> = [
  { value: "cash", label: PAYMENT_METHOD_LABELS.cash },
  { value: "card", label: PAYMENT_METHOD_LABELS.card },
  { value: "transfer", label: PAYMENT_METHOD_LABELS.transfer },
  { value: "credit", label: PAYMENT_METHOD_LABELS.credit },
  { value: "mixed", label: PAYMENT_METHOD_LABELS.mixed },
];

type CartPanelProps = {
  items: CartItem[];
  customers: PosCustomer[];
  heldCarts: HeldCart[];
  discountInput: string;
  paidInput: string;
  customerId: string | null;
  paymentMethod: PaymentMethod;
  subtotalMinor: number;
  discountMinor: number;
  totalMinor: number;
  tenderedMinor: number;
  paidMinor: number;
  changeMinor: number;
  remainingMinor: number;
  currency: string;
  locale: string;
  disabled?: boolean;
  checkoutPending: boolean;
  error: string | null;
  stockByProductId: Record<string, number>;
  onIncrease: (productId: string) => void;
  onDecrease: (productId: string) => void;
  onRemove: (productId: string) => void;
  onDiscountChange: (value: string) => void;
  onPaidChange: (value: string) => void;
  onCustomerChange: (value: string | null) => void;
  onPaymentMethodChange: (value: PaymentMethod) => void;
  onHold: () => void;
  onResume: (cartId: string) => void;
  onCheckout: () => void;
};

export function CartPanel({
  items,
  customers,
  heldCarts,
  discountInput,
  paidInput,
  customerId,
  paymentMethod,
  subtotalMinor,
  discountMinor,
  totalMinor,
  tenderedMinor,
  paidMinor,
  changeMinor,
  remainingMinor,
  currency,
  locale,
  disabled,
  checkoutPending,
  error,
  stockByProductId,
  onIncrease,
  onDecrease,
  onRemove,
  onDiscountChange,
  onPaidChange,
  onCustomerChange,
  onPaymentMethodChange,
  onHold,
  onResume,
  onCheckout,
}: CartPanelProps) {
  const customerRequired = paymentMethod === "credit" || remainingMinor > 0;

  return (
    <aside className="flex min-h-0 flex-col gap-4 app-card">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">السلة</h2>
        <button
          type="button"
          disabled={disabled || items.length === 0}
          onClick={onHold}
          className="min-h-11 rounded-md border border-border px-3 text-sm font-medium disabled:opacity-60"
        >
          تعليق السلة
        </button>
      </div>

      {items.length === 0 ? (
        <p className="rounded-md border border-dashed border-border px-3 py-8 text-center text-sm text-muted">
          السلة فارغة. امسح باركودًا أو اختر صنفًا.
        </p>
      ) : (
        <ul className="space-y-3">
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
                  disabled={disabled}
                  onClick={() => onRemove(item.product_id)}
                  className="text-sm text-foreground font-medium disabled:opacity-60"
                >
                  حذف
                </button>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onDecrease(item.product_id)}
                    className="inline-flex size-11 items-center justify-center rounded-md border border-border disabled:opacity-60"
                  >
                    -
                  </button>
                  <span className="min-w-8 text-center tabular-nums">{item.qty}</span>
                  <button
                    type="button"
                    disabled={
                      disabled || item.qty >= (stockByProductId[item.product_id] ?? 0)
                    }
                    onClick={() => onIncrease(item.product_id)}
                    className="inline-flex size-11 items-center justify-center rounded-md border border-border disabled:opacity-60"
                  >
                    +
                  </button>
                </div>
                <p className="tabular-nums font-medium">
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
              disabled={disabled}
              onClick={() => onResume(cart.id)}
              className="flex min-h-11 w-full items-center justify-between rounded-md border border-border px-3 text-sm disabled:opacity-60"
            >
              <span>سلة معلّقة {index + 1}</span>
              <span className="text-muted">{cart.items.length} أصناف</span>
            </button>
          ))}
        </div>
      ) : null}

      <div className="grid gap-3">
        <label className="space-y-2 text-sm">
          <span className="font-medium">الخصم</span>
          <input
            dir="ltr"
            inputMode="decimal"
            value={discountInput}
            disabled={disabled}
            onChange={(event) => onDiscountChange(event.target.value)}
            className="app-field"
          />
        </label>

        <label className="space-y-2 text-sm">
          <span className="font-medium">طريقة الدفع</span>
          <select
            value={paymentMethod}
            disabled={disabled}
            onChange={(event) =>
              onPaymentMethodChange(event.target.value as PaymentMethod)
            }
            className="app-field"
          >
            {PAYMENT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-2 text-sm">
          <span className="font-medium">
            العميل {customerRequired ? "(مطلوب)" : "(اختياري)"}
          </span>
          <select
            value={customerId ?? ""}
            disabled={disabled}
            onChange={(event) => onCustomerChange(event.target.value || null)}
            className="app-field"
          >
            <option value="">بدون عميل</option>
            {customers.map((customer) => (
              <option key={customer.id} value={customer.id}>
                {customer.name}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-2 text-sm">
          <span className="font-medium">المبلغ المدفوع</span>
          <input
            dir="ltr"
            inputMode="decimal"
            value={paidInput}
            disabled={disabled}
            onChange={(event) => onPaidChange(event.target.value)}
            className="app-field"
          />
        </label>
      </div>

      <dl className="space-y-2 rounded-md border border-border bg-surface-raised p-3 text-sm">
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
        <div className="flex justify-between gap-3">
          <dt>المدفوع المحتسب</dt>
          <dd className="tabular-nums">{formatCurrency(paidMinor, currency, locale)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>الباقي للعميل</dt>
          <dd className="tabular-nums">{formatCurrency(changeMinor, currency, locale)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt>المتبقي كدين</dt>
          <dd className="tabular-nums">{formatCurrency(remainingMinor, currency, locale)}</dd>
        </div>
        <p className="text-sm text-muted">
          المبلغ المدخل: {formatCurrency(tenderedMinor, currency, locale)}
        </p>
      </dl>

      {error ? (
        <p role="alert" className="text-sm text-foreground font-medium">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        disabled={disabled || checkoutPending || items.length === 0}
        onClick={onCheckout}
        className="inline-flex min-h-12 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {checkoutPending ? "جارٍ إتمام البيع..." : "إتمام البيع"}
      </button>
    </aside>
  );
}
