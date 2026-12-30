"use client";

import { formatCurrency, formatDateTime, getPaymentMethodLabel } from "@/lib/format";
import type { CartItem, CompletedReceipt, PosStore } from "@/lib/pos/types";
import { formatQty, qtyToMilli } from "@/lib/qty";
import { refundLineTotalMinor } from "@/lib/sales/refund-math";
import { useAppSync } from "@/providers/AppSyncProvider";

export function receiptItemLineMinor(item: CartItem): number {
  if (Number.isInteger(item.line_total_minor)) {
    return item.line_total_minor as number;
  }

  return refundLineTotalMinor(item.unit_price_minor, qtyToMilli(item.qty));
}

export function resolveLiveStore(store: PosStore, storeSettings: {
  store_name: string;
  logo_url: string | null;
  currency_code: string;
  locale: string;
  timezone: string;
  phone: string | null;
  address: string | null;
  receipt_header: string | null;
  receipt_footer: string | null;
}): PosStore {
  return {
    ...store,
    store_name: storeSettings.store_name,
    logo_url: storeSettings.logo_url,
    currency_code: storeSettings.currency_code,
    locale: storeSettings.locale,
    timezone: storeSettings.timezone,
    phone: storeSettings.phone,
    address: storeSettings.address,
    receipt_header: storeSettings.receipt_header,
    receipt_footer: storeSettings.receipt_footer,
  };
}

type InvoiceDocumentProps = {
  store: PosStore;
  receipt: CompletedReceipt;
  variant: "thermal" | "a4";
};

export function InvoiceDocument({ store, receipt, variant }: InvoiceDocumentProps) {
  const { storeSettings } = useAppSync();
  const liveStore = resolveLiveStore(store, storeSettings);
  const articleClass =
    variant === "a4"
      ? "large-invoice rounded-lg border border-border bg-white p-8 text-black"
      : "thermal-receipt rounded-lg border border-border bg-white p-4 text-black";

  return (
    <article className={articleClass}>
      <header className={variant === "a4" ? "flex items-start justify-between gap-6 border-b border-black/20 pb-4" : "text-center"}>
        <div className={variant === "a4" ? "space-y-1" : undefined}>
          {liveStore.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={liveStore.logo_url}
              alt={liveStore.store_name}
              width={variant === "a4" ? 64 : 48}
              height={variant === "a4" ? 64 : 48}
              className={variant === "a4" ? "mb-2 size-16 object-contain" : "mx-auto mb-2 size-12 object-contain"}
            />
          ) : null}
          <h2 className={variant === "a4" ? "text-2xl font-bold" : "text-lg font-bold"}>
            {liveStore.receipt_header || liveStore.store_name}
          </h2>
          {liveStore.phone ? <p className="text-sm">{liveStore.phone}</p> : null}
          {liveStore.address ? <p className="text-sm">{liveStore.address}</p> : null}
        </div>
        {variant === "a4" ? (
          <div className="text-end text-sm">
            <p className="font-semibold">فاتورة بيع</p>
            <p dir="ltr">
              {receipt.invoice_number}
            </p>
          </div>
        ) : null}
      </header>

      <dl className={variant === "a4" ? "mt-4 grid gap-2 text-sm sm:grid-cols-2" : "mt-3 space-y-1 text-sm"}>
        {variant === "thermal" ? (
          <div className="flex justify-between gap-2">
            <dt>رقم الفاتورة</dt>
            <dd dir="ltr">{receipt.invoice_number}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-2">
          <dt>التاريخ</dt>
          <dd>{formatDateTime(receipt.created_at, { locale: liveStore.locale, timeZone: liveStore.timezone })}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>الكاشير</dt>
          <dd>{receipt.cashier_name}</dd>
        </div>
        {receipt.customer_name ? (
          <div className="flex justify-between gap-2">
            <dt>العميل</dt>
            <dd>{receipt.customer_name}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-2">
          <dt>الدفع</dt>
          <dd>{getPaymentMethodLabel(receipt.payment_method)}</dd>
        </div>
      </dl>

      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="border-b border-black/30">
            <th className="py-1 text-start font-semibold">الصنف</th>
            <th className="py-1 text-center font-semibold">الكمية</th>
            {variant === "a4" ? (
              <th className="py-1 text-end font-semibold">سعر الوحدة</th>
            ) : null}
            <th className="py-1 text-end font-semibold">الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          {receipt.items.map((item) => (
            <tr key={`${item.product_id}-${item.name}`} className="border-b border-black/10">
              <td className="py-1">{item.name}</td>
              <td className="py-1 text-center tabular-nums">{formatQty(qtyToMilli(item.qty))}</td>
              {variant === "a4" ? (
                <td className="py-1 text-end tabular-nums">
                  {formatCurrency(item.unit_price_minor, liveStore.currency_code, liveStore.locale)}
                </td>
              ) : null}
              <td className="py-1 text-end tabular-nums">
                {formatCurrency(
                  receiptItemLineMinor(item),
                  liveStore.currency_code,
                  liveStore.locale,
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="receipt-total mt-4 space-y-1 text-sm">
        <div className="flex justify-between gap-2">
          <dt>المجموع الفرعي</dt>
          <dd className="tabular-nums">
            {formatCurrency(receipt.subtotal_minor, liveStore.currency_code, liveStore.locale)}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>الخصم</dt>
          <dd className="tabular-nums">
            {formatCurrency(receipt.discount_minor, liveStore.currency_code, liveStore.locale)}
          </dd>
        </div>
        <div className="flex justify-between gap-2 font-bold">
          <dt>الإجمالي</dt>
          <dd className="tabular-nums">
            {formatCurrency(receipt.total_minor, liveStore.currency_code, liveStore.locale)}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>المدفوع</dt>
          <dd className="tabular-nums">
            {formatCurrency(receipt.paid_minor, liveStore.currency_code, liveStore.locale)}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>الباقي</dt>
          <dd className="tabular-nums">
            {formatCurrency(receipt.change_minor, liveStore.currency_code, liveStore.locale)}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>الدين المتبقي</dt>
          <dd className="tabular-nums">
            {formatCurrency(receipt.remaining_minor, liveStore.currency_code, liveStore.locale)}
          </dd>
        </div>
      </dl>

      {liveStore.receipt_footer ? (
        <p className="mt-6 text-center text-sm">{liveStore.receipt_footer}</p>
      ) : null}
    </article>
  );
}
