import { instanceScoped } from "@/lib/instance";
import { buildEscPosReceipt } from "@/lib/hardware/escpos";
import { sendBytesToRole } from "@/lib/hardware/pairing";
import { loadPrintAgentSettings, sendToPrintAgent } from "@/lib/hardware/print-agent";
import { appendHardwareLog } from "@/lib/hardware/storage";
import { formatCurrency, getPaymentMethodLabel } from "@/lib/format";
import type { CompletedReceipt, PosStore } from "@/lib/pos/types";
import { milliToQtyString } from "@/lib/qty";
import type { SaleDetails, SalesStore } from "@/lib/sales/types";
import { kvGet, kvSet } from "@/lib/offline-db";

export type ReceiptStore = Pick<PosStore, "store_name" | "currency_code" | "locale"> & Partial<PosStore>;

export const SILENT_PRINT_STORAGE_KEY = instanceScoped("manzuma.silent-print.v1");
const IDB_KEY = "print.silent-queue";

export type SilentPrintStatus = "printed_local" | "pending_silent_print";

export type SilentPrintJob = {
  id: string;
  invoice_number: string;
  status: SilentPrintStatus;
  receipt: CompletedReceipt;
  store: ReceiptStore;
  updated_at: string;
  error: string | null;
};

type QzApi = {
  websocket?: { connect: () => Promise<void>; isActive?: () => boolean };
  configs?: { create: (printer?: string | null) => unknown };
  print?: (config: unknown, data: unknown[]) => Promise<void>;
};

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  bytes.forEach((value) => {
    binary += String.fromCharCode(value);
  });
  return btoa(binary);
}

export function receiptFromSale(details: SaleDetails): CompletedReceipt {
  return {
    invoice_number: details.sale.invoice_number,
    created_at: details.sale.created_at,
    cashier_name: details.sale.cashier_name,
    customer_name: details.sale.customer_name,
    items: details.items.map((item) => ({
      product_id: item.product_id,
      name: item.name,
      barcode: null,
      unit_price_minor: item.unit_price_minor,
      qty: Number(milliToQtyString(item.qty_milli)),
      line_total_minor: item.line_total_minor,
    })),
    subtotal_minor: details.sale.subtotal_minor,
    discount_minor: details.sale.discount_minor,
    total_minor: details.sale.total_minor,
    paid_minor: details.sale.paid_minor,
    tendered_minor: details.sale.paid_minor,
    change_minor: 0,
    remaining_minor: details.sale.remaining_minor,
    payment_method: details.sale.payment_method,
  };
}

export function receiptPrintLines(receipt: CompletedReceipt, store: ReceiptStore): string[] {
  const money = (minor: number) => formatCurrency(minor, store.currency_code, store.locale);
  return [
    store.store_name,
    receipt.invoice_number,
    receipt.cashier_name,
    getPaymentMethodLabel(receipt.payment_method),
    ...receipt.items.map((item) => `${item.name} × ${item.qty}`),
    money(receipt.total_minor),
  ];
}

function readJobs(): SilentPrintJob[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(SILENT_PRINT_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? (parsed as SilentPrintJob[]) : [];
  } catch (error) {
    console.warn("silent print queue unreadable", error);
    return [];
  }
}

async function writeJobs(jobs: SilentPrintJob[]): Promise<void> {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SILENT_PRINT_STORAGE_KEY, JSON.stringify(jobs.slice(-40)));
    } catch (error) {
      console.warn("silent print queue could not use localStorage", error);
    }
  }
  await kvSet(IDB_KEY, jobs.slice(-40));
}

export async function loadSilentPrintJobs(): Promise<SilentPrintJob[]> {
  const local = readJobs();
  if (local.length > 0) {
    return local;
  }
  const stored = await kvGet<SilentPrintJob[]>(IDB_KEY);
  return Array.isArray(stored) ? stored : [];
}

async function upsertJob(job: SilentPrintJob): Promise<void> {
  const jobs = (await loadSilentPrintJobs()).filter((item) => item.id !== job.id);
  jobs.push(job);
  await writeJobs(jobs);
}

async function sendViaQz(lines: string[], bytes: Uint8Array): Promise<boolean> {
  if (!loadPrintAgentSettings().qz || typeof window === "undefined") {
    return false;
  }
  const qz = (window as Window & { qz?: QzApi }).qz;
  if (!qz?.print || !qz.configs?.create) {
    return false;
  }
  try {
    if (!qz.websocket?.isActive?.()) {
      await qz.websocket?.connect();
    }
    await qz.print(qz.configs.create(null), [{ type: "raw", format: "command", flavor: "base64", data: bytesToBase64(bytes) }, { type: "raw", format: "plain", data: lines.join("\n") }]);
    return true;
  } catch (error) {
    console.warn("QZ Tray print skipped", error);
    return false;
  }
}

async function deliver(receipt: CompletedReceipt, store: ReceiptStore): Promise<boolean> {
  const lines = receiptPrintLines(receipt, store);
  const bytes = buildEscPosReceipt(lines);
  if (await sendToPrintAgent({ profile: "thermal_80mm", lines, escpos_base64: bytesToBase64(bytes), invoice_number: receipt.invoice_number })) {
    return true;
  }
  if (await sendViaQz(lines, bytes)) {
    return true;
  }
  return sendBytesToRole("thermal_80mm", bytes);
}

/** Prints without a browser preview. Failures stay queued as pending_silent_print. */
export async function silentPrintReceipt(receipt: CompletedReceipt, store: ReceiptStore | SalesStore): Promise<SilentPrintJob> {
  const id = receipt.invoice_number;
  const base: SilentPrintJob = {
    id,
    invoice_number: receipt.invoice_number,
    status: "pending_silent_print",
    receipt,
    store,
    updated_at: new Date().toISOString(),
    error: null,
  };
  try {
    if (await deliver(receipt, store)) {
      const printed = { ...base, status: "printed_local" as const };
      await upsertJob(printed);
      appendHardwareLog(`طُبع الإيصال ${receipt.invoice_number} بصمت.`);
      return printed;
    }
  } catch (error) {
    console.warn("silent print failed", error);
  }
  const pending = { ...base, error: "الطابعة الصامتة غير متاحة. استخدم إعادة الطباعة لاحقًا." };
  await upsertJob(pending);
  appendHardwareLog(`الإيصال ${receipt.invoice_number} بانتظار الطباعة الصامتة.`);
  return pending;
}

export async function pendingSilentPrints(): Promise<SilentPrintJob[]> {
  return (await loadSilentPrintJobs()).filter((job) => job.status === "pending_silent_print");
}
