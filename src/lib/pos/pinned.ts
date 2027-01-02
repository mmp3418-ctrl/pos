import { idbGetAll, idbPut, POS_PRODUCTS } from "@/lib/pos/idb";
import { createClient } from "@/lib/supabase/client";
import { enqueueOp } from "@/lib/sync/outbox";

export const PINNED_STORAGE_KEY = "manzuma.pos.pinned-ids.v1";

export function readPinnedIds(): string[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const raw = window.localStorage.getItem(PINNED_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string" && id.length > 0) : [];
  } catch (error) {
    console.warn("pinned ids could not be read", error);
    return [];
  }
}

export function writePinnedIds(ids: string[]): string[] {
  const unique = [...new Set(ids.filter(Boolean))];
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(PINNED_STORAGE_KEY, JSON.stringify(unique));
    } catch (error) {
      console.warn("pinned ids could not be saved", error);
    }
  }
  return unique;
}

export async function persistPinnedFlag(productId: string, isPinned: boolean): Promise<void> {
  try {
    const rows = await idbGetAll<Record<string, unknown>>(POS_PRODUCTS);
    const existing = rows.find((row) => typeof row.id === "string" && row.id === productId);
    if (existing) {
      await idbPut(POS_PRODUCTS, {
        ...existing,
        is_pinned: isPinned,
        updated_at: new Date().toISOString(),
        sync_status: "pending",
      });
    }
    await enqueueOp("product", productId, undefined, {
      operation: "update",
      payload: { id: productId, is_pinned: isPinned },
    });
  } catch (error) {
    console.warn("pin local save failed", error instanceof Error ? error.name : "unknown");
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return;
  }
  try {
    const client = createClient();
    const result = await client.from("products").update({ is_pinned: isPinned }).eq("id", productId);
    if (result.error) {
      console.warn("product pin flag was not saved to the cloud", result.error.message);
    }
  } catch (error) {
    console.warn("product pin flag was not saved to the cloud", error instanceof Error ? error.name : "unknown");
  }
}
