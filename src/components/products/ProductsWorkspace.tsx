"use client";

import { useCallback, useEffect, useState } from "react";

import { ProductForm } from "@/components/products/ProductForm";
import { ProductList } from "@/components/products/ProductList";
import { AppFrame } from "@/components/shell/AppFrame";
import { useShell } from "@/components/shell/ShellProvider";
import { subscribeProductsChanged } from "@/lib/products/bus";
import {
  flushPendingCatalog,
  loadLocalCatalog,
  pullCloudCatalog,
  subscribeCatalogRealtime,
} from "@/lib/products/catalog";
import type { CatalogProduct } from "@/lib/products/types";
import { subscribeOperationalReset } from "@/lib/sync/reset-local";

const FLUSH_MS = 2_500;

function ProductsBody() {
  const shell = useShell();
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [selected, setSelected] = useState<CatalogProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const local = await loadLocalCatalog();
    setProducts(local);
    setLoading(false);
    try {
      const merged = await pullCloudCatalog();
      setProducts(merged);
      setError(null);
    } catch (cause) {
      console.warn("catalog refresh failed", cause);
    }
  }, []);

  const flush = useCallback(async () => {
    setProducts(await flushPendingCatalog());
  }, []);

  useEffect(() => {
    const ignore = (job: Promise<unknown>) => {
      void job.catch((cause) => {
        console.warn("catalog background sync failed", cause instanceof Error ? cause.name : "unknown");
      });
    };
    ignore(refresh().then(() => flush()));
    const unsubscribe = subscribeCatalogRealtime(() => {
      ignore(refresh());
    });
    const stopLocal = subscribeProductsChanged(() => {
      ignore(
        loadLocalCatalog().then((rows) => {
          setProducts(rows);
          setSelected((current) => (current ? rows.find((row) => row.id === current.id) ?? current : null));
        }),
      );
    });
    const stopReset = subscribeOperationalReset(() => {
      setSelected(null);
      setProducts([]);
      ignore(refresh());
    });
    const timer = window.setInterval(() => {
      ignore(flush());
    }, FLUSH_MS);
    const onOnline = () => {
      ignore(flush());
      ignore(refresh());
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        ignore(flush());
      }
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      unsubscribe();
      stopLocal();
      stopReset();
      window.clearInterval(timer);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [flush, refresh]);

  function onSaved(product: CatalogProduct) {
    setProducts((current) => {
      const next = current.filter((row) => row.id !== product.id);
      next.push(product);
      return next.sort((a, b) => a.name.localeCompare(b.name, "ar"));
    });
    setSelected(product);
  }

  const visible = products.filter((product) => {
    const query = shell.query.trim();
    if (!query) {
      return true;
    }
    const needle = query.toLowerCase();
    return (
      product.name.includes(query) ||
      product.name.toLowerCase().includes(needle) ||
      (product.barcode ?? "").toLowerCase().includes(needle)
    );
  });

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <ProductForm selected={selected} onSaved={onSaved} onClear={() => setSelected(null)} />
      <ProductList products={visible} selectedId={selected?.id ?? null} loading={loading} error={error} onEdit={setSelected} />
    </div>
  );
}

export function ProductsWorkspace() {
  return (
    <AppFrame title="الأصناف والمخزون" page="products">
      <ProductsBody />
    </AppFrame>
  );
}
