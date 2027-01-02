import { defaultPermissionsForRole, normalizePermissions, type PageKey } from "@/lib/settings/permissions";

export type PosUser = {
  id: string;
  username: string;
  full_name: string | null;
  role: "admin" | "cashier";
  permissions: PageKey[];
};

export type PosSession = {
  user: PosUser;
  token: string | null;
  signed_in_at: string;
};

export const SESSION_STORAGE_KEY = "manzuma.pos-session.v1";
export const SESSION_LOCAL_KEY = "manzuma.pos-session.local.v1";
export const SESSION_COOKIE = "manzuma_pos";
export const SESSION_EVENT = "manzuma.pos-session-changed";
export const POS_SESSION_HEADER = "x-pos-session";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function parseSession(value: unknown): PosSession | null {
  const body = asRecord(value);
  const userBody = asRecord(body?.user) ?? body;
  if (!body || !userBody) {
    return null;
  }
  const id = typeof userBody.id === "string" ? userBody.id : typeof body.user_id === "string" ? body.user_id : "";
  const username = typeof userBody.username === "string" ? userBody.username.trim() : "";
  if (!id || !username) {
    return null;
  }
  const tokenValue = body.token ?? body.session_token ?? asRecord(body.session)?.token;
  const role = userBody.role === "cashier" ? "cashier" : "admin";
  const permissions = normalizePermissions(
    userBody.permissions ?? userBody.pages ?? userBody.allowed_pages ?? body.permissions ?? body.pages,
    role,
  );
  return {
    user: {
      id,
      username,
      full_name: typeof userBody.full_name === "string" ? userBody.full_name : null,
      role,
      permissions: permissions.length > 0 ? permissions : defaultPermissionsForRole(role),
    },
    token: typeof tokenValue === "string" && tokenValue ? tokenValue : null,
    signed_in_at: typeof body.signed_in_at === "string" ? body.signed_in_at : new Date().toISOString(),
  };
}

function readCookie(): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const prefix = `${SESSION_COOKIE}=`;
  const match = document.cookie.split("; ").find((part) => part.startsWith(prefix));
  return match ? decodeURIComponent(match.slice(prefix.length)) : null;
}

function writeCookie(raw: string, maxAge: number): void {
  if (typeof document === "undefined") {
    return;
  }
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${SESSION_COOKIE}=${encodeURIComponent(raw)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
}

function readStoredSession(storage: Storage, key: string): PosSession | null {
  try {
    return parseSession(JSON.parse(storage.getItem(key) ?? "null"));
  } catch (error) {
    console.warn("session storage unreadable", error);
    return null;
  }
}

export function readSession(): PosSession | null {
  if (typeof window === "undefined") {
    return null;
  }
  const fromSession = readStoredSession(window.sessionStorage, SESSION_STORAGE_KEY);
  if (fromSession) {
    return fromSession;
  }
  const fromLocal = readStoredSession(window.localStorage, SESSION_LOCAL_KEY);
  if (fromLocal) {
    return fromLocal;
  }
  try {
    const cookie = readCookie();
    return cookie ? parseSession(JSON.parse(cookie)) : null;
  } catch (error) {
    console.warn("session cookie unreadable", error);
    return null;
  }
}

export function saveSession(session: PosSession): void {
  const raw = JSON.stringify(session);
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, raw);
  } catch (error) {
    console.warn("session could not be saved", error);
  }
  try {
    window.localStorage.setItem(SESSION_LOCAL_KEY, raw);
  } catch (error) {
    console.warn("session local cache could not be saved", error);
  }
  writeCookie(raw, 60 * 60 * 24 * 30);
  window.dispatchEvent(new Event(SESSION_EVENT));
}

export function clearSession(): void {
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch (error) {
    console.warn("session could not be cleared", error);
  }
  try {
    window.localStorage.removeItem(SESSION_LOCAL_KEY);
  } catch (error) {
    console.warn("session local cache could not be cleared", error);
  }
  writeCookie("", 0);
  window.dispatchEvent(new Event(SESSION_EVENT));
}

export function sessionToken(): string | null {
  return readSession()?.token ?? null;
}

export function patchSessionUser(user: Partial<PosUser>): PosSession | null {
  const session = readSession();
  if (!session) {
    return null;
  }
  const next = { ...session, user: { ...session.user, ...user } };
  saveSession(next);
  return next;
}
