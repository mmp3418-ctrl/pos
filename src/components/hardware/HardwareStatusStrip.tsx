"use client";

import { useCallback, useEffect, useState } from "react";

import { PrinterStatusBadge } from "@/components/hardware/PrinterStatusBadge";
import {
  PRINTER_TITLES,
  probePrinters,
  readPrinterStatus,
  type PrinterProbe,
} from "@/lib/settings/hardware-status";
import { readStoreSettings } from "@/lib/settings/storage";

export function HardwareStatusStrip({ compact = false }: { compact?: boolean }) {
  const [rows, setRows] = useState<PrinterProbe[]>(() => readPrinterStatus());

  const refresh = useCallback(() => {
    void probePrinters(readStoreSettings()).then(setRows);
  }, []);

  useEffect(() => {
    refresh();
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    };
    window.addEventListener("online", refresh);
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  if (compact) {
    return (
      <p className="flex flex-wrap items-center gap-2 text-xs" aria-label="حالة الطابعات">
        {rows.map((row) => (
          <span key={row.kind} className="inline-flex items-center gap-1">
            <span className="text-[var(--muted)]">{row.kind === "invoice" ? "فواتير" : row.kind === "label" ? "ملصقات" : "صامتة"}</span>
            <PrinterStatusBadge status={row.status} />
          </span>
        ))}
      </p>
    );
  }

  return (
    <ul className="grid gap-2 sm:grid-cols-3" aria-label="حالة اتصال الطابعات">
      {rows.map((row) => (
        <li key={row.kind} className="surface-card p-3">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 text-sm font-medium leading-6">{PRINTER_TITLES[row.kind]}</p>
            <PrinterStatusBadge status={row.status} />
          </div>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{row.detail}</p>
        </li>
      ))}
    </ul>
  );
}
