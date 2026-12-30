import type { AppDb } from "@/lib/data/db";
import { afterSuccessfulMutation } from "@/lib/data/mutate";
import type { Json, UserRole } from "@/types/database";

export type ProfilePermissions = {
  pos: boolean;
  sales: boolean;
  reports: boolean;
  expenses: boolean;
  products: boolean;
  settings: boolean;
  customers: boolean;
  purchases: boolean;
};

export const DEFAULT_CASHIER_PERMISSIONS: ProfilePermissions = {
  pos: true,
  sales: true,
  reports: false,
  expenses: true,
  products: true,
  settings: false,
  customers: true,
  purchases: false,
};

export type StoreUserRow = {
  id: string;
  full_name: string | null;
  username: string | null;
  role: UserRole;
  is_active: boolean;
  permissions: ProfilePermissions;
};

function asPermissions(value: unknown): ProfilePermissions {
  const source =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};

  return {
    pos: source.pos !== false,
    sales: source.sales !== false,
    reports: source.reports === true,
    expenses: source.expenses !== false,
    products: source.products !== false,
    settings: source.settings === true,
    customers: source.customers !== false,
    purchases: source.purchases === true,
  };
}

export async function loadStoreUsers(db: AppDb): Promise<StoreUserRow[]> {
  const withExtras = await db
    .from("profiles")
    .select("id, full_name, username, role, is_active, permissions")
    .order("full_name");

  const result = withExtras.error
    ? await db.from("profiles").select("id, full_name, role, is_active").order("full_name")
    : withExtras;

  if (result.error) {
    throw new Error("تعذر تحميل المستخدمين.");
  }

  return (result.data ?? []).map((row) => ({
    id: row.id,
    full_name: row.full_name,
    username: "username" in row && typeof row.username === "string" ? row.username : null,
    role: row.role,
    is_active: row.is_active,
    permissions: asPermissions("permissions" in row ? row.permissions : null),
  }));
}

async function readApiError(response: Response): Promise<string> {
  try {
    const payload = (await response.json()) as { error?: string };
    return payload.error || "تعذر تنفيذ العملية.";
  } catch {
    return "تعذر تنفيذ العملية.";
  }
}

export async function updateStoreUser(input: {
  actorId: string;
  userId: string;
  fullName?: string;
  username?: string;
  role?: UserRole;
  isActive?: boolean;
  permissions?: ProfilePermissions;
}): Promise<{ error: string | null }> {
  if (input.userId === input.actorId && input.isActive === false) {
    return { error: "لا يمكن تعطيل حسابك الحالي." };
  }

  const response = await fetch("/api/admin/users", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      userId: input.userId,
      fullName: input.fullName,
      username: input.username,
      role: input.role,
      isActive: input.isActive,
      permissions: input.permissions as Json | undefined,
    }),
  });

  if (!response.ok) {
    return { error: await readApiError(response) };
  }

  await afterSuccessfulMutation("update_settings");
  return { error: null };
}

export async function inviteStoreUser(input: {
  username: string;
  password: string;
  fullName: string;
  role: UserRole;
}): Promise<{ error: string | null }> {
  const response = await fetch("/api/admin/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });

  if (!response.ok) {
    return { error: await readApiError(response) };
  }

  await afterSuccessfulMutation("update_settings");
  return { error: null };
}
