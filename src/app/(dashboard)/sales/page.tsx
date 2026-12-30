import { SalesWorkspace } from "@/components/sales/SalesWorkspace";
import { getDashboardSession } from "@/lib/auth/session";
import { loadSalesModule } from "@/lib/data/sales";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "المبيعات والمرتجعات | منظومة المتجر",
};

export default async function SalesPage() {
  await getDashboardSession();
  const supabase = await createClient();
  let catalog: Awaited<ReturnType<typeof loadSalesModule>> | null = null;
  let catalogError: string | null = null;

  try {
    catalog = await loadSalesModule(supabase);
  } catch (error) {
    catalogError =
      error instanceof Error
        ? error.message
        : "تعذر تحميل سجل المبيعات. تحقق من الاتصال ثم أعد تحميل الصفحة.";
  }

  if (catalogError || !catalog) {
    return (
      <section className="app-card">
        <h1 className="text-2xl font-semibold text-foreground">المبيعات والمرتجعات</h1>
        <p role="alert" className="mt-3 text-sm text-foreground font-medium">
          {catalogError ?? "تعذر تحميل سجل المبيعات. تحقق من الاتصال ثم أعد تحميل الصفحة."}
        </p>
      </section>
    );
  }

  return (
    <SalesWorkspace
      store={catalog.store}
      sales={catalog.sales}
      truncated={catalog.truncated}
    />
  );
}
