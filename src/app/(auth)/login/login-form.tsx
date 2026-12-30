"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

import {
  getHomePathForRole,
  normalizeLoginIdentifier,
} from "@/lib/auth/login-identifier";
import { createClient } from "@/lib/supabase/client";

type LoginFormProps = {
  isConfigured: boolean;
  showDevCredentials: boolean;
};

const DEV_USERNAME = "admin";
const DEV_PASSWORD = "123456";

export function LoginForm({ isConfigured, showDevCredentials }: LoginFormProps) {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  function fillDevCredentials() {
    setIdentifier(DEV_USERNAME);
    setPassword(DEV_PASSWORD);
    setError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isPending) {
      return;
    }

    setError(null);

    if (!isConfigured) {
      setError("لم يتم ضبط اتصال قاعدة البيانات بعد. راجع إعدادات البيئة ثم أعد تشغيل الخادم.");
      return;
    }

    const email = normalizeLoginIdentifier(identifier);
    if (!email || !password) {
      setError("أدخل اسم المستخدم وكلمة المرور.");
      return;
    }

    setIsPending(true);

    try {
      const supabase = createClient();
      const { data, error: signInError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError || !data.user) {
        setError("بيانات الدخول غير صحيحة أو الحساب غير موجود.");
        return;
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role, full_name, is_active")
        .eq("id", data.user.id)
        .maybeSingle();

      if (profileError || !profile) {
        await supabase.auth.signOut();
        setError("تعذر قراءة صلاحيات الحساب. تواصل مع المدير.");
        return;
      }

      if (!profile.is_active) {
        await supabase.auth.signOut();
        setError("هذا الحساب غير نشط. تواصل مع المدير.");
        return;
      }

      const homePath = getHomePathForRole(profile.role);
      router.prefetch(homePath, { kind: "full" });
      router.replace(homePath);
    } catch {
      setError("تعذر الاتصال بخدمة المصادقة. حاول مرة أخرى.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={handleSubmit} noValidate>
      {!isConfigured ? (
        <p
          role="status"
          className="rounded-lg border border-border bg-surface-raised px-3 py-2 text-sm font-medium text-foreground"
        >
          متغيرات البيئة غير مكتملة. أضف بيانات الاتصال قبل تسجيل الدخول.
        </p>
      ) : null}

      {showDevCredentials ? (
        <div className="rounded-md border border-border bg-surface-raised px-3 py-3 text-sm text-foreground">
          <p className="font-medium">بيانات التطوير الافتراضية</p>
          <p className="mt-1 text-muted">
            اسم المستخدم{" "}
            <span dir="ltr" className="text-foreground">
              admin
            </span>{" "}
            وكلمة المرور{" "}
            <span dir="ltr" className="text-foreground">
              123456
            </span>
          </p>
          <button
            type="button"
            onClick={fillDevCredentials}
            className="mt-2 inline-flex min-h-11 items-center rounded-md border border-border px-3 text-sm font-medium text-foreground hover:bg-surface"
          >
            تعبئة بيانات التطوير
          </button>
        </div>
      ) : null}

      <div className="space-y-2">
        <label
          htmlFor="identifier"
          className="block text-sm font-medium text-foreground"
        >
          اسم المستخدم أو البريد الإلكتروني
        </label>
        <input
          id="identifier"
          name="identifier"
          type="text"
          autoComplete="username"
          dir="ltr"
          value={identifier}
          onChange={(event) => setIdentifier(event.target.value)}
          className="app-field text-start text-foreground placeholder:text-muted"
          placeholder="admin"
          required
        />
      </div>

      <div className="space-y-2">
        <label
          htmlFor="password"
          className="block text-sm font-medium text-foreground"
        >
          كلمة المرور
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          dir="ltr"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          className="app-field text-start text-foreground"
          required
        />
      </div>

      {error ? (
        <p role="alert" className="text-sm text-foreground font-medium">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={isPending}
        className="inline-flex min-h-11 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isPending ? "جارٍ التحقق..." : "دخول"}
      </button>
    </form>
  );
}
