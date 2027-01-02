"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { usePosSession } from "@/components/auth/usePosSession";
import { SETTINGS_FIELD } from "@/components/settings/field";
import { patchSessionUser } from "@/lib/auth/session";
import { PAGE_ITEMS, defaultPermissionsForRole, type PageKey } from "@/lib/settings/permissions";
import { changeMyPassword, listUsers, readLocalUsers, upsertUser } from "@/lib/settings/users";
import type { StaffRole, StaffUser } from "@/lib/settings/types";

const EMPTY_FORM = {
  id: "",
  username: "",
  full_name: "",
  password: "",
  role: "cashier" as StaffRole,
  is_active: true,
  permissions: defaultPermissionsForRole("cashier"),
};

export function UsersSection() {
  const session = usePosSession();
  const [users, setUsers] = useState<StaffUser[]>(() => (typeof window === "undefined" ? [] : readLocalUsers()));
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [formNotice, setFormNotice] = useState<string | null>(null);
  const [userBusy, setUserBusy] = useState(false);
  const userLock = useRef(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const passwordLock = useRef(false);

  async function refreshUsers() {
    setListError(null);
    setUsers(readLocalUsers());
    try {
      setUsers(await listUsers());
    } catch (cause) {
      console.warn("users list failed", cause);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refreshUsers();
  }, []);

  async function onChangePassword(event: FormEvent) {
    event.preventDefault();
    if (passwordLock.current || passwordBusy) {
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("تأكيد كلمة المرور الجديدة غير مطابق.");
      setPasswordNotice(null);
      return;
    }
    passwordLock.current = true;
    setPasswordBusy(true);
    setPasswordError(null);
    setPasswordNotice(null);
    try {
      const result = await changeMyPassword({ currentPassword, newPassword });
      if (!result.ok) {
        setPasswordError(result.error);
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordNotice(result.message);
    } finally {
      passwordLock.current = false;
      setPasswordBusy(false);
    }
  }

  function editUser(user: StaffUser) {
    setForm({
      id: user.id,
      username: user.username,
      full_name: user.full_name,
      password: "",
      role: user.role,
      is_active: user.is_active,
      permissions: user.permissions,
    });
    setFormError(null);
    setFormNotice(null);
  }

  function togglePermission(key: PageKey) {
    setForm((current) => ({
      ...current,
      permissions: current.permissions.includes(key)
        ? current.permissions.filter((item) => item !== key)
        : [...current.permissions, key],
    }));
  }

  async function onSaveUser(event: FormEvent) {
    event.preventDefault();
    if (userLock.current || userBusy) {
      return;
    }
    userLock.current = true;
    setUserBusy(true);
    setFormError(null);
    setFormNotice(null);
    try {
      const result = await upsertUser({
        id: form.id || undefined,
        username: form.username,
        full_name: form.full_name,
        password: form.password,
        role: form.role,
        is_active: form.is_active,
        permissions: form.permissions,
      });
      if ("error" in result) {
        setFormError(result.error);
        return;
      }
      if (session && (result.user.id === session.user.id || result.user.username === session.user.username)) {
        patchSessionUser({
          username: result.user.username,
          full_name: result.user.full_name,
          role: result.user.role,
          permissions: result.user.permissions,
        });
      }
      setFormNotice(
        result.user.sync_status === "synced"
          ? form.id
            ? "تم تحديث المستخدم."
            : "تمت إضافة المستخدم."
          : "حُفظ المستخدم محلياً وستتم مزامنته تلقائياً.",
      );
      setForm(EMPTY_FORM);
      await refreshUsers();
    } finally {
      userLock.current = false;
      setUserBusy(false);
    }
  }

  return (
    <div className="grid gap-4">
      <section className="surface-card p-5">
        <h2 className="text-lg font-semibold">تغيير كلمة السر</h2>
        <p className="mt-1 text-sm leading-6 text-zinc-600">
          الحساب الحالي: {session?.user.username ?? "—"}. أدخل كلمة المرور الحالية ثم الجديدة.
        </p>
        <form className="mt-5 grid gap-4 max-w-lg" onSubmit={(event) => void onChangePassword(event)}>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">كلمة المرور الحالية</span>
            <input
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              className={SETTINGS_FIELD}
              required
            />
          </label>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">كلمة المرور الجديدة</span>
            <input
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              className={SETTINGS_FIELD}
              required
            />
          </label>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">تأكيد كلمة المرور</span>
            <input
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              className={SETTINGS_FIELD}
              required
            />
          </label>
          {passwordError ? (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
              {passwordError}
            </p>
          ) : null}
          {passwordNotice ? (
            <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
              {passwordNotice}
            </p>
          ) : null}
          <button type="submit" className="btn-pos-primary max-w-xs" disabled={passwordBusy}>
            {passwordBusy ? "جارٍ الحفظ..." : "تغيير كلمة السر"}
          </button>
        </form>
      </section>

      <section className="surface-card p-5">
        <h2 className="text-lg font-semibold">إضافة وتعديل المستخدمين</h2>
        <p className="mt-1 text-sm leading-6 text-zinc-600">القائمة تُجلب عبر الدالة المخصصة فقط، دون قراءة جدول المستخدمين مباشرة.</p>
        {listError ? (
          <p role="alert" className="mt-3 text-sm text-red-700">
            {listError}
          </p>
        ) : null}
        {loading ? (
          <p className="mt-4 text-sm text-zinc-600">جارٍ تحميل المستخدمين...</p>
        ) : users.length === 0 ? (
          <p className="mt-4 text-sm text-zinc-600">لا يوجد مستخدمون بعد. أضف مستخدماً من النموذج أدناه.</p>
        ) : (
          <ul className="mt-4 space-y-2">
            {users.map((user) => (
              <li key={user.id} className="flex flex-wrap items-center justify-between gap-2 surface-card px-4 py-3">
                <div>
                  <p className="font-medium">{user.full_name}</p>
                  <p className="text-sm text-zinc-600">
                    {user.username} · {user.role === "admin" ? "مدير" : "كاشير"} · {user.is_active ? "مفعّل" : "معطّل"}
                  </p>
                </div>
                <button type="button" className="btn-pos min-h-11" onClick={() => editUser(user)}>
                  تعديل
                </button>
              </li>
            ))}
          </ul>
        )}

        <form className="mt-6 grid gap-4 md:grid-cols-2" onSubmit={(event) => void onSaveUser(event)}>
          <h3 className="text-base font-semibold md:col-span-2">{form.id ? "تعديل مستخدم" : "إضافة مستخدم"}</h3>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">اسم المستخدم</span>
            <input
              value={form.username}
              onChange={(event) => setForm({ ...form, username: event.target.value })}
              className={SETTINGS_FIELD}
              autoComplete="off"
              required
            />
          </label>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">الاسم الظاهر</span>
            <input value={form.full_name} onChange={(event) => setForm({ ...form, full_name: event.target.value })} className={SETTINGS_FIELD} required />
          </label>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">{form.id ? "كلمة السر (اختياري للتغيير)" : "كلمة السر"}</span>
            <input
              type="password"
              value={form.password}
              onChange={(event) => setForm({ ...form, password: event.target.value })}
              className={SETTINGS_FIELD}
              autoComplete="new-password"
              required={!form.id}
            />
          </label>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">الدور</span>
            <select
              value={form.role}
              onChange={(event) => {
                const role = event.target.value as StaffRole;
                setForm({ ...form, role, permissions: defaultPermissionsForRole(role) });
              }}
              className={SETTINGS_FIELD}
            >
              <option value="admin">مدير</option>
              <option value="cashier">كاشير</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm md:col-span-2">
            <input type="checkbox" checked={form.is_active} onChange={(event) => setForm({ ...form, is_active: event.target.checked })} />
            تفعيل الحساب
          </label>
          <fieldset className="md:col-span-2">
            <legend className="text-sm font-medium">صلاحيات الصفحات</legend>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {PAGE_ITEMS.map((page) => (
                <label key={page.key} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={form.permissions.includes(page.key)} onChange={() => togglePermission(page.key)} />
                  {page.label}
                </label>
              ))}
            </div>
          </fieldset>
          {formError ? (
            <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800 md:col-span-2">
              {formError}
            </p>
          ) : null}
          {formNotice ? (
            <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900 md:col-span-2">
              {formNotice}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2 md:col-span-2">
            <button type="submit" className="btn-pos-primary" disabled={userBusy}>
              {userBusy ? "جارٍ الحفظ..." : form.id ? "حفظ المستخدم" : "إضافة المستخدم"}
            </button>
            {form.id ? (
              <button type="button" className="btn-pos" onClick={() => setForm(EMPTY_FORM)}>
                إلغاء التعديل
              </button>
            ) : null}
          </div>
        </form>
      </section>
    </div>
  );
}
