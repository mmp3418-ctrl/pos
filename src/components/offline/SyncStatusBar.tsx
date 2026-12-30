"use client";

import { useOfflineSync } from "@/providers/OfflineSyncProvider";

export function SyncStatusBar({ compact = false }: { compact?: boolean }) {
  const { online, pending, syncing, message, syncNow } = useOfflineSync();
  const status = !online
    ? pending > 0
      ? `غير متصل · بانتظار المزامنة: ${pending}`
      : "غير متصل · عرض محلي"
    : pending > 0
      ? `بانتظار المزامنة: ${pending}`
      : "متصل";

  return (
    <div
      className={`flex flex-wrap items-center gap-2 text-sm text-foreground ${
        compact ? "" : "app-card"
      }`}
    >
      <p role="status" className="font-medium">
        {syncing ? "جارٍ المزامنة..." : (message ?? status)}
      </p>
      <button
        type="button"
        disabled={syncing}
        onClick={() => {
          void syncNow();
        }}
        className="inline-flex min-h-11 items-center rounded-md border border-border px-3 text-sm font-medium disabled:opacity-60"
      >
        مزامنة الآن
      </button>
    </div>
  );
}
