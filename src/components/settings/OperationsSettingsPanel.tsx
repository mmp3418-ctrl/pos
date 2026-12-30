"use client";

import { FormEvent, useState } from "react";
import { Check } from "lucide-react";

import {
  SettingsFeedback,
  SettingsField,
  SettingsSection,
  SettingsToggle,
} from "@/components/settings/SettingsSection";
import { Icon } from "@/components/ui/Icon";
import { saveStoreOptions, writeSettingsColumns, type LiveStoreSettings } from "@/lib/data/settings";
import {
  ROUNDING_LABELS,
  ROUNDING_RULES,
  formatTaxPercent,
  parseTaxPercent,
  type RoundingRule,
} from "@/lib/pricing";
import {
  SESSION_LOCK_CHOICES,
  loadSessionLockMinutes,
  saveSessionLockMinutes,
  sessionLockLabel,
} from "@/lib/settings/session-lock";
import { createClient } from "@/lib/supabase/client";
import { useAppSync } from "@/providers/AppSyncProvider";

export function OperationsSettingsPanel() {
  const { storeSettings } = useAppSync();
  return <OperationsForm key={storeSettings.store_name ? "ready" : "pending"} settings={storeSettings} />;
}

function OperationsForm({ settings }: { settings: LiveStoreSettings }) {
  const [taxEnabled, setTaxEnabled] = useState(settings.tax_enabled);
  const [taxInput, setTaxInput] = useState(formatTaxPercent(settings.tax_rate));
  const [rounding, setRounding] = useState<RoundingRule>(settings.rounding_rule);
  const [lowStock, setLowStock] = useState(settings.low_stock_alert_enabled);
  const [lockMinutes, setLockMinutes] = useState(
    () => settings.session_lock_minutes || loadSessionLockMinutes(),
  );
  const [taxError, setTaxError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ error?: string; success?: string }>({});
  const [pending, setPending] = useState(false);

  const lockChoices = SESSION_LOCK_CHOICES.includes(lockMinutes)
    ? SESSION_LOCK_CHOICES
    : [...SESSION_LOCK_CHOICES, lockMinutes].sort((a, b) => a - b);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) {
      return;
    }

    const parsed = parseTaxPercent(taxInput);
    if (taxEnabled && !parsed) {
      setTaxError("أدخل نسبة أكبر من 0 وحتى 100، بمنزلتين عشريتين كحد أقصى.");
      return;
    }

    setTaxError(null);
    setFeedback({});
    setPending(true);
    try {
      const db = createClient();
      saveSessionLockMinutes(lockMinutes);
      await writeSettingsColumns(db, { session_lock_minutes: lockMinutes });
      const result = await saveStoreOptions(db, {
        ...(taxEnabled && !settings.tax_enabled ? { show_tax_on_invoice: true } : {}),
        tax_enabled: taxEnabled,
        tax_rate: parsed ?? settings.tax_rate,
        rounding_rule: rounding,
        low_stock_alert_enabled: lowStock,
      });
      setFeedback(
        result.error
          ? { error: result.error }
          : { success: result.storedLocally ? "حُفظت الخيارات على هذا الجهاز." : "تم حفظ خيارات التشغيل." },
      );
    } catch (cause) {
      console.warn("saving options failed", cause);
      setFeedback({ error: "تعذر حفظ الخيارات. حاول مرة أخرى." });
    } finally {
      setPending(false);
    }
  }

  return (
    <form className="space-y-6" onSubmit={handleSubmit} noValidate>
      <SettingsSection title="الضريبة والتقريب" description="تُطبَّق على الفواتير الجديدة في نقطة البيع.">
        <div className="space-y-5">
          <SettingsToggle label="تفعيل الضريبة" checked={taxEnabled} onChange={setTaxEnabled} />
          <div className="grid items-start gap-5 md:grid-cols-2">
            <SettingsField label="نسبة الضريبة (%)" hint="الأسعار شاملة الضريبة، وتظهر حصتها في السلة والفاتورة.">
              <input
                dir="ltr"
                inputMode="decimal"
                placeholder="15"
                value={taxInput}
                disabled={!taxEnabled}
                aria-invalid={taxError ? true : undefined}
                onChange={(event) => {
                  setTaxInput(event.target.value);
                  setTaxError(null);
                }}
                className="app-field tabular-nums"
              />
              {taxError ? (
                <span role="alert" className="field-error">
                  {taxError}
                </span>
              ) : null}
            </SettingsField>
            <SettingsField
              label="تقريب إجمالي الفاتورة"
              hint="يُسجَّل فرق التقريب ضمن الخصم. يُقرَّب للأعلى فقط إذا غطّى الخصم الفرق، وإلا فللأدنى."
            >
              <select
                value={rounding}
                onChange={(event) => setRounding(event.target.value as RoundingRule)}
                className="app-field"
              >
                {ROUNDING_RULES.map((rule) => (
                  <option key={rule} value={rule}>
                    {ROUNDING_LABELS[rule]}
                  </option>
                ))}
              </select>
            </SettingsField>
          </div>
        </div>
      </SettingsSection>

      <SettingsSection title="التنبيهات والأمان">
        <div className="space-y-5">
          <div>
            <SettingsToggle label="شريط تنبيه المخزون المنخفض" checked={lowStock} onChange={setLowStock} />
            <p className="text-muted">
              يظهر في لوحة التحكم وصفحة المنتجات عندما يصل صنف إلى{" "}
              <span className="tabular-nums">{settings.low_stock_threshold}</span> أو أقل.
            </p>
          </div>
          <SettingsField
            label="القفل التلقائي بعد الخمول"
            hint="يُفتح القفل بكلمة مرور الحساب."
            className="md:max-w-sm"
          >
            <select
              value={String(lockMinutes)}
              onChange={(event) => setLockMinutes(Number.parseInt(event.target.value, 10) || 0)}
              className="app-field"
            >
              {lockChoices.map((minutes) => (
                <option key={minutes} value={minutes}>
                  {sessionLockLabel(minutes)}
                </option>
              ))}
            </select>
          </SettingsField>
        </div>
      </SettingsSection>

      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={pending} className="btn-primary">
          <Icon icon={Check} />
          {pending ? "جارٍ الحفظ..." : "حفظ التغييرات"}
        </button>
        <SettingsFeedback error={feedback.error} success={feedback.success} />
      </div>
    </form>
  );
}
