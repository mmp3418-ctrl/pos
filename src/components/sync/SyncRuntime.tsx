"use client";

import { useEffect } from "react";

import { pullExpenses } from "@/lib/ops/expenses";
import { pullReturns } from "@/lib/ops/returns";
import { loadSalesHistory } from "@/lib/ops/sales";
import { pullHeldInvoices } from "@/lib/pos/held";
import { subscribePosRealtime } from "@/lib/pos/realtime";
import { pullCloudCatalog } from "@/lib/products/catalog";
import { notifyProductsChanged } from "@/lib/products/bus";
import { pullStoreSettings } from "@/lib/settings/rpc";
import { listUsers } from "@/lib/settings/users";
import { startHybridDiagnostics } from "@/lib/sync/diagnostics";
import { reconcileCloud, startSyncEngine } from "@/lib/sync/engine";

export function SyncRuntime() {
  useEffect(() => {
    const stopEngine = startSyncEngine();
    const stopDiagnostics = startHybridDiagnostics();
    const stopLive = subscribePosRealtime((table) => {
      const run = (job: Promise<unknown>) => {
        void job.catch((error) => {
          console.warn("realtime pull failed", error instanceof Error ? error.name : "unknown");
        });
      };
      if (table === "products") {
        run(pullCloudCatalog().then(() => notifyProductsChanged()));
        return;
      }
      if (table === "sales") {
        run(loadSalesHistory());
        return;
      }
      if (table === "held_invoices") {
        run(pullHeldInvoices());
        return;
      }
      if (table === "returns") {
        run(pullReturns());
        return;
      }
      if (table === "expenses") {
        run(pullExpenses());
        return;
      }
      if (table === "pos_users") {
        run(listUsers());
        return;
      }
      run(pullStoreSettings());
    }, "runtime");
    return () => {
      stopEngine();
      stopDiagnostics();
      stopLive();
    };
  }, []);
  return null;
}

export function useForegroundReconcile(onChange: () => void) {
  useEffect(() => {
    function run() {
      if (document.visibilityState === "visible") {
        void reconcileCloud()
          .then(onChange)
          .catch((error) => {
            console.warn("foreground reconcile failed", error instanceof Error ? error.name : "unknown");
          });
      }
    }
    window.addEventListener("online", run);
    window.addEventListener("focus", run);
    document.addEventListener("visibilitychange", run);
    return () => {
      window.removeEventListener("online", run);
      window.removeEventListener("focus", run);
      document.removeEventListener("visibilitychange", run);
    };
  }, [onChange]);
}
