import { testPrint } from "@/lib/settings/print";
import type { StoreSettings } from "@/lib/settings/types";

export type PrinterKind = "invoice" | "label" | "silent";
export type PrinterLinkStatus = "connected" | "disconnected" | "unverified";

export type PrinterProbe = {
  kind: PrinterKind;
  title: string;
  status: PrinterLinkStatus;
  detail: string;
  checked_at: string | null;
  via: "bridge" | "browser" | "none";
};

const STATUS_KEY = "manzuma.printer-status.v1";
const BRIDGE_URLS = [
  "http://127.0.0.1:18080/status",
  "http://127.0.0.1:18080/health",
  "http://127.0.0.1:9100/status",
  "http://127.0.0.1:41951",
];

export const PRINTER_TITLES: Record<PrinterKind, string> = {
  invoice: "طابعة الفواتير الحرارية (80مم)",
  label: "طابعة الملصقات — \u2068Xprinter XP-246B\u2069",
  silent: "الطباعة الصامتة / متصفح الطباعة",
};

export function printerStatusLabel(status: PrinterLinkStatus): string {
  if (status === "connected") {
    return "متصل";
  }
  if (status === "disconnected") {
    return "غير متصل";
  }
  return "غير مؤكد";
}

function asProbe(value: unknown): PrinterProbe | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const row = value as Record<string, unknown>;
  if (row.kind !== "invoice" && row.kind !== "label" && row.kind !== "silent") {
    return null;
  }
  if (row.status !== "connected" && row.status !== "disconnected" && row.status !== "unverified") {
    return null;
  }
  return {
    kind: row.kind,
    title: PRINTER_TITLES[row.kind],
    status: row.status,
    detail: typeof row.detail === "string" ? row.detail : "",
    checked_at: typeof row.checked_at === "string" ? row.checked_at : null,
    via: row.via === "bridge" || row.via === "browser" || row.via === "none" ? row.via : "none",
  };
}

export function readPrinterStatus(): PrinterProbe[] {
  if (typeof window === "undefined") {
    return emptyProbes();
  }
  try {
    const raw = window.localStorage.getItem(STATUS_KEY);
    if (!raw) {
      return emptyProbes();
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return emptyProbes();
    }
    const byKind = new Map(parsed.map(asProbe).filter((row): row is PrinterProbe => row !== null).map((row) => [row.kind, row]));
    return emptyProbes().map((row) => byKind.get(row.kind) ?? row);
  } catch (error) {
    console.warn("reading printer status failed", error);
    return emptyProbes();
  }
}

function writePrinterStatus(rows: PrinterProbe[]): PrinterProbe[] {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STATUS_KEY, JSON.stringify(rows));
  }
  return rows;
}

function emptyProbes(): PrinterProbe[] {
  return (["invoice", "label", "silent"] as const).map((kind) => ({
    kind,
    title: PRINTER_TITLES[kind],
    status: "unverified" as const,
    detail: "لم يُفحص الاتصال بعد.",
    checked_at: null,
    via: "none" as const,
  }));
}

async function ping(url: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 900);
  try {
    const cors = await fetch(url, { method: "GET", signal: controller.signal, cache: "no-store" });
    return cors.ok || cors.type === "opaque" || cors.status < 500;
  } catch {
    try {
      await fetch(url, { method: "GET", mode: "no-cors", signal: controller.signal, cache: "no-store" });
      return true;
    } catch {
      return false;
    }
  } finally {
    window.clearTimeout(timer);
  }
}

export async function probePrintBridge(): Promise<{ connected: boolean; via: "bridge" | "none" }> {
  if (typeof window === "undefined") {
    return { connected: false, via: "none" };
  }
  for (const url of BRIDGE_URLS) {
    if (await ping(url)) {
      return { connected: true, via: "bridge" };
    }
  }
  return { connected: false, via: "none" };
}

function browserPrintAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.print === "function";
}

export async function probePrinters(settings: StoreSettings): Promise<PrinterProbe[]> {
  const checked_at = new Date().toISOString();
  const bridge = await probePrintBridge();
  const browser = browserPrintAvailable();
  const invoiceEnabled = settings.hardware.invoice_printer.enabled;
  const labelEnabled = settings.hardware.label_printer.enabled;
  const silentEnabled = settings.hardware.silent_print;
  const rows: PrinterProbe[] = [
    {
      kind: "invoice",
      title: PRINTER_TITLES.invoice,
      status: !invoiceEnabled ? "unverified" : bridge.connected ? "connected" : "disconnected",
      via: bridge.connected ? "bridge" : "none",
      checked_at,
      detail: !invoiceEnabled
        ? "الطابعة غير مفعّلة في الإعدادات."
        : bridge.connected
          ? "جسر الطباعة على هذا الجهاز ردّ بنجاح."
          : "لا يوجد جسر سطح مكتب. من المتصفح استخدم حوار الطباعة أو شغّل برنامج الربط المحلي.",
    },
    {
      kind: "label",
      title: PRINTER_TITLES.label,
      status: !labelEnabled ? "unverified" : bridge.connected ? "connected" : "disconnected",
      via: bridge.connected ? "bridge" : "none",
      checked_at,
      detail: !labelEnabled
        ? "طابعة الملصقات غير مفعّلة في الإعدادات."
        : bridge.connected
          ? "جسر الطباعة جاهز لطابعة الملصقات."
          : "تعذر تأكيد Xprinter XP-246B. تحقق من الكابل والجسر المحلي.",
    },
    {
      kind: "silent",
      title: PRINTER_TITLES.silent,
      status: browser ? "unverified" : "disconnected",
      via: browser ? "browser" : "none",
      checked_at,
      detail: browser
        ? silentEnabled
          ? "المتصفح يدعم أمر الطباعة. الطباعة الصامتة الكاملة تحتاج جسر سطح مكتب."
          : "طباعة المتصفح متاحة عبر الحوار. فعّل الطباعة الصامتة أو استخدم الجسر لتجاوز الحوار."
        : "أمر الطباعة غير متاح في هذه البيئة.",
    },
  ];
  return writePrinterStatus(rows);
}

export async function testPrinterConnection(
  kind: PrinterKind,
  settings: StoreSettings,
): Promise<{ probes: PrinterProbe[]; notice: string }> {
  const probes = await probePrinters(settings);
  const current = probes.find((row) => row.kind === kind);
  if (kind === "silent") {
    const printed = testPrint("invoice", settings);
    const notice =
      "ok" in printed
        ? current?.status === "connected"
          ? "تم التحقق من مسار الطباعة وأُرسل اختبار إلى المتصفح."
          : "أُرسل اختبار طباعة عبر المتصفح. أكمل الحوار إن ظهر — المتصفح لا يؤكد الطابعة الفعلية."
        : printed.error;
    return { probes, notice };
  }
  const printed = testPrint(kind, settings);
  if (!("ok" in printed)) {
    return { probes, notice: printed.error };
  }
  if (current?.status === "connected") {
    return { probes, notice: `تم تأكيد الاتصال بـ${PRINTER_TITLES[kind]} وأُرسل اختبار طباعة.` };
  }
  if (current?.status === "disconnected") {
    return {
      probes,
      notice: `الطابعة غير متصلة عبر الجسر. أُرسل اختبار عبر المتصفح كبديل. ${current.detail}`,
    };
  }
  return {
    probes,
    notice: `حالة ${PRINTER_TITLES[kind]} غير مؤكدة. أُرسل اختبار طباعة عبر المتصفح — أكمل الحوار للتحقق اليدوي.`,
  };
}
