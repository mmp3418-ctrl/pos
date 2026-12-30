"use client";

import { FormEvent, useState } from "react";
import { LogIn } from "lucide-react";

import { SettingsFeedback } from "@/components/settings/SettingsSection";
import { SetupField } from "@/components/setup/SetupField";
import { Icon } from "@/components/ui/Icon";
import { signIn } from "@/lib/auth/pos-auth";
import { normalizeUsername } from "@/lib/auth/pos-user";

export function SetupSignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }
    if (!normalizeUsername(identifier) || !password) {
      setError("أدخل اسم المستخدم وكلمة المرور.");
      return;
    }

    setPending(true);
    setError(null);
    const result = await signIn(identifier, password);
    setPending(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onSignedIn();
  }

  return (
    <form className="space-y-5" onSubmit={handleSubmit} noValidate>
      <p className="text-muted">سجّل الدخول بحساب المدير الحالي لمتابعة إعداد المنظومة.</p>
      <SetupField
        label="اسم المستخدم"
        dir="ltr"
        autoCapitalize="none"
        autoComplete="username"
        value={identifier}
        onChange={(event) => setIdentifier(event.target.value)}
      />
      <SetupField
        label="كلمة المرور"
        type="password"
        dir="ltr"
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <SettingsFeedback error={error} />
      <button type="submit" disabled={pending} className="btn-primary w-full">
        <Icon icon={LogIn} className="rtl:-scale-x-100" />
        {pending ? "جارٍ التحقق..." : "دخول ومتابعة"}
      </button>
    </form>
  );
}
