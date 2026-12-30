"use client";

import { RefreshCw, WifiOff } from "lucide-react";

import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";
import { useOfflineSync } from "@/providers/OfflineSyncProvider";

export function SyncStatusBar({ compact = false }: { compact?: boolean }) {
  const { online, pending, syncing, message, syncNow } = useOfflineSync();
  const status = !online
    ? pending > 0
      ? `غير متصل · ${pending} بالانتظار`
      : "غير متصل"
    : pending > 0
      ? `بانتظار المزامنة: ${pending}`
      : "متصل";
  const label = syncing ? "جارٍ المزامنة..." : (message ?? status);
  const needsAttention = !online || pending > 0 || syncing;

  return (
    <div
      className={cn(
        "flex min-w-0 items-center gap-1 text-sm",
        compact ? "" : "flex-wrap",
      )}
    >
      <p
        role="status"
        title={label}
        className={cn(
          "flex min-w-0 items-center gap-2 tabular-nums",
          needsAttention ? "font-medium text-zinc-900" : "text-zinc-500",
          compact && !needsAttention && "max-md:sr-only",
        )}
      >
        {!online ? <Icon icon={WifiOff} size="sm" /> : null}
        <span className={compact ? "max-w-48 truncate" : ""}>{label}</span>
      </p>
      <button
        type="button"
        disabled={syncing}
        onClick={() => {
          void syncNow();
        }}
        aria-label="مزامنة الآن"
        title="مزامنة الآن"
        className={compact ? "btn-icon" : "btn-ghost"}
      >
        <Icon icon={RefreshCw} className={syncing ? "animate-spin" : undefined} />
        {compact ? null : "مزامنة الآن"}
      </button>
    </div>
  );
}
