import { LoginForm } from "@/app/(auth)/login/login-form";
import { getSupabasePublicConfig } from "@/lib/env";

export default function LoginPage() {
  const isConfigured = Boolean(getSupabasePublicConfig());
  const showDevCredentials = process.env.NODE_ENV !== "production";

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10 pt-[max(2.5rem,env(safe-area-inset-top))] pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <section className="app-card w-full max-w-md sm:p-8">
        <p className="text-sm font-medium text-foreground">منظومة المتجر</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">تسجيل الدخول</h1>
        <p className="mt-2 text-sm text-muted">
          أدخل اسم المستخدم أو البريد الإلكتروني للوصول إلى نقطة البيع ولوحة الإدارة.
        </p>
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
