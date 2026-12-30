import { RoleGuard } from "@/components/auth/RoleGuard";
import { PurchasesWorkspace } from "@/components/purchases/PurchasesWorkspace";
import { loadPurchasesModule } from "@/lib/data/purchases";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "المشتريات | منظومة المتجر",
};

export default async function PurchasesPage() {
  return (
    <RoleGuard allow={["admin"]}>
      <PurchasesLoader />
    </RoleGuard>
  );
}

async function PurchasesLoader() {
  let catalog: Awaited<ReturnType<typeof loadPurchasesModule>> | null = null;
  let loadError: string | null = null;

  try {
    catalog = await loadPurchasesModule(await createClient());
  } catch (error) {
    loadError =
      error instanceof Error ? error.message : "تعذر تحميل المشتريات.";
  }

  if (loadError || !catalog) {
    return (
      <section className="app-card">
        <h1 className="text-2xl font-semibold text-foreground">المشتريات</h1>
        <p role="alert" className="mt-3 text-sm text-foreground font-medium">
          {loadError ?? "تعذر تحميل المشتريات."}
        </p>
      </section>
    );
  }

  return (
    <PurchasesWorkspace
      suppliers={catalog.suppliers}
      purchases={catalog.purchases}
      products={catalog.products}
      currency={catalog.currency_code}
      locale={catalog.locale}
      timezone={catalog.timezone}
    />
  );
}
