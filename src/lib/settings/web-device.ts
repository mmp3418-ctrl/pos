import type { BluetoothPairing, UsbPairing } from "@/lib/settings/types";

export const BROWSER_UNSUPPORTED_AR = "غير مدعوم على هذا المتصفح";

type UsbDeviceLike = {
  vendorId: number;
  productId: number;
  productName?: string;
  serialNumber?: string;
  opened?: boolean;
  open?: () => Promise<void>;
  close?: () => Promise<void>;
};

type UsbApi = {
  requestDevice: (options: { filters: Array<Record<string, number>> }) => Promise<UsbDeviceLike>;
  getDevices: () => Promise<UsbDeviceLike[]>;
};

type BluetoothGattLike = {
  connected: boolean;
  connect: () => Promise<unknown>;
  disconnect: () => void;
};

type BluetoothDeviceLike = {
  id: string;
  name?: string;
  gatt?: BluetoothGattLike;
};

type BluetoothApi = {
  requestDevice: (options: { acceptAllDevices?: boolean; optionalServices?: string[] }) => Promise<BluetoothDeviceLike>;
  getDevices?: () => Promise<BluetoothDeviceLike[]>;
};

const USB_VID_FILTERS: Array<Record<string, number>> = [
  { vendorId: 0x0416 },
  { vendorId: 0x0483 },
  { vendorId: 0x04b8 },
  { vendorId: 0x0519 },
  { vendorId: 0x0525 },
  { vendorId: 0x067b },
  { vendorId: 0x0fe6 },
  { vendorId: 0x10c4 },
  { vendorId: 0x1504 },
  { vendorId: 0x1a86 },
  { vendorId: 0x1fc9 },
  { vendorId: 0x20d1 },
  { vendorId: 0x28e9 },
  { vendorId: 0x0403 },
];

const BLE_OPTIONAL_SERVICES = [
  "generic_access",
  "generic_attribute",
  "device_information",
  "battery_service",
  "000018f0-0000-1000-8000-00805f9b34fb",
  "0000ae30-0000-1000-8000-00805f9b34fb",
  "0000ff00-0000-1000-8000-00805f9b34fb",
  "0000ff10-0000-1000-8000-00805f9b34fb",
  "0000ffe0-0000-1000-8000-00805f9b34fb",
  "0000fff0-0000-1000-8000-00805f9b34fb",
  "00001101-0000-1000-8000-00805f9b34fb",
  "49535343-fe7d-4ae5-8fa9-9fafd205e455",
  "e7810a71-73ae-499d-8c15-faa9aef0c3f2",
];

export type UsbPairResult =
  | { ok: true; usb: UsbPairing }
  | { cancelled: true }
  | { unsupported: true; message: string }
  | { error: string };

export type BluetoothPairResult =
  | { ok: true; bluetooth: BluetoothPairing }
  | { cancelled: true }
  | { unsupported: true; message: string }
  | { error: string };

function readUsbApi(): UsbApi | null {
  if (typeof navigator === "undefined") {
    return null;
  }
  const usb = (navigator as Navigator & { usb?: UsbApi }).usb;
  if (!usb || typeof usb.requestDevice !== "function" || typeof usb.getDevices !== "function") {
    return null;
  }
  return usb;
}

function readBluetoothApi(): BluetoothApi | null {
  if (typeof navigator === "undefined") {
    return null;
  }
  const bluetooth = (navigator as Navigator & { bluetooth?: BluetoothApi }).bluetooth;
  if (!bluetooth || typeof bluetooth.requestDevice !== "function") {
    return null;
  }
  return bluetooth;
}

export function usbSupported(): boolean {
  return readUsbApi() !== null;
}

export function bluetoothSupported(): boolean {
  return readBluetoothApi() !== null;
}

function isUserCancel(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }
  const name = "name" in error ? String(error.name) : "";
  const message = "message" in error ? String(error.message).toLowerCase() : "";
  return (
    name === "NotFoundError" ||
    name === "AbortError" ||
    message.includes("cancel") ||
    message.includes("no device selected") ||
    message.includes("chooser")
  );
}

function usbErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (message.includes("hid") || message.includes("protected") || message.includes("access denied")) {
    return "هذا الجهاز محمي أو من نوع HID ولا يسمح هذا المتصفح بالوصول إليه عبر USB.";
  }
  if (message.includes("secure") || message.includes("https")) {
    return "ربط USB يتطلب سياقاً آمناً (HTTPS أو localhost).";
  }
  return "تعذر ربط جهاز USB. تحقق من الكابل ومنح الإذن في نافذة المتصفح.";
}

function bluetoothErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message.toLowerCase() : "";
  if (message.includes("secure") || message.includes("https")) {
    return "ربط Bluetooth يتطلب سياقاً آمناً (HTTPS أو localhost).";
  }
  if (message.includes("unavailable") || message.includes("adapter")) {
    return "محوّل Bluetooth غير متاح على هذا الجهاز.";
  }
  return "تعذر ربط Bluetooth. استخدم متصفحاً داعماً وفعّل البلوتوث ثم أعد المحاولة.";
}

export function snapshotUsb(device: UsbDeviceLike): UsbPairing {
  return {
    vendorId: device.vendorId ?? null,
    productId: device.productId ?? null,
    productName: device.productName?.trim() || "",
    serialNumber: device.serialNumber?.trim() || "",
  };
}

export function snapshotBluetooth(device: BluetoothDeviceLike): BluetoothPairing {
  return {
    id: device.id || "",
    name: device.name?.trim() || "",
    status: device.gatt?.connected ? "connected" : "paired",
  };
}

export function matchesUsb(saved: UsbPairing, live: UsbDeviceLike): boolean {
  if (saved.vendorId == null || saved.productId == null) {
    return false;
  }
  if (saved.vendorId !== live.vendorId || saved.productId !== live.productId) {
    return false;
  }
  if (saved.serialNumber && live.serialNumber && saved.serialNumber !== live.serialNumber) {
    return false;
  }
  return true;
}

export async function listAuthorizedUsb(): Promise<UsbPairing[]> {
  const api = readUsbApi();
  if (!api) {
    return [];
  }
  try {
    const devices = await api.getDevices();
    return devices.map(snapshotUsb);
  } catch (error) {
    console.warn("usb getDevices failed", error);
    return [];
  }
}

export async function requestUsbDevice(): Promise<UsbPairResult> {
  const api = readUsbApi();
  if (!api) {
    return { unsupported: true, message: BROWSER_UNSUPPORTED_AR };
  }
  try {
    const device = await api.requestDevice({ filters: [] });
    return { ok: true, usb: snapshotUsb(device) };
  } catch (error) {
    if (isUserCancel(error)) {
      return { cancelled: true };
    }
    const message = error instanceof Error ? error.message : "";
    if (/filter/i.test(message) || /non-empty/i.test(message)) {
      try {
        const device = await api.requestDevice({ filters: USB_VID_FILTERS });
        return { ok: true, usb: snapshotUsb(device) };
      } catch (retryError) {
        if (isUserCancel(retryError)) {
          return { cancelled: true };
        }
        return { error: usbErrorMessage(retryError) };
      }
    }
    return { error: usbErrorMessage(error) };
  }
}

export async function reconnectUsb(saved: UsbPairing): Promise<
  { matched: UsbPairing } | { missing: true } | { unsupported: true; message: string }
> {
  const api = readUsbApi();
  if (!api) {
    return { unsupported: true, message: BROWSER_UNSUPPORTED_AR };
  }
  if (saved.vendorId == null || saved.productId == null) {
    return { missing: true };
  }
  try {
    const devices = await api.getDevices();
    const match = devices.find((device) => matchesUsb(saved, device));
    return match ? { matched: snapshotUsb(match) } : { missing: true };
  } catch (error) {
    console.warn("usb reconnect failed", error);
    return { missing: true };
  }
}

