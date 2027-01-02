import type { StoreSettings } from "@/lib/settings/types";

function printHtml(html: string): { ok: true } | { error: string } {
  if (typeof document === "undefined") {
    return { error: "الطباعة غير متاحة في هذا الجهاز." };
  }
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.style.position = "fixed";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.insetInlineEnd = "0";
  document.body.append(iframe);
  const doc = iframe.contentDocument;
  if (!doc) {
    iframe.remove();
    return { error: "تعذر فتح نافذة الطباعة." };
  }
  doc.open();
  doc.write(html);
  doc.close();
  const frameWindow = iframe.contentWindow;
  if (!frameWindow) {
    iframe.remove();
    return { error: "تعذر تشغيل الطابعة." };
  }
  frameWindow.focus();
  frameWindow.print();
  window.setTimeout(() => iframe.remove(), 1500);
  return { ok: true };
}

export function testPrint(kind: "invoice" | "label", settings: StoreSettings): { ok: true } | { error: string } {
  const org = settings.organization;
  const width = kind === "label" ? "50mm" : settings.invoice.paper_size === "A4" ? "190mm" : "72mm";
  const title = kind === "label" ? "اختبار ملصق" : "اختبار فاتورة";
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${title}</title>
  <style>
    body { font-family: "IBM Plex Sans Arabic", Tahoma, sans-serif; margin: 0; padding: 8px; width: ${width}; color: #18181b; }
    h1 { font-size: 16px; margin: 0 0 8px; }
    p { font-size: 12px; margin: 4px 0; line-height: 1.6; }
    .muted { color: #52525b; }
  </style></head><body>
    <h1>${org.store_name}</h1>
    <p>${title}</p>
    ${org.phone ? `<p class="muted">${org.phone}</p>` : ""}
    ${org.address ? `<p class="muted">${org.address}</p>` : ""}
    ${kind === "invoice" && settings.invoice.header_text ? `<p>${settings.invoice.header_text}</p>` : ""}
    <p>طابعة: ${kind === "label" ? settings.hardware.label_printer.name : settings.hardware.invoice_printer.name}</p>
    ${kind === "invoice" && settings.invoice.footer_text ? `<p class="muted">${settings.invoice.footer_text}</p>` : ""}
  </body></html>`;
  return printHtml(html);
}
