import { CustomersWorkspace } from "@/components/customers/CustomersWorkspace";
import { getDashboardSession } from "@/lib/auth/session";
import { loadCustomersModule } from "@/lib/data/customers";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "العملاء والديون | منظومة المتجر",
};

export default async function CustomersPage() {
  const session = await getDashboardSession();
  const supabase = await createClient();
  let catalog: Awaited<ReturnType<typeof loadCustomersModule>> | null = null;
  let catalogError: string | null = null;

  try {
    catalog = await loadCustomersModule(supabase);
  } catch (error) {
    catalogError =
      error instanceof Error
        ? error.message
        : "تعذر تحميل العملاء. تحقق من الاتصال ثم أعد تحميل الصفحة.";
  }

  if (catalogError || !catalog) {
    return (
      <section className="app-card">
        <h1 className="text-2xl font-semibold text-foreground">العملاء والديون</h1>
        <p role="alert" className="mt-3 text-sm text-foreground font-medium">
          {catalogError ?? "تعذر تحميل العملاء. تحقق من الاتصال ثم أعد تحميل الصفحة."}
        </p>
      </section>
    );
  }

  return (
    <CustomersWorkspace
      role={session.profile.role}
      store={catalog.store}
      customers={catalog.customers}
    />
  );
}