export async function verifyUsbDevice(saved: UsbPairing): Promise<{ ok: true; usb: UsbPairing } | { unsupported: true; message: string } | { error: string }> {
  const api = readUsbApi();
  if (!api) {
    return { unsupported: true, message: BROWSER_UNSUPPORTED_AR };
  }
  try {
    const devices = await api.getDevices();
    const match = devices.find((device) => matchesUsb(saved, device));
    if (!match) {
      return { error: "الجهاز غير متصل. أعد الربط عبر USB ثم اختبر مرة أخرى." };
    }
    if (typeof match.open === "function" && !match.opened) {
      await match.open();
    }
    if (typeof match.close === "function" && match.opened) {
      try {
        await match.close();
      } catch (error) {
        console.warn("usb close after test failed", error);
      }
    }
    return { ok: true, usb: snapshotUsb(match) };
  } catch (error) {
    return { error: usbErrorMessage(error) };
  }
}

export async function requestBluetoothDevice(): Promise<BluetoothPairResult> {
  const api = readBluetoothApi();
  if (!api) {
    return { unsupported: true, message: BROWSER_UNSUPPORTED_AR };
  }
  try {
    const device = await api.requestDevice({
      acceptAllDevices: true,
      optionalServices: BLE_OPTIONAL_SERVICES,
    });
    return { ok: true, bluetooth: snapshotBluetooth(device) };
  } catch (error) {
    if (isUserCancel(error)) {
      return { cancelled: true };
    }
    return { error: bluetoothErrorMessage(error) };
  }
}

export async function reconnectBluetooth(saved: BluetoothPairing): Promise<
  { matched: BluetoothPairing } | { missing: true } | { unsupported: true; message: string }
> {
  const api = readBluetoothApi();
  if (!api) {
    return { unsupported: true, message: BROWSER_UNSUPPORTED_AR };
  }
  if (!saved.id || typeof api.getDevices !== "function") {
    return { missing: true };
  }
  try {
    const devices = await api.getDevices();
    const match = devices.find((device) => device.id === saved.id);
    return match ? { matched: snapshotBluetooth(match) } : { missing: true };
  } catch (error) {
    console.warn("bluetooth getDevices failed", error);
    return { missing: true };
  }
}

export async function verifyBluetoothDevice(
  saved: BluetoothPairing,
): Promise<{ ok: true; bluetooth: BluetoothPairing } | { unsupported: true; message: string } | { error: string }> {
  const api = readBluetoothApi();
  if (!api) {
    return { unsupported: true, message: BROWSER_UNSUPPORTED_AR };
  }
  try {
    const devices = typeof api.getDevices === "function" ? await api.getDevices() : [];
    const match = devices.find((device) => device.id === saved.id);
    if (!match) {
      return { error: "جهاز Bluetooth غير متاح. أعد الربط ثم اختبر مرة أخرى." };
    }
    if (match.gatt && !match.gatt.connected) {
      await match.gatt.connect();
    }
    const bluetooth = snapshotBluetooth(match);
    if (match.gatt?.connected) {
      try {
        match.gatt.disconnect();
      } catch (error) {
        console.warn("bluetooth disconnect after test failed", error);
      }
    }
    return { ok: true, bluetooth: { ...bluetooth, status: "verified" } };
  } catch (error) {
    return { error: bluetoothErrorMessage(error) };
  }
}

export function formatUsbSummary(usb: UsbPairing): string {
  if (usb.vendorId == null || usb.productId == null) {
    return "لم يُربط جهاز USB بعد.";
  }
  const vid = `0x${usb.vendorId.toString(16).toUpperCase().padStart(4, "0")}`;
  const pid = `0x${usb.productId.toString(16).toUpperCase().padStart(4, "0")}`;
  const name = usb.productName || "جهاز USB";
  return usb.serialNumber ? `${name} · ${vid} / ${pid} · ${usb.serialNumber}` : `${name} · ${vid} / ${pid}`;
}

export function formatBluetoothSummary(bluetooth: BluetoothPairing): string {
  if (!bluetooth.id && !bluetooth.name) {
    return "لم يُربط جهاز Bluetooth بعد.";
  }
  const name = bluetooth.name || "جهاز Bluetooth";
  const status = bluetooth.status ? ` · ${bluetooth.status}` : "";
  return `${name}${status}`;
}
