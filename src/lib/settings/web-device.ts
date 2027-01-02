import type { BluetoothPairing, UsbPairing } from "@/lib/settings/types";

export const BROWSER_UNSUPPORTED_AR = "غير مدعوم على هذا المتصفح";

type UsbEndpointLike = {
  endpointNumber: number;
  direction: string;
  type: string;
};

type UsbInterfaceLike = {
  interfaceNumber: number;
  claimed?: boolean;
  alternates: Array<{ endpoints: UsbEndpointLike[] }>;
};

type UsbDeviceLike = {
  vendorId: number;
  productId: number;
  productName?: string;
  serialNumber?: string;
  opened?: boolean;
  configuration?: { interfaces: UsbInterfaceLike[] } | null;
  open?: () => Promise<void>;
  close?: () => Promise<void>;
  selectConfiguration?: (value: number) => Promise<void>;
  claimInterface?: (value: number) => Promise<void>;
  releaseInterface?: (value: number) => Promise<void>;
  transferOut?: (endpointNumber: number, data: Uint8Array) => Promise<{ status?: string }>;
};

type UsbApi = {
  requestDevice: (options: { filters: Array<Record<string, number>> }) => Promise<UsbDeviceLike>;
  getDevices: () => Promise<UsbDeviceLike[]>;
};

type BluetoothCharacteristicLike = {
  properties?: { write?: boolean; writeWithoutResponse?: boolean };
  writeValue?: (value: Uint8Array) => Promise<void>;
  writeValueWithoutResponse?: (value: Uint8Array) => Promise<void>;
};

type BluetoothServiceLike = {
  getCharacteristics?: () => Promise<BluetoothCharacteristicLike[]>;
};

type BluetoothGattLike = {
  connected: boolean;
  connect: () => Promise<unknown>;
  disconnect: () => void;
  getPrimaryService?: (service: string) => Promise<BluetoothServiceLike>;
  getPrimaryServices?: () => Promise<BluetoothServiceLike[]>;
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

function chunkBytes(bytes: Uint8Array, size: number): Uint8Array[] {
  const chunks: Uint8Array[] = [];
  for (let index = 0; index < bytes.length; index += size) {
    chunks.push(bytes.subarray(index, index + size));
  }
  return chunks;
}

export async function sendUsbBytes(saved: UsbPairing, bytes: Uint8Array): Promise<{ ok: true } | { error: string }> {
  const api = readUsbApi();
  if (!api) {
    return { error: BROWSER_UNSUPPORTED_AR };
  }
  if (saved.vendorId == null || saved.productId == null) {
    return { error: "لم يُربط جهاز USB بعد." };
  }
  try {
    const devices = await api.getDevices();
    const match = devices.find((device) => matchesUsb(saved, device));
    if (!match) {
      return { error: "طابعة USB غير متصلة." };
    }
    if (typeof match.open === "function" && !match.opened) {
      await match.open();
    }
    if (!match.configuration && typeof match.selectConfiguration === "function") {
      await match.selectConfiguration(1);
    }
    const interfaces = match.configuration?.interfaces ?? [];
    let claimed: number | null = null;
    let endpoint: number | null = null;
    for (const iface of interfaces) {
      const out = iface.alternates[0]?.endpoints.find((item) => item.direction === "out" && (item.type === "bulk" || item.type === "interrupt"));
      if (!out || typeof match.claimInterface !== "function" || typeof match.transferOut !== "function") {
        continue;
      }
      try {
        await match.claimInterface(iface.interfaceNumber);
        claimed = iface.interfaceNumber;
        endpoint = out.endpointNumber;
        break;
      } catch (error) {
        console.warn("usb claimInterface failed", error);
      }
    }
    if (claimed == null || endpoint == null || typeof match.transferOut !== "function") {
      if (typeof match.close === "function" && match.opened) {
        await match.close();
      }
      return { error: "تعذر إرسال بيانات ESC/POS عبر USB." };
    }
    try {
      for (const chunk of chunkBytes(bytes, 512)) {
        await match.transferOut(endpoint, chunk);
      }
      return { ok: true };
    } finally {
      if (typeof match.releaseInterface === "function") {
        try {
          await match.releaseInterface(claimed);
        } catch (error) {
          console.warn("usb releaseInterface failed", error);
        }
      }
      if (typeof match.close === "function" && match.opened) {
        try {
          await match.close();
        } catch (error) {
          console.warn("usb close after print failed", error);
        }
      }
    }
  } catch (error) {
    return { error: usbErrorMessage(error) };
  }
}

async function writeBluetoothCharacteristic(characteristic: BluetoothCharacteristicLike, bytes: Uint8Array): Promise<boolean> {
  const chunks = chunkBytes(bytes, 180);
  try {
    for (const chunk of chunks) {
      if (characteristic.properties?.writeWithoutResponse && characteristic.writeValueWithoutResponse) {
        await characteristic.writeValueWithoutResponse(chunk);
      } else if (characteristic.writeValue) {
        await characteristic.writeValue(chunk);
      } else {
        return false;
      }
    }
    return true;
  } catch (error) {
    console.warn("bluetooth write failed", error);
    return false;
  }
}

export async function sendBluetoothBytes(saved: BluetoothPairing, bytes: Uint8Array): Promise<{ ok: true } | { error: string }> {
  const api = readBluetoothApi();
  if (!api) {
    return { error: BROWSER_UNSUPPORTED_AR };
  }
  if (!saved.id) {
    return { error: "لم يُربط جهاز Bluetooth بعد." };
  }
  if (typeof api.getDevices !== "function") {
    return { error: "هذا المتصفح لا يعيد أجهزة Bluetooth المرتبطة سابقاً." };
  }
  try {
    const devices = await api.getDevices();
    const match = devices.find((device) => device.id === saved.id);
    if (!match?.gatt) {
      return { error: "طابعة Bluetooth غير متصلة." };
    }
    if (!match.gatt.connected) {
      await match.gatt.connect();
    }
    const services: BluetoothServiceLike[] = [];
    if (match.gatt.getPrimaryServices) {
      try {
        services.push(...(await match.gatt.getPrimaryServices()));
      } catch (error) {
        console.warn("bluetooth getPrimaryServices failed", error);
      }
    }
    if (services.length === 0 && match.gatt.getPrimaryService) {
      for (const uuid of BLE_OPTIONAL_SERVICES) {
        try {
          services.push(await match.gatt.getPrimaryService(uuid));
        } catch {
          continue;
        }
      }
    }
    for (const service of services) {
      const characteristics = service.getCharacteristics ? await service.getCharacteristics() : [];
      for (const characteristic of characteristics) {
        const writable = characteristic.properties?.write || characteristic.properties?.writeWithoutResponse || Boolean(characteristic.writeValue);
        if (!writable) {
          continue;
        }
        if (await writeBluetoothCharacteristic(characteristic, bytes)) {
          return { ok: true };
        }
      }
    }
    return { error: "تعذر إرسال بيانات ESC/POS عبر Bluetooth." };
  } catch (error) {
    return { error: bluetoothErrorMessage(error) };
  }
}
