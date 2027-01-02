"use client";

import { CloudAlert, CloudCheck, CloudUpload, WifiOff } from "lucide-react";

import { Icon } from "@/components/ui/Icon";
import { cn } from "@/lib/utils";
import { useOfflineSync } from "@/providers/OfflineSyncProvider";

export function SyncStatusBar({ compact = false }: { compact?: boolean }) {
  const { online, pending, failed, syncing } = useOfflineSync();

  const parts = [
    !online ? "غير متصل" : syncing ? "جارٍ المزامنة" : pending + failed === 0 ? "متزامن" : null,
    pending > 0 ? `${pending} بالانتظار` : null,
    failed > 0 ? `${failed} فشلت` : null,
  ].filter(Boolean);
  const label = parts.join(" · ");
  const total = pending + failed;
  const icon = !online ? WifiOff : failed > 0 ? CloudAlert : total > 0 || syncing ? CloudUpload : CloudCheck;

  return (
    <p
      role="status"
      title={label}
      className={cn(
        "flex min-w-0 items-center gap-2 px-2 py-1 text-sm tabular-nums",
        failed > 0 ? "text-danger" : !online ? "text-warning" : total > 0 ? "text-zinc-900" : "text-zinc-600",
      )}
    >
      <Icon icon={icon} size="sm" />
      <span className={cn(compact && "max-w-48 truncate max-md:hidden")}>{label}</span>
      {compact && total > 0 ? <span aria-hidden="true" className="md:hidden">{total}</span> : null}
    </p>
  );
}
