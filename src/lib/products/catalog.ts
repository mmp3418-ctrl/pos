import { createClient } from "@/lib/supabase/client";
import { newId } from "@/lib/pos/id";
import { idbClearStores, idbDeleteMissing, idbGetAll, idbPut, POS_PRODUCTS } from "@/lib/pos/idb";
import { majorToMinor, milliToQtyString, minorToDecimalString, minorToNumeric } from "@/lib/pos/money";
import { asBarcodeSource, normalizeBarcode } from "@/lib/products/barcode";
import { notifyProductsChanged } from "@/lib/products/bus";
import { isPlaceholderProductName, normalizeProductName, validateProductDraft } from "@/lib/products/parse";
import { mirroredStockQuantity, shouldKeepLocalStock } from "@/lib/products/stock";
import type { CatalogProduct, ProductDraft } from "@/lib/products/types";
import { DEFAULT_PRODUCT_UNIT, normalizeProductUnit } from "@/lib/products/units";
import { bumpLastSyncedAt, sinceForPull, shouldWipeMissing } from "@/lib/sync/cursor";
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
    return { name: "", unit: DEFAULT_PRODUCT_UNIT, price: "", wholesale_price: "", stock: "", min_stock: "0", barcode: "", barcode_source: "" };
  }
  return {
    name: product.name,
    unit: normalizeProductUnit(product.unit),
    price: minorToDecimalString(product.price_minor).replace(/\.?0+$/, "") || "0",
    wholesale_price: minorToDecimalString(product.wholesale_price_minor).replace(/\.?0+$/, "") || "0",
    stock: milliToQtyString(product.stock_milli).replace(/\.?0+$/, "") || "0",
    min_stock: milliToQtyString(product.min_stock_milli).replace(/\.?0+$/, "") || "0",
    barcode: product.barcode ?? "",
    barcode_source: product.barcode_source ?? "",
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
  const minStock = readMinorUnits(row, ["min_stock_milli"], ["min_stock", "min_quantity"]);
  const price_minor = price ?? previous?.price_minor;
  const wholesale_price_minor = wholesale ?? previous?.wholesale_price_minor ?? 0;
  const stock_milli = stock ?? previous?.stock_milli;
  if (price_minor === undefined || stock_milli === undefined) {
    return null;
  }
  const sync = row.sync_status;
  const barcode = normalizeBarcode(asText(row.barcode) || previous?.barcode || "") || null;
  return {
    id,
    name,
    barcode,
    barcode_source: asBarcodeSource(row.barcode_source ?? row.source, previous?.barcode_source ?? (barcode ? "manual" : null)),
    unit: normalizeProductUnit(asText(row.unit) || asText(row.uom) || asText(row.unit_name) || previous?.unit),
    price_minor,
    wholesale_price_minor,
    stock_milli,
    min_stock_milli: minStock ?? previous?.min_stock_milli ?? 0,
    is_pinned: typeof row.is_pinned === "boolean" ? row.is_pinned : Boolean(previous?.is_pinned),
    sync_status: sync === "pending" || sync === "syncing" || sync === "failed" || sync === "synced" ? sync : previous?.sync_status ?? "synced",
    last_error: typeof row.last_error === "string" ? row.last_error : previous?.last_error ?? null,
    updated_at: asText(row.stock_updated_at) || asText(row.updated_at) || previous?.updated_at || new Date().toISOString(),
  };
}

function toLocalRecord(product: CatalogProduct, existing?: Record<string, unknown>): Record<string, unknown> {
  return {
    ...existing,
    id: product.id,
    name: product.name,
    barcode: product.barcode ?? existing?.barcode ?? null,
    barcode_source: product.barcode_source ?? existing?.barcode_source ?? null,
    sku: existing?.sku ?? null,
    unit: product.unit,
    uom: product.unit,
    sale_price_minor: product.price_minor,
    price_minor: product.price_minor,
    wholesale_price_minor: product.wholesale_price_minor,
    ...mirroredStockQuantity(minorToNumeric(product.stock_milli, 3)),
    stock_milli: product.stock_milli,
    min_stock: minorToNumeric(product.min_stock_milli, 3),
    min_stock_milli: product.min_stock_milli,
    is_pinned: product.is_pinned ?? Boolean(existing?.is_pinned),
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
    await enqueueOp("product", product.id, undefined, {
      operation: "upsert",
      payload: {
        id: product.id,
        name: product.name,
        barcode: product.barcode,
        barcode_source: product.barcode_source,
        unit: product.unit,
        price: minorToNumeric(product.price_minor),
        wholesale_price: minorToNumeric(product.wholesale_price_minor),
        stock: minorToNumeric(product.stock_milli, 3),
        quantity: minorToNumeric(product.stock_milli, 3),
        min_stock: minorToNumeric(product.min_stock_milli, 3),
        is_pinned: Boolean(product.is_pinned),
      },
    });
  }
  notifyProductsChanged();
  return product;
}

