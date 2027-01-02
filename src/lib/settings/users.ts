import { normalizeUsername, validatePassword, validateUsername } from "@/lib/auth/credentials";
import { rpcErrorMessage, rpcSucceeded, unwrapRpc } from "@/lib/auth/rpc-envelope";
import { newId } from "@/lib/pos/id";
import { invokePayloadRpc } from "@/lib/ops/rpc";
import { createClient } from "@/lib/supabase/client";
import { mapStaffUser } from "@/lib/settings/map";
import { ALL_PAGE_KEYS, defaultPermissionsForRole, normalizePermissions, type PageKey } from "@/lib/settings/permissions";
import type { StaffRole, StaffUser } from "@/lib/settings/types";

export const USERS_STORAGE_KEY = "manzuma.pos-users.v1";

function isMissingRpc(error: { message?: string; code?: string } | null, functionName: string): boolean {
  if (!error) {
    return false;
  }
  if (error.code === "PGRST202") {
    return true;
  }
  const message = error.message?.toLowerCase() ?? "";
  return message.includes("could not find the function") && message.includes(functionName.toLowerCase());
}

export function readLocalUsers(): StaffUser[] {
  if (typeof window === "undefined") {
    return [];
  }
  try {
    const parsed = JSON.parse(window.localStorage.getItem(USERS_STORAGE_KEY) ?? "[]") as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.map(mapStaffUser).filter((row): row is StaffUser => row !== null);
  } catch (error) {
    console.warn("local users unreadable", error);
    return [];
  }
}

export function writeLocalUsers(users: StaffUser[]): StaffUser[] {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(users));
    } catch (error) {
      console.warn("local users could not be saved", error);
    }
  }
  return users;
}

function mergeUsers(local: StaffUser[], remote: StaffUser[]): StaffUser[] {
  const byId = new Map(remote.map((user) => [user.id, user]));
  const byName = new Map(remote.map((user) => [normalizeUsername(user.username), user]));
  for (const user of local) {
    const current = byId.get(user.id) ?? byName.get(normalizeUsername(user.username));
    if (!current || user.sync_status !== "synced") {
      byId.set(user.id, user);
    }
  }
  return [...byId.values()].sort((a, b) => a.username.localeCompare(b.username, "ar"));
}

export async function listUsers(): Promise<StaffUser[]> {
  const local = readLocalUsers();
  try {
    const client = createClient();
    const result = await client.rpc("pos_list_users");
    if (result.error) {
      if (!isMissingRpc(result.error, "pos_list_users")) {
        console.warn("pos_list_users failed", result.error.code ?? "unknown");
      }
      return local;
    }
    const body = unwrapRpc(result.data);
    const rows = Array.isArray(result.data)
      ? result.data
      : Array.isArray(body?.users)
        ? body.users
        : Array.isArray(body?.data)
          ? body.data
          : [];
    const remote = rows.map(mapStaffUser).filter((row): row is StaffUser => row !== null);
    const merged = mergeUsers(local, remote);
    writeLocalUsers(merged);
    return merged;
  } catch (error) {
    console.warn("listing users failed", error);
    return local;
  }
}

export type UpsertUserInput = {
  id?: string;
  username: string;
  full_name: string;
  password: string;
  role: StaffRole;
  is_active: boolean;
  permissions: PageKey[];
};

