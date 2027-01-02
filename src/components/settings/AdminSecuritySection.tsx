"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { useStoreBranding } from "@/components/store/useStoreBranding";
import { updateAdminCredentials } from "@/lib/auth/admin-credentials";
import { readSession } from "@/lib/auth/session";
import { DEFAULT_STORE_NAME } from "@/lib/branding";

export function AdminSecuritySection() {
  const branding = useStoreBranding();
  const [username, setUsername] = useState("");
  const [storeName, setStoreName] = useState(DEFAULT_STORE_NAME);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    setUsername(readSession()?.user.username ?? "");
  }, []);

  useEffect(() => {
    setStoreName(branding.store_name || DEFAULT_STORE_NAME);
  }, [branding.store_name]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || pending) {
      return;
    }
    if (newPassword && newPassword !== confirmPassword) {
      setError("تأكيد كلمة المرور الجديدة غير مطابق.");
      setSuccess(null);
      return;
    }
    lock.current = true;
    setPending(true);
    setError(null);
    setSuccess(null);
    try {
      const result = await updateAdminCredentials({
        currentPassword,
        newUsername: username,
        newPassword,
        newStoreName: storeName,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setSuccess(result.message);
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  return (
    <section className="rounded-2xl border border-zinc-200 bg-white p-5">
      <h2 className="text-lg font-semibold">حساب المدير والأمان</h2>
      <p className="mt-1 text-sm leading-6 text-zinc-600">
        غيّر اسم المستخدم أو كلمة المرور أو اسم المحل. تُحفظ التغييرات بعد تأكيد كلمة المرور الحالية.
      </p>
      <form className="mt-5 grid gap-4" onSubmit={(event) => void onSubmit(event)}>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">اسم المحل</span>
          <input
            name="store_name"
            value={storeName}
            onChange={(event) => setStoreName(event.target.value)}
            className="min-h-11 rounded-xl border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-zinc-900"
            required
          />
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">اسم المستخدم</span>
          <input
            name="username"
            autoComplete="username"
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            className="min-h-11 rounded-xl border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-zinc-900"
            required
          />
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">كلمة المرور الحالية</span>
          <input
            name="current_password"
            type="password"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            className="min-h-11 rounded-xl border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-zinc-900"
            required
          />
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">كلمة المرور الجديدة (اختياري)</span>
          <input
            name="new_password"
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
            className="min-h-11 rounded-xl border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-zinc-900"
          />
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">تأكيد كلمة المرور الجديدة</span>
          <input
            name="confirm_password"
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            className="min-h-11 rounded-xl border border-zinc-300 bg-white px-3 text-sm outline-none focus:border-zinc-900"
          />
        </label>
        {error ? (
          <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        ) : null}
        {success ? (
          <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
            {success}
          </p>
        ) : null}
        <button type="submit" disabled={pending} className="btn-pos-primary max-w-xs">
          {pending ? "جارٍ الحفظ..." : "حفظ التغييرات"}
        </button>
      </form>
    </section>
  );
}
