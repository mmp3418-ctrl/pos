import { fixed } from "@/lib/offline/amounts";
import type { SyncItem } from "@/lib/offline/operations";
import { productQtyDecimal, productQtyNumber, withProductQty } from "@/lib/products/stock";
import { toOutboxRecord } from "@/lib/offline/outbox";
import type { Outcome } from "@/lib/offline/queue";
import { asFields, confirmsWrite, isAcceptedSyncAnswer, rpcBody, rpcRejection, salePayload } from "@/lib/offline/rpc-contracts";
import { deadline, describeRemoteError, isAuthFailure, isMissingFunction, isTransient, logRpcFailure, observe, type RemoteResponse } from "@/lib/offline/remote";
import { sendOperation } from "@/lib/offline/sender";
import type { MirrorMeta } from "@/lib/offline/store";
import { createSyncClient } from "@/lib/supabase/client";

type Fields = Record<string, unknown>;
type Sent = { outcome: Outcome; ids?: Record<string, string> };

const SCHEMA_FAILED = "هذه العملية غير متاحة في قاعدة البيانات. يلزم تحديث قاعدة البيانات.";
const FAILED = "رفضت قاعدة البيانات هذه العملية.";

export function isSchemaRpcError(response: { status?: number; error?: { code?: string; message?: string } | null }): boolean {
  const code = response.error?.code ?? "";
  const status = response.status ?? 0;
  const message = response.error?.message ?? "";
  return (
    code === "PGRST202" ||
    code === "PGRST204" ||
    code === "42883" ||
    code === "42703" ||
    code === "42P01" ||
    status === 404 ||
    /could not find the (function|column)|schema cache|does not exist/i.test(message)
  );
}

export function isSchemaOutcome(outcome: Outcome): boolean {
  if (outcome.status !== "retry" && outcome.status !== "failed") {
    return false;
  }
  return /غير متاحة|يلزم تحديث|PGRST202|PGRST204|Could not find the function|schema cache/i.test(outcome.error);
}

function dedicatedCall(item: SyncItem): { name: string; args: Fields } | null {
  const key = item.idempotency_key || item.id;
  switch (item.kind) {
    case "sale_complete":
      return {
        name: "create_sale_atomic",
        args: { p_payload: salePayload(key, item.payload, item.actor_id) },
      };
    case "sale_refund":
      return {
        name: "create_return_atomic",
        args: {
          p_payload: {
            id: item.id,
            idempotency_key: key,
            client_sync_id: key,
            sale_id: item.payload.sale_id,
            items: item.payload.items,
            notes: item.payload.notes,
          },
        },
      };
    case "shift_open":
      return {
        name: "upsert_shift_sync",
        args: {
          p_client_sync_id: item.payload.id,
          p_shift_id: item.payload.id,
          p_status: "open",
          p_opening_cash: item.payload.opening_cash,
          p_occurred_at: item.payload.opened_at,
        },
      };
    case "shift_close":
      return {
        name: "upsert_shift_sync",
        args: {
          p_client_sync_id: item.payload.client_sync_id,
          p_shift_id: item.payload.id,
          p_status: "closed",
          p_opening_cash: item.payload.opening_cash,
          p_closing_cash: item.payload.closing_cash,
          p_notes: item.payload.notes,
          p_occurred_at: item.payload.closed_at,
        },
      };
    case "product_create":
    case "product_update":
      return {
        name: "upsert_product_sync",
        args: { p_payload: productSyncFields(item) },
      };
    default:
      return null;
  }
}

