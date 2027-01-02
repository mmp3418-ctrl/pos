import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";

import type { HardwareSettings, InvoiceSettings, OrganizationSettings, StoreSettings } from "@/lib/settings/types";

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
    invoice_printer: { name: "طابعة فواتير حرارية 80مم", enabled: true },
    label_printer: { name: "Xprinter XP-246B", enabled: false },
    barcode_scanner: { name: "ماسح باركود USB", enabled: true },
    cash_drawer: { name: "درج النقود", enabled: false, open_on_cash_sale: true },
    silent_print: false,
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
