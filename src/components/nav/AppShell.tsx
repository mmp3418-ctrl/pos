"use client";

import type { ReactNode } from "react";

import { AppFrame } from "@/components/shell/AppFrame";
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
  return (
    <AppFrame title={title} page={page} actions={actions}>
      {children}
    </AppFrame>
  );
}
