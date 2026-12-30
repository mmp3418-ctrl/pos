import type { AppDb } from "@/lib/data/db";
import { isMissingRelation } from "@/lib/sales/schema";
import type { InvoiceIdentitySnapshot } from "@/lib/pos/types";

function asNullableString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

export function snapshotFromStore(store: {
  store_name: string;
  logo_url: string | null;
  phone: string | null;
  address: string | null;
  invoice_footer?: string | null;
  receipt_footer?: string | null;
}): InvoiceIdentitySnapshot {
  return {
    store_name: store.store_name,
    logo_url: store.logo_url,
    phone: store.phone,
    address: store.address,
    invoice_footer: store.invoice_footer ?? store.receipt_footer ?? null,
  };
}

export async function loadInvoiceSnapshot(
  db: AppDb,
  invoiceNumber: string,
): Promise<InvoiceIdentitySnapshot | null> {
  const result = await db
    .from("invoice_identity_snapshots")
    .select("store_name, logo_url, phone, address, invoice_footer")
    .eq("invoice_number", invoiceNumber)
    .maybeSingle();

  if (result.error) {
    if (isMissingRelation(result.error, "invoice_identity_snapshots")) {
      return null;
    }
    return null;
  }

  if (!result.data?.store_name) {
    return null;
  }

  return {
    store_name: result.data.store_name,
    logo_url: asNullableString(result.data.logo_url),
    phone: asNullableString(result.data.phone),
    address: asNullableString(result.data.address),
    invoice_footer: asNullableString(result.data.invoice_footer),
  };
}

export async function persistInvoiceSnapshot(
  db: AppDb,
  input: {
    saleId: string;
    invoiceNumber: string;
    snapshot: InvoiceIdentitySnapshot;
  },
): Promise<void> {
  const inserted = await db.from("invoice_identity_snapshots").insert({
    sale_id: input.saleId,
    invoice_number: input.invoiceNumber,
    store_name: input.snapshot.store_name,
    logo_url: input.snapshot.logo_url,
    phone: input.snapshot.phone,
    address: input.snapshot.address,
    invoice_footer: input.snapshot.invoice_footer,
  });

  if (inserted.error && !isMissingRelation(inserted.error, "invoice_identity_snapshots")) {
    // Duplicate snapshot from the keyed RPC is acceptable.
  }
}
