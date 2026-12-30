"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

import {
  HARDWARE_CHANGE_EVENT,
  loadHardwareRegistry,
} from "@/lib/hardware/storage";

type HealthState = {
  supabaseReady: boolean;
  serviceRoleConfigured: boolean;
  bucketReady: boolean;
  bucketMessage: string;
};

function subscribePrintMode(onStoreChange: () => void) {
  window.addEventListener(HARDWARE_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(HARDWARE_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function getPrintMode() {
  const registry = loadHardwareRegistry();
  return registry.large_a4.device && !registry.thermal_80mm.device ? "A4" : "80مم";
}

function getPrintModeServer() {
  return "80مم";
}

export function EnvironmentSelfCheck() {
  const [health, setHealth] = useState<HealthState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const printMode = useSyncExternalStore(
    subscribePrintMode,
    getPrintMode,
    getPrintModeServer,
  );

  useEffect(() => {
    let cancelled = false;

    void fetch("/api/settings/health")
      .then(async (response) => {
        const body = (await response.json()) as HealthState & { error?: string };
        if (!response.ok) {
          throw new Error(body.error ?? "تعذر فحص البيئة.");
        }
        if (!cancelled) {
          setHealth(body);
          setError(null);
        }
      })
      .catch((loadError: unknown) => {
        if (!cancelled) {
          setError(loadError instanceof Error ? loadError.message : "تعذر فحص البيئة.");
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <section className="app-card space-y-2 text-sm">
      <h2 className="text-base font-semibold">فحص البيئة</h2>
      {error ? (
        <p role="alert" className="font-medium text-foreground">
          {error}
        </p>
      ) : null}
      <dl className="grid gap-2 sm:grid-cols-3">
        <div>
          <dt className="text-muted">اتصال القاعدة</dt>
          <dd>{health ? (health.supabaseReady ? "جاهز" : "ناقص") : "جارٍ الفحص"}</dd>
        </div>
        <div>
          <dt className="text-muted">حاوية الشعار</dt>
          <dd>{health ? (health.bucketReady ? "متاحة" : "غير متاحة") : "جارٍ الفحص"}</dd>
        </div>
        <div>
          <dt className="text-muted">وضع الطباعة</dt>
          <dd>{printMode}</dd>
        </div>
      </dl>
      {health ? (
        <p className="text-muted">
          {health.bucketMessage}
          {health.serviceRoleConfigured
            ? " مفتاح الخدمة مضبوط على الخادم."
            : " مفتاح الخدمة غير مضبوط؛ إنشاء المستخدمين يستخدم المسار الاحتياطي."}
        </p>
      ) : null}
    </section>
  );
}