/** Product fields sent to the cloud, including the entered name and quantity. */
export function productSyncFields(item: SyncItem): Fields {
  const payload = item.payload as Fields;
  const fields = payload.fields && typeof payload.fields === "object" && !Array.isArray(payload.fields) ? { ...(payload.fields as Fields) } : {};
  const id = typeof payload.id === "string" ? payload.id : item.id;
  const name = typeof fields.name === "string" ? fields.name.trim() : "";
  const next = name ? { id, ...fields, name } : { id, ...fields };
  if (item.kind === "product_create") {
    return withProductQty(next, payload.opening_stock ?? fields.stock_qty ?? fields.stock ?? fields.quantity ?? 0);
  }
  if ("stock_qty" in fields || "stock" in fields || "quantity" in fields) {
    return withProductQty(next, fields.stock_qty ?? fields.stock ?? fields.quantity ?? 0);
  }
  return next;
}

async function persistProductCloud(item: SyncItem): Promise<void> {
  if (item.kind !== "product_create" && item.kind !== "product_update") {
    return;
  }
  const payload = item.payload as Fields;
  const fields = payload.fields && typeof payload.fields === "object" && !Array.isArray(payload.fields) ? (payload.fields as Fields) : {};
  const name = typeof fields.name === "string" ? fields.name.trim() : "";
  const hasQty = item.kind === "product_create" || "stock_qty" in fields || "stock" in fields || "quantity" in fields;
  let qty = hasQty
    ? productQtyDecimal({
        stock_qty: payload.opening_stock ?? fields.stock_qty,
        stock: fields.stock,
        quantity: fields.quantity,
        initial_stock: fields.initial_stock,
      })
    : null;
  if (!name && (qty === null || fixed(qty) < 0)) {
    return;
  }
  const id = typeof payload.id === "string" ? payload.id : item.id;
  const client = createSyncClient();
  if (item.kind === "product_create" && qty !== null && fixed(qty) > 0) {
    const current = await client.from("products").select("id, name, stock_qty, stock, quantity").eq("id", id).abortSignal(deadline()).maybeSingle();
    let currentRow = (current.data as Record<string, unknown> | null) ?? null;
    if (current.error) {
      const fallback = await client.from("products").select("id, name, stock_qty").eq("id", id).abortSignal(deadline()).maybeSingle();
      if (fallback.error) {
        console.warn("opening stock was not checked on the cloud", fallback.error.message);
        return;
      }
      currentRow = (fallback.data as Record<string, unknown> | null) ?? null;
    }
    if (currentRow && productQtyNumber(currentRow) > 0 && (!name || (typeof currentRow.name === "string" && currentRow.name.trim()))) {
      return;
    }
    const sold = await client.from("sale_items").select("id").eq("product_id", id).limit(1).abortSignal(deadline());
    if (sold.error) {
      console.warn("opening stock was not restored because sales could not be read", sold.error.message);
      return;
    }
    if ((sold.data?.length ?? 0) > 0) {
      if (currentRow && typeof currentRow.name === "string" && currentRow.name.trim() && (!name || currentRow.name.trim() === name)) {
        return;
      }
      qty = null;
    }
  }
  const patch: Fields = {};
  if (name) {
    patch.name = name;
  }
  if (qty !== null) {
    patch.stock_qty = qty;
    patch.stock = qty;
    patch.quantity = qty;
  }
  if (Object.keys(patch).length === 0) {
    return;
  }
  const full = await client.from("products").update(patch).eq("id", id).abortSignal(deadline());
  if (!full.error) {
    return;
  }
  const fallbackPatch = { ...patch };
  delete fallbackPatch.stock;
  delete fallbackPatch.quantity;
  const fallbackWrite = await client.from("products").update(fallbackPatch).eq("id", id).abortSignal(deadline());
  if (fallbackWrite.error) {
    console.warn("product name or stock was not written to the cloud", fallbackWrite.error.message ?? full.error.message);
  }
}

function confirmed(data: unknown): Outcome {
  if (isAcceptedSyncAnswer(data)) {
    return { status: "synced", result: rpcBody(data) };
  }
  const rejection = rpcRejection(data, FAILED);
  if (rejection) {
    return { status: "failed", error: rejection };
  }
  if (!confirmsWrite(data) && !(typeof data === "string" && data) && data !== true) {
    return { status: "retry", error: "لم يؤكد الخادم استلام العملية. ستتم إعادة المحاولة تلقائيًا." };
  }
  return { status: "synced", result: rpcBody(data) };
}

