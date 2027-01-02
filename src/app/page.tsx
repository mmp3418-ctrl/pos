import type { Metadata } from "next";

import { DashboardWorkspace } from "@/components/dashboard/DashboardWorkspace";
import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";

export const metadata: Metadata = {
  title: `لوحة التحكم | ${DEFAULT_STORE_NAME}`,
  description: "ملخص المبيعات والمصروفات والمخزون لمحل احمد لمواد التنظيف",
};

export default function HomePage() {
  return <DashboardWorkspace />;
}
