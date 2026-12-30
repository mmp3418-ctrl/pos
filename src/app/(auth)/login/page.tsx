import { Suspense } from "react";

import { LoginForm } from "@/app/(auth)/login/login-form";
import {
  loadPublicStoreBranding,
  type PublicStoreBranding,
} from "@/lib/data/branding";
import { getSupabasePublicConfig } from "@/lib/env";
import { createPublicClient } from "@/lib/supabase/public";

const FALLBACK_BRANDING: PublicStoreBranding = {
  store_name: "منظومة المتجر",
  logo_url: null,
};

function LoginBrandMark({ branding }: { branding: PublicStoreBranding }) {
  return (
    <div className="flex items-center gap-3">
      {branding.logo_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={branding.logo_url}
          alt={branding.store_name}
          width={40}
          height={40}
          className="size-10 object-contain"
        />
      ) : null}
      <p className="text-sm font-medium text-foreground">{branding.store_name}</p>
    </div>
  );
}

async function LoginBrand() {
  if (!getSupabasePublicConfig()) {
    return <LoginBrandMark branding={FALLBACK_BRANDING} />;
  }

  const branding = await loadPublicStoreBranding(createPublicClient());
  return <LoginBrandMark branding={branding} />;
}

export default function LoginPage() {
  const isConfigured = Boolean(getSupabasePublicConfig());
  const showDevCredentials = process.env.NODE_ENV !== "production";

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <section className="app-card w-full max-w-md sm:p-8">
        <Suspense fallback={<LoginBrandMark branding={FALLBACK_BRANDING} />}>
          <LoginBrand />
        </Suspense>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">تسجيل الدخول</h1>
        <p className="mt-2 text-sm text-muted">أدخل بيانات الحساب للمتابعة.</p>
        <div className="mt-6">
          <LoginForm
            isConfigured={isConfigured}
            showDevCredentials={showDevCredentials}
          />
        </div>
      </section>
    </main>
  );
}
