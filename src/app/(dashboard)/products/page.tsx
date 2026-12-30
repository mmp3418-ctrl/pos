import { ProductsWorkspace } from "@/components/products/ProductsWorkspace";
import { getDashboardSession } from "@/lib/auth/session";
import { loadProductsModule } from "@/lib/data/inventory";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "المنتجات والمخزون | منظومة المتجر",
};

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const session = await getDashboardSession();
  const params = await searchParams;
  const initialSearch = typeof params.q === "string" ? params.q : "";
  const supabase = await createClient();
  let catalog: Awaited<ReturnType<typeof loadProductsModule>> | null = null;
  let catalogError: string | null = null;

  try {
    catalog = await loadProductsModule(supabase, session.profile.role);
  } catch (error) {
    catalogError =
      process.env.NODE_ENV !== "production" && error instanceof Error
        ? error.message
        : "تعذر تحميل الأصناف. تحقق من الاتصال ثم أعد تحميل الصفحة.";
  }

  if (catalogError || !catalog) {
    return (
      <section className="app-card">
        <h1 className="text-2xl font-semibold text-foreground">المنتجات والمخزون</h1>
        <p role="alert" className="mt-3 text-sm text-foreground font-medium">
          {catalogError ?? "تعذر تحميل الأصناف. تحقق من الاتصال ثم أعد تحميل الصفحة."}
        </p>
      </section>
    );
  }

  return (
    <ProductsWorkspace
      key={initialSearch}
      role={session.profile.role}
      userId={session.profile.id}
      store={catalog.store}
      categories={catalog.categories}
      products={catalog.products}
      initialSearch={initialSearch}
    />
  );
}