export async function upsertUser(input: UpsertUserInput): Promise<{ user: StaffUser } | { error: string }> {
  const username = normalizeUsername(input.username);
  const usernameError = validateUsername(username);
  if (usernameError) {
    return { error: usernameError };
  }
  const full_name = input.full_name.trim();
  if (!full_name) {
    return { error: "أدخل الاسم الظاهر." };
  }
  if (!input.id && !input.password) {
    return { error: "كلمة المرور مطلوبة عند إضافة مستخدم." };
  }
  if (input.password) {
    const passwordError = validatePassword(input.password);
    if (passwordError) {
      return { error: passwordError };
    }
  }
  const permissions = normalizePermissions(input.permissions, input.role);
  const existing = readLocalUsers();
  const id = input.id || newId();
  const localUser: StaffUser = {
    id,
    username,
    full_name,
    role: input.role,
    is_active: input.is_active,
    permissions: permissions.length ? permissions : defaultPermissionsForRole(input.role),
    sync_status: "pending",
    last_error: null,
  };
  writeLocalUsers([localUser, ...existing.filter((row) => row.id !== id && normalizeUsername(row.username) !== username)]);
  const payload = {
    id,
    username,
    full_name,
    display_name: full_name,
    password: input.password || undefined,
    role: input.role,
    is_active: input.is_active,
    permissions: Object.fromEntries(ALL_PAGE_KEYS.map((key) => [key, localUser.permissions.includes(key)])),
    pages: localUser.permissions,
  };
  try {
    const result = await invokePayloadRpc("pos_upsert_user", payload, {
      p_id: id,
      p_username: username,
      p_full_name: full_name,
      p_password: input.password || null,
      p_role: input.role,
      p_is_active: input.is_active,
      p_permissions: payload.permissions,
      p_payload: payload,
    });
    if (result.error) {
      if (isMissingRpc(result.error, "pos_upsert_user")) {
        const saved = { ...localUser, sync_status: "synced" as const, last_error: null };
        writeLocalUsers(readLocalUsers().map((row) => (row.id === id ? saved : row)));
        return { user: saved };
      }
      const failed = { ...localUser, sync_status: "failed" as const, last_error: "تعذر مزامنة المستخدم. ستتم إعادة المحاولة تلقائياً." };
      writeLocalUsers(readLocalUsers().map((row) => (row.id === id ? failed : row)));
      return { user: failed };
    }
    const body = unwrapRpc(result.data);
    if (body && !rpcSucceeded(body)) {
      return { error: rpcErrorMessage(body, "تعذر حفظ المستخدم.") };
    }
    const mapped = mapStaffUser(body) ?? { ...localUser, sync_status: "synced" as const, last_error: null };
    writeLocalUsers(readLocalUsers().map((row) => (row.id === id ? mapped : row)));
    return { user: mapped };
  } catch (error) {
    console.warn("upsert user failed", error instanceof Error ? error.name : "unknown");
    return { error: "تعذر حفظ المستخدم. حاول مرة أخرى." };
  }
}

export async function changeMyPassword(input: {
  currentPassword: string;
  newPassword: string;
}): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  if (!input.currentPassword) {
    return { ok: false, error: "أدخل كلمة المرور الحالية." };
  }
  const passwordError = validatePassword(input.newPassword);
  if (passwordError) {
    return { ok: false, error: passwordError };
  }
  try {
    const client = createClient();
    const named = await client.rpc("pos_change_my_password", {
      p_current_password: input.currentPassword,
      p_new_password: input.newPassword,
    });
    const result = named.error
      ? await client.rpc("pos_change_my_password", {
          current_password: input.currentPassword,
          new_password: input.newPassword,
        })
      : named;
    if (result.error) {
      if (isMissingRpc(result.error, "pos_change_my_password")) {
        const { localCredentialsMatch, saveLocalCredentials } = await import("@/lib/auth/credentials");
        const { readSession } = await import("@/lib/auth/session");
        const session = readSession();
        if (!session) {
          return { ok: false, error: "يجب تسجيل الدخول أولاً." };
        }
        if (!(await localCredentialsMatch(session.user.username, input.currentPassword))) {
          return { ok: false, error: "كلمة المرور الحالية غير صحيحة." };
        }
        await saveLocalCredentials(session.user.username, input.newPassword);
        return { ok: true, message: "تم تغيير كلمة المرور على هذا الجهاز." };
      }
      return { ok: false, error: "تعذر تغيير كلمة المرور. تحقق من كلمة المرور الحالية." };
    }
    const body = unwrapRpc(result.data);
    if (body && !rpcSucceeded(body)) {
      return { ok: false, error: rpcErrorMessage(body, "تعذر تغيير كلمة المرور.") };
    }
    const { saveLocalCredentials } = await import("@/lib/auth/credentials");
    const { readSession } = await import("@/lib/auth/session");
    const session = readSession();
    if (session) {
      await saveLocalCredentials(session.user.username, input.newPassword);
    }
    return { ok: true, message: "تم تغيير كلمة المرور بنجاح." };
  } catch (error) {
    console.warn("change password failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, error: "تعذر تغيير كلمة المرور. حاول مرة أخرى." };
  }
}
