"use client";

import { FormEvent, useCallback, useState } from "react";

import { PageHeader } from "@/components/ui/PageHeader";
import { HardwareSettingsTab } from "@/components/settings/HardwareSettingsTab";
import { loadStoreSettings, updateStoreSettings, type LiveStoreSettings } from "@/lib/data/settings";
import { createClient } from "@/lib/supabase/client";
import { useDomainSync } from "@/providers/AppSyncProvider";

export function SettingsWorkspace({ initial }: { initial: LiveStoreSettings }) {
  const [form, setForm] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setForm(await loadStoreSettings(createClient()));
      setError(null);
    } catch {
      setError("تعذر تحديث إعدادات المتجر.");
    }
  }, []);

  useDomainSync(["settings"], refresh);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }

    setPending(true);
    setError(null);
    setSuccess(null);

    const result = await updateStoreSettings(createClient(), {
      store_name: form.store_name,
      logo_url: form.logo_url,
      phone: form.phone,
      address: form.address,
      currency_code: form.currency_code.toUpperCase(),
      locale: form.locale,
      timezone: form.timezone,
      tax_rate: form.tax_rate,
      receipt_header: form.receipt_header,
      receipt_footer: form.receipt_footer,
    });

    setPending(false);

    if (result.error) {
      setError(result.error);
      return;
    }

    setSuccess("تم حفظ إعدادات المتجر.");
    await refresh();
  }

  return (
    <div className="space-y-4">
    <form className="space-y-4" onSubmit={handleSubmit} noValidate>
      <PageHeader
        title="الإعدادات"
        description="اسم المتجر والعملة والإيصال تظهر فورًا في كل الصفحات."
      />

      <section className="grid gap-3 app-card md:grid-cols-2">
        {(
          [
            ["store_name", "اسم المتجر"],
            ["logo_url", "رابط الشعار"],
            ["phone", "الهاتف"],
            ["address", "العنوان"],
            ["currency_code", "رمز العملة"],
            ["locale", "اللغة/التنسيق"],
            ["timezone", "المنطقة الزمنية"],
            ["receipt_header", "ترويسة الإيصال"],
            ["receipt_footer", "تذييل الإيصال"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="space-y-2 text-sm">
            <span className="font-medium">{label}</span>
            <input
              value={form[key] ?? ""}
              onChange={(event) =>
                setForm((current) => ({ ...current, [key]: event.target.value }))
              }
              className="app-field"
            />
          </label>
        ))}
        <label className="space-y-2 text-sm">
          <span className="font-medium">نسبة الضريبة (0 إلى 1)</span>
          <input
            dir="ltr"
            inputMode="decimal"
            value={String(form.tax_rate)}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                tax_rate: Number.parseFloat(event.target.value),
              }))
            }
            className="app-field"
          />
        </label>
      </section>

      {error ? (
        <p role="alert" className="text-sm text-foreground font-medium">
          {error}
        </p>
      ) : null}
      {success ? <p className="text-sm text-foreground font-medium">{success}</p> : null}

      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-60"
      >
        {pending ? "جارٍ الحفظ..." : "حفظ الإعدادات"}
      </button>
    </form>
    <HardwareSettingsTab />
    </div>
  );
}
