"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { AuthGate } from "@/components/auth/AuthGate";
import { AdminSecuritySection } from "@/components/settings/AdminSecuritySection";
import { useStoreBranding } from "@/components/store/useStoreBranding";
import { signOut } from "@/lib/auth/sign-out";

export function SettingsScreen() {
  const router = useRouter();
  const branding = useStoreBranding();

  return (
    <AuthGate>
      <div className="min-h-dvh bg-zinc-50">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-white px-4 py-3">
          <div>
            <p className="text-xs font-medium text-zinc-600">{branding.store_name}</p>
            <h1 className="text-lg font-semibold">الإعدادات</h1>
          </div>
          <nav className="flex items-center gap-2">
            <Link href="/pos" className="btn-pos">
              نقطة البيع
            </Link>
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
        <main className="mx-auto grid max-w-2xl gap-4 px-4 py-6">
          <AdminSecuritySection />
        </main>
      </div>
    </AuthGate>
  );
}
