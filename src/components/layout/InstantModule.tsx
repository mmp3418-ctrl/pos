"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { PageHeader } from "@/components/ui/PageHeader";
import { idbGet } from "@/lib/cache/idb";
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
};

export function InstantModule<T>({
  cacheKey,
  title,
  load,
  children,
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
      void idbGet<T>(`module.${cacheKey}`).then((stored) => {
        if (cancelled || stored == null) {
          return;
        }

        writeModuleCache(cacheKey, stored);
        setFresh(stored);
      });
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
      <PageHeader title={title} />
      {error ? (
        <p role="alert" className="text-sm font-medium text-foreground">
          {error}
        </p>
      ) : null}
    </section>
  );
}
