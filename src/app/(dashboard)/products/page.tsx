import { Suspense } from "react";

import { ProductsInstantPage } from "@/components/products/ProductsInstantPage";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata = {
  title: "المنتجات والمخزون | منظومة المتجر",
};

export default function ProductsPage() {
  return (
    <Suspense fallback={<PageHeader title="المنتجات والمخزون" />}>
      <ProductsInstantPage />
    </Suspense>
  );
}
