"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { SETTINGS_FIELD } from "@/components/settings/field";
import { CURRENCY_OPTIONS, type CurrencyCode, type StoreSettings } from "@/lib/settings/types";
import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";
import { wipeOperationalLocalData } from "@/lib/sync/reset-local";

export function OrganizationSection({
  settings,
  pending,
  onSave,
}: {
  settings: StoreSettings;
  pending: boolean;
  onSave: (next: StoreSettings) => Promise<boolean>;
}) {
  const [storeName, setStoreName] = useState(settings.organization.store_name);
  const [phone, setPhone] = useState(settings.organization.phone);
  const [address, setAddress] = useState(settings.organization.address);
  const [taxNumber, setTaxNumber] = useState(settings.organization.tax_number);
  const [currency, setCurrency] = useState<CurrencyCode>(settings.organization.currency);
  const [busy, setBusy] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wiping, setWiping] = useState(false);
  const lock = useRef(false);

  useEffect(() => {
    setStoreName(settings.organization.store_name);
    setPhone(settings.organization.phone);
    setAddress(settings.organization.address);
    setTaxNumber(settings.organization.tax_number);
    setCurrency(settings.organization.currency);
  }, [settings]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (lock.current || busy || pending) {
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      await onSave({
        ...settings,
        organization: {
          store_name: storeName.trim() || DEFAULT_STORE_NAME,
          phone: phone.trim(),
          address: address.trim(),
          tax_number: taxNumber.trim(),
          currency,
        },
      });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="surface-card p-5">
      <h2 className="text-lg font-semibold">إعدادات المنشأة</h2>
      <p className="mt-1 text-sm leading-6 text-[var(--muted)]">اسم المحل والهاتف والعنوان والرقم الضريبي والعملة. يُحفظ محلياً ويُزامَن تلقائياً.</p>
      <form className="mt-5 grid gap-4 md:grid-cols-2" onSubmit={(event) => void onSubmit(event)}>
        <label className="grid gap-1.5 md:col-span-2">
          <span className="text-sm font-medium">اسم المنشأة</span>
          <input name="store_name" value={storeName} onChange={(event) => setStoreName(event.target.value)} className={SETTINGS_FIELD} required />
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">رقم الهاتف</span>
          <input name="phone" inputMode="tel" value={phone} onChange={(event) => setPhone(event.target.value)} className={SETTINGS_FIELD} placeholder="091xxxxxxx" />
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">الرقم الضريبي</span>
          <input name="tax_number" value={taxNumber} onChange={(event) => setTaxNumber(event.target.value)} className={SETTINGS_FIELD} />
        </label>
        <label className="grid gap-1.5 md:col-span-2">
          <span className="text-sm font-medium">العنوان</span>
          <input name="address" value={address} onChange={(event) => setAddress(event.target.value)} className={SETTINGS_FIELD} />
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-medium">العملة</span>
          <select name="currency" value={currency} onChange={(event) => setCurrency(event.target.value as CurrencyCode)} className={SETTINGS_FIELD}>
            {CURRENCY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-end">
          <button type="submit" className="btn-pos-primary w-full md:w-auto" disabled={busy || pending || wiping}>
            {busy ? "جارٍ الحفظ..." : "حفظ إعدادات المنشأة"}
          </button>
        </div>
      </form>
      <div className="mt-6 border-t border-[var(--border)] pt-4">
        <h3 className="text-sm font-semibold">مسح بيانات التشغيل</h3>
        <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
          يمسح الأصناف والفواتير والمعلّقات والمرتجعات والمصروفات والمثبتات وطابور المزامنة وعداد الفواتير. لا يمس اسم المحل أو تسجيل الدخول.
        </p>
        {confirmWipe ? (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-pos min-h-11"
              disabled={wiping}
              onClick={() => setConfirmWipe(false)}
            >
              إلغاء
            </button>
            <button
              type="button"
              className="btn-pos min-h-11 border-[var(--danger)] text-[var(--danger)]"
              disabled={wiping}
              onClick={() => {
                void (async () => {
                  setWiping(true);
                  try {
                    await wipeOperationalLocalData();
                    setConfirmWipe(false);
                  } finally {
                    setWiping(false);
                  }
                })();
              }}
            >
              {wiping ? "جارٍ المسح..." : "تأكيد المسح"}
            </button>
          </div>
        ) : (
          <button type="button" className="btn-pos mt-3 min-h-11" disabled={wiping} onClick={() => setConfirmWipe(true)}>
            مسح البيانات المحلية
          </button>
        )}
      </div>
    </section>
  );
}
