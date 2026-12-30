import { PosWorkspace } from "@/components/pos/PosWorkspace";
import { getDashboardSession } from "@/lib/auth/session";
import { loadPosCatalog } from "@/lib/data/pos";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "نقطة البيع | منظومة المتجر",
};

export default async function PosPage() {
  const session = await getDashboardSession();
  const supabase = await createClient();
  let catalog: Awaited<ReturnType<typeof loadPosCatalog>> | null = null;
  let catalogError: string | null = null;

  try {
    catalog = await loadPosCatalog(supabase);
  } catch (error) {
    catalogError =
      process.env.NODE_ENV !== "production" && error instanceof Error
        ? error.message
        : "تعذر تحميل أصناف نقطة البيع. تحقق من الاتصال ثم أعد تحميل الصفحة.";
  }

  if (catalogError || !catalog) {
    return (
      <section className="app-card">
        <h1 className="text-2xl font-semibold text-foreground">نقطة البيع</h1>
        <p role="alert" className="mt-3 text-sm text-foreground font-medium">
          {catalogError ??
            "تعذر تحميل أصناف نقطة البيع. تحقق من الاتصال ثم أعد تحميل الصفحة."}
        </p>
      </section>
    );
  }

  return (
    <PosWorkspace
      userId={session.profile.id}
      cashierName={session.profile.full_name?.trim() || "كاشير"}
      initialShift={session.activeShift}
      store={catalog.store}
      categories={catalog.categories}
      initialProducts={catalog.products}
      customers={catalog.customers}
    />
  );
}
