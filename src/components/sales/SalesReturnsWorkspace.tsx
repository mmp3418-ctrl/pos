"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { AppShell } from "@/components/nav/AppShell";
import { useOpsLive } from "@/components/ops/useOpsLive";
import { useShell } from "@/components/shell/ShellProvider";
import { ReturnDrawer } from "@/components/sales/ReturnDrawer";
import { cartLineTotal, formatMinor, formatQtyWithUnit } from "@/lib/pos/money";
import type { PosInvoice } from "@/lib/pos/types";
import { inRange } from "@/lib/ops/dates";
import { returnableItems } from "@/lib/ops/returns";
import { PAYMENT_LABELS } from "@/lib/ops/types";
import { subscribeScan } from "@/lib/hardware/scan-bus";
import { reprintSale } from "@/lib/settings/print";

function formatWhen(iso: string): string {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? new Date(time).toLocaleString("ar") : iso;
}

function SalesBody() {
  const { sales, returns, loading, error, refreshSales, refreshReturns } = useOpsLive();
  const shell = useShell();
  const query = shell.query.trim();
  const visibleSales = sales.filter(
    (sale) =>
      inRange(sale.created_at, shell.range.from, shell.range.to) &&
      (!query || sale.invoice_number.includes(query) || sale.items.some((item) => item.name.includes(query))),
  );
  const visibleReturns = returns.filter(
    (entry) =>
      inRange(entry.created_at, shell.range.from, shell.range.to) &&
      (!query || entry.invoice_number.includes(query) || entry.items.some((item) => item.name.includes(query))),
  );
  const [selected, setSelected] = useState<PosInvoice | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [reprintingId, setReprintingId] = useState<string | null>(null);
  const reprintLock = useRef(false);
  const toastTimer = useRef(0);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSelected(null);
      }
    }
    window.addEventListener("keydown", onKey);
    const stopScan = subscribeScan((entry) => {
      const needle = entry.code.trim().toLowerCase();
      const sale = sales.find(
        (row) =>
          row.invoice_number.trim().toLowerCase() === needle ||
          row.invoice_number.includes(entry.code) ||
          row.items.some((item) => item.name.trim().toLowerCase() === needle),
      );
      if (sale) {
        setSelected(sale);
      }
    });
    return () => {
      window.removeEventListener("keydown", onKey);
      stopScan();
      window.clearTimeout(toastTimer.current);
    };
  }, [sales]);

  function showToast(message: string) {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3_500);
  }

  async function onReprint(sale: PosInvoice) {
    if (reprintLock.current) {
      return;
    }
    reprintLock.current = true;
    setReprintingId(sale.id);
    try {
      const result = await reprintSale(sale);
      showToast("error" in result ? result.error : result.message);
    } catch (cause) {
      console.warn("sale reprint failed", cause);
      showToast("تعذر الصامت؛ تم فتح طباعة المتصفح");
    } finally {
      reprintLock.current = false;
      setReprintingId(null);
    }
  }

  const lines = useMemo(() => (selected ? returnableItems(selected, returns) : []), [selected, returns]);

  return (
    <>
      {error ? (
        <p role="alert" className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="mb-4 surface-card px-4 py-3 text-sm">
          {notice}
        </p>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="surface-card p-4">
          <h2 className="text-base font-semibold">فواتير المبيعات</h2>
          {loading && sales.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--muted)]">جارٍ تحميل المبيعات...</p>
          ) : visibleSales.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--muted)]">لا توجد فواتير مكتملة بعد.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {visibleSales.map((sale) => {
                const remaining = returnableItems(sale, returns);
                return (
                  <li key={sale.id} className="surface-card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold">{sale.invoice_number}</p>
                        <p className="mt-1 text-sm text-zinc-600">{formatWhen(sale.created_at)}</p>
                      </div>
                      <p className="text-base font-semibold tabular-nums">{formatMinor(sale.total_minor)}</p>
                    </div>
                    <p className="mt-2 text-sm text-zinc-700">الدفع: {PAYMENT_LABELS[sale.payment_method]}</p>
                    <ul className="mt-3 space-y-1 text-sm text-zinc-700">
                      {sale.items.map((item) => (
                        <li key={`${sale.id}-${item.product_id}`} className="flex justify-between gap-3">
                          <span>{item.name}</span>
                          <span className="tabular-nums">
                            {formatQtyWithUnit(item.qty_milli, item.unit)} × {formatMinor(item.unit_price_minor)} = {formatMinor(cartLineTotal(item))}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                      {sale.sync_status !== "synced" ? (
                        <p className="me-auto text-xs text-[var(--muted)]">
                          {sale.sync_status === "failed" ? "بانتظار إعادة المزامنة" : "محفوظ محلياً"}
                        </p>
                      ) : null}
                      <button
                        type="button"
                        className="btn-pos min-h-11"
                        disabled={reprintingId === sale.id}
                        onClick={() => void onReprint(sale)}
                      >
                        {reprintingId === sale.id ? "جارٍ الطباعة..." : "إعادة طباعة"}
                      </button>
                      {remaining.length > 0 ? (
                        <button type="button" className="btn-pos min-h-11" onClick={() => setSelected(sale)}>
                          إرجاع
                        </button>
                      ) : (
                        <p className="text-sm text-zinc-600">مُرجَع بالكامل</p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section className="surface-card p-4">
          <h2 className="text-base font-semibold">سجل المرتجعات</h2>
          {loading && returns.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--muted)]">جارٍ تحميل المرتجعات...</p>
          ) : visibleReturns.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--muted)]">لا توجد مرتجعات بعد.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {visibleReturns.map((entry) => (
                <li key={entry.id} className="surface-card p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">مرتجع {entry.invoice_number}</p>
                      <p className="mt-1 text-sm text-zinc-600">{formatWhen(entry.created_at)}</p>
                    </div>
                    <p className="text-base font-semibold tabular-nums">{formatMinor(entry.total_minor)}</p>
                  </div>
                  <ul className="mt-3 space-y-1 text-sm text-zinc-700">
                    {entry.items.map((item) => (
                      <li key={`${entry.id}-${item.product_id}`} className="flex justify-between gap-3">
                        <span>{item.name}</span>
                        <span className="tabular-nums">
                          {formatQtyWithUnit(item.qty_milli, item.unit)} · {formatMinor(cartLineTotal(item))}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {entry.sync_status !== "synced" ? (
                    <p className="mt-3 text-xs text-[var(--muted)]">{entry.last_error || "محفوظ محلياً"}</p>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
      <ReturnDrawer
        open={selected !== null}
        sale={selected}
        lines={lines}
        reprinting={selected != null && reprintingId === selected.id}
        onClose={() => setSelected(null)}
        onReprint={(sale) => void onReprint(sale)}
        onSaved={(entry) => {
          setNotice(`حُفظ المرتجع وأُعيد المخزون لفواتير ${entry.invoice_number}.`);
          void refreshSales();
          void refreshReturns();
        }}
      />
      {toast ? (
        <div className="app-toast no-print" role="status" aria-live="polite">
          <p>{toast}</p>
        </div>
      ) : null}
    </>
  );
}

export function SalesReturnsWorkspace() {
  return (
    <AppShell title="المبيعات والمرتجعات" page="sales">
      <SalesBody />
    </AppShell>
  );
}
