import { resolveStoreName } from "@/lib/branding";
import { defaultStoreSettings, emptyBluetoothPairing, emptyUsbPairing } from "@/lib/settings/defaults";
import { ALL_PAGE_KEYS, normalizePermissions, type PageKey } from "@/lib/settings/permissions";
import type {
  BluetoothPairing,
  CurrencyCode,
  DeviceLinkStatus,
  DeviceProfile,
  DeviceTransport,
  HardwareSettings,
  InvoiceSettings,
  OrganizationSettings,
  PaperSize,
  ScannerCaptureMode,
  StaffUser,
  StoreSettings,
  UsbPairing,
} from "@/lib/settings/types";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function asBool(value: unknown, fallback: boolean): boolean {
  if (value === true || value === "true" || value === "t" || value === 1 || value === "1") {
    return true;
  }
  if (value === false || value === "false" || value === "f" || value === 0 || value === "0") {
    return false;
  }
  return fallback;
}

function asCurrency(value: unknown, fallback: CurrencyCode): CurrencyCode {
  return value === "USD" || value === "EUR" || value === "LYD" ? value : fallback;
}

function asPaper(value: unknown, fallback: PaperSize): PaperSize {
  const raw = typeof value === "number" ? String(value) : asText(value).toLowerCase();
  if (raw === "a4" || raw === "210" || raw === "210mm") {
    return "A4";
  }
  if (raw === "58" || raw === "58mm") {
    return "58mm";
  }
  if (raw === "80" || raw === "80mm") {
    return "80mm";
  }
  return fallback;
}

function asInteger(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) {
    return value;
  }
  if (typeof value === "string" && /^\d+$/.test(value.trim())) {
    return Number.parseInt(value.trim(), 10);
  }
  return null;
}

function asTransport(value: unknown, fallback: DeviceTransport): DeviceTransport {
  return value === "usb" || value === "bluetooth" || value === "bridge" || value === "browser" ? value : fallback;
}

function asScannerMode(value: unknown, fallback: ScannerCaptureMode): ScannerCaptureMode {
  return value === "hid_keyboard" || value === "serial_com" || value === "agent_usb" ? value : fallback;
}

function asLinkStatus(value: unknown, fallback: DeviceLinkStatus): DeviceLinkStatus {
  return value === "verified" || value === "disconnected" || value === "unsupported" || value === "pending" ? value : fallback;
}

function asUsb(value: unknown, fallback: UsbPairing = emptyUsbPairing()): UsbPairing {
  const body = asRecord(value);
  return {
    vendorId: asInteger(body?.vendorId ?? body?.vendor_id) ?? fallback.vendorId,
    productId: asInteger(body?.productId ?? body?.product_id) ?? fallback.productId,
    productName: asText(body?.productName ?? body?.product_name) || fallback.productName,
    serialNumber: asText(body?.serialNumber ?? body?.serial_number) || fallback.serialNumber,
  };
}

function asBluetooth(value: unknown, fallback: BluetoothPairing = emptyBluetoothPairing()): BluetoothPairing {
  const body = asRecord(value);
  return {
    id: asText(body?.id) || fallback.id,
    name: asText(body?.name) || fallback.name,
    status: asText(body?.status) || fallback.status,
  };
}

function asDevice(value: unknown, fallback: DeviceProfile): DeviceProfile {
  const body = asRecord(value);
  return {
    name: asText(body?.name) || fallback.name,
    enabled: asBool(body?.enabled ?? body?.is_enabled, fallback.enabled),
    transport: asTransport(body?.transport ?? body?.connection_mode, fallback.transport),
    bridge_url: asText(body?.bridge_url ?? body?.bridgeUrl) || fallback.bridge_url,
    usb: asUsb(body?.usb, fallback.usb),
    bluetooth: asBluetooth(body?.bluetooth, fallback.bluetooth),
    last_status: asLinkStatus(body?.last_status ?? body?.status, fallback.last_status),
    last_error: body && "last_error" in body ? asText(body.last_error) || null : fallback.last_error,
    last_checked_at: asText(body?.last_checked_at) || fallback.last_checked_at,
  };
}

export function mergeSettings(base: StoreSettings, patch: Partial<StoreSettings>): StoreSettings {
  return {
    organization: { ...base.organization, ...patch.organization },
    hardware: {
      ...base.hardware,
      ...patch.hardware,
      invoice_printer: { ...base.hardware.invoice_printer, ...patch.hardware?.invoice_printer },
      label_printer: { ...base.hardware.label_printer, ...patch.hardware?.label_printer },
      barcode_scanner: { ...base.hardware.barcode_scanner, ...patch.hardware?.barcode_scanner },
      cash_drawer: { ...base.hardware.cash_drawer, ...patch.hardware?.cash_drawer },
    },
    invoice: { ...base.invoice, ...patch.invoice },
    updated_at: patch.updated_at || base.updated_at,
  };
}

export function mapOrganization(row: Record<string, unknown>, fallback: OrganizationSettings): OrganizationSettings {
  const nested = asRecord(row.organization) ?? {};
  return {
    store_name: resolveStoreName(asText(nested.store_name) || asText(row.store_name) || asText(row.name) || fallback.store_name),
    phone: asText(nested.phone) || asText(row.phone) || asText(row.phone_number) || fallback.phone,
    address: asText(nested.address) || asText(row.address) || fallback.address,
    tax_number: asText(nested.tax_number) || asText(row.tax_number) || asText(row.tax_id) || asText(row.vat_number) || fallback.tax_number,
    currency: asCurrency(nested.currency ?? row.currency, fallback.currency),
  };
}

