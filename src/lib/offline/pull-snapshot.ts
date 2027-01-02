import { normalizeRow } from "@/lib/offline/normalize";
import { deadline, isMissingFunction, isMissingTable, logRpcFailure, observe, type RemoteResponse } from "@/lib/offline/remote";
import { MIRRORED_TABLES, isMirroredTable, type MirroredTable, type Row } from "@/lib/offline/tables";
import { createSyncClient } from "@/lib/supabase/client";

type Fields = Record<string, unknown>;

export type CloudSnapshot = {
  tables: Partial<Record<MirroredTable, Row[]>>;
  settings: Fields | null;
  archiveKeys: Set<string>;
};

const TABLE_ALIASES: Record<string, MirroredTable> = {
  products: "products",
  categories: "categories",
  sales: "sales",
  sale_items: "sale_items",
  shifts: "shifts",
  sale_refunds: "sale_refunds",
  returns: "sale_refunds",
  sale_refund_items: "sale_refund_items",
  return_items: "sale_refund_items",
  customers: "customers",
  debts: "customers",
  payments: "payments",
  expenses: "expenses",
  stock_movements: "stock_movements",
  suppliers: "suppliers",
  purchases: "purchases",
};

const asRows = (value: unknown): Fields[] =>
  Array.isArray(value) ? value.filter((row): row is Fields => Boolean(row && typeof row === "object" && !Array.isArray(row))) : [];

const asFields = (value: unknown): Fields => (value && typeof value === "object" && !Array.isArray(value) ? (value as Fields) : {});

function rowId(row: Fields): string | null {
  const id = row.id ?? row.product_id ?? row.sale_id;
  return typeof id === "string" && id ? id : typeof id === "number" ? String(id) : null;
}

function collectArchiveKeys(rows: Fields[]): Set<string> {
  const keys = new Set<string>();
  for (const row of rows) {
    for (const value of [row.id, row.idempotency_key, row.client_sync_id]) {
      if (typeof value === "string" && value) {
        keys.add(value);
      }
    }
    const payload = asFields(row.payload);
    for (const value of [payload.id, payload.idempotency_key, payload.client_sync_id, payload.sale_id]) {
      if (typeof value === "string" && value) {
        keys.add(value);
      }
    }
  }
  return keys;
}

/** Turns a snapshot RPC body into mirrored tables, settings, and archived keys. */
export function parseCloudSnapshot(raw: unknown): CloudSnapshot {
  const body = asFields(Array.isArray(raw) ? raw[0] : raw);
  const nested = asFields(body.data ?? body.snapshot ?? body.result);
  const source = Object.keys(nested).length > 0 ? { ...body, ...nested } : body;
  const tables: Partial<Record<MirroredTable, Row[]>> = {};

  for (const [alias, table] of Object.entries(TABLE_ALIASES)) {
    if (!(alias in source) || tables[table]?.length) {
      continue;
    }
    tables[table] = asRows(source[alias]).flatMap((row) => {
      const id = rowId(row);
      return id ? [normalizeRow(table, { ...row, id })] : [];
    });
  }

  const settingsRows = asRows(source.store_settings);
  const settings = settingsRows[0] ?? (Object.keys(asFields(source.store_settings)).length > 0 ? asFields(source.store_settings) : null);
  return { tables, settings, archiveKeys: collectArchiveKeys(asRows(source.sync_archive)) };
}

export function snapshotRpcUnavailable(response: RemoteResponse): boolean {
  const code = response.error?.code ?? "";
  return (
    isMissingFunction(response) ||
    isMissingTable(response) ||
    response.status === 404 ||
    code === "PGRST202" ||
    code === "42883" ||
    code === "42703" ||
    code === "42P01"
  );
}

async function readTable(table: string): Promise<Fields[] | null> {
  const response = observe((await createSyncClient().from(table).select("*").limit(5000).abortSignal(deadline())) as RemoteResponse<Fields[]>);
  if (response.error) {
    if (isMissingTable(response)) {
      return null;
    }
    logRpcFailure(table, response);
    return null;
  }
  return response.data ?? [];
}

async function fallbackSnapshot(): Promise<CloudSnapshot> {
  const tables: Partial<Record<MirroredTable, Row[]>> = {};
  await Promise.all(
    MIRRORED_TABLES.map(async (table) => {
      const rows = await readTable(table);
      if (rows) {
        tables[table] = rows.flatMap((row) => {
          const id = rowId(row);
          return id ? [normalizeRow(table, { ...row, id })] : [];
        });
      }
    }),
  );

  if (!tables.sale_refunds) {
    const returns = await readTable("returns");
    if (returns) {
      tables.sale_refunds = returns.flatMap((row) => {
        const id = rowId(row);
        return id ? [normalizeRow("sale_refunds", { ...row, id })] : [];
      });
    }
  }
  if (!tables.customers) {
    const debts = await readTable("debts");
    if (debts) {
      tables.customers = debts.flatMap((row) => {
        const id = rowId(row);
        return id ? [normalizeRow("customers", { ...row, id })] : [];
      });
    }
  }

  const settingsRows = (await readTable("store_settings")) ?? [];
  const archive = (await readTable("sync_archive")) ?? [];
  return { tables, settings: settingsRows[0] ?? null, archiveKeys: collectArchiveKeys(archive) };
}

/** Pulls the store snapshot. A broken RPC falls back to table reads. */
export async function fetchCloudSnapshot(): Promise<CloudSnapshot | null> {
  try {
    const response = observe((await createSyncClient().rpc("pos1_pull_snapshot").abortSignal(deadline())) as RemoteResponse);
    if (!response.error && response.data) {
      const parsed = parseCloudSnapshot(response.data);
      if (Object.keys(parsed.tables).some((table) => isMirroredTable(table))) {
        return parsed;
      }
    } else if (response.error) {
      logRpcFailure("pos1_pull_snapshot", response);
      if (!snapshotRpcUnavailable(response) && response.status !== 400) {
        return fallbackSnapshot();
      }
    }
  } catch (error) {
    console.warn("pos1_pull_snapshot failed", error instanceof Error ? error.message : error);
  }
  try {
    return await fallbackSnapshot();
  } catch (error) {
    console.warn("cloud table fallback failed", error instanceof Error ? error.message : error);
    return null;
  }
}
