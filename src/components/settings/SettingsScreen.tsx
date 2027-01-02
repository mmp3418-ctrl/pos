"use client";

import { useState } from "react";

import { AppFrame } from "@/components/shell/AppFrame";
import { HardwareSection } from "@/components/settings/HardwareSection";
import { InvoiceSection } from "@/components/settings/InvoiceSection";
import { OrganizationSection } from "@/components/settings/OrganizationSection";
import { UsersSection } from "@/components/settings/UsersSection";
import { useStoreSettings } from "@/components/settings/useStoreSettings";
import type { SettingsTab } from "@/lib/settings/types";

const TABS: Array<{ id: SettingsTab; label: string }> = [
  { id: "organization", label: "إعدادات المنشأة" },
  { id: "hardware", label: "إعدادات الطابعات والأجهزة" },
  { id: "invoice", label: "إعدادات الفواتير" },
  { id: "users", label: "المستخدمون والصلاحيات" },
];

export function SettingsScreen() {
  const { settings, loading, error, notice, save } = useStoreSettings();
  const [tab, setTab] = useState<SettingsTab>("organization");
  const [saving, setSaving] = useState(false);

  async function onSave(next: typeof settings) {
    setSaving(true);
    try {
      return await save(next);
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppFrame title="الإعدادات" page="settings">
      <div className="grid gap-4">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="أقسام الإعدادات">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={tab === item.id}
              className={tab === item.id ? "btn-pos-primary min-h-11" : "btn-pos min-h-11"}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {loading ? <p className="text-sm text-[var(--muted)]">جارٍ تحميل الإعدادات...</p> : null}
        {error ? (
          <p role="alert" className="rounded-2xl bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p role="status" className="rounded-2xl bg-[var(--success-bg)] px-4 py-3 text-sm text-[var(--success)]">
            {notice}
          </p>
        ) : null}
        {tab === "organization" ? <OrganizationSection settings={settings} pending={saving} onSave={onSave} /> : null}
        {tab === "hardware" ? <HardwareSection settings={settings} pending={saving} onSave={onSave} /> : null}
        {tab === "invoice" ? <InvoiceSection settings={settings} pending={saving} onSave={onSave} /> : null}
        {tab === "users" ? <UsersSection /> : null}
      </div>
    </AppFrame>
  );
}
