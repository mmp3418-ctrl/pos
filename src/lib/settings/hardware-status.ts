import { isH600Label } from "@/lib/hardware/usb-detect";
import { sendBridgeTest, testPrint } from "@/lib/settings/print";
import type { DeviceLinkStatus, DeviceProfile, DeviceTransport, HardwareDeviceKey, StoreSettings } from "@/lib/settings/types";
import {
  BROWSER_UNSUPPORTED_AR,
  bluetoothSupported,
  usbSupported,
  verifyBluetoothDevice,
  verifyUsbDevice,
} from "@/lib/settings/web-device";

export type PrinterKind = "invoice" | "label" | "scanner" | "drawer";
export type PrinterLinkStatus = DeviceLinkStatus;

export type PrinterProbe = {
  kind: PrinterKind;
  title: string;
  status: DeviceLinkStatus;
  detail: string;
  checked_at: string | null;
  via: DeviceTransport | "none";
};

const STATUS_KEY = "manzuma.printer-status.v2";
const BRIDGE_URLS = [
  "http://127.0.0.1:18080/status",
  "http://127.0.0.1:18080/health",
  "http://127.0.0.1:9100/status",
  "http://127.0.0.1:41951",
];

export const PRINTER_TITLES: Record<PrinterKind, string> = {
  invoice: "طابعة الفواتير",
  label: "طابعة الملصقات — \u2068Xprinter XP-246B\u2069",
  scanner: "ماسح الباركود",
  drawer: "درج النقود",
};

export const KIND_TO_KEY: Record<PrinterKind, HardwareDeviceKey> = {
  invoice: "invoice_printer",
  label: "label_printer",
  scanner: "barcode_scanner",
  drawer: "cash_drawer",
};

export function printerStatusLabel(status: DeviceLinkStatus): string {
  if (status === "verified") {
    return "متصل ومؤكد";
  }
  if (status === "disconnected") {
    return "غير متصل";
  }
  if (status === "unsupported") {
    return "غير مدعوم على هذا المتصفح";
  }
  return "بانتظار الاختبار";
}

function asStatus(value: unknown): DeviceLinkStatus | null {
  if (value === "verified" || value === "connected") {
    return "verified";
  }
  if (value === "disconnected") {
    return "disconnected";
  }
  if (value === "unsupported") {
    return "unsupported";
  }
  if (value === "pending" || value === "unverified") {
    return "pending";
  }
  return null;
}

function asKind(value: unknown): PrinterKind | null {
  if (value === "invoice" || value === "label" || value === "scanner" || value === "drawer") {
    return value;
  }
  return null;
}

function asVia(value: unknown): DeviceTransport | "none" {
  return value === "usb" || value === "bluetooth" || value === "bridge" || value === "browser" || value === "none" ? value : "none";
}

