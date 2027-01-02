import type { CurrencyCode, PaperSize } from "../settings/types";

export type ReceiptLine = {
  name: string;
  qty: string;
  unit: string;
  total: string;
  wholesale?: string;
};

export type ReceiptFields = {
  store_name: string;
  phone: string;
  address: string;
  tax_number: string;
  currency: CurrencyCode;
  header_text: string;
  footer_text: string;
  show_tax: boolean;
  show_wholesale_note: boolean;
  paper_width: PaperSize;
  invoice_number: string;
  created_at: string;
  payment_label: string;
  items: ReceiptLine[];
  subtotal: string;
  discount: string;
  tax: string;
  total: string;
  discount_minor: number;
};

export type ReceiptPayload = ReceiptFields & {
  html: string;
  text: string;
  escpos: Uint8Array;
};

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function paperWidthCss(size: PaperSize): string {
  if (size === "A4") {
    return "190mm";
  }
  if (size === "58mm") {
    return "48mm";
  }
  return "72mm";
}

export function encodeEscPos(text: string): Uint8Array {
  const body = new TextEncoder().encode(text.replaceAll("\r\n", "\n"));
  const prefix = Uint8Array.from([0x1b, 0x40, 0x1b, 0x61, 0x01, 0x1c, 0x26]);
  const suffix = Uint8Array.from([0x0a, 0x0a, 0x0a, 0x1d, 0x56, 0x41, 0x10]);
  const bytes = new Uint8Array(prefix.length + body.length + suffix.length);
  bytes.set(prefix, 0);
  bytes.set(body, prefix.length);
  bytes.set(suffix, prefix.length + body.length);
  return bytes;
}

export function receiptDiscountMinor(subtotalMinor: number, totalMinor: number): number {
  return Math.max(0, subtotalMinor - totalMinor);
}

export function finalizeReceipt(fields: ReceiptFields): ReceiptPayload {
  const text = [
    fields.store_name,
    fields.header_text && fields.header_text !== fields.store_name ? fields.header_text : "",
    fields.phone,
    fields.address,
    fields.tax_number ? `الرقم الضريبي: ${fields.tax_number}` : "",
    "----------------",
    `فاتورة ${fields.invoice_number}`,
    fields.created_at,
    `الدفع: ${fields.payment_label}`,
    "----------------",
    ...fields.items.flatMap((item) => [
      item.name,
      `${item.qty} × ${item.unit} = ${item.total}`,
      item.wholesale ? `جملة: ${item.wholesale}` : "",
    ]),
    "----------------",
    `المجموع: ${fields.subtotal}`,
    fields.discount_minor > 0 ? `الخصم: ${fields.discount}` : "",
    fields.show_tax ? `الضريبة: ${fields.tax}` : "",
    `الإجمالي: ${fields.total}`,
    fields.footer_text,
  ]
    .filter((line) => line.trim().length > 0)
    .join("\n");

  const width = paperWidthCss(fields.paper_width);
  const itemRows = fields.items
    .map(
      (item) => `<tr>
        <td>${escapeHtml(item.name)}${item.wholesale ? `<div class="muted">جملة ${escapeHtml(item.wholesale)}</div>` : ""}</td>
        <td class="num">${escapeHtml(item.qty)}</td>
        <td class="num">${escapeHtml(item.unit)}</td>
        <td class="num">${escapeHtml(item.total)}</td>
      </tr>`,
    )
    .join("");
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>فاتورة ${escapeHtml(fields.invoice_number)}</title>
  <style>
    @page { size: ${fields.paper_width === "A4" ? "A4" : fields.paper_width} auto; margin: 4mm; }
    html, body { background: #fff; color: #141517; }
    body { font-family: "IBM Plex Sans Arabic", Tahoma, sans-serif; margin: 0 auto; padding: 6px; width: ${width}; font-size: 12px; line-height: 1.55; }
    h1 { font-size: 16px; margin: 0 0 6px; text-align: center; }
    p { margin: 2px 0; }
    .muted { color: #5c616a; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { text-align: start; padding: 4px 0; vertical-align: top; }
    th { border-bottom: 1px solid #e6e8ec; font-weight: 600; }
    .num { text-align: end; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .totals { margin-top: 8px; }
    .totals p { display: flex; justify-content: space-between; gap: 8px; }
    .total { font-weight: 700; font-size: 14px; }
    .center { text-align: center; }
  </style></head><body>
    <h1>${escapeHtml(fields.store_name)}</h1>
    ${fields.header_text ? `<p class="center">${escapeHtml(fields.header_text)}</p>` : ""}
    ${fields.phone ? `<p class="center muted">${escapeHtml(fields.phone)}</p>` : ""}
    ${fields.address ? `<p class="center muted">${escapeHtml(fields.address)}</p>` : ""}
    ${fields.tax_number ? `<p class="center muted">الرقم الضريبي: ${escapeHtml(fields.tax_number)}</p>` : ""}
    <p>فاتورة ${escapeHtml(fields.invoice_number)}</p>
    <p class="muted">${escapeHtml(fields.created_at)}</p>
    <p>الدفع: ${escapeHtml(fields.payment_label)}</p>
    <table>
      <thead><tr><th>الصنف</th><th class="num">الكمية</th><th class="num">السعر</th><th class="num">الإجمالي</th></tr></thead>
      <tbody>${itemRows}</tbody>
    </table>
    <div class="totals">
      <p><span>المجموع</span><span class="num">${escapeHtml(fields.subtotal)}</span></p>
      ${fields.discount_minor > 0 ? `<p><span>الخصم</span><span class="num">${escapeHtml(fields.discount)}</span></p>` : ""}
      ${fields.show_tax ? `<p><span>الضريبة</span><span class="num">${escapeHtml(fields.tax)}</span></p>` : ""}
      <p class="total"><span>الإجمالي</span><span class="num">${escapeHtml(fields.total)}</span></p>
    </div>
    ${fields.footer_text ? `<p class="center muted">${escapeHtml(fields.footer_text)}</p>` : ""}
  </body></html>`;

  return {
    ...fields,
    html,
    text,
    escpos: encodeEscPos(text),
  };
}
