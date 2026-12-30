import { DashboardWorkspace } from "@/components/dashboard/DashboardWorkspace";
import { getDashboardSession } from "@/lib/auth/session";
import { loadStoreKpis } from "@/lib/data/reports";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "لوحة التحكم | منظومة المتجر",
};

export default async function DashboardPage() {
  await getDashboardSession();
  const supabase = await createClient();
  let kpis: Awaited<ReturnType<typeof loadStoreKpis>> | null = null;
  let loadError: string | null = null;

  try {
    kpis = await loadStoreKpis(supabase);
  } catch (error) {
    loadError =
      error instanceof Error ? error.message : "تعذر تحميل لوحة التحكم.";
  }

  if (loadError || !kpis) {
    return (
      <section className="app-card">
        <h1 className="text-2xl font-semibold text-foreground">لوحة المبيعات</h1>
        <p role="alert" className="mt-3 text-sm font-medium text-foreground">
          {loadError ?? "تعذر تحميل لوحة التحكم."}
        </p>
      </section>
    );
  }

  return <DashboardWorkspace initialKpis={kpis} />;
}
