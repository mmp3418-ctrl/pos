"use client";

import { useSearchParams } from "next/navigation";

import { InstantModule } from "@/components/layout/InstantModule";
import { ProductsWorkspace } from "@/components/products/ProductsWorkspace";
import { PageHeader } from "@/components/ui/PageHeader";
import { loadProductsModule } from "@/lib/data/inventory";
import { createClient } from "@/lib/supabase/client";
import { useAppSync } from "@/providers/AppSyncProvider";

export function ProductsInstantPage() {
  const searchParams = useSearchParams();
  const initialSearch = searchParams.get("q") ?? "";
  const { profile } = useAppSync();

  if (!profile.id) {
    return <PageHeader title="المنتجات والمخزون" />;
  }

  return (
    <InstantModule
      cacheKey="products"
      title="المنتجات والمخزون"
      load={() => loadProductsModule(createClient(), profile.role)}
    >
      {(catalog) => (
        <ProductsWorkspace
          key={initialSearch}
          role={profile.role}
          userId={profile.id}
          store={catalog.store}
          categories={catalog.categories}
          products={catalog.products}
          initialSearch={initialSearch}
        />
      )}
    </InstantModule>
  );
}
