"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { useStoreBranding } from "@/components/store/useStoreBranding";
import { signIn } from "@/lib/auth/login";
import { readSession } from "@/lib/auth/session";

export function LoginForm() {
  const router = useRouter();
  const branding = useStoreBranding();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    if (readSession()) {
      router.replace("/pos");
    }
  }, [router]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || pending) {
      return;
    }
    lock.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await signIn(username, password);
      if ("error" in result) {
        setError(result.error);
        return;
      }
      setPassword("");
      router.replace("/pos");
    } finally {
      lock.current = false;
      setPending(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <section className="surface-card p-6">
        <p className="text-sm font-medium text-[var(--muted)]">{branding.store_name}</p>
        <h1 className="mt-1 text-2xl font-semibold text-[var(--ink)]">تسجيل الدخول</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--muted)]">أدخل اسم المستخدم وكلمة المرور للمتابعة إلى نقطة البيع.</p>
        <form className="mt-6 grid gap-4" onSubmit={(event) => void onSubmit(event)}>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">اسم المستخدم</span>
            <input
              name="username"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm outline-none focus:border-[var(--ink)]"
              required
            />
          </label>
          <label className="grid gap-1.5">
            <span className="text-sm font-medium">كلمة المرور</span>
            <input
              name="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm outline-none focus:border-[var(--ink)]"
              required
            />
          </label>
          {error ? (
            <p role="alert" className="rounded-xl border border-[var(--border)] bg-[var(--danger-bg)] px-3 py-2 text-sm text-[var(--danger)]">
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={pending} className="btn-pos-primary">
            {pending ? "جارٍ التحقق..." : "دخول"}
          </button>
        </form>
      </section>
    </main>
  );
}
