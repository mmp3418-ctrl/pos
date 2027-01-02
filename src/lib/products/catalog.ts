import { createClient } from "@/lib/supabase/client";
import { newId } from "@/lib/pos/id";
import { idbClearStores, idbDeleteMissing, idbGetAll, idbPut, POS_PRODUCTS } from "@/lib/pos/idb";
import { majorToMinor, milliToQtyString, minorToDecimalString } from "@/lib/pos/money";
import { notifyProductsChanged } from "@/lib/products/bus";
import { isPlaceholderProductName, normalizeProductName, validateProductDraft } from "@/lib/products/parse";
import { mirroredStockQuantity, shouldKeepLocalStock } from "@/lib/products/stock";
import type { CatalogProduct, ProductDraft } from "@/lib/products/types";
import { enqueueOp, hasPendingKind } from "@/lib/sync/outbox";
import { isLocalNewer } from "@/lib/sync/merge-list";
import { withOutbox } from "@/lib/sync/track";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function asInteger(value: unknown): number | null {
  if (typeof value === "number" && Number.isInteger(value)) {
    return value;
  }
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) {
    return Number.parseInt(value, 10);
  }
  return null;
}

function readMinorUnits(row: Record<string, unknown>, integerKeys: string[], decimalKeys: string[]): number | null {
  for (const key of integerKeys) {
    const value = asInteger(row[key]);
    if (value !== null && value >= 0) {
      return value;
    }
  }
  for (const key of decimalKeys) {
    if (row[key] === undefined || row[key] === null || row[key] === "") {
      continue;
    }
    if (typeof row[key] === "number" || typeof row[key] === "string") {
      return majorToMinor(row[key]);
    }
  }
  return null;
}

function readName(row: Record<string, unknown>, fallback: string | null): string | null {
  const name = typeof row.name === "string" ? normalizeProductName(row.name) : "";
  if (name && !isPlaceholderProductName(name)) {
    return name;
  }
  if (fallback && !isPlaceholderProductName(fallback)) {
    return fallback;
  }
  return name || fallback;
}

export function toDraft(product: CatalogProduct | null): ProductDraft {
  if (!product) {
    return { name: "", price: "", wholesale_price: "", stock: "" };
  }
  return {
    name: product.name,
    price: minorToDecimalString(product.price_minor).replace(/\.?0+$/, "") || "0",
    wholesale_price: minorToDecimalString(product.wholesale_price_minor).replace(/\.?0+$/, "") || "0",
    stock: milliToQtyString(product.stock_milli).replace(/\.?0+$/, "") || "0",
  };
}

function toCatalog(row: Record<string, unknown>, previous?: CatalogProduct | null): CatalogProduct | null {
  const id = asText(row.id);
  const name = readName(row, previous?.name ?? null);
  if (!id || !name) {
    return null;
  }
  const price = readMinorUnits(row, ["price_minor", "sale_price_minor"], ["price", "sale_price"]);
  const wholesale = readMinorUnits(row, ["wholesale_price_minor"], ["wholesale_price"]);
  const stock = readMinorUnits(row, ["stock_milli"], ["stock", "quantity", "stock_qty"]);
  const price_minor = price ?? previous?.price_minor;
  const wholesale_price_minor = wholesale ?? previous?.wholesale_price_minor ?? 0;
  const stock_milli = stock ?? previous?.stock_milli;
  if (price_minor === undefined || stock_milli === undefined) {
    return null;
  }
  const sync = row.sync_status;
  return {
    id,
    name,
    price_minor,
    wholesale_price_minor,
    stock_milli,
    sync_status: sync === "pending" || sync === "syncing" || sync === "failed" || sync === "synced" ? sync : previous?.sync_status ?? "synced",
    last_error: typeof row.last_error === "string" ? row.last_error : previous?.last_error ?? null,
    updated_at: asText(row.stock_updated_at) || asText(row.updated_at) || previous?.updated_at || new Date().toISOString(),
  };
}

function toLocalRecord(product: CatalogProduct, existing?: Record<string, unknown>): Record<string, unknown> {
  const qty = milliToQtyString(product.stock_milli);
  return {
    ...existing,
    id: product.id,
    name: product.name,
    barcode: existing?.barcode ?? null,
    sku: existing?.sku ?? null,
    sale_price_minor: product.price_minor,
    price_minor: product.price_minor,
    wholesale_price_minor: product.wholesale_price_minor,
    ...mirroredStockQuantity(qty),
    stock_milli: product.stock_milli,
    is_pinned: existing?.is_pinned === true,
    is_active: existing?.is_active !== false,
    sync_status: product.sync_status,
    last_error: product.last_error,
    updated_at: product.updated_at,
    stock_updated_at: product.updated_at,
  };
}

