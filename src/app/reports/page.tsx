import type { Metadata } from "next";

import { ReportsWorkspace } from "@/components/reports/ReportsWorkspace";
import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";

export const metadata: Metadata = {
  title: `التقارير | ${DEFAULT_STORE_NAME}`,
  description: "تقارير المبيعات والمرتجعات والمصروفات والأرباح حسب الفترة",
};

export default function ReportsPage() {
  return <ReportsWorkspace />;
}
