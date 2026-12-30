import { RoleGuard } from "@/components/auth/RoleGuard";
import { ReportsWorkspace } from "@/components/reports/ReportsWorkspace";
import { loadStoreKpis } from "@/lib/data/reports";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "التقارير | منظومة المتجر",
};

export default async function ReportsPage() {
  return (
    <RoleGuard allow={["admin"]}>
      <ReportsLoader />
    </RoleGuard>
  );
}

async function ReportsLoader() {
  let kpis: Awaited<ReturnType<typeof loadStoreKpis>> | null = null;
  let loadError: string | null = null;

  try {
    kpis = await loadStoreKpis(await createClient());
  } catch (error) {
    loadError = error instanceof Error ? error.message : "تعذر تحميل التقارير.";
  }

  if (loadError || !kpis) {
    return (
      <section className="app-card">
        <h1 className="text-2xl font-semibold text-foreground">التقارير</h1>
        <p role="alert" className="mt-3 text-sm text-foreground font-medium">
          {loadError ?? "تعذر تحميل التقارير."}
        </p>
      </section>
    );
  }

  return <ReportsWorkspace initialKpis={kpis} />;
}
