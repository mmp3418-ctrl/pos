"use client";

import { FormEvent, useCallback, useState } from "react";

import {
  inviteStoreUser,
  loadStoreUsers,
  updateStoreUser,
  type ProfilePermissions,
  type StoreUserRow,
} from "@/lib/data/profiles";
import { createClient } from "@/lib/supabase/client";
import { useDomainSync } from "@/providers/AppSyncProvider";
import type { UserRole } from "@/types/database";

const PERMISSION_LABELS: Array<{ key: keyof ProfilePermissions; label: string }> = [
  { key: "pos", label: "نقطة البيع" },
  { key: "products", label: "المنتجات" },
  { key: "sales", label: "المبيعات" },
  { key: "customers", label: "العملاء" },
  { key: "expenses", label: "المصروفات" },
  { key: "purchases", label: "المشتريات" },
  { key: "reports", label: "التقارير" },
  { key: "settings", label: "الإعدادات" },
];

export function UsersSettingsPanel({ actorId }: { actorId: string }) {
  const [users, setUsers] = useState<StoreUserRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [invitePending, setInvitePending] = useState(false);
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("cashier");
  const [drafts, setDrafts] = useState<Record<string, StoreUserRow>>({});

  const refresh = useCallback(async () => {
    try {
      const next = await loadStoreUsers(createClient());
      setUsers(next);
      setDrafts(Object.fromEntries(next.map((user) => [user.id, user])));
      setError(null);
    } catch {
      setError("تعذر تحميل المستخدمين.");
    } finally {
      setLoaded(true);
    }
  }, []);

  useDomainSync(["profiles", "settings"], refresh);

  function draftFor(user: StoreUserRow): StoreUserRow {
    return drafts[user.id] ?? user;
  }

  async function saveUser(user: StoreUserRow) {
    const draft = draftFor(user);
    setPendingId(user.id);
    const result = await updateStoreUser({
      actorId,
      userId: user.id,
      fullName: draft.full_name ?? "",
      username: draft.username ?? "",
      role: draft.role,
      isActive: draft.is_active,
      permissions: draft.permissions,
    });
    setPendingId(null);
    if (result.error) {
      setError(result.error);
      return;
    }
    await refresh();
  }

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (invitePending) {
      return;
    }

    setInvitePending(true);
    setError(null);
    const result = await inviteStoreUser({
      username,
      password,
      fullName,
      role,
    });
    setInvitePending(false);

    if (result.error) {
      setError(result.error);
      return;
    }

    setUsername("");
    setFullName("");
    setPassword("");
    setRole("cashier");
    await refresh();
  }

  return (
    <section className="space-y-4">
      <form className="grid gap-3 app-card md:grid-cols-2" onSubmit={handleInvite} noValidate>
        <h2 className="text-lg font-semibold md:col-span-2">إضافة مستخدم</h2>
        <label className="space-y-2 text-sm">
          <span className="font-medium">اسم المستخدم</span>
          <input
            dir="ltr"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            className="app-field"
          />
        </label>
        <label className="space-y-2 text-sm">
          <span className="font-medium">الاسم الظاهر</span>
          <input
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            className="app-field"
          />
        </label>
        <label className="space-y-2 text-sm">
          <span className="font-medium">كلمة المرور</span>
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="app-field"
          />
        </label>
        <label className="space-y-2 text-sm">
          <span className="font-medium">الدور</span>
          <select
            value={role}
            onChange={(event) => setRole(event.target.value as UserRole)}
            className="app-field"
          >
            <option value="cashier">كاشير</option>
            <option value="admin">مدير</option>
          </select>
        </label>
        <button
          type="submit"
          disabled={invitePending}
          className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60 md:col-span-2"
        >
          {invitePending ? "جارٍ الإضافة..." : "إضافة المستخدم"}
        </button>
      </form>

      <div className="app-card space-y-3">
        <h2 className="text-lg font-semibold">المستخدمون والصلاحيات</h2>
        {!loaded ? (
          <p className="text-sm text-muted">جارٍ تحميل المستخدمين...</p>
        ) : users.length === 0 ? (
          <p className="text-sm text-muted">لا يوجد مستخدمون بعد.</p>
        ) : (
          <ul className="space-y-3">
            {users.map((user) => {
              const draft = draftFor(user);
              const isSelf = user.id === actorId;
              return (
                <li key={user.id} className="space-y-3 rounded-md border border-border p-3">
                  <div className="grid gap-3 md:grid-cols-2">
                    <label className="space-y-2 text-sm">
                      <span className="font-medium">الاسم الظاهر</span>
                      <input
                        value={draft.full_name ?? ""}
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [user.id]: { ...draft, full_name: event.target.value },
                          }))
                        }
                        className="app-field"
                      />
                    </label>
                    <label className="space-y-2 text-sm">
                      <span className="font-medium">اسم المستخدم</span>
                      <input
                        dir="ltr"
                        value={draft.username ?? ""}
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [user.id]: { ...draft, username: event.target.value },
                          }))
                        }
                        className="app-field"
                      />
                    </label>
                    <label className="space-y-2 text-sm">
                      <span className="font-medium">الدور</span>
                      <select
                        value={draft.role}
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [user.id]: { ...draft, role: event.target.value as UserRole },
                          }))
                        }
                        className="app-field"
                      >
                        <option value="cashier">كاشير</option>
                        <option value="admin">مدير</option>
                      </select>
                    </label>
                    <label className="flex min-h-11 items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={draft.is_active}
                        disabled={isSelf}
                        onChange={(event) =>
                          setDrafts((current) => ({
                            ...current,
                            [user.id]: { ...draft, is_active: event.target.checked },
                          }))
                        }
                      />
                      الحساب نشط
                      {isSelf ? " · لا يمكن تعطيل حسابك" : ""}
                    </label>
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {PERMISSION_LABELS.map((item) => (
                      <label key={item.key} className="flex min-h-11 items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={draft.permissions[item.key]}
                          onChange={(event) =>
                            setDrafts((current) => ({
                              ...current,
                              [user.id]: {
                                ...draft,
                                permissions: {
                                  ...draft.permissions,
                                  [item.key]: event.target.checked,
                                },
                              },
                            }))
                          }
                        />
                        {item.label}
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={pendingId === user.id}
                    onClick={() => void saveUser(user)}
                    className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
                  >
                    {pendingId === user.id ? "جارٍ الحفظ..." : "حفظ المستخدم"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {error ? (
          <p role="alert" className="text-sm font-medium text-foreground">
            {error}
          </p>
        ) : null}
      </div>
    </section>
  );
}
