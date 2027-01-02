"use client";

import { useMemo } from "react";

import { useOpsLive } from "@/components/ops/useOpsLive";
import { AppFrame } from "@/components/shell/AppFrame";
import { KpiCard } from "@/components/shell/KpiCard";
import { useShell } from "@/components/shell/ShellProvider";
import { inRange, occurredOnInRange } from "@/lib/ops/dates";
import { financeTotals, productMovement, salesByPayment } from "@/lib/ops/metrics";
import { PAYMENT_LABELS } from "@/lib/ops/types";
import { formatMinor, formatQty } from "@/lib/pos/money";

function dailySeries(sales: Array<{ created_at: string; total_minor: number }>, from: Date, to: Date): Array<{ label: string; minor: number }> {
  const days: Array<{ label: string; minor: number; start: number }> = [];
  const cursor = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const last = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  while (cursor.getTime() <= last.getTime() && days.length < 31) {
    days.push({
      label: `${String(cursor.getDate()).padStart(2, "0")}-${String(cursor.getMonth() + 1).padStart(2, "0")}`,
      minor: 0,
      start: cursor.getTime(),
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  for (const sale of sales) {
    const time = Date.parse(sale.created_at);
    if (!Number.isFinite(time)) {
      continue;
    }
    const day = days.find((row, index) => {
      const next = days[index + 1]?.start ?? last.getTime() + 86_400_000;
      return time >= row.start && time < next;
    });
    if (day) {
      day.minor += sale.total_minor;
    }
  }
  return days.map(({ label, minor }) => ({ label, minor }));
}

function RevenueChart({ points }: { points: Array<{ label: string; minor: number }> }) {
  const width = 640;
  const height = 220;
  const max = Math.max(1, ...points.map((point) => point.minor));
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-56 w-full" role="img" aria-label="نظرة الإيراد">
      <polyline
        fill="none"
        stroke="#2d3036"
        strokeWidth="2"
        points={points
          .map((point, index) => {
            const x = points.length <= 1 ? width / 2 : Math.round((index / (points.length - 1)) * (width - 24) + 12);
            const y = height - 28 - Math.round((point.minor / max) * (height - 56));
            return `${x},${y}`;
          })
          .join(" ")}
      />
      {points.map((point, index) => {
        const x = points.length <= 1 ? width / 2 : Math.round((index / (points.length - 1)) * (width - 24) + 12);
        const y = height - 28 - Math.round((point.minor / max) * (height - 56));
        return <circle key={`${point.label}-${index}`} cx={x} cy={y} r="3" fill="#e4a54a" />;
      })}
      <text x="12" y={height - 8} fill="#5c616a" fontSize="12">
        {first?.label ?? ""}
      </text>
      <text x={width - 12} y={height - 8} textAnchor="end" fill="#5c616a" fontSize="12">
        {last?.label ?? ""}
      </text>
    </svg>
  );
}

function DashboardBody() {
  const { sales, returns, expenses, products, loading, error } = useOpsLive();
  const shell = useShell();
  const rangedSales = useMemo(() => sales.filter((row) => inRange(row.created_at, shell.range.from, shell.range.to)), [sales, shell.range]);
  const rangedReturns = useMemo(() => returns.filter((row) => inRange(row.created_at, shell.range.from, shell.range.to)), [returns, shell.range]);
  const rangedExpenses = useMemo(
    () => expenses.filter((row) => occurredOnInRange(row.occurred_on, shell.range.from, shell.range.to)),
    [expenses, shell.range],
  );
  const catalogWholesale = useMemo(() => new Map(products.map((product) => [product.id, product.wholesale_price_minor ?? 0])), [products]);
  const totals = useMemo(
    () => financeTotals(rangedSales, rangedReturns, rangedExpenses, catalogWholesale),
    [rangedSales, rangedReturns, rangedExpenses, catalogWholesale],
  );
  const payments = useMemo(() => salesByPayment(rangedSales), [rangedSales]);
  const remainingMilli = useMemo(() => new Map(products.map((product) => [product.id, product.stock_milli])), [products]);
  const topProducts = useMemo(
    () =>
      productMovement(rangedSales, rangedReturns, remainingMilli)
        .filter((row) => row.sold_milli > 0)
        .sort((a, b) => b.sold_milli - a.sold_milli)
        .slice(0, 5),
    [rangedSales, rangedReturns, remainingMilli],
  );
  const series = useMemo(() => dailySeries(rangedSales, shell.range.from, shell.range.to), [rangedSales, shell.range]);
  const latest = rangedSales.slice(0, 5);
  const paymentMax = Math.max(1, payments.cash, payments.card, payments.transfer, payments.mixed);

  return (
    <>
      {error ? (
        <p role="alert" className="mb-4 rounded-2xl bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}
      {loading && sales.length === 0 ? <p className="mb-4 text-sm text-[var(--muted)]">جارٍ تحميل لوحة التحكم...</p> : null}
      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="إجمالي المبيعات" value={formatMinor(totals.sales_minor)} highlight hint="مجموع الفواتير في الفترة المحددة" />
        <KpiCard label="عدد الفواتير" value={rangedSales.length} />
        <KpiCard label="المصروفات" value={formatMinor(totals.expenses_minor)} />
        <KpiCard
          label="صافي الأرباح"
          value={formatMinor(totals.profit_minor)}
          trend={{ label: totals.profit_minor >= 0 ? "ربح" : "خسارة", up: totals.profit_minor >= 0 }}
        />
      </section>
      <div className="mt-4 grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.7fr)]">
        <section className="surface-card p-5">
          <h2 className="text-base font-semibold">نظرة الإيراد</h2>
          {rangedSales.length === 0 ? <p className="mt-8 text-sm text-[var(--muted)]">لا توجد مبيعات في هذه الفترة.</p> : <RevenueChart points={series} />}
        </section>
        <section className="surface-card p-5">
          <h2 className="text-base font-semibold">المبيعات حسب التصنيف</h2>
          <ul className="mt-4 grid gap-3">
            {(Object.keys(PAYMENT_LABELS) as Array<keyof typeof PAYMENT_LABELS>).map((method) => (
              <li key={method}>
                <div className="flex items-center justify-between text-sm">
                  <span>{PAYMENT_LABELS[method]}</span>
                  <span className="tabular-nums">{formatMinor(payments[method])}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--workspace)]">
                  <div className="h-full rounded-full bg-[var(--shell)]" style={{ width: `${Math.round((payments[method] / paymentMax) * 100)}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <section className="surface-card p-5">
          <h2 className="text-base font-semibold">الأصناف الأكثر مبيعاً</h2>
          {topProducts.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--muted)]">لا توجد مبيعات أصناف بعد.</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {topProducts.map((row) => (
                <li key={row.product_id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate">{row.name}</span>
                  <span className="tabular-nums text-[var(--muted)]">{formatQty(row.sold_milli)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="surface-card p-5">
          <h2 className="text-base font-semibold">أحدث الفواتير</h2>
          {latest.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--muted)]">لا توجد فواتير بعد.</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {latest.map((sale) => (
                <li key={sale.id} className="flex items-center justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate font-medium">{sale.invoice_number}</span>
                  <span className="tabular-nums text-[var(--muted)]">{formatMinor(sale.total_minor)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="surface-card p-5">
          <h2 className="text-base font-semibold">المخزون الحالي</h2>
          <p className="mt-4 text-2xl font-semibold tabular-nums">{products.length}</p>
          <p className="mt-1 text-sm text-[var(--muted)]">صنف محفوظ على هذا الجهاز</p>
        </section>
      </div>
    </>
  );
}

export function DashboardWorkspace() {
  return (
    <AppFrame title="لوحة التحكم" page="dashboard">
      <DashboardBody />
    </AppFrame>
  );
}