async function rpc(name: string, args: Fields): Promise<RemoteResponse> {
  const response = observe((await createSyncClient().rpc(name, args).abortSignal(deadline())) as RemoteResponse);
  logRpcFailure(name, response);
  return response;
}

function failedSchema(error: string): Outcome {
  return { status: "failed", error };
}

async function sendDedicated(item: SyncItem): Promise<Outcome | null> {
  const call = dedicatedCall(item);
  if (!call) {
    return null;
  }
  const response = await rpc(call.name, call.args);
  if (!response.error) {
    return confirmed(response.data);
  }
  if (isAuthFailure(response)) {
    return { status: "retry", error: "تعذر إكمال المزامنة مع الخادم. ستتم إعادة المحاولة تلقائيًا." };
  }
  if (isMissingFunction(response) || response.status === 404 || isSchemaRpcError(response)) {
    return null;
  }
  if (isTransient(response)) {
    return { status: "retry", error: "تعذر الوصول إلى الخادم. ستتم إعادة المحاولة تلقائيًا." };
  }
  return { status: "failed", error: describeRemoteError(response.error, FAILED) };
}

function batchPayload(item: SyncItem): unknown {
  const key = item.idempotency_key || item.id;
  if (item.kind === "sale_complete") {
    return salePayload(key, item.payload, item.actor_id);
  }
  if (item.kind === "sale_refund") {
    return {
      id: item.id,
      idempotency_key: key,
      client_sync_id: key,
      sale_id: item.payload.sale_id,
      items: item.payload.items,
      notes: item.payload.notes,
    };
  }
  if ((item.kind === "product_create" || item.kind === "product_update") && "fields" in item.payload) {
    // pos1_flush_outbox reads payload.fields, not a flattened product object.
    const fields = productSyncFields(item);
    return {
      id: item.payload.id,
      opening_stock: item.kind === "product_create" ? fields.stock_qty : undefined,
      fields,
    };
  }
  return item.payload;
}

function parseJson(data: unknown): unknown {
  if (typeof data !== "string") {
    return data;
  }
  try {
    return JSON.parse(data) as unknown;
  } catch (error) {
    console.warn("pos1_flush_outbox answer was not JSON", error);
    return data;
  }
}

function jobAccepted(body: Record<string, unknown>): boolean {
  const result = asFields(body.result);
  return (
    body.ok === true ||
    body.ok === "true" ||
    body.archived === true ||
    body.archived === "true" ||
    result.ok === true ||
    result.archived === true ||
    isAcceptedSyncAnswer(body) ||
    isAcceptedSyncAnswer(body.result) ||
    body.status === "synced"
  );
}

function jobKey(body: Record<string, unknown>): string {
  for (const key of [body.id, body.job_id, body.idempotency_key, body.idempotencyKey, body.client_sync_id, body.clientSyncId]) {
    if (typeof key === "string" && key) {
      return key;
    }
  }
  return "";
}

export function parseBatchOutcomes(data: unknown, items: SyncItem[] = []): Map<string, Outcome> | null {
  const payload = parseJson(data);
  const rows = Array.isArray(payload) ? payload : Array.isArray(asFields(payload).results) ? (asFields(payload).results as unknown[]) : null;
  if (!rows) {
    return null;
  }
  const aliases = new Map<string, string>();
  for (const item of items) {
    aliases.set(item.id, item.id);
    if (item.idempotency_key) {
      aliases.set(item.idempotency_key, item.id);
    }
    if (item.client_sync_id) {
      aliases.set(item.client_sync_id, item.id);
    }
  }
  const outcomes = new Map<string, Outcome>();
  for (const row of rows) {
    const body = asFields(row);
    const raw = jobKey(body);
    const id = aliases.get(raw) || raw;
    if (!id) {
      continue;
    }
    if (body.ok === false || body.status === "failed") {
      const error = typeof body.error === "string" && body.error.trim() ? body.error : FAILED;
      console.error("sync RPC failed", { rpc: "pos1_flush_outbox", status: 200, job: id, message: error });
      outcomes.set(id, { status: "failed", error });
      continue;
    }
    if (jobAccepted(body)) {
      outcomes.set(id, { status: "synced", result: rpcBody(body.result ?? body) });
    }
  }
  return outcomes;
}