export async function loadLocalCatalog(): Promise<CatalogProduct[]> {
  try {
    const rows = await idbGetAll<Record<string, unknown>>(POS_PRODUCTS);
    return rows
      .map((row) => toCatalog(row))
      .filter((row): row is CatalogProduct => row !== null)
      .sort((a, b) => a.name.localeCompare(b.name, "ar"));
  } catch (error) {
    console.warn("reading local catalog failed", error);
    return [];
  }
}

async function writeLocal(product: CatalogProduct): Promise<void> {
  const rows = await idbGetAll<Record<string, unknown>>(POS_PRODUCTS);
  const existing = rows.find((row) => asText(row.id) === product.id);
  await idbPut(POS_PRODUCTS, toLocalRecord(product, existing));
}

export async function saveLocalCatalogProduct(product: CatalogProduct): Promise<CatalogProduct> {
  await writeLocal(product);
  if (product.sync_status !== "synced") {
    await enqueueOp("product", product.id);
  }
  notifyProductsChanged();
  return product;
}

function rpcPayload(product: CatalogProduct) {
  const price = minorToDecimalString(product.price_minor);
  const wholesale_price = minorToDecimalString(product.wholesale_price_minor);
  const qty = mirroredStockQuantity(milliToQtyString(product.stock_milli));
  return {
    id: product.id,
    name: product.name,
    price,
    wholesale_price,
    stock: qty.stock,
    quantity: qty.quantity,
  };
}

function isMissingRpc(error: { message?: string; code?: string } | null): boolean {
  const message = error?.message?.toLowerCase() ?? "";
  return error?.code === "PGRST202" || (message.includes("could not find the function") && message.includes("pos_upsert_product_simple"));
}

async function invokeUpsert(product: CatalogProduct) {
  const client = createClient();
  const payload = rpcPayload(product);
  const named = await client.rpc("pos_upsert_product_simple", {
    p_id: payload.id,
    p_name: payload.name,
    p_price: payload.price,
    p_wholesale_price: payload.wholesale_price,
    p_stock: payload.stock,
    p_quantity: payload.quantity,
  });
  if (!named.error) {
    return named;
  }
  const withPayload = await client.rpc("pos_upsert_product_simple", { p_payload: payload });
  if (!withPayload.error) {
    return withPayload;
  }
  if (!isMissingRpc(named.error) && !isMissingRpc(withPayload.error)) {
    return named;
  }
  return client.rpc("pos_upsert_product_simple", { payload });
}

export async function syncCatalogProduct(product: CatalogProduct): Promise<CatalogProduct> {
  return withOutbox(
    "product",
    product.id,
    async () => {
      const working: CatalogProduct = { ...product, sync_status: "syncing", last_error: null };
      await writeLocal(working);
      try {
        const result = await invokeUpsert(working);
        if (result.error) {
          const failed: CatalogProduct = {
            ...working,
            sync_status: "failed",
            last_error: result.error.message || "تعذر مزامنة المنتج.",
          };
          await writeLocal(failed);
          return failed;
        }
        const body = asRecord(Array.isArray(result.data) ? result.data[0] : result.data);
        const synced = toCatalog({ ...rpcPayload(working), ...(body ?? {}) }, working) ?? working;
        const saved: CatalogProduct = {
          ...synced,
          name: working.name,
          price_minor: working.price_minor,
          wholesale_price_minor: working.wholesale_price_minor,
          stock_milli: working.stock_milli,
          sync_status: "synced",
          last_error: null,
        };
        await writeLocal(saved);
        return saved;
      } catch (error) {
        console.warn("product upsert failed", error instanceof Error ? error.name : "unknown");
        const failed: CatalogProduct = {
          ...working,
          sync_status: "failed",
          last_error: "تعذر مزامنة المنتج. ستتم إعادة المحاولة تلقائياً.",
        };
        await writeLocal(failed);
        return failed;
      }
    },
    (row) => row.sync_status === "synced",
  );
}

let flushing = false;

export async function flushPendingCatalog(): Promise<CatalogProduct[]> {
  if (flushing) {
    return loadLocalCatalog();
  }
  flushing = true;
  try {
    const local = await loadLocalCatalog();
    const next: CatalogProduct[] = [];
    for (const product of local) {
      if (product.sync_status === "synced") {
        next.push(product);
        continue;
      }
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        next.push(product);
        continue;
      }
      next.push(await syncCatalogProduct(product));
    }
    return next.sort((a, b) => a.name.localeCompare(b.name, "ar"));
  } finally {
    flushing = false;
  }
}

