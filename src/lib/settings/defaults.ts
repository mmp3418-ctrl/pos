import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";

import type { DeviceProfile, HardwareSettings, InvoiceSettings, OrganizationSettings, StoreSettings } from "@/lib/settings/types";

export function emptyUsbPairing() {
  return { vendorId: null, productId: null, productName: "", serialNumber: "" };
}

export function emptyBluetoothPairing() {
  return { id: "", name: "", status: "pending" };
}

export function defaultDevice(name: string, enabled: boolean, transport: DeviceProfile["transport"] = "browser"): DeviceProfile {
  return {
    name,
    enabled,
    transport,
    bridge_url: "",
    usb: emptyUsbPairing(),
    bluetooth: emptyBluetoothPairing(),
    last_status: "pending",
    last_error: null,
    last_checked_at: null,
  };
}

export function defaultOrganization(): OrganizationSettings {
  return {
    store_name: DEFAULT_STORE_NAME,
    phone: "",
    address: "",
    tax_number: "",
    currency: "LYD",
  };
}

export function defaultHardware(): HardwareSettings {
  return {
    invoice_printer: defaultDevice("طابعة فواتير حرارية 80مم", true, "browser"),
    label_printer: defaultDevice("Xprinter XP-246B", false, "usb"),
    barcode_scanner: defaultDevice("ماسح باركود USB", true, "usb"),
    cash_drawer: { ...defaultDevice("درج النقود", false, "usb"), open_on_cash_sale: true },
    silent_print: false,
    scanner_mode: "hid_keyboard",
  };
}

export function defaultInvoice(): InvoiceSettings {
  return {
    header_text: DEFAULT_STORE_NAME,
    footer_text: "شكراً لزيارتكم",
    show_tax: false,
    show_note: true,
    auto_print_after_sale: false,
    paper_size: "80mm",
  };
}

export function defaultStoreSettings(): StoreSettings {
  return {
    organization: defaultOrganization(),
    hardware: defaultHardware(),
    invoice: defaultInvoice(),
    updated_at: new Date(0).toISOString(),
  };
}