export function mapHardware(row: Record<string, unknown>, fallback: HardwareSettings): HardwareSettings {
  const nested = {
    ...(asRecord(row.printers) ?? {}),
    ...(asRecord(row.hardware_settings) ?? {}),
    ...(asRecord(row.hardware) ?? {}),
  };
  const drawer = asRecord(nested.cash_drawer);
  return {
    invoice_printer: asDevice(nested.invoice_printer ?? nested.receipt_printer, fallback.invoice_printer),
    label_printer: asDevice(nested.label_printer, fallback.label_printer),
    barcode_scanner: asDevice(nested.barcode_scanner ?? nested.scanner, fallback.barcode_scanner),
    cash_drawer: {
      ...asDevice(nested.cash_drawer, fallback.cash_drawer),
      open_on_cash_sale: asBool(drawer?.open_on_cash_sale ?? nested.open_cash_drawer, fallback.cash_drawer.open_on_cash_sale),
    },
    silent_print: asBool(nested.silent_print ?? row.silent_print, fallback.silent_print),
    scanner_mode: asScannerMode(nested.scanner_mode ?? nested.capture_mode ?? row.scanner_mode, fallback.scanner_mode),
  };
}

export function mapInvoice(row: Record<string, unknown>, fallback: InvoiceSettings): InvoiceSettings {
  const nested = {
    ...(asRecord(row.invoice_settings) ?? {}),
    ...(asRecord(row.invoice) ?? {}),
  };
  return {
    header_text: asText(nested.header_text ?? row.header_text ?? row.invoice_header) || fallback.header_text,
    footer_text: asText(nested.footer_text ?? row.footer_text ?? row.invoice_footer) || fallback.footer_text,
    show_tax: asBool(nested.show_tax ?? row.show_tax, fallback.show_tax),
    show_note: asBool(nested.show_note ?? nested.show_wholesale_note ?? row.show_note ?? row.show_wholesale_note, fallback.show_note),
    auto_print_after_sale: asBool(nested.auto_print_after_sale ?? row.auto_print_after_sale, fallback.auto_print_after_sale),
    paper_size: asPaper(nested.paper_size ?? nested.paper_width ?? nested.paper ?? row.paper_size ?? row.paper_width, fallback.paper_size),
  };
}

export function mapStoreSettingsRow(row: unknown, current = defaultStoreSettings()): StoreSettings {
  const body = asRecord(row) ?? {};
  const nested = asRecord(body.settings) ?? asRecord(body.payload) ?? asRecord(body.data) ?? {};
  const source = { ...body, ...nested };
  return mergeSettings(current, {
    organization: mapOrganization(source, current.organization),
    hardware: mapHardware(source, current.hardware),
    invoice: mapInvoice(source, current.invoice),
    updated_at: asText(source.updated_at) || asText(body.updated_at) || new Date().toISOString(),
  });
}

export function settingsPayload(settings: StoreSettings) {
  const org = settings.organization;
  return {
    store_name: org.store_name,
    name: org.store_name,
    phone: org.phone,
    address: org.address,
    tax_number: org.tax_number,
    currency: org.currency,
    organization: org,
    hardware: settings.hardware,
    printers: settings.hardware,
    invoice: settings.invoice,
    invoice_settings: {
      ...settings.invoice,
      show_wholesale_note: settings.invoice.show_note,
      paper_width: settings.invoice.paper_size,
    },
    hardware_settings: {
      ...settings.hardware,
      receipt_printer: settings.hardware.invoice_printer,
      scanner_mode: settings.hardware.scanner_mode,
    },
    scanner_mode: settings.hardware.scanner_mode,
    header_text: settings.invoice.header_text,
    footer_text: settings.invoice.footer_text,
    show_tax: settings.invoice.show_tax,
    show_note: settings.invoice.show_note,
    show_wholesale_note: settings.invoice.show_note,
    auto_print_after_sale: settings.invoice.auto_print_after_sale,
    paper_size: settings.invoice.paper_size,
    paper_width: settings.invoice.paper_size,
    silent_print: settings.hardware.silent_print,
    updated_at: settings.updated_at,
  };
}

export function mapStaffUser(row: unknown): StaffUser | null {
  const body = asRecord(row);
  if (!body) {
    return null;
  }
  const id = asText(body.id) || asText(body.user_id);
  const username = asText(body.username);
  if (!id || !username) {
    return null;
  }
  const role = body.role === "cashier" ? "cashier" : "admin";
  const permissions = normalizePermissions(body.permissions ?? body.pages ?? body.allowed_pages, role);
  return {
    id,
    username,
    full_name: asText(body.full_name) || asText(body.display_name) || username,
    role,
    is_active: asBool(body.is_active ?? body.active, true),
    permissions: permissions.length ? permissions : role === "admin" ? [...ALL_PAGE_KEYS] : (["pos"] as PageKey[]),
    sync_status: "synced",
    last_error: null,
  };
}
