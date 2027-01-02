import type { SyncKind } from "@/lib/sync/outbox-logic";
import type { SyncTable } from "@/lib/sync/cursor";

export type SyncOperation = "insert" | "update" | "upsert" | "delete";

export const KIND_TABLE: Record<SyncKind, SyncTable> = {
  product: "products",
  sale: "sales",
  return: "returns",
  expense: "expenses",
  held: "held_invoices",
  settings: "store_settings",
  user: "pos_users",
};

export function defaultOperation(kind: SyncKind, discarded = false): SyncOperation {
  if (kind === "held" && discarded) {
    return "delete";
  }
  if (kind === "sale" || kind === "return") {
    return "insert";
  }
  return "upsert";
}
