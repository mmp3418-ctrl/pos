import type { StoreSettings } from "@/lib/settings/types";

export type BridgeTestKind = "invoice" | "label" | "scanner" | "drawer";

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

function bridgePayload(kind: BridgeTestKind, settings: StoreSettings): Record<string, unknown> {
  const org = settings.organization;
  if (kind === "label") {
    return {
      type: "label",
      model: settings.hardware.label_printer.name || "Xprinter XP-246B",
      title: "اختبار ملصق",
      store_name: org.store_name,
      text: `${org.store_name}\nاختبار ملصق`,
    };
  }
  if (kind === "scanner") {
    return { type: "scanner", action: "test", name: settings.hardware.barcode_scanner.name };
  }
  if (kind === "drawer") {
    return { type: "cash_drawer", action: "open", name: settings.hardware.cash_drawer.name };
  }
  return {
    type: "receipt",
    title: "اختبار فاتورة",
    store_name: org.store_name,
    printer: settings.hardware.invoice_printer.name,
    text: `${org.store_name}\nاختبار فاتورة\n${org.phone || ""}`.trim(),
  };
}

function isSafeBridgeUrl(value: string): URL | null {
  try {
    const parsed = new URL(value.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function sendBridgeTest(
  url: string,
  kind: BridgeTestKind,
  settings: StoreSettings,
): Promise<{ ok: true } | { error: string }> {
  const parsed = isSafeBridgeUrl(url);
  if (!parsed) {
    return { error: "أدخل عنوان جسر محلي صالح يبدأ بـ http أو https." };
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 4000);
  try {
    const posted = await fetch(parsed.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(bridgePayload(kind, settings)),
      signal: controller.signal,
      cache: "no-store",
    });
    if (posted.ok || posted.type === "opaque" || posted.status < 500) {
      return { ok: true };
    }
    const ping = await fetch(parsed.toString(), { method: "GET", signal: controller.signal, cache: "no-store" });
    if (ping.ok || ping.type === "opaque" || ping.status < 500) {
      return { ok: true };
    }
    return { error: "الجسر المحلي رد بخطأ. تحقق من برنامج الربط على ويندوز." };
  } catch {
    try {
      await fetch(parsed.toString(), { method: "GET", mode: "no-cors", signal: controller.signal, cache: "no-store" });
      return { ok: true };
    } catch {
      return { error: "تعذر الوصول إلى الجسر المحلي. تأكد أن البرنامج يعمل على هذا الجهاز." };
    }
  } finally {
    window.clearTimeout(timer);
  }
}
