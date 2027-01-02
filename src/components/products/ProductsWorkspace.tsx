"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { AuthGate } from "@/components/auth/AuthGate";
import { ProductForm } from "@/components/products/ProductForm";
import { ProductList } from "@/components/products/ProductList";
import { useStoreBranding } from "@/components/store/useStoreBranding";
import { subscribeProductsChanged } from "@/lib/products/bus";
import {
  flushPendingCatalog,
  loadLocalCatalog,
  pullCloudCatalog,
  subscribeCatalogRealtime,
} from "@/lib/products/catalog";
import type { CatalogProduct } from "@/lib/products/types";

const FLUSH_MS = 8_000;

export function ProductsWorkspace() {
  const branding = useStoreBranding();
  const [products, setProducts] = useState<CatalogProduct[]>([]);
  const [selected, setSelected] = useState<CatalogProduct | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const local = await loadLocalCatalog();
    if (local.length > 0) {
      setProducts(local);
      setLoading(false);
    }
    try {
      const merged = await pullCloudCatalog();
      setProducts(merged);
      setError(null);
    } catch (cause) {
      console.warn("catalog refresh failed", cause);
      if (local.length === 0) {
        setError(cause instanceof Error ? cause.message : "تعذر تحميل المنتجات.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  const flush = useCallback(async () => {
    setProducts(await flushPendingCatalog());
  }, []);

  useEffect(() => {
    void refresh().then(() => flush());
    const unsubscribe = subscribeCatalogRealtime(() => {
      void refresh();
    });
    const stopLocal = subscribeProductsChanged(() => {
      void loadLocalCatalog().then((rows) => {
        setProducts(rows);
        setSelected((current) => (current ? rows.find((row) => row.id === current.id) ?? current : null));
      });
    });
    const timer = window.setInterval(() => {
      void flush();
    }, FLUSH_MS);
    const onOnline = () => {
      void flush();
      void refresh();
    };
    window.addEventListener("online", onOnline);
    return () => {
      unsubscribe();
      stopLocal();
      window.clearInterval(timer);
      window.removeEventListener("online", onOnline);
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

  return (
    <AuthGate>
      <div className="min-h-dvh bg-zinc-50">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-200 bg-white px-4 py-3">
          <div>
            <p className="text-xs font-medium text-zinc-600">{branding.store_name}</p>
            <h1 className="text-lg font-semibold">صفحة إضافة المنتجات</h1>
          </div>
          <Link href="/pos" className="btn-pos">
            نقطة البيع
          </Link>
        </header>
        <main className="mx-auto grid max-w-5xl gap-4 px-4 py-6 md:grid-cols-2">
          <ProductForm selected={selected} onSaved={onSaved} onClear={() => setSelected(null)} />
          <ProductList
            products={products}
            selectedId={selected?.id ?? null}
            loading={loading}
            error={error}
            onEdit={setSelected}
          />
        </main>
      </div>
    </AuthGate>
  );
}
