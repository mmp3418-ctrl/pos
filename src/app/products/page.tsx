import type { Metadata } from "next";

import { ProductsWorkspace } from "@/components/products/ProductsWorkspace";
import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";

export const metadata: Metadata = {
  title: `إضافة المنتجات | ${DEFAULT_STORE_NAME}`,
  description: "إضافة وتعديل اسم المنتج والسعر وسعر الجملة والكمية",
};

export default function ProductsPage() {
  return <ProductsWorkspace />;
}
