"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { loadExpenses, pullExpenses } from "@/lib/ops/expenses";
import { flushAllPending } from "@/lib/sync/engine";
import { subscribeOperationalReset } from "@/lib/sync/reset-local";
import { loadReturns, pullReturns } from "@/lib/ops/returns";
import { hydrateSaleItems, loadSalesHistory } from "@/lib/ops/sales";
import { pullCloudCatalog } from "@/lib/products/catalog";
import { loadLocalProducts } from "@/lib/pos/products";
import { subscribePosRealtime } from "@/lib/pos/realtime";
import { loadInvoices } from "@/lib/pos/sales";
import type { PosInvoice, PosProduct } from "@/lib/pos/types";
import { subscribeProductsChanged } from "@/lib/products/bus";
import type { SaleReturn, StoreExpense } from "@/lib/ops/types";

const FLUSH_MS = 2_500;

export function useOpsLive() {
  const [sales, setSales] = useState<PosInvoice[]>([]);
  const [returns, setReturns] = useState<SaleReturn[]>([]);
  const [expenses, setExpenses] = useState<StoreExpense[]>([]);
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshSales = useCallback(async () => {
    const local = await loadInvoices();
    setSales([...local].sort((a, b) => b.created_at.localeCompare(a.created_at)));
    try {
      setSales(await loadSalesHistory());
    } catch (cause) {
      console.warn("sales refresh failed", cause);
    }
  }, []);

  const refreshReturns = useCallback(async () => {
    setReturns(await loadReturns());
    try {
      setReturns(await pullReturns());
    } catch (cause) {
      console.warn("returns refresh failed", cause);
    }
  }, []);

  const refreshExpenses = useCallback(async () => {
    setExpenses(await loadExpenses());
    try {
      setExpenses(await pullExpenses());
    } catch (cause) {
      console.warn("expenses refresh failed", cause);
    }
  }, []);

  const refreshProducts = useCallback(async () => {
    const local = await loadLocalProducts();
    setProducts(local);
    try {
      await pullCloudCatalog();
      setProducts(await loadLocalProducts());
    } catch (cause) {
      console.warn("products refresh failed", cause);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([refreshSales(), refreshReturns(), refreshExpenses(), refreshProducts()]);
  }, [refreshExpenses, refreshProducts, refreshReturns, refreshSales]);

  const flush = useCallback(async () => {
    await flushAllPending();
    await refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const [localSales, localReturns, localExpenses, localProducts] = await Promise.all([
          loadInvoices(),
          loadReturns(),
          loadExpenses(),
          loadLocalProducts(),
        ]);
        if (!alive) {
          return;
        }
        setSales([...localSales].sort((a, b) => b.created_at.localeCompare(a.created_at)));
        setReturns(localReturns);
        setExpenses(localExpenses);
        setProducts(localProducts);
        setLoading(false);
        await refreshAll();
        await flushAllPending();
        if (alive) {
          setError(null);
        }
      } catch (cause) {
        console.warn("ops live load failed", cause);
        if (alive) {
          setLoading(false);
        }
      }
    })();
    const ignore = (job: Promise<unknown>) => {
      void job.catch((cause) => {
        console.warn("ops background sync failed", cause instanceof Error ? cause.name : "unknown");
      });
    };
    const stopLive = subscribePosRealtime((table) => {
      if (table === "sales") {
        ignore(refreshSales());
        return;
      }
      if (table === "returns") {
        ignore(refreshReturns());
        return;
      }
      if (table === "expenses") {
        ignore(refreshExpenses());
        return;
      }
      if (table === "products") {
        ignore(refreshProducts());
      }
    }, "ops");
    const stopLocal = subscribeProductsChanged(() => {
      ignore(loadLocalProducts().then(setProducts));
    });
    const stopReset = subscribeOperationalReset(() => {
      setSales([]);
      setReturns([]);
      setExpenses([]);
      setProducts([]);
      ignore(refreshAll());
    });
    const onOnline = () => {
      ignore(flush());
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        ignore(flush());
      }
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => {
      if (navigator.onLine !== false) {
        ignore(flush());
      }
    }, FLUSH_MS);
    return () => {
      alive = false;
      stopLive();
      stopLocal();
      stopReset();
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [flush, refreshAll, refreshExpenses, refreshProducts, refreshReturns, refreshSales]);

  const hydratedSales = useMemo(() => hydrateSaleItems(sales, products), [sales, products]);
  const hydratedReturns = useMemo(() => {
    const byId = new Map(products.map((product) => [product.id, product]));
    return returns.map((entry) => ({
      ...entry,
      items: entry.items.map((item) => {
        const product = byId.get(item.product_id);
        if (!product) {
          return item;
        }
        return {
          ...item,
          name: item.name || product.name,
          unit: item.unit || product.unit || "قطعة",
          wholesale_price_minor: (item.wholesale_price_minor ?? 0) > 0 ? item.wholesale_price_minor : product.wholesale_price_minor ?? 0,
        };
      }),
    }));
  }, [returns, products]);

  return {
    sales: hydratedSales,
    returns: hydratedReturns,
    expenses,
    products,
    loading,
    error,
    refreshSales,
    refreshReturns,
    refreshExpenses,
    refreshProducts,
    refreshAll,
    flush,
  };
}
