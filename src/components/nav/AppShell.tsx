"use client";

import type { ReactNode } from "react";

import { AuthGate } from "@/components/auth/AuthGate";
import { AppNav } from "@/components/nav/AppNav";
import { useStoreBranding } from "@/components/store/useStoreBranding";

export function AppShell({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  const branding = useStoreBranding();
  return (
    <AuthGate>
      <div className="min-h-dvh bg-zinc-50 text-zinc-900">
        <header className="border-b border-zinc-200 bg-white px-4 py-3 print:hidden">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-zinc-600">{branding.store_name}</p>
              <h1 className="text-lg font-semibold">{title}</h1>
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