function rpcPayload(product: CatalogProduct) {
  const qty = mirroredStockQuantity(minorToNumeric(product.stock_milli, 3));
  return {
    id: product.id,
    name: product.name,
    barcode: product.barcode,
    barcode_source: product.barcode_source,
    unit: product.unit,
    uom: product.unit,
    price: minorToNumeric(product.price_minor),
    wholesale_price: minorToNumeric(product.wholesale_price_minor),
    stock: qty.stock,
    quantity: qty.quantity,
    min_stock: minorToNumeric(product.min_stock_milli, 3),
    is_pinned: Boolean(product.is_pinned),
  };
}

function isMissingNamedRpc(error: { message?: string; code?: string } | null, functionName: string): boolean {
  const message = error?.message?.toLowerCase() ?? "";
  return error?.code === "PGRST202" || (message.includes("could not find the function") && message.includes(functionName.toLowerCase()));
}

function isMissingRpc(error: { message?: string; code?: string } | null): boolean {
  return isMissingNamedRpc(error, "pos_upsert_product_simple");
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
    p_barcode: payload.barcode,
    p_barcode_source: payload.barcode_source,
    p_unit: payload.unit,
    p_min_stock: payload.min_stock,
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

async function invokeBarcodeUpsert(product: CatalogProduct): Promise<{ ok: true } | { skipped: true } | { error: string }> {
  if (!product.barcode) {
    return { skipped: true };
  }
  const client = createClient();
  const payload = {
    id: product.id,
    barcode: product.barcode,
    barcode_source: product.barcode_source,
  };
  try {
    const named = await client.rpc("pos_upsert_product_barcode", {
      p_id: payload.id,
      p_barcode: payload.barcode,
      p_barcode_source: payload.barcode_source,
      p_payload: payload,
    });
    if (!named.error) {
      return { ok: true };
    }
    if (isMissingNamedRpc(named.error, "pos_upsert_product_barcode")) {
      return { skipped: true };
    }
    const withPayload = await client.rpc("pos_upsert_product_barcode", { p_payload: payload });
    if (!withPayload.error) {
      return { ok: true };
    }
    if (isMissingNamedRpc(withPayload.error, "pos_upsert_product_barcode")) {
      return { skipped: true };
    }
    const fallback = await client.rpc("pos_upsert_product_barcode", { payload });
    if (!fallback.error) {
      return { ok: true };
    }
    if (isMissingNamedRpc(fallback.error, "pos_upsert_product_barcode")) {
      return { skipped: true };
    }
    return { error: fallback.error.message || named.error.message || "تعذر حفظ الباركود." };
  } catch (error) {
    console.warn("pos_upsert_product_barcode failed", error instanceof Error ? error.name : "unknown");
    return { error: "تعذر حفظ الباركود. ستتم إعادة المحاولة تلقائياً." };
  }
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
        const barcodeRpc = await invokeBarcodeUpsert(working);
        if ("error" in barcodeRpc) {
          const failed: CatalogProduct = {
            ...working,
            sync_status: "failed",
            last_error: barcodeRpc.error,
          };
          await writeLocal(failed);
          return failed;
        }
        if (typeof working.is_pinned === "boolean") {
          const pinResult = await createClient().from("products").update({ is_pinned: working.is_pinned }).eq("id", working.id);
          if (pinResult.error) {
            console.warn("product pin flag was not saved to the cloud", pinResult.error.message);
          }
        }
        const body = asRecord(Array.isArray(result.data) ? result.data[0] : result.data);
        const synced = toCatalog({ ...rpcPayload(working), ...(body ?? {}) }, working) ?? working;
        const saved: CatalogProduct = {
          ...synced,
          name: working.name,
          barcode: working.barcode,
          barcode_source: working.barcode_source,
          unit: working.unit,
          price_minor: working.price_minor,
          wholesale_price_minor: working.wholesale_price_minor,
          stock_milli: working.stock_milli,
          min_stock_milli: working.min_stock_milli,
          is_pinned: working.is_pinned,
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

async function fetchCloudCatalog(): Promise<{ rows: CatalogProduct[]; incremental: boolean }> {
  const client = createClient();
  const since = sinceForPull("products");
  const selects = [
    "id, name, price, wholesale_price, stock, quantity, min_stock, unit, barcode, barcode_source, updated_at",
    "id, name, price, wholesale_price, stock, quantity, barcode, barcode_source, unit, updated_at",
    "id, name, price, wholesale_price, stock, quantity, barcode, barcode_source, updated_at",
    "id, name, price, wholesale_price, stock, quantity, barcode, updated_at",
    "id, name, price, wholesale_price, stock, quantity, updated_at",
    "id, name, sale_price, wholesale_price, stock_qty, quantity, stock, barcode, barcode_source",
    "id, name, sale_price, wholesale_price, stock_qty, quantity, stock",
  ];
  let lastError: { message?: string } | null = null;
  for (const columns of selects) {
    let query = client.from("products").select(columns).order("name");
    if (since) {
      query = query.gt("updated_at", since);
    }
    const result = await query;
    if (!result.error) {
      return {
        incremental: Boolean(since),
        rows: (result.data ?? [])
          .map((row) => toCatalog(row as unknown as Record<string, unknown>))
          .filter((row): row is CatalogProduct => row !== null),
      };
    }
    lastError = result.error;
  }
  if (since) {
    return fetchCloudCatalogFull();
  }
  if (lastError) {
    console.warn("cloud catalog fetch failed", lastError.message);
  }
  throw new Error("cloud catalog unavailable");
}

async function fetchCloudCatalogFull(): Promise<{ rows: CatalogProduct[]; incremental: boolean }> {
  const client = createClient();
  const selects = [
    "id, name, price, wholesale_price, stock, quantity, min_stock, unit, barcode, barcode_source, updated_at",
    "id, name, price, wholesale_price, stock, quantity, barcode, barcode_source, unit, updated_at",
    "id, name, price, wholesale_price, stock, quantity, barcode, barcode_source, updated_at",
    "id, name, price, wholesale_price, stock, quantity, barcode, updated_at",
    "id, name, price, wholesale_price, stock, quantity, updated_at",
    "id, name, sale_price, wholesale_price, stock_qty, quantity, stock, barcode, barcode_source",
    "id, name, sale_price, wholesale_price, stock_qty, quantity, stock",
  ];
  for (const columns of selects) {
    const result = await client.from("products").select(columns).order("name");
    if (!result.error) {
      return {
        incremental: false,
        rows: (result.data ?? [])
          .map((row) => toCatalog(row as unknown as Record<string, unknown>))
          .filter((row): row is CatalogProduct => row !== null),
      };
    }
  }
  throw new Error("cloud catalog unavailable");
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
        barcode: current.barcode ?? product.barcode,
        barcode_source: current.barcode_source ?? product.barcode_source,
        unit: current.unit || product.unit,
        stock_milli: current.stock_milli,
        min_stock_milli: current.min_stock_milli,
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
      barcode: product.barcode ?? current?.barcode ?? null,
      barcode_source: product.barcode_source ?? current?.barcode_source ?? null,
      unit: product.unit || current?.unit || DEFAULT_PRODUCT_UNIT,
      stock_milli: product.stock_milli,
      min_stock_milli: product.min_stock_milli ?? current?.min_stock_milli ?? 0,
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
    const pulled = await fetchCloudCatalog();
    const wipeMissing = shouldWipeMissing(pulled.incremental, await hasPendingKind("product"));
    const merged = mergeCatalog(local, pulled.rows, wipeMissing);
    if (wipeMissing && merged.length === 0) {
      await idbClearStores([POS_PRODUCTS]);
      bumpLastSyncedAt("products", [new Date().toISOString()]);
      notifyProductsChanged();
      return [];
    }
    for (const product of merged) {
      await writeLocal(product);
    }
    if (wipeMissing) {
      await idbDeleteMissing(POS_PRODUCTS, new Set(merged.map((product) => product.id)));
    }
    bumpLastSyncedAt(
      "products",
      pulled.rows.map((row) => row.updated_at),
    );
    notifyProductsChanged();
    return merged;
  } catch (error) {
    console.warn("cloud catalog pull failed", error);
    return local;
  }
}

export function findDuplicateBarcode(products: CatalogProduct[], barcode: string, excludeId?: string | null): CatalogProduct | null {
  const needle = normalizeBarcode(barcode).toLowerCase();
  if (!needle) {
    return null;
  }
  return (
    products.find((product) => product.id !== excludeId && (product.barcode ?? "").trim().toLowerCase() === needle) ?? null
  );
}

async function remoteBarcodeTaken(barcode: string, excludeId?: string | null): Promise<boolean> {
  const needle = normalizeBarcode(barcode);
  if (!needle || (typeof navigator !== "undefined" && navigator.onLine === false)) {
    return false;
  }
  try {
    const client = createClient();
    const query = await client.from("products").select("id, barcode").eq("barcode", needle).limit(8);
    if (query.error) {
      return false;
    }
    return (query.data ?? []).some((row) => {
      const body = row as Record<string, unknown>;
      const id = asText(body.id);
      return Boolean(id) && id !== excludeId && normalizeBarcode(asText(body.barcode)).toLowerCase() === needle.toLowerCase();
    });
  } catch (error) {
    console.warn("barcode duplicate lookup failed", error instanceof Error ? error.name : "unknown");
    return false;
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
  const barcode = parsed.product.barcode;
  if (barcode) {
    const local = await loadLocalCatalog();
    if (findDuplicateBarcode(local, barcode, existingId) || (await remoteBarcodeTaken(barcode, existingId))) {
      return { errors: { barcode: "هذا الباركود مستخدم لصنف آخر." } };
    }
  }
  const now = new Date().toISOString();
  const product: CatalogProduct = {
    id: existingId || newId(),
    name: parsed.product.name,
    barcode,
    barcode_source: parsed.product.barcode_source,
    unit: parsed.product.unit,
    price_minor: parsed.product.price_minor,
    wholesale_price_minor: parsed.product.wholesale_price_minor,
    stock_milli: parsed.product.stock_milli,
    min_stock_milli: parsed.product.min_stock_milli,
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
