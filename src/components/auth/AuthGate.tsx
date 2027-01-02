"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { readSession } from "@/lib/auth/session";
import { hydrateBranding, isSetupCompleted, writeBranding } from "@/lib/branding";
import { canAccessPage, firstAllowedHref, type PageKey } from "@/lib/settings/permissions";

export function AuthGate({ children, page }: { children: ReactNode; page?: PageKey }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const session = readSession();
    if (!session) {
      router.replace("/login");
      return;
    }
    if (page && !canAccessPage(session.user.permissions, page, session.user.role)) {
      router.replace(firstAllowedHref(session.user.permissions, session.user.role));
      return;
    }
    writeBranding({ setup_completed: true });
    setReady(true);
    void hydrateBranding()
      .then((branding) => {
        if (cancelled) {
          return;
        }
        if (!isSetupCompleted(branding)) {
          writeBranding({ ...branding, setup_completed: true });
        }
      })
      .catch((cause) => {
        console.warn("branding hydrate failed", cause instanceof Error ? cause.name : "unknown");
      });
    return () => {
      cancelled = true;
    };
  }, [page, router]);

  if (!ready) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--shell)] px-6">
        <p className="text-sm text-[var(--shell-muted)]">جارٍ التحقق من الجلسة...</p>
      </main>
    );
  }

  return <>{children}</>;
}
