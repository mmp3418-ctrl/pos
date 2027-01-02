import { paperWidthCss, type ReceiptFields } from "@/lib/pos/receipt-encode";

export function ReceiptPreview({ receipt }: { receipt: ReceiptFields }) {
  return (
    <article
      dir="rtl"
      className="receipt-paper"
      style={{ width: paperWidthCss(receipt.paper_width) }}
      data-paper={receipt.paper_width}
      aria-label={`معاينة فاتورة ${receipt.invoice_number}`}
    >
      <h3>{receipt.store_name || "اسم المنشأة"}</h3>
      {receipt.header_text ? <p className="center">{receipt.header_text}</p> : null}
      {receipt.phone ? <p className="center muted">{receipt.phone}</p> : null}
      {receipt.address ? <p className="center muted">{receipt.address}</p> : null}
      {receipt.tax_number ? <p className="center muted">الرقم الضريبي: {receipt.tax_number}</p> : null}
      <p>فاتورة {receipt.invoice_number}</p>
      <p className="muted">{receipt.created_at}</p>
      <p>الدفع: {receipt.payment_label}</p>
      <table>
        <thead>
          <tr>
            <th>الصنف</th>
            <th className="num">الكمية</th>
            <th className="num">السعر</th>
            <th className="num">الإجمالي</th>
          </tr>
        </thead>
        <tbody>
          {receipt.items.map((item, index) => (
            <tr key={`${item.name}-${index}`}>
              <td>
                {item.name}
                {item.wholesale ? <div className="muted">جملة {item.wholesale}</div> : null}
              </td>
              <td className="num">{item.qty}</td>
              <td className="num">{item.unit}</td>
              <td className="num">{item.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="totals">
        <p>
          <span>المجموع</span>
          <span className="num">{receipt.subtotal}</span>
        </p>
        {receipt.discount_minor > 0 ? (
          <p>
            <span>الخصم</span>
            <span className="num">{receipt.discount}</span>
          </p>
        ) : null}
        {receipt.show_tax ? (
          <p>
            <span>الضريبة</span>
            <span className="num">{receipt.tax}</span>
          </p>
        ) : null}
        <p className="grand">
          <span>الإجمالي</span>
          <span className="num">{receipt.total}</span>
        </p>
      </div>
      {receipt.footer_text ? <p className="center muted">{receipt.footer_text}</p> : null}
    </article>
  );
}
