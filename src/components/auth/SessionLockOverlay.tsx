"use client";

import { FormEvent, useEffect, useState, useSyncExternalStore } from "react";

import { normalizeLoginIdentifier } from "@/lib/auth/login-identifier";
import {
  loadSessionLockMinutes,
  SESSION_LOCK_EVENT,
} from "@/lib/settings/session-lock";
import { createClient } from "@/lib/supabase/client";

function subscribeLockMinutes(onStoreChange: () => void) {
  window.addEventListener(SESSION_LOCK_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(SESSION_LOCK_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

export function SessionLockOverlay({ username }: { username: string }) {
  const minutes = useSyncExternalStore(
    subscribeLockMinutes,
    loadSessionLockMinutes,
    () => 0,
  );
  const [locked, setLocked] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (minutes <= 0) {
      setLocked(false);
      return;
    }

    let timer = window.setTimeout(() => setLocked(true), minutes * 60_000);

    function bump() {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLocked(true), minutes * 60_000);
    }

    window.addEventListener("pointerdown", bump);
    window.addEventListener("keydown", bump);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("pointerdown", bump);
      window.removeEventListener("keydown", bump);
    };
  }, [minutes]);

  async function unlock(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }

    setPending(true);
    setError(null);
    const email = normalizeLoginIdentifier(username);
    const { error: signInError } = await createClient().auth.signInWithPassword({
      email,
      password,
    });
    setPending(false);

    if (signInError) {
      setError("كلمة المرور غير صحيحة.");
      return;
    }

    setPassword("");
    setLocked(false);
  }

  if (!locked) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-background/95 p-4">
      <form className="app-card w-full max-w-sm space-y-3" onSubmit={unlock} noValidate>
        <h2 className="text-lg font-semibold">الشاشة مقفلة</h2>
        <p className="text-sm text-muted">أدخل كلمة المرور للمتابعة.</p>
        <label className="block space-y-2 text-sm">
          <span className="font-medium">كلمة المرور</span>
          <input
            type="password"
            value={password}
            autoComplete="current-password"
            onChange={(event) => setPassword(event.target.value)}
            className="app-field"
          />
        </label>
        {error ? (
          <p role="alert" className="text-sm font-medium text-foreground">
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          disabled={pending}
          className="inline-flex min-h-11 w-full items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
        >
          {pending ? "جارٍ التحقق..." : "فتح القفل"}
        </button>
      </form>
    </div>
  );
}
