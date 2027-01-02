import type { Metadata } from "next";

import { SalesReturnsWorkspace } from "@/components/sales/SalesReturnsWorkspace";
import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";

export const metadata: Metadata = {
  title: `المبيعات والمرتجعات | ${DEFAULT_STORE_NAME}`,
  description: "عرض فواتير المبيعات وإرجاع الأصناف كلياً أو جزئياً",
};

export default function SalesPage() {
  return <SalesReturnsWorkspace />;
}
