"use client";

import { InstantModule } from "@/components/layout/InstantModule";
import { ReportsWorkspace } from "@/components/reports/ReportsWorkspace";
import { EMPTY_STORE_KPIS, loadStoreKpis } from "@/lib/data/reports";

export function ReportsInstantPage() {
  return (
    <InstantModule cacheKey="reports" title="التقارير" load={(db) => loadStoreKpis(db)}>
      {(kpis) => <ReportsWorkspace initialKpis={kpis ?? EMPTY_STORE_KPIS} />}
    </InstantModule>
  );
}
