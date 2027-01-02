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
import { reconcileCloud, startSyncEngine } from "@/lib/sync/engine";

export function SyncRuntime() {
  useEffect(() => {
    const stopEngine = startSyncEngine();
    const stopLive = subscribePosRealtime((table) => {
      if (table === "products") {
        void pullCloudCatalog().then(() => notifyProductsChanged());
        return;
      }
      if (table === "sales") {
        void loadSalesHistory();
        return;
      }
      if (table === "held_invoices") {
        void pullHeldInvoices();
        return;
      }
      if (table === "returns") {
        void pullReturns();
        return;
      }
      if (table === "expenses") {
        void pullExpenses();
        return;
      }
      void pullStoreSettings();
    }, "runtime");
    return () => {
      stopEngine();
      stopLive();
    };
  }, []);
  return null;
}

export function useForegroundReconcile(onChange: () => void) {
  useEffect(() => {
    function run() {
      if (document.visibilityState === "visible") {
        void reconcileCloud().then(onChange);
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