function asProbe(value: unknown): PrinterProbe | null {
  if (!value || typeof value !== "object") {
    return null;
  }
  const row = value as Record<string, unknown>;
  const kind = asKind(row.kind);
  const status = asStatus(row.status);
  if (!kind || !status) {
    return null;
  }
  return {
    kind,
    title: PRINTER_TITLES[kind],
    status,
    detail: typeof row.detail === "string" ? row.detail : "",
    checked_at: typeof row.checked_at === "string" ? row.checked_at : null,
    via: asVia(row.via),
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
  return (["invoice", "label", "scanner", "drawer"] as const).map((kind) => ({
    kind,
    title: PRINTER_TITLES[kind],
    status: "pending" as const,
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

export async function probePrintBridge(bridgeUrl?: string): Promise<{ connected: boolean; via: "bridge" | "none" }> {
  if (typeof window === "undefined") {
    return { connected: false, via: "none" };
  }
  const urls = bridgeUrl?.trim() ? [bridgeUrl.trim(), ...BRIDGE_URLS] : BRIDGE_URLS;
  for (const url of urls) {
    if (await ping(url)) {
      return { connected: true, via: "bridge" };
    }
  }
  return { connected: false, via: "none" };
}

function browserPrintAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.print === "function";
}

function profileFor(kind: PrinterKind, settings: StoreSettings): DeviceProfile {
  return settings.hardware[KIND_TO_KEY[kind]];
}

export function isTransportUnsupported(transport: DeviceTransport, kind: PrinterKind): boolean {
  if (transport === "usb") {
    if (kind === "scanner") {
      return false;
    }
    return !usbSupported();
  }
  if (transport === "bluetooth") {
    return !bluetoothSupported();
  }
  if (transport === "browser") {
    if (kind === "drawer") {
      return true;
    }
    if (kind === "invoice" || kind === "label") {
      return !browserPrintAvailable();
    }
    return false;
  }
  return false;
}

export function resolveDeviceStatus(profile: DeviceProfile, kind: PrinterKind): DeviceLinkStatus {
  if (isTransportUnsupported(profile.transport, kind)) {
    return "unsupported";
  }
  if (!profile.enabled) {
    return "pending";
  }
  return profile.last_status;
}

function defaultDetail(profile: DeviceProfile, kind: PrinterKind): string {
  if (!profile.enabled) {
    return "الجهاز غير مفعّل في الإعدادات.";
  }
  if (profile.last_error) {
    return profile.last_error;
  }
  if (profile.transport === "usb") {
    return profile.usb.productName || profile.usb.vendorId != null
      ? "جهاز USB مصرّح به. اضغط اختبار للتأكيد."
      : "اربط الجهاز عبر USB ثم اختبر الاتصال.";
  }
  if (profile.transport === "bluetooth") {
    return profile.bluetooth.name || profile.bluetooth.id ? "جهاز Bluetooth محفوظ. اضغط اختبار للتأكيد." : "اربط الجهاز عبر Bluetooth ثم اختبر الاتصال.";
  }
  if (profile.transport === "bridge") {
    return profile.bridge_url ? "عنوان الجسر جاهز. اضغط طباعة اختبار للتحقق." : "أدخل عنوان الجسر المحلي ثم اختبر.";
  }
  if (kind === "scanner") {
    return "الماسح يعمل عادة كلوحة مفاتيح. امسحه في حقل البحث للتحقق.";
  }
  if (kind === "drawer") {
    return "درج النقود لا يُفتح من طباعة المتصفح. استخدم USB أو الجسر.";
  }
  return "طباعة المتصفح متاحة. استخدم طباعة اختبار لفتح المعاينة.";
}

function probeFromProfile(kind: PrinterKind, profile: DeviceProfile, checked_at: string): PrinterProbe {
  const unsupported = isTransportUnsupported(profile.transport, kind);
  const status: DeviceLinkStatus = !profile.enabled
    ? "pending"
    : unsupported
      ? "unsupported"
      : profile.last_status;
  return {
    kind,
    title: PRINTER_TITLES[kind],
    status,
    via: profile.enabled ? profile.transport : "none",
    checked_at,
    detail: unsupported ? BROWSER_UNSUPPORTED_AR : defaultDetail(profile, kind),
  };
}

export async function probePrinters(settings: StoreSettings): Promise<PrinterProbe[]> {
  const checked_at = new Date().toISOString();
  const kinds: PrinterKind[] = ["invoice", "label", "scanner", "drawer"];
  const rows = kinds.map((kind) => probeFromProfile(kind, profileFor(kind, settings), checked_at));
  return writePrinterStatus(rows);
}

function stamp(
  profile: DeviceProfile,
  status: DeviceLinkStatus,
  error: string | null = null,
  extra: Partial<DeviceProfile> = {},
): DeviceProfile {
  return {
    ...profile,
    ...extra,
    last_status: status,
    last_error: error,
    last_checked_at: new Date().toISOString(),
  };
}

export async function testDeviceConnection(
  kind: PrinterKind,
  settings: StoreSettings,
): Promise<{ profile: DeviceProfile; notice: string }> {
  const key = KIND_TO_KEY[kind];
  const profile = settings.hardware[key];
  const transport = profile.transport;

  if (!profile.enabled) {
    return { profile: stamp(profile, "pending", "الجهاز غير مفعّل."), notice: "فعّل الجهاز أولاً ثم أعد الاختبار." };
  }

  if (isTransportUnsupported(transport, kind)) {
    return { profile: stamp(profile, "unsupported", BROWSER_UNSUPPORTED_AR), notice: BROWSER_UNSUPPORTED_AR };
  }

  if (transport === "usb") {
    if (kind === "scanner") {
      const result = await verifyUsbDevice(profile.usb);
      if ("ok" in result) {
        return {
          profile: stamp(profile, "verified", null, { usb: result.usb }),
          notice: isH600Label(profile.name) || isH600Label(profile.usb.productName)
            ? "ماسح باركود H600 (USB) جاهز."
            : `تم تأكيد اتصال USB لـ${PRINTER_TITLES[kind]}.`,
        };
      }
      return {
        profile: stamp(profile, "verified"),
        notice:
          isH600Label(profile.name) || isH600Label(profile.usb.productName)
            ? "ماسح باركود H600 جاهز كلوحة مفاتيح USB."
            : "الماسح يعمل كلوحة مفاتيح USB. امسح باركود تجربة في نقطة البيع للتأكد.",
      };
    }
    const result = await verifyUsbDevice(profile.usb);
    if ("unsupported" in result) {
      return { profile: stamp(profile, "unsupported", result.message), notice: result.message };
    }
    if ("error" in result) {
      return { profile: stamp(profile, "disconnected", result.error), notice: result.error };
    }
    return {
      profile: stamp(profile, "verified", null, { usb: result.usb }),
      notice: `تم تأكيد اتصال USB لـ${PRINTER_TITLES[kind]}.`,
    };
  }

  if (transport === "bluetooth") {
    const result = await verifyBluetoothDevice(profile.bluetooth);
    if ("unsupported" in result) {
      return { profile: stamp(profile, "unsupported", result.message), notice: result.message };
    }
    if ("error" in result) {
      return { profile: stamp(profile, "disconnected", result.error), notice: result.error };
    }
    return {
      profile: stamp(profile, "verified", null, { bluetooth: result.bluetooth }),
      notice: `تم تأكيد اتصال Bluetooth لـ${PRINTER_TITLES[kind]}.`,
    };
  }

  if (transport === "bridge") {
    const result = await sendBridgeTest(profile.bridge_url, kind, settings);
    if ("error" in result) {
      if (kind === "invoice" || kind === "label") {
        const printed = testPrint(kind, settings);
        if ("ok" in printed) {
          return {
            profile: stamp(profile, "pending", result.error),
            notice: `${result.error} فُتحت معاينة الطباعة في المتصفح كبديل.`,
          };
        }
      }
      return { profile: stamp(profile, "disconnected", result.error), notice: result.error };
    }
    return { profile: stamp(profile, "verified"), notice: `أُرسل اختبار عبر الجسر المحلي إلى ${PRINTER_TITLES[kind]}.` };
  }

  if (kind === "invoice" || kind === "label") {
    const printed = testPrint(kind, settings);
    if ("error" in printed) {
      return { profile: stamp(profile, "disconnected", printed.error), notice: printed.error };
    }
    return {
      profile: stamp(profile, "pending"),
      notice: "فُتحت معاينة الطباعة في المتصفح. أكمل الحوار للتحقق اليدوي — المتصفح لا يؤكد الطابعة الفعلية.",
    };
  }

  if (kind === "scanner") {
    return {
      profile: stamp(profile, "verified"),
      notice: "الماسح يعمل كلوحة مفاتيح USB. امسح باركود تجربة في نقطة البيع للتأكد.",
    };
  }

  return {
    profile: stamp(profile, "unsupported", "درج النقود لا يُفتح من طباعة المتصفح."),
    notice: "اختر USB أو الجسر المحلي لفتح درج النقود.",
  };
}

export async function testPrinterConnection(
  kind: PrinterKind,
  settings: StoreSettings,
): Promise<{ probes: PrinterProbe[]; notice: string }> {
  const tested = await testDeviceConnection(kind, settings);
  const next: StoreSettings = {
    ...settings,
    hardware: {
      ...settings.hardware,
      [KIND_TO_KEY[kind]]:
        KIND_TO_KEY[kind] === "cash_drawer"
          ? { ...settings.hardware.cash_drawer, ...tested.profile }
          : tested.profile,
    },
  };
  return { probes: await probePrinters(next), notice: tested.notice };
}
