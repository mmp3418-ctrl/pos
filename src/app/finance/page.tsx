import type { Metadata } from "next";

import { FinanceWorkspace } from "@/components/finance/FinanceWorkspace";
import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";

export const metadata: Metadata = {
  title: `المالية | ${DEFAULT_STORE_NAME}`,
  description: "ملخص المبيعات والمرتجعات وتكلفة الجملة والمصروفات وصافي الأرباح",
};

export default function FinancePage() {
  return <FinanceWorkspace />;
}
