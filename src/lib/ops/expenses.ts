import { majorToMinor, minorToDecimalString } from "@/lib/pos/money";
import { newId } from "@/lib/pos/id";
import { idbClearStores, idbDeleteMissing, idbGetAll, idbPut, POS_EXPENSES } from "@/lib/pos/idb";
import { invokePayloadRpc } from "@/lib/ops/rpc";
import type { ExpenseCategory, StoreExpense } from "@/lib/ops/types";
import { createClient } from "@/lib/supabase/client";
import { bumpLastSyncedAt, readLastSyncedAt, shouldWipeMissing } from "@/lib/sync/cursor";
import { enqueueOp, hasPendingKind } from "@/lib/sync/outbox";
import { mergeRemoteRecords } from "@/lib/sync/merge-list";
import { withOutbox } from "@/lib/sync/track";

export async function loadExpenses(): Promise<StoreExpense[]> {
  try {
    return (await idbGetAll<StoreExpense>(POS_EXPENSES)).sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at));
  } catch (error) {
    console.warn("reading expenses failed", error);
    return [];
  }
}

export async function saveExpense(entry: StoreExpense): Promise<void> {
  await idbPut(POS_EXPENSES, entry);
  if (entry.sync_status !== "synced") {
    await enqueueOp("expense", entry.id, entry.idempotency_key, {
      operation: "upsert",
      payload: { id: entry.id, title: entry.title, amount_minor: entry.amount_minor },
    });
  }
}

function expensePayload(entry: StoreExpense) {
  return {
    id: entry.id,
    idempotency_key: entry.idempotency_key,
    title: entry.title,
    category: entry.category,
    amount: minorToDecimalString(entry.amount_minor),
    occurred_on: entry.occurred_on,
    notes: entry.notes,
    created_at: entry.created_at,
  };
}

export async function syncExpense(entry: StoreExpense): Promise<StoreExpense> {
  return withOutbox(
    "expense",
    entry.id,
    async () => {
      const working: StoreExpense = { ...entry, sync_status: "syncing", last_error: null };
      await saveExpense(working);
      try {
        const payload = expensePayload(working);
        const result = await invokePayloadRpc("pos_upsert_expense", payload, {
          p_id: payload.id,
          p_idempotency_key: payload.idempotency_key,
          p_payload: payload,
        });
        if (result.error) {
          const failed: StoreExpense = { ...working, sync_status: "failed", last_error: result.error.message || "تعذر مزامنة المصروف." };
          await saveExpense(failed);
          return failed;
        }
        const synced: StoreExpense = { ...working, sync_status: "synced", last_error: null };
        await saveExpense(synced);
        return synced;
      } catch (error) {
        console.warn("expense sync failed", error instanceof Error ? error.name : "unknown");
        const failed: StoreExpense = { ...working, sync_status: "failed", last_error: "تعذر مزامنة المصروف. ستتم إعادة المحاولة تلقائياً." };
        await saveExpense(failed);
        return failed;
      }
    },
    (row) => row.sync_status === "synced",
    entry.idempotency_key,
  );
}

let flushing = false;

export async function flushPendingExpenses(): Promise<void> {
  if (flushing) {
    return;
  }
  flushing = true;
  try {
    const pending = (await loadExpenses()).filter((row) => row.sync_status !== "synced");
    for (const entry of pending) {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        return;
      }
      await syncExpense(entry);
    }
  } finally {
    flushing = false;
  }
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function mapExpenseRow(row: Record<string, unknown>): StoreExpense | null {
  const id = asText(row.id);
  const title = asText(row.title);
  if (!id || !title) {
    return null;
  }
  const amountRaw = row.amount_minor ?? row.amount;
  const amount_minor =
    typeof amountRaw === "number" && Number.isInteger(amountRaw) && amountRaw >= 0 && "amount_minor" in row
      ? amountRaw
      : majorToMinor((amountRaw as string | number | undefined) ?? 0);
  return {
    id,
    idempotency_key: asText(row.idempotency_key) || id,
    title,
    category: (asText(row.category) || "أخرى") as ExpenseCategory,
    amount_minor,
    occurred_on: asText(row.occurred_on) || asText(row.date).slice(0, 10) || new Date().toISOString().slice(0, 10),
    notes: asText(row.notes),
    created_at: asText(row.created_at) || new Date().toISOString(),
    sync_status: "synced",
    last_error: null,
  };
}

export async function pullExpenses(): Promise<StoreExpense[]> {
  const local = await loadExpenses();
  try {
    const client = createClient();
    const since = readLastSyncedAt("expenses");
    let query = client.from("expenses").select("id, title, category, amount, occurred_on, notes, created_at, updated_at, idempotency_key").order("created_at", { ascending: false }).limit(500);
    if (since) {
      query = query.gt("updated_at", since);
    }
    let result = await query;
    let incremental = Boolean(since) && !result.error;
    if (result.error) {
      result = (await client.from("expenses").select("id, title, category, amount, occurred_on, notes, created_at, idempotency_key").order("created_at", { ascending: false }).limit(500)) as typeof result;
      incremental = false;
    }
    if (result.error) {
      throw result.error;
    }
    const remote = (result.data ?? [])
      .map((row) => mapExpenseRow(row as Record<string, unknown>))
      .filter((row): row is StoreExpense => row !== null);
    const wipeMissing = shouldWipeMissing(incremental, await hasPendingKind("expense"));
    const merged = mergeRemoteRecords(local, remote, wipeMissing).sort(
      (a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at),
    );
    if (wipeMissing && merged.length === 0) {
      await idbClearStores([POS_EXPENSES]);
      bumpLastSyncedAt("expenses", [new Date().toISOString()]);
      return [];
    }
    for (const row of merged) {
      await saveExpense(row);
    }
    if (wipeMissing) {
      await idbDeleteMissing(POS_EXPENSES, new Set(merged.map((row) => row.id)));
    }
    bumpLastSyncedAt(
      "expenses",
      remote.map((row) => row.created_at),
    );
    return merged;
  } catch (error) {
    console.warn("expenses pull failed", error);
    return local;
  }
}

export async function createExpense(input: {
  title: string;
  category: ExpenseCategory;
  amount_major: string;
  occurred_on: string;
  notes: string;
}): Promise<{ entry: StoreExpense } | { error: string }> {
  const title = input.title.trim();
  if (!title) {
    return { error: "أدخل عنوان المصروف." };
  }
  const amount_minor = majorToMinor(input.amount_major);
  if (amount_minor <= 0) {
    return { error: "أدخل مبلغاً أكبر من صفر." };
  }
  const occurred_on = input.occurred_on.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(occurred_on)) {
    return { error: "اختر تاريخاً صالحاً." };
  }
  const id = newId();
  const entry: StoreExpense = {
    id,
    idempotency_key: id,
    title,
    category: input.category,
    amount_minor,
    occurred_on,
    notes: input.notes.trim(),
    created_at: new Date().toISOString(),
    sync_status: "pending",
    last_error: null,
  };
  try {
    await saveExpense(entry);
    const synced = await syncExpense(entry);
    return { entry: synced };
  } catch (error) {
    console.warn("saving expense locally failed", error);
    return { error: "تعذر حفظ المصروف على هذا الجهاز." };
  }
}
