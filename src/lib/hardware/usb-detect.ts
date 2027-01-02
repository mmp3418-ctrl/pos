export type DetectedUsbSource = "agent" | "webusb" | "webhid" | "webserial";

export type DetectedUsbDevice = {
  source: DetectedUsbSource;
  name: string;
  vendorId: number | null;
  productId: number | null;
  productName: string;
  serialNumber: string;
  raw: string;
};

export type UsbScanResult = {
  devices: DetectedUsbDevice[];
  h600: DetectedUsbDevice | null;
};

const AGENT_TIMEOUT_MS = 2_000;
const DEFAULT_AGENT = "http://127.0.0.1:9100";

export function isH600Label(value: string): boolean {
  const blob = value.toLowerCase().split("：").join(":");
  return blob.includes("h600") || blob.includes("2d scanning platform") || blob.includes("scanning platform");
}

export function isH600Device(device: Pick<DetectedUsbDevice, "name" | "productName" | "raw">): boolean {
  return isH600Label(`${device.name} ${device.productName} ${device.raw}`);
}

export function agentOrigin(bridgeUrl = ""): string {
  const trimmed = bridgeUrl.trim();
  if (trimmed) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost") {
        return `${parsed.protocol}//${parsed.hostname}${parsed.port ? `:${parsed.port}` : ""}`;
      }
    } catch {
      return DEFAULT_AGENT;
    }
  }
  return DEFAULT_AGENT;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function asInt(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    return Number.parseInt(value.trim(), 10);
  }
  return null;
}

function rowToDevice(row: unknown, source: DetectedUsbSource): DetectedUsbDevice | null {
  if (typeof row === "string") {
    const name = row.trim();
    return name ? { source, name, vendorId: null, productId: null, productName: name, serialNumber: "", raw: name } : null;
  }
  const body = asRecord(row);
  if (!body) {
    return null;
  }
  const productName = asText(body.productName ?? body.product_name ?? body.model ?? body.title);
  const name = asText(body.name ?? body.device ?? body.device_name ?? productName);
  if (!name && !productName) {
    return null;
  }
  const raw = asText(body.raw ?? body.description ?? `${name} ${productName}`);
  return {
    source,
    name: name || productName,
    vendorId: asInt(body.vendorId ?? body.vendor_id ?? body.vid),
    productId: asInt(body.productId ?? body.product_id ?? body.pid),
    productName: productName || name,
    serialNumber: asText(body.serialNumber ?? body.serial_number ?? body.serial),
    raw,
  };
}

function parseAgentPayload(payload: unknown): DetectedUsbDevice[] {
  if (Array.isArray(payload)) {
    return payload.map((row) => rowToDevice(row, "agent")).filter((row): row is DetectedUsbDevice => Boolean(row));
  }
  const body = asRecord(payload);
  if (!body) {
    return [];
  }
  const list = body.devices ?? body.printers ?? body.usb ?? body.data ?? body.items ?? body.hardware;
  if (Array.isArray(list)) {
    return list.map((row) => rowToDevice(row, "agent")).filter((row): row is DetectedUsbDevice => Boolean(row));
  }
  const single = rowToDevice(body, "agent");
  return single ? [single] : [];
}

async function fetchAgentList(base: string, path: string): Promise<DetectedUsbDevice[]> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), AGENT_TIMEOUT_MS);
  try {
    const response = await fetch(`${base}${path}`, { method: "GET", signal: controller.signal, cache: "no-store" });
    if (!response.ok) {
      return [];
    }
    return parseAgentPayload(await response.json());
  } catch {
    return [];
  } finally {
    window.clearTimeout(timer);
  }
}

async function listWebUsb(): Promise<DetectedUsbDevice[]> {
  const usb = (navigator as Navigator & { usb?: { getDevices?: () => Promise<Array<{ productName?: string; vendorId?: number; productId?: number; serialNumber?: string }>> } }).usb;
  if (!usb?.getDevices) {
    return [];
  }
  try {
    const devices = await usb.getDevices();
    return devices
      .map((device) =>
        rowToDevice(
          {
            name: device.productName,
            productName: device.productName,
            vendorId: device.vendorId,
            productId: device.productId,
            serialNumber: device.serialNumber,
          },
          "webusb",
        ),
      )
      .filter((row): row is DetectedUsbDevice => Boolean(row));
  } catch {
    return [];
  }
}

async function listWebHid(): Promise<DetectedUsbDevice[]> {
  const hid = (navigator as Navigator & { hid?: { getDevices?: () => Promise<Array<{ productName?: string; vendorId?: number; productId?: number }>> } }).hid;
  if (!hid?.getDevices) {
    return [];
  }
  try {
    const devices = await hid.getDevices();
    return devices
      .map((device) =>
        rowToDevice(
          {
            name: device.productName,
            productName: device.productName,
            vendorId: device.vendorId,
            productId: device.productId,
          },
          "webhid",
        ),
      )
      .filter((row): row is DetectedUsbDevice => Boolean(row));
  } catch {
    return [];
  }
}

async function listWebSerial(): Promise<DetectedUsbDevice[]> {
  const serial = (navigator as Navigator & { serial?: { getPorts?: () => Promise<Array<{ getInfo?: () => { usbVendorId?: number; usbProductId?: number } }>> } }).serial;
  if (!serial?.getPorts) {
    return [];
  }
  try {
    const ports = await serial.getPorts();
    return ports
      .map((port) => {
        const info = port.getInfo?.() ?? {};
        return rowToDevice(
          {
            name: info.usbVendorId != null ? `COM VID ${info.usbVendorId}` : "منفذ تسلسلي",
            vendorId: info.usbVendorId,
            productId: info.usbProductId,
          },
          "webserial",
        );
      })
      .filter((row): row is DetectedUsbDevice => Boolean(row));
  } catch {
    return [];
  }
}

export const H600_DISPLAY_NAME = "2D Scanning Platform MODEL: H600";
export const H600_READY_BADGE = "ماسح باركود H600 (USB) جاهز";

export async function scanUsbDevices(bridgeUrl = ""): Promise<UsbScanResult> {
  if (typeof window === "undefined") {
    return { devices: [], h600: null };
  }
  const base = agentOrigin(bridgeUrl);
  const [agentUsb, agentPrinters, webusb, webhid, webserial] = await Promise.all([
    fetchAgentList(base, "/usb-devices"),
    fetchAgentList(base, "/printers"),
    listWebUsb(),
    listWebHid(),
    listWebSerial(),
  ]);
  const seen = new Set<string>();
  const devices: DetectedUsbDevice[] = [];
  for (const device of [...agentUsb, ...agentPrinters, ...webusb, ...webhid, ...webserial]) {
    const key = `${device.source}:${device.vendorId}:${device.productId}:${device.serialNumber}:${device.name}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    devices.push(device);
  }
  return { devices, h600: devices.find(isH600Device) ?? null };
}
