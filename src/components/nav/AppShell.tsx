"use client";

import type { ReactNode } from "react";

import { AuthGate } from "@/components/auth/AuthGate";
import { AppNav } from "@/components/nav/AppNav";
import { useStoreBranding } from "@/components/store/useStoreBranding";
import type { PageKey } from "@/lib/settings/permissions";

export function AppShell({
  title,
  page,
  children,
  actions,
}: {
  title: string;
  page: PageKey;
  children: ReactNode;
  actions?: ReactNode;
}) {
  const branding = useStoreBranding();
  return (
    <AuthGate page={page}>
      <div className="min-h-dvh bg-[var(--surface)] text-[var(--ink)]">
        <header className="nav-glass px-4 py-3 print:hidden">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--muted)]">{branding.store_name}</p>
              <h1 className="text-lg font-semibold leading-7">{title}</h1>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {actions}
              <AppNav />
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
      </div>
    </AuthGate>
  );
}
