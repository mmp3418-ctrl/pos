"use client";

import { DashboardWorkspace } from "@/components/dashboard/DashboardWorkspace";
import { InstantModule } from "@/components/layout/InstantModule";
import { EMPTY_STORE_KPIS, loadStoreKpis } from "@/lib/data/reports";

export function DashboardInstantPage({
  title = "لوحة المبيعات",
}: {
  title?: string;
}) {
  return (
    <InstantModule
      cacheKey="dashboard"
      title={title}
      load={(db) => loadStoreKpis(db)}
    >
      {(kpis) => (
        <DashboardWorkspace initialKpis={kpis ?? EMPTY_STORE_KPIS} title={title} description="" />
      )}
    </InstantModule>
  );
}
