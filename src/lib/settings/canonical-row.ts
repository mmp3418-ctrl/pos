import type { SupabaseClient } from "@supabase/supabase-js";

import type { AppDb } from "@/lib/data/db";
import { logHttp400 } from "@/lib/offline/remote";

/** The single store_settings row of the compact schema. */
export const CANONICAL_SETTINGS_ID = "default";

type Row = Record<string, unknown>;
type RowError = { code?: string; message: string; details?: string | null };
export type SettingsRowResult = { data: Row | null; error: RowError | null; status: number };

// The full schema keys its single row with id = true, which rejects 'default'.
let legacyKey = false;

function isWrongKeyType(error: RowError | null): boolean {
  return error?.code === "22P02" || error?.code === "42883";
}

/** Reads the canonical settings row, or the only row of schemas keyed differently. */
export async function fetchSettingsRow(
  db: AppDb | SupabaseClient,
  columns = "*",
  options: { signal?: AbortSignal; retry?: boolean } = {},
): Promise<SettingsRowResult> {
  const client = db as SupabaseClient;
  const read = async (canonical: boolean): Promise<SettingsRowResult> => {
    const selected = client.from("store_settings").select(columns);
    let query = canonical ? selected.eq("id", CANONICAL_SETTINGS_ID) : selected.limit(1);
    if (options.retry === false) {
      query = query.retry(false);
    }
    if (options.signal) {
      query = query.abortSignal(options.signal);
    }
    const { data, error, status } = await query.maybeSingle();
    // UUID-keyed live rows reject id "default". That probe is expected, then the only row is read.
    const expectedKeyProbe = canonical && isWrongKeyType(error);
    if (error && status === 400 && !expectedKeyProbe) {
      logHttp400("store_settings", { status, error });
    }
    return { data: (data as Row | null) ?? null, error, status };
  };

  if (!legacyKey) {
    const result = await read(true);
    if (result.data || (result.error && !isWrongKeyType(result.error))) {
      return result;
    }
    legacyKey = isWrongKeyType(result.error);
  }
  return read(false);
}

/** The id to address when writing `row`. */
export function settingsRowId(row: Row): string | number | boolean {
  return typeof row.id === "string" || typeof row.id === "number" || typeof row.id === "boolean"
    ? row.id
    : CANONICAL_SETTINGS_ID;
}
