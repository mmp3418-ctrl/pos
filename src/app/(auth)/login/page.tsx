import { LoginForm } from "@/app/(auth)/login/login-form";
import { getSupabasePublicConfig } from "@/lib/env";

export default function LoginPage() {
  const isConfigured = Boolean(getSupabasePublicConfig());

  return (
    <main className="flex min-h-full items-center justify-center px-4 py-10">
      <section className="w-full max-w-md rounded-lg border border-border bg-surface p-6 sm:p-8">
        <p className="text-sm font-medium text-primary">منظومة المتجر</p>
        <h1 className="mt-2 text-2xl font-semibold text-foreground">تسجيل الدخول</h1>
        <p className="mt-2 text-sm text-muted">
          أدخل بيانات حسابك للوصول إلى نقطة البيع ولوحة الإدارة.
        </p>
        <div className="mt-6">
          <LoginForm isConfigured={isConfigured} />
        </div>
      </section>
    </main>
  );
}
