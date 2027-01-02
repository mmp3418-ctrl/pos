import { buildReceipt, samplePreviewSale, type ReceiptPayload } from "@/lib/pos/receipt";
import type { PosInvoice } from "@/lib/pos/types";
import type { StoreSettings } from "@/lib/settings/types";
import { sendBluetoothBytes, sendUsbBytes } from "@/lib/settings/web-device";
import { readStoreSettings } from "@/lib/settings/storage";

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
  if (kind === "invoice") {
    return printHtml(buildReceipt(samplePreviewSale(), settings).html);
  }
  const org = settings.organization;
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>اختبار ملصق</title>
  <style>
    body { font-family: "IBM Plex Sans Arabic", Tahoma, sans-serif; margin: 0; padding: 8px; width: 50mm; color: #18181b; }
    h1 { font-size: 16px; margin: 0 0 8px; }
    p { font-size: 12px; margin: 4px 0; line-height: 1.6; }
    .muted { color: #52525b; }
  </style></head><body>
    <h1>${org.store_name}</h1>
    <p>اختبار ملصق</p>
    ${org.phone ? `<p class="muted">${org.phone}</p>` : ""}
    ${org.address ? `<p class="muted">${org.address}</p>` : ""}
    <p>طابعة: ${settings.hardware.label_printer.name}</p>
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

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  bytes.forEach((value) => {
    binary += String.fromCharCode(value);
  });
  return btoa(binary);
}

export function printReceiptFrame(html: string): { ok: true } | { error: string } {
  if (typeof document === "undefined") {
    return { error: "الطباعة غير متاحة في هذا الجهاز." };
  }
  const iframe = document.createElement("iframe");
  iframe.setAttribute("aria-hidden", "true");
  iframe.setAttribute("title", "طباعة فاتورة");
  iframe.style.position = "fixed";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.style.visibility = "hidden";
  iframe.style.pointerEvents = "none";
  document.body.append(iframe);
  let printed = false;
  const run = () => {
    if (printed || !document.body.contains(iframe)) {
      return;
    }
    printed = true;
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } catch (error) {
      console.warn("receipt frame print failed", error);
    } finally {
      window.setTimeout(() => iframe.remove(), 2_000);
    }
  };
  iframe.onload = run;
  iframe.srcdoc = html;
  window.setTimeout(run, 120);
  return { ok: true };
}

async function sendBridgeReceipt(url: string, receipt: ReceiptPayload): Promise<{ ok: true } | { error: string }> {
  const parsed = isSafeBridgeUrl(url);
  if (!parsed) {
    return { error: "عنوان الجسر المحلي غير صالح." };
  }
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 5_000);
  try {
    const posted = await fetch(parsed.toString(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "receipt",
        silent: true,
        paper_width: receipt.paper_width,
        html: receipt.html,
        text: receipt.text,
        escpos_base64: bytesToBase64(receipt.escpos),
        invoice_number: receipt.invoice_number,
        store_name: receipt.store_name,
        currency: receipt.currency,
      }),
      signal: controller.signal,
      cache: "no-store",
    });
    if (posted.ok || posted.type === "opaque" || posted.status < 500) {
      return { ok: true };
    }
    return { error: "الجسر المحلي رفض طباعة الفاتورة." };
  } catch {
    try {
      await fetch(parsed.toString(), { method: "GET", mode: "no-cors", signal: controller.signal, cache: "no-store" });
      return { error: "تعذر إرسال الإيصال إلى الجسر المحلي." };
    } catch {
      return { error: "تعذر الوصول إلى الجسر المحلي." };
    }
  } finally {
    window.clearTimeout(timer);
  }
}

async function trySilentPrint(receipt: ReceiptPayload, settings: StoreSettings): Promise<boolean> {
  const printer = settings.hardware.invoice_printer;
  if (!printer.enabled || printer.transport === "browser") {
    return false;
  }
  if (printer.transport === "bridge") {
    if (!printer.bridge_url.trim()) {
      return false;
    }
    const result = await sendBridgeReceipt(printer.bridge_url, receipt);
    return "ok" in result;
  }
  if (printer.transport === "usb") {
    const result = await sendUsbBytes(printer.usb, receipt.escpos);
    return "ok" in result;
  }
  if (printer.transport === "bluetooth") {
    const result = await sendBluetoothBytes(printer.bluetooth, receipt.escpos);
    return "ok" in result;
  }
  return false;
}

export const SILENT_PRINT_OK = "تم إرسال الفاتورة للطباعة الصامتة";
export const BROWSER_PRINT_FALLBACK = "تعذر الصامت؛ تم فتح طباعة المتصفح";

export async function printReceiptPayload(
  receipt: ReceiptPayload,
  settings: StoreSettings,
): Promise<{ silent: boolean; message: string } | { error: string }> {
  try {
    try {
      if (await trySilentPrint(receipt, settings)) {
        return { silent: true, message: SILENT_PRINT_OK };
      }
    } catch (error) {
      console.warn("silent print failed", error);
    }
    const printed = printReceiptFrame(receipt.html);
    if ("error" in printed) {
      return { error: printed.error };
    }
    return { silent: false, message: BROWSER_PRINT_FALLBACK };
  } catch (error) {
    console.warn("printReceiptPayload failed", error);
    return { error: "تعذر طباعة الفاتورة." };
  }
}

export async function reprintSale(
  sale: PosInvoice,
  settings: StoreSettings = readStoreSettings(),
): Promise<{ silent: boolean; message: string } | { error: string }> {
  return printReceiptPayload(buildReceipt(sale, settings), settings);
}
