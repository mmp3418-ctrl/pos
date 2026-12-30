import type { AppDb } from "@/lib/data/db";
import { kvGet, kvSet } from "@/lib/offline-db";
import type { InvoiceIdentitySnapshot } from "@/lib/pos/types";
import {
  captureStoreSnapshot,
  parseStoreSnapshot,
  type SnapshotSource,
  type StoreSnapshot,
} from "@/lib/print/store-snapshot";
import { isMissingRelation } from "@/lib/sales/schema";
import type { DocumentSnapshotType } from "@/types/database";

export function snapshotFromStore(store: SnapshotSource): InvoiceIdentitySnapshot {
  return { ...captureStoreSnapshot(store) };
}

/** Identity frozen by migration 013, where that table exists. */
async function loadLegacyInvoiceSnapshot(
  db: AppDb,
  invoiceNumber: string,
): Promise<StoreSnapshot | null> {
  const result = await db
    .from("invoice_identity_snapshots")
    .select("*")
    .eq("invoice_number", invoiceNumber)
    .maybeSingle();

  if (result.error || !result.data) {
    return null;
  }

  return parseStoreSnapshot(result.data.store_snapshot) ?? parseStoreSnapshot(result.data);
}

async function freezeLocally(key: string, fallback: StoreSnapshot): Promise<StoreSnapshot> {
  const storageKey = `snapshot.${key}`;
  const stored = parseStoreSnapshot(await kvGet<unknown>(storageKey));
  if (stored) {
    return stored;
  }
  await kvSet(storageKey, { ...fallback });
  return fallback;
}

async function freezeInDatabase(
  db: AppDb,
  type: DocumentSnapshotType,
  key: string,
): Promise<StoreSnapshot | null> {
  const result = await db.rpc("freeze_document_snapshot", {
    p_document_type: type,
    p_document_key: key,
  });
  return result.error ? null : parseStoreSnapshot(result.data);
}

export async function persistInvoiceSnapshot(
  db: AppDb,
  input: {
    saleId: string;
    invoiceNumber: string;
    snapshot: InvoiceIdentitySnapshot;
  },
): Promise<void> {
  await freezeLocally(`sale.${input.invoiceNumber}`, input.snapshot);

  const inserted = await db.from("invoice_identity_snapshots").insert({
    sale_id: input.saleId,
    invoice_number: input.invoiceNumber,
    store_name: input.snapshot.store_name,
    logo_url: input.snapshot.logo_url,
    phone: input.snapshot.phone,
    address: input.snapshot.address,
    invoice_footer: input.snapshot.invoice_footer,
  });

  // A duplicate means the checkout RPC already froze this invoice.
  if (
    inserted.error &&
    inserted.error.code !== "23505" &&
    !isMissingRelation(inserted.error, "invoice_identity_snapshots")
  ) {
    console.warn("invoice snapshot not stored", inserted.error.code);
  }
}

/** Returns the identity frozen for a sale, freezing it on first print for older sales. */
export async function resolveInvoiceSnapshot(
  db: AppDb,
  invoiceNumber: string,
  fallback: StoreSnapshot,
): Promise<StoreSnapshot> {
  const sale = await db.from("sales").select("*").eq("invoice_number", invoiceNumber).maybeSingle();
  if (sale.data?.id) {
    const stored =
      parseStoreSnapshot(sale.data.store_snapshot) ??
      (await freezeInDatabase(db, "sale", sale.data.id));
    if (stored) {
      return stored;
    }
  }

  const legacy = await loadLegacyInvoiceSnapshot(db, invoiceNumber);
  if (legacy) {
    return legacy;
  }

  if (sale.data?.id) {
    const frozen = await db.rpc("freeze_invoice_identity", { p_sale_id: sale.data.id });
    const created = frozen.error ? null : await loadLegacyInvoiceSnapshot(db, invoiceNumber);
    if (created) {
      return created;
    }
  }

  return freezeLocally(`sale.${invoiceNumber}`, fallback);
}

/** Returns the identity frozen for a document; the first call fixes it for good. */
export async function resolveDocumentSnapshot(
  db: AppDb,
  type: DocumentSnapshotType,
  key: string,
  fallback: StoreSnapshot,
): Promise<StoreSnapshot> {
  return (await freezeInDatabase(db, type, key)) ?? freezeLocally(`${type}.${key}`, fallback);
}
