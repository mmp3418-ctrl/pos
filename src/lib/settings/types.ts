import type { PageKey, StaffRole } from "@/lib/settings/permissions";

export type { PageKey, StaffRole };

export const CURRENCY_OPTIONS = [
  { value: "LYD", label: "دينار ليبي" },
  { value: "USD", label: "دولار أمريكي" },
  { value: "EUR", label: "يورو" },
] as const;

export type CurrencyCode = (typeof CURRENCY_OPTIONS)[number]["value"];

export type PaperSize = "80mm" | "58mm" | "A4";

export type OrganizationSettings = {
  store_name: string;
  phone: string;
  address: string;
  tax_number: string;
  currency: CurrencyCode;
};

export type DeviceTransport = "usb" | "bluetooth" | "bridge" | "browser";

export const SCANNER_CAPTURE_MODES = ["hid_keyboard", "serial_com", "agent_usb"] as const;

export type ScannerCaptureMode = (typeof SCANNER_CAPTURE_MODES)[number];

export type DeviceLinkStatus = "verified" | "disconnected" | "unsupported" | "pending";

export type UsbPairing = {
  vendorId: number | null;
  productId: number | null;
  productName: string;
  serialNumber: string;
};

export type BluetoothPairing = {
  id: string;
  name: string;
  status: string;
};

export type DeviceProfile = {
  name: string;
  enabled: boolean;
  transport: DeviceTransport;
  bridge_url: string;
  usb: UsbPairing;
  bluetooth: BluetoothPairing;
  last_status: DeviceLinkStatus;
  last_error: string | null;
  last_checked_at: string | null;
};

export type HardwareSettings = {
  invoice_printer: DeviceProfile;
  label_printer: DeviceProfile;
  barcode_scanner: DeviceProfile;
  cash_drawer: DeviceProfile & { open_on_cash_sale: boolean };
  silent_print: boolean;
  scanner_mode: ScannerCaptureMode;
};

export type HardwareDeviceKey = "invoice_printer" | "label_printer" | "barcode_scanner" | "cash_drawer";

export type InvoiceSettings = {
  header_text: string;
  footer_text: string;
  show_tax: boolean;
  show_note: boolean;
  auto_print_after_sale: boolean;
  paper_size: PaperSize;
};

export type StoreSettings = {
  organization: OrganizationSettings;
  hardware: HardwareSettings;
  invoice: InvoiceSettings;
  updated_at: string;
};

export type StaffUser = {
  id: string;
  username: string;
  full_name: string;
  role: StaffRole;
  is_active: boolean;
  permissions: PageKey[];
  sync_status: "pending" | "syncing" | "synced" | "failed";
  last_error: string | null;
};

export type SettingsTab = "organization" | "hardware" | "invoice" | "users";
