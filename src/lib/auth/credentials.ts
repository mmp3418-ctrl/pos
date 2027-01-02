export const CREDENTIALS_STORAGE_KEY = "manzuma.admin-credentials.v1";
export const DEFAULT_ADMIN_USERNAME = "admin";
export const DEFAULT_ADMIN_PASSWORD = "123456";

export type LocalCredentialRecord = {
  username: string;
  password_hash: string;
  updated_at: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

export function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

export function validateUsername(value: string): string | null {
  const username = normalizeUsername(value);
  if (username.length < 2 || username.length > 32) {
    return "اسم المستخدم يجب أن يكون بين حرفين و32 حرفاً.";
  }
  if (!/^[a-z0-9._-]+$/i.test(username)) {
    return "اسم المستخدم يقبل الحروف الإنجليزية والأرقام والنقطة والشرطة فقط.";
  }
  return null;
}

export function validatePassword(value: string): string | null {
  if (value.length < 6 || value.length > 72) {
    return "كلمة المرور يجب أن تكون بين 6 و72 خانة.";
  }
  return null;
}

export async function hashCredential(username: string, password: string): Promise<string> {
  const payload = new TextEncoder().encode(`${normalizeUsername(username)}\u0000${password}`);
  const digest = await crypto.subtle.digest("SHA-256", payload);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function readLocalCredentials(): LocalCredentialRecord | null {
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const parsed = asRecord(JSON.parse(window.localStorage.getItem(CREDENTIALS_STORAGE_KEY) ?? "null"));
    const username = typeof parsed?.username === "string" ? normalizeUsername(parsed.username) : "";
    const password_hash = typeof parsed?.password_hash === "string" ? parsed.password_hash : "";
    const updated_at = typeof parsed?.updated_at === "string" ? parsed.updated_at : "";
    if (!username || !password_hash || password_hash.length < 32) {
      return null;
    }
    return { username, password_hash, updated_at };
  } catch (error) {
    console.warn("local credential record unreadable", error);
    return null;
  }
}

export async function saveLocalCredentials(username: string, password: string): Promise<void> {
  const record: LocalCredentialRecord = {
    username: normalizeUsername(username),
    password_hash: await hashCredential(username, password),
    updated_at: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(CREDENTIALS_STORAGE_KEY, JSON.stringify(record));
  } catch (error) {
    console.warn("local credential record could not be saved", error);
  }
}

export async function localCredentialsMatch(username: string, password: string): Promise<boolean> {
  const stored = readLocalCredentials();
  if (!stored) {
    return false;
  }
  const incoming = await hashCredential(username, password);
  return stored.username === normalizeUsername(username) && stored.password_hash === incoming;
}

export async function ensureDefaultCredentials(): Promise<void> {
  if (readLocalCredentials()) {
    return;
  }
  await saveLocalCredentials(DEFAULT_ADMIN_USERNAME, DEFAULT_ADMIN_PASSWORD);
}