async function fetchCloudCatalog(): Promise<CatalogProduct[]> {
  const client = createClient();
  const primary = await client
    .from("products")
    .select("id, name, price, wholesale_price, stock, quantity, updated_at")
    .order("name");
  const rows = primary.error
    ? await client.from("products").select("id, name, sale_price, wholesale_price, stock_qty, quantity, stock")
    : primary;
  if (rows.error) {
    throw new Error(rows.error.message || "تعذر تحميل المنتجات من السحابة.");
  }
  return (rows.data ?? [])
    .map((row) => toCatalog(row as Record<string, unknown>))
    .filter((row): row is CatalogProduct => row !== null);
}

export function mergeCatalog(local: CatalogProduct[], remote: CatalogProduct[], wipeMissing = false): CatalogProduct[] {
  const byId = new Map<string, CatalogProduct>();
  if (!wipeMissing) {
    for (const product of local) {
      byId.set(product.id, product);
    }
  }
  for (const product of remote) {
    const current = byId.get(product.id);
    if (current && (current.sync_status === "pending" || current.sync_status === "syncing")) {
      continue;
    }
    if (current && (shouldKeepLocalStock(current, product) || isLocalNewer(current, product))) {
      byId.set(product.id, {
        ...product,
        name: current.name && !isPlaceholderProductName(current.name) ? current.name : product.name,
        stock_milli: current.stock_milli,
        updated_at: current.updated_at,
        wholesale_price_minor: current.wholesale_price_minor,
        price_minor: current.price_minor,
        sync_status: current.sync_status,
        last_error: current.last_error,
      });
      continue;
    }
    const name = current && isPlaceholderProductName(product.name) ? current.name : product.name;
    byId.set(product.id, {
      ...product,
      name,
      stock_milli: product.stock_milli,
      price_minor: product.price_minor,
      wholesale_price_minor: product.wholesale_price_minor,
      sync_status: "synced",
      last_error: null,
    });
  }
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "ar"));
}

export async function pullCloudCatalog(): Promise<CatalogProduct[]> {
  const local = await loadLocalCatalog();
  try {
    const remote = await fetchCloudCatalog();
    const wipeMissing = !(await hasPendingKind("product"));
    const merged = mergeCatalog(local, remote, wipeMissing);
    if (wipeMissing && merged.length === 0) {
      await idbClearStores([POS_PRODUCTS]);
      notifyProductsChanged();
      return [];
    }
    for (const product of merged) {
      await writeLocal(product);
    }
    if (wipeMissing) {
      await idbDeleteMissing(POS_PRODUCTS, new Set(merged.map((product) => product.id)));
    }
    notifyProductsChanged();
    return merged;
  } catch (error) {
    console.warn("cloud catalog pull failed", error);
    if (local.length === 0) {
      throw error;
    }
    return local;
  }
}

export async function upsertProductFromDraft(
  draft: ProductDraft,
  existingId?: string | null,
): Promise<{ product: CatalogProduct } | { errors: ReturnType<typeof validateProductDraft>["errors"] }> {
  const parsed = validateProductDraft(draft);
  if (!parsed.product) {
    return { errors: parsed.errors };
  }
  const now = new Date().toISOString();
  const product: CatalogProduct = {
    id: existingId || newId(),
    name: parsed.product.name,
    price_minor: parsed.product.price_minor,
    wholesale_price_minor: parsed.product.wholesale_price_minor,
    stock_milli: parsed.product.stock_milli,
    sync_status: "pending",
    last_error: null,
    updated_at: now,
  };
  await saveLocalCatalogProduct(product);
  const synced = await syncCatalogProduct(product);
  return { product: synced };
}

export function subscribeCatalogRealtime(onChange: () => void): () => void {
  const client = createClient();
  const channel = client.channel("catalog-live-products");
  let timer: number | null = null;
  channel.on("postgres_changes", { event: "*", schema: "public", table: "products" }, () => {
    if (timer) {
      window.clearTimeout(timer);
    }
    timer = window.setTimeout(() => {
      timer = null;
      onChange();
    }, 280);
  });
  channel.subscribe((status) => {
    if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
      console.warn("product realtime unavailable");
    }
  });
  return () => {
    if (timer) {
      window.clearTimeout(timer);
    }
    void client.removeChannel(channel);
  };
}
