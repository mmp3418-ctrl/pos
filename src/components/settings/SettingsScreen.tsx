"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { AuthGate } from "@/components/auth/AuthGate";
import { HardwareStatusStrip } from "@/components/hardware/HardwareStatusStrip";
import { AppNav } from "@/components/nav/AppNav";
import { HardwareSection } from "@/components/settings/HardwareSection";
import { InvoiceSection } from "@/components/settings/InvoiceSection";
import { OrganizationSection } from "@/components/settings/OrganizationSection";
import { UsersSection } from "@/components/settings/UsersSection";
import { useStoreSettings } from "@/components/settings/useStoreSettings";
import { useStoreBranding } from "@/components/store/useStoreBranding";
import { signOut } from "@/lib/auth/sign-out";
import type { SettingsTab } from "@/lib/settings/types";

const TABS: Array<{ id: SettingsTab; label: string }> = [
  { id: "organization", label: "إعدادات المنشأة" },
  { id: "hardware", label: "إعدادات الطابعات والأجهزة" },
  { id: "invoice", label: "إعدادات الفواتير" },
  { id: "users", label: "المستخدمون والصلاحيات" },
];

export function SettingsScreen() {
  const router = useRouter();
  const branding = useStoreBranding();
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
    <AuthGate page="settings">
      <div className="min-h-dvh bg-[var(--surface)] text-[var(--ink)]">
        <header className="nav-glass flex flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--muted)]">{branding.store_name}</p>
            <h1 className="text-lg font-semibold leading-7">الإعدادات</h1>
          </div>
          <nav className="flex flex-wrap items-center gap-2">
            <HardwareStatusStrip compact />
            <AppNav />
            <button
              type="button"
              className="btn-pos"
              onClick={() => {
                signOut();
                router.replace("/login");
              }}
            >
              خروج
            </button>
          </nav>
        </header>
        <main className="mx-auto grid max-w-4xl gap-4 px-4 py-6">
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
            <p role="alert" className="rounded-2xl border border-[var(--border)] bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
              {error}
            </p>
          ) : null}
          {notice ? (
            <p role="status" className="rounded-2xl border border-[var(--border)] bg-[var(--success-bg)] px-4 py-3 text-sm text-[var(--success)]">
              {notice}
            </p>
          ) : null}
          {tab === "organization" ? <OrganizationSection settings={settings} pending={saving} onSave={onSave} /> : null}
          {tab === "hardware" ? <HardwareSection settings={settings} pending={saving} onSave={onSave} /> : null}
          {tab === "invoice" ? <InvoiceSection settings={settings} pending={saving} onSave={onSave} /> : null}
          {tab === "users" ? <UsersSection /> : null}
        </main>
      </div>
    </AuthGate>
  );
}
