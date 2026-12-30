"use client";

import { formatCurrency, formatDateTime, getPaymentMethodLabel } from "@/lib/format";
import type { CompletedReceipt, PosStore } from "@/lib/pos/types";
import {
  assertInvoiceParity,
  buildInvoiceLines,
  invoiceTaxMinor,
  receiptItemLineMinor,
} from "@/lib/print/invoice-math";
import { formatQty, qtyToMilli } from "@/lib/qty";
import { useAppSync } from "@/providers/AppSyncProvider";

export { receiptItemLineMinor };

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
  const snapshot = receipt.store_snapshot;
  const displayStore = snapshot
    ? {
        ...liveStore,
        store_name: snapshot.store_name,
        logo_url: snapshot.logo_url,
        phone: snapshot.phone,
        address: snapshot.address,
      }
    : liveStore;
  const lines = buildInvoiceLines(receipt);
  const parity = assertInvoiceParity(receipt);
  const taxMinor = invoiceTaxMinor(receipt, storeSettings.tax_rate);
  const invoiceHeader = snapshot
    ? displayStore.store_name
    : storeSettings.invoice_header || liveStore.receipt_header;
  const invoiceFooter = snapshot
    ? snapshot.invoice_footer
    : storeSettings.invoice_footer || liveStore.receipt_footer;
  const articleClass =
    variant === "a4"
      ? "large-invoice bg-white text-black"
      : "thermal-receipt rounded-lg border border-border bg-white p-4 text-black";

  if (variant === "a4") {
    return (
      <article className={articleClass} dir="rtl">
        <header className="large-invoice-header">
          <div className="flex items-start gap-4">
            {displayStore.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={displayStore.logo_url}
                alt={displayStore.store_name}
                width={72}
                height={72}
                className="size-[72px] object-contain"
              />
            ) : null}
            <div className="min-w-0">
              <p className="text-sm">فاتورة بيع</p>
              <h2 className="text-2xl font-bold">{displayStore.store_name}</h2>
              {!snapshot && invoiceHeader ? (
                <p className="text-sm">{invoiceHeader}</p>
              ) : null}
              {displayStore.phone ? <p className="text-sm">{displayStore.phone}</p> : null}
              {displayStore.address ? <p className="text-sm">{displayStore.address}</p> : null}
            </div>
          </div>
          <dl className="large-invoice-meta">
            <div>
              <dt>رقم الفاتورة</dt>
              <dd dir="ltr">{receipt.invoice_number}</dd>
            </div>
            <div>
              <dt>التاريخ</dt>
              <dd>
                {formatDateTime(receipt.created_at, {
                  locale: displayStore.locale,
                  timeZone: displayStore.timezone,
                })}
              </dd>
            </div>
          </dl>
        </header>

        <section className="large-invoice-party">
          {receipt.customer_name ? (
            <div>
              <p className="font-semibold">بيانات العميل</p>
              <p>{receipt.customer_name}</p>
            </div>
          ) : null}
          <div>
            <p className="font-semibold">الكاشير</p>
            <p>{receipt.cashier_name}</p>
          </div>
          <div>
            <p className="font-semibold">طريقة الدفع</p>
            <p>{getPaymentMethodLabel(receipt.payment_method)}</p>
          </div>
        </section>

        <table className="large-invoice-table">
          <thead>
            <tr>
              <th>الصنف</th>
              <th>الكمية</th>
              <th>سعر الوحدة</th>
              <th>الخصم</th>
              <th>الإجمالي</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((item) => (
              <tr key={`${item.product_id}-${item.name}`}>
                <td>{item.name}</td>
                <td className="tabular-nums">{formatQty(qtyToMilli(item.qty))}</td>
                <td className="tabular-nums">
                  {formatCurrency(item.unit_price_minor, displayStore.currency_code, displayStore.locale)}
                </td>
                <td className="tabular-nums">
                  {formatCurrency(item.discount_minor, displayStore.currency_code, displayStore.locale)}
                </td>
                <td className="tabular-nums">
                  {formatCurrency(item.line_total_minor, displayStore.currency_code, displayStore.locale)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <dl className="receipt-total large-invoice-summary">
          <div>
            <dt>المجموع الفرعي</dt>
            <dd className="tabular-nums">
              {formatCurrency(receipt.subtotal_minor, displayStore.currency_code, displayStore.locale)}
            </dd>
          </div>
          <div>
            <dt>الخصم</dt>
            <dd className="tabular-nums">
              {formatCurrency(receipt.discount_minor, displayStore.currency_code, displayStore.locale)}
            </dd>
          </div>
          {storeSettings.show_tax_on_invoice ? (
            <div>
              <dt>الضريبة</dt>
              <dd className="tabular-nums">
                {formatCurrency(taxMinor, displayStore.currency_code, displayStore.locale)}
              </dd>
            </div>
          ) : null}
          <div className="font-bold">
            <dt>الإجمالي</dt>
            <dd className="tabular-nums">
              {formatCurrency(receipt.total_minor, displayStore.currency_code, displayStore.locale)}
            </dd>
          </div>
          <div>
            <dt>المدفوع</dt>
            <dd className="tabular-nums">
              {formatCurrency(receipt.paid_minor, displayStore.currency_code, displayStore.locale)}
            </dd>
          </div>
          <div>
            <dt>المتبقي</dt>
            <dd className="tabular-nums">
              {formatCurrency(receipt.remaining_minor, displayStore.currency_code, displayStore.locale)}
            </dd>
          </div>
        </dl>

        {!parity.ok ? (
          <p className="no-print mt-3 text-sm">{parity.error}</p>
        ) : null}

        {invoiceFooter ? (
          <footer className="large-invoice-footer">{invoiceFooter}</footer>
        ) : null}
      </article>
    );
  }

  return (
    <article className={articleClass}>
      <header className="text-center">
        {displayStore.logo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={displayStore.logo_url}
            alt={displayStore.store_name}
            width={48}
            height={48}
            className="mx-auto mb-2 size-12 object-contain"
          />
        ) : null}
        <h2 className="text-lg font-bold">
          {snapshot
            ? displayStore.store_name
            : displayStore.receipt_header || displayStore.store_name}
        </h2>
        {displayStore.phone ? <p className="text-sm">{displayStore.phone}</p> : null}
        {displayStore.address ? <p className="text-sm">{displayStore.address}</p> : null}
      </header>

      <dl className="mt-3 space-y-1 text-sm">
        <div className="flex justify-between gap-2">
          <dt>رقم الفاتورة</dt>
          <dd dir="ltr">{receipt.invoice_number}</dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>التاريخ</dt>
          <dd>{formatDateTime(receipt.created_at, { locale: displayStore.locale, timeZone: displayStore.timezone })}</dd>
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
            <th className="py-1 text-end font-semibold">الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          {receipt.items.map((item) => (
            <tr key={`${item.product_id}-${item.name}`} className="border-b border-black/10">
              <td className="py-1">{item.name}</td>
              <td className="py-1 text-center tabular-nums">{formatQty(qtyToMilli(item.qty))}</td>
              <td className="py-1 text-end tabular-nums">
                {formatCurrency(
                  receiptItemLineMinor(item),
                  displayStore.currency_code,
                  displayStore.locale,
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
            {formatCurrency(receipt.subtotal_minor, displayStore.currency_code, displayStore.locale)}
          </dd>
        </div>
        {storeSettings.show_discount_on_invoice ? (
          <div className="flex justify-between gap-2">
            <dt>الخصم</dt>
            <dd className="tabular-nums">
              {formatCurrency(receipt.discount_minor, displayStore.currency_code, displayStore.locale)}
            </dd>
          </div>
        ) : null}
        {storeSettings.show_tax_on_invoice ? (
          <div className="flex justify-between gap-2">
            <dt>الضريبة</dt>
            <dd className="tabular-nums">
              {formatCurrency(taxMinor, displayStore.currency_code, displayStore.locale)}
            </dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-2 font-bold">
          <dt>الإجمالي</dt>
          <dd className="tabular-nums">
            {formatCurrency(receipt.total_minor, displayStore.currency_code, displayStore.locale)}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>المدفوع</dt>
          <dd className="tabular-nums">
            {formatCurrency(receipt.paid_minor, displayStore.currency_code, displayStore.locale)}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>الباقي</dt>
          <dd className="tabular-nums">
            {formatCurrency(receipt.change_minor, displayStore.currency_code, displayStore.locale)}
          </dd>
        </div>
        <div className="flex justify-between gap-2">
          <dt>الدين المتبقي</dt>
          <dd className="tabular-nums">
            {formatCurrency(receipt.remaining_minor, displayStore.currency_code, displayStore.locale)}
          </dd>
        </div>
      </dl>

      {(snapshot ? snapshot.invoice_footer : liveStore.receipt_footer) ? (
        <p className="mt-6 text-center text-sm">
          {snapshot ? snapshot.invoice_footer : liveStore.receipt_footer}
        </p>
      ) : null}
    </article>
  );
}
