import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";

import { POS_SESSION_HEADER, sessionToken } from "@/lib/auth/session";
import { requireSupabasePublicConfig } from "@/lib/env";

let client: SupabaseClient | null = null;

function readPosToken(): string | null {
  const fromSession = sessionToken();
  if (fromSession) {
    return fromSession;
  }
  if (typeof window === "undefined") {
    return null;
  }
  const fromRaw = (raw: string | null): string | null => {
    if (!raw) {
      return null;
    }
    try {
      const parsed = JSON.parse(raw) as { token?: unknown };
      return typeof parsed.token === "string" && parsed.token ? parsed.token : null;
    } catch {
      try {
        const parsed = JSON.parse(decodeURIComponent(raw)) as { token?: unknown };
        return typeof parsed.token === "string" && parsed.token ? parsed.token : null;
      } catch {
        return null;
      }
    }
  };
  try {
    for (let index = 0; index < window.sessionStorage.length; index += 1) {
      const key = window.sessionStorage.key(index);
      if (key?.includes("pos-session")) {
        const token = fromRaw(window.sessionStorage.getItem(key));
        if (token) {
          return token;
        }
      }
    }
  } catch (error) {
    console.warn("reading saved POS session failed", error);
  }
  const cookie = document.cookie.split("; ").find((part) => part.includes("manzuma_pos="));
  return cookie ? fromRaw(cookie.slice(cookie.indexOf("=") + 1)) : null;
}

function fetchWithPosSession(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const token = readPosToken();
  if (!token) {
    return fetch(input, init);
  }
  const headers = new Headers(init?.headers);
  headers.set(POS_SESSION_HEADER, token);
  return fetch(input, { ...init, headers });
}

/** Browser/server client with URL and anon key only. */
export function createClient(): SupabaseClient {
  if (!client) {
    const { url, anonKey } = requireSupabasePublicConfig();
    client = createSupabaseClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      db: { retry: false },
      global: { fetch: fetchWithPosSession },
    });
  }
  return client;
}

export function resetClient(): void {
  client = null;
}
