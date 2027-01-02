import type { CurrencyCode, StoreSettings } from "../settings/types";
import { cartLineTotal, formatMinor, formatQtyWithUnit } from "./money";
import {
  finalizeReceipt,
  receiptDiscountMinor,
  type ReceiptLine,
  type ReceiptPayload,
} from "./receipt-encode";
import type { PosInvoice } from "./types";

export type { ReceiptLine, ReceiptPayload };
export { encodeEscPos, paperWidthCss, receiptDiscountMinor } from "./receipt-encode";

const PAYMENT_LABELS: Record<PosInvoice["payment_method"], string> = {
  cash: "نقداً",
  card: "بطاقة",
  transfer: "تحويل",
  mixed: "تقسيم",
};

export function currencySuffix(code: CurrencyCode): string {
  if (code === "USD") {
    return "USD";
  }
  if (code === "EUR") {
    return "EUR";
  }
  return "د.ل";
}

function money(amountMinor: number, currency: CurrencyCode): string {
  return `${formatMinor(amountMinor)} ${currencySuffix(currency)}`;
}

function formatWhen(iso: string): string {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? new Date(time).toLocaleString("ar") : iso;
}

export function samplePreviewSale(): PosInvoice {
  const items = [
    {
      product_id: "sample-floor",
      name: "منظف أرضيات",
      unit: "ليتر",
      unit_price_minor: 15_000,
      qty_milli: 2_000,
      wholesale_price_minor: 12_000,
    },
    {
      product_id: "sample-soap",
      name: "صابون سائل",
      unit: "قطعة",
      unit_price_minor: 8_500,
      qty_milli: 1_000,
      wholesale_price_minor: 7_000,
    },
  ];
  const subtotal_minor = items.reduce((sum, item) => sum + cartLineTotal(item), 0);
  const total_minor = subtotal_minor - 2_500;
  return {
    id: "sample-preview",
    idempotency_key: "sample-preview",
    invoice_number: "تجريبي-1",
    created_at: "2027-01-02T10:00:00.000Z",
    payment_method: "cash",
    items,
    subtotal_minor,
    total_minor,
    paid_minor: total_minor,
    split: null,
    sync_status: "synced",
    last_error: null,
  };
}

export function buildReceipt(sale: PosInvoice, settings: StoreSettings): ReceiptPayload {
  const org = settings.organization;
  const invoice = settings.invoice;
  const currency = org.currency;
  const discount_minor = receiptDiscountMinor(sale.subtotal_minor, sale.total_minor);
  const items: ReceiptLine[] = sale.items.map((item) => {
    const line: ReceiptLine = {
      name: item.name,
      qty: formatQtyWithUnit(item.qty_milli, item.unit),
      unit: money(item.unit_price_minor, currency),
      total: money(cartLineTotal(item), currency),
    };
    if (invoice.show_note && (item.wholesale_price_minor ?? 0) > 0) {
      line.wholesale = money(item.wholesale_price_minor ?? 0, currency);
    }
    return line;
  });
  return finalizeReceipt({
    store_name: org.store_name,
    phone: org.phone,
    address: org.address,
    tax_number: org.tax_number,
    currency,
    header_text: invoice.header_text,
    footer_text: invoice.footer_text,
    show_tax: invoice.show_tax,
    show_wholesale_note: invoice.show_note,
    paper_width: invoice.paper_size,
    invoice_number: sale.invoice_number,
    created_at: formatWhen(sale.created_at),
    payment_label: PAYMENT_LABELS[sale.payment_method],
    items,
    subtotal: money(sale.subtotal_minor, currency),
    discount: money(discount_minor, currency),
    tax: money(0, currency),
    total: money(sale.total_minor, currency),
    discount_minor,
  });
}
