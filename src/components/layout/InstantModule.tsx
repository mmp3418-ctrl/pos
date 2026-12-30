"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { PageHeader } from "@/components/ui/PageHeader";
import { idbGet } from "@/lib/cache/idb";
import { readOfflineProducts } from "@/lib/offline-db";
import {
  readModuleCache,
  subscribeSessionCache,
  writeModuleCache,
} from "@/lib/cache/session-cache";

type InstantModuleProps<T> = {
  cacheKey: string;
  title: string;
  load: () => Promise<T>;
  children: (data: T) => React.ReactNode;
  hideHeader?: boolean;
};

export function InstantModule<T>({
  cacheKey,
  title,
  load,
  children,
  hideHeader = false,
}: InstantModuleProps<T>) {
  const loadRef = useRef(load);
  const getCached = useCallback(() => readModuleCache<T>(cacheKey), [cacheKey]);
  const cached = useSyncExternalStore(subscribeSessionCache, getCached, () => null);
  const [fresh, setFresh] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const data = fresh ?? cached;

  useEffect(() => {
    loadRef.current = load;
  }, [load]);

  useEffect(() => {
    let cancelled = false;

    if (!readModuleCache<T>(cacheKey)) {
      void (async () => {
        const stored = await idbGet<T>(`module.${cacheKey}`);
        if (cancelled) {
          return;
        }

        if (stored != null) {
          writeModuleCache(cacheKey, stored);
          setFresh(stored);
          return;
        }

        if (cacheKey === "settings") {
          const offlineSettings = await import("@/lib/offline-db").then(({ readOfflineStoreSettings }) =>
            readOfflineStoreSettings<T>(),
          );
          if (cancelled || offlineSettings == null) {
            return;
          }
          writeModuleCache(cacheKey, offlineSettings);
          setFresh(offlineSettings);
        }

        if (cacheKey === "pos" || cacheKey === "products") {
          const products = await readOfflineProducts();
          if (cancelled || products.length === 0) {
            return;
          }

          const fallback = {
            store: {
              store_name: "",
              logo_url: null,
              currency_code: "LYD",
              locale: "ar-LY",
            },
            categories: [],
            products: products.map((product) => ({
              id: product.id,
              category_id: product.category_id ?? null,
              name: product.name,
              barcode: product.barcode,
              sku: null,
              sale_price_minor: product.price,
              wholesale_price_minor: product.wholesale_price,
              cost_price_minor: 0,
              stock_qty: product.stock_qty,
              stock_qty_milli: Math.round(product.stock_qty * 1000),
              min_stock_alert_milli: 0,
              is_active: product.is_active !== false,
              allow_backorder: false,
            })),
            customers: [],
          } as T;
          writeModuleCache(cacheKey, fallback);
          setFresh(fallback);
        }
      })();
    }

    void loadRef.current()
      .then((next) => {
        if (cancelled) {
          return;
        }

        writeModuleCache(cacheKey, next);
        setFresh(next);
        setError(null);
      })
      .catch(async (loadError: unknown) => {
        if (cancelled) {
          return;
        }

        const local =
          readModuleCache<T>(cacheKey) ?? (await idbGet<T>(`module.${cacheKey}`));
        if (local != null) {
          writeModuleCache(cacheKey, local);
          setFresh(local);
          setError(null);
          return;
        }

        if (cacheKey === "pos" || cacheKey === "products") {
          const products = await readOfflineProducts();
          if (products.length > 0) {
            const fallback = {
              store: {
                store_name: "",
                logo_url: null,
                currency_code: "LYD",
                locale: "ar-LY",
              },
              categories: [],
              products: products.map((product) => ({
                id: product.id,
                category_id: product.category_id ?? null,
                name: product.name,
                barcode: product.barcode,
                sku: null,
                sale_price_minor: product.price,
                wholesale_price_minor: product.wholesale_price,
                cost_price_minor: 0,
                stock_qty: product.stock_qty,
                stock_qty_milli: Math.round(product.stock_qty * 1000),
                min_stock_alert_milli: 0,
                is_active: product.is_active !== false,
                allow_backorder: false,
              })),
              customers: [],
            } as T;
            writeModuleCache(cacheKey, fallback);
            setFresh(fallback);
            setError(null);
            return;
          }
        }

        setError(
          loadError instanceof Error ? loadError.message : "تعذر تحميل الصفحة.",
        );
      });

    return () => {
      cancelled = true;
    };
  }, [cacheKey]);

  if (data) {
    return children(data);
  }

  return (
    <section className="space-y-4">
      {hideHeader ? null : <PageHeader title={title} />}
      {error ? (
        <p role="alert" className="text-sm font-medium text-foreground">
          {error}
        </p>
      ) : null}
    </section>
  );
}