export type BatchFlushResult = { status: "ok"; outcomes: Map<string, Outcome> } | { status: "skip" };

/** Primary path: `supabase.rpc('pos1_flush_outbox', { p_jobs: batch })`. */
export async function flushOutboxBatch(items: SyncItem[]): Promise<BatchFlushResult> {
  if (items.length === 0) {
    return { status: "ok", outcomes: new Map() };
  }
  const batch = items.map((item) => ({ ...toOutboxRecord(item), actor_id: item.actor_id, kind: item.kind, payload: batchPayload(item) }));
  try {
    const response = await rpc("pos1_flush_outbox", { p_jobs: batch });
    if (response.error) {
      return { status: "skip" };
    }
    const data = parseJson(response.data);
    if (isAcceptedSyncAnswer(data) && !Array.isArray(data) && !Array.isArray(asFields(data).results)) {
      const outcomes = new Map(items.map((item) => [item.id, { status: "synced" as const, result: rpcBody(data) }]));
      await Promise.all(items.map((item) => persistProductCloud(item)));
      return { status: "ok", outcomes };
    }
    const outcomes = parseBatchOutcomes(data, items);
    if (outcomes) {
      await Promise.all(items.filter((item) => outcomes.get(item.id)?.status === "synced").map((item) => persistProductCloud(item)));
    }
    return outcomes ? { status: "ok", outcomes } : { status: "skip" };
  } catch (error) {
    console.error("sync RPC failed", {
      rpc: "pos1_flush_outbox",
      status: -1,
      message: error instanceof Error ? error.message : String(error),
    });
    return { status: "skip" };
  }
}

/** Tier 2 then existing sender. Schema errors become a single failed job. */
export async function sendFlushJob(item: SyncItem, ids: MirrorMeta["ids"], full = false): Promise<Sent> {
  try {
    const dedicated = await sendDedicated(item);
    if (dedicated?.status === "synced") {
      await persistProductCloud(item);
      const result = dedicated.result ?? {};
      const remote = result.sale_id ?? result.refund_id ?? result.shift_id ?? result.id;
      const idsMap = typeof remote === "string" && remote && remote !== item.id ? { [item.id]: remote } : undefined;
      return { outcome: dedicated, ids: idsMap };
    }
    if (dedicated?.status === "failed") {
      return { outcome: dedicated };
    }
    const sent = await sendOperation(item, ids, full);
    if (sent.outcome.status === "synced") {
      await persistProductCloud(item);
    }
    if ((sent.outcome.status === "retry" || sent.outcome.status === "failed") && isSchemaOutcome(sent.outcome)) {
      return { outcome: failedSchema(sent.outcome.error || SCHEMA_FAILED) };
    }
    return sent;
  } catch (error) {
    console.error("flush job failed", item.kind, error);
    const thrown = { data: null, error: { message: error instanceof Error ? `${error.name}: ${error.message}` : String(error) }, status: -1 };
    if (isTransient(thrown)) {
      return { outcome: { status: "retry", error: "تعذر الوصول إلى الخادم. ستتم إعادة المحاولة تلقائيًا." } };
    }
    return { outcome: failedSchema(error instanceof Error ? error.message : SCHEMA_FAILED) };
  }
}

export function markFailed(item: SyncItem, error: string, at: string): SyncItem {
  return { ...item, status: "failed", error, lastError: error, failedAt: at, next_retry_at: null };
}
