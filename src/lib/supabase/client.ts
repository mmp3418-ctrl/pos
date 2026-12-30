import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";

import { readPosSession } from "@/lib/auth/pos-session";
import { POS_SESSION_HEADER } from "@/lib/auth/pos-user";
import { requireSupabasePublicConfig } from "@/lib/env";
import type { Database } from "@/types/database";

let client: SupabaseClient<Database> | null = null;

function fetchWithSession(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const token = readPosSession()?.token;
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (!token || !url.includes("/rest/v1/")) {
    return fetch(input, init);
  }
  const headers = new Headers(init?.headers);
  headers.set(POS_SESSION_HEADER, token);
  return fetch(input, { ...init, headers });
}

export function createClient(): SupabaseClient<Database> {
  if (!client) {
    const { url, anonKey } = requireSupabasePublicConfig();
    client = createSupabaseClient<Database>(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { fetch: fetchWithSession },
    });
  }
  return client;
}
