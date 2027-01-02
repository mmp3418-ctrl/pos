"use client";

import { useMemo, useState } from "react";

import { AppShell } from "@/components/nav/AppShell";
import { useOpsLive } from "@/components/ops/useOpsLive";
import { downloadCsv, toCsv } from "@/lib/ops/csv";
import { inRange, occurredOnInRange, rangeForPreset, toDateInput } from "@/lib/ops/dates";
import { financeTotals, productMovement, salesByPayment } from "@/lib/ops/metrics";
import { PAYMENT_LABELS, type DatePreset, type ReportKind } from "@/lib/ops/types";
import { cartLineTotal, formatMinor, formatQty } from "@/lib/pos/money";

const PRESETS: Array<{ id: DatePreset; label: string }> = [
  { id: "today", label: "اليوم" },
  { id: "7d", label: "آخر 7 أيام" },
  { id: "month", label: "هذا الشهر" },
  { id: "custom", label: "مخصص" },
];

const KINDS: Array<{ id: ReportKind; label: string }> = [
  { id: "sales", label: "تقرير المبيعات" },
  { id: "returns", label: "تقرير المرتجعات" },
  { id: "expenses", label: "تقرير المصروفات" },
  { id: "profit", label: "تقرير الأرباح وحركة المنتجات" },
];

export function ReportsWorkspace() {
  const { sales, returns, expenses, products, loading, error } = useOpsLive();
  const [preset, setPreset] = useState<DatePreset>("today");
  const [customFrom, setCustomFrom] = useState(() => toDateInput(new Date()));
  const [customTo, setCustomTo] = useState(() => toDateInput(new Date()));
  const [kind, setKind] = useState<ReportKind>("sales");

  const range = useMemo(() => rangeForPreset(preset, new Date(), customFrom, customTo), [preset, customFrom, customTo]);
  const rangedSales = useMemo(() => sales.filter((row) => inRange(row.created_at, range.from, range.to)), [sales, range]);
  const rangedReturns = useMemo(() => returns.filter((row) => inRange(row.created_at, range.from, range.to)), [returns, range]);
  const rangedExpenses = useMemo(
    () => expenses.filter((row) => occurredOnInRange(row.occurred_on, range.from, range.to)),
    [expenses, range],
  );
  const catalogWholesale = useMemo(
    () => new Map(products.map((product) => [product.id, product.wholesale_price_minor ?? 0])),
    [products],
  );
  const remainingMilli = useMemo(() => new Map(products.map((product) => [product.id, product.stock_milli])), [products]);
  const paymentTotals = useMemo(() => salesByPayment(rangedSales), [rangedSales]);
  const totals = useMemo(
    () => financeTotals(rangedSales, rangedReturns, rangedExpenses, catalogWholesale),
    [rangedSales, rangedReturns, rangedExpenses, catalogWholesale],
  );
  const movement = useMemo(
    () => productMovement(rangedSales, rangedReturns, remainingMilli),
    [rangedSales, rangedReturns, remainingMilli],
  );

  function exportCsv() {
    const stamp = `${toDateInput(range.from)}_${toDateInput(range.to)}`;
    if (kind === "sales") {
      downloadCsv(
        `sales-${stamp}.csv`,
        toCsv(
          ["رقم الفاتورة", "التاريخ", "طريقة الدفع", "الإجمالي"],
          rangedSales.map((row) => [row.invoice_number, row.created_at, PAYMENT_LABELS[row.payment_method], formatMinor(row.total_minor)]),
        ),
      );
      return;
    }
    if (kind === "returns") {
      downloadCsv(
        `returns-${stamp}.csv`,
        toCsv(
          ["فاتورة الأصل", "التاريخ", "الأصناف", "الإجمالي"],
          rangedReturns.map((row) => [
            row.invoice_number,
            row.created_at,
            row.items.map((item) => `${item.name}×${formatQty(item.qty_milli)}`).join(" | "),
            formatMinor(row.total_minor),
          ]),
        ),
      );
      return;
    }
    if (kind === "expenses") {
      downloadCsv(
        `expenses-${stamp}.csv`,
        toCsv(
          ["العنوان", "الفئة", "التاريخ", "المبلغ", "ملاحظات"],
          rangedExpenses.map((row) => [row.title, row.category, row.occurred_on, formatMinor(row.amount_minor), row.notes]),
        ),
      );
      return;
    }
    downloadCsv(
      `profit-${stamp}.csv`,
      toCsv(
        ["الصنف", "الكمية المباعة", "الكمية المرتجعة", "الكمية المتبقية"],
        [
          ["إجمالي المبيعات", "", "", formatMinor(totals.sales_minor)],
          ["إجمالي المرتجعات", "", "", formatMinor(totals.returns_minor)],
          ["تكلفة الجملة الصافية", "", "", formatMinor(totals.wholesale_minor)],
          ["إجمالي المصروفات", "", "", formatMinor(totals.expenses_minor)],
          ["صافي الأرباح", "", "", formatMinor(totals.profit_minor)],
          ...movement.map((row) => [row.name, formatQty(row.sold_milli), formatQty(row.returned_milli), formatQty(row.remaining_milli)]),
        ],
      ),
    );
  }

  return (
    <AppShell
      title="صفحة التقارير"
      actions={
        <div className="flex gap-2 print:hidden">
          <button type="button" className="btn-pos min-h-10" onClick={exportCsv}>
            تصدير CSV
          </button>
          <button type="button" className="btn-pos min-h-10" onClick={() => window.print()}>
            طباعة
          </button>
        </div>
      }
    >
      {error ? (
        <p role="alert" className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      <section className="no-print rounded-2xl border border-zinc-200 bg-white p-4">
        <h2 className="text-base font-semibold">الفترة</h2>
        <div className="mt-3 flex flex-wrap gap-2">
          {PRESETS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={preset === item.id ? "btn-pos-primary min-h-11" : "btn-pos min-h-11"}
              onClick={() => setPreset(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        {preset === "custom" ? (
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium">
              من
              <input
                type="date"
                value={customFrom}
                onChange={(event) => setCustomFrom(event.target.value)}
                className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5"
              />
            </label>
            <label className="text-sm font-medium">
              إلى
              <input
                type="date"
                value={customTo}
                onChange={(event) => setCustomTo(event.target.value)}
                className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5"
              />
            </label>
          </div>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          {KINDS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={kind === item.id ? "btn-pos-primary min-h-11" : "btn-pos min-h-11"}
              onClick={() => setKind(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>
      <p className="mt-3 text-sm text-zinc-600">
        من {range.from.toLocaleDateString("ar")} إلى {range.to.toLocaleDateString("ar")}
      </p>
      {loading ? <p className="mt-4 text-sm text-zinc-600">جارٍ تحميل التقارير...</p> : null}
      {kind === "sales" ? (
        <section className="mt-4 rounded-2xl border border-zinc-200 bg-white p-4">
          <h2 className="text-base font-semibold">تقرير المبيعات حسب طريقة الدفع</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(Object.keys(PAYMENT_LABELS) as Array<keyof typeof PAYMENT_LABELS>).map((method) => (
              <li key={method} className="rounded-2xl border border-zinc-200 p-4">
                <p className="text-sm text-zinc-600">{PAYMENT_LABELS[method]}</p>
                <p className="mt-2 text-lg font-semibold tabular-nums">{formatMinor(paymentTotals[method])}</p>
              </li>
            ))}
          </ul>
          {rangedSales.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-600">لا توجد مبيعات في هذه الفترة.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[36rem] text-start text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-600">
                    <th className="py-2 text-start font-medium">الفاتورة</th>
                    <th className="py-2 text-start font-medium">التاريخ</th>
                    <th className="py-2 text-start font-medium">الدفع</th>
                    <th className="py-2 text-start font-medium">الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  {rangedSales.map((row) => (
                    <tr key={row.id} className="border-b border-zinc-100">
                      <td className="py-2">{row.invoice_number}</td>
                      <td className="py-2">{new Date(row.created_at).toLocaleString("ar")}</td>
                      <td className="py-2">{PAYMENT_LABELS[row.payment_method]}</td>
                      <td className="py-2 tabular-nums">{formatMinor(row.total_minor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
      {kind === "returns" ? (
        <section className="mt-4 rounded-2xl border border-zinc-200 bg-white p-4">
          <h2 className="text-base font-semibold">تقرير المرتجعات</h2>
          {rangedReturns.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-600">لا توجد مرتجعات في هذه الفترة.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[36rem] text-start text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-600">
                    <th className="py-2 text-start font-medium">فاتورة الأصل</th>
                    <th className="py-2 text-start font-medium">التاريخ</th>
                    <th className="py-2 text-start font-medium">التفاصيل</th>
                    <th className="py-2 text-start font-medium">الإجمالي</th>
                  </tr>
                </thead>
                <tbody>
                  {rangedReturns.map((row) => (
                    <tr key={row.id} className="border-b border-zinc-100">
                      <td className="py-2">{row.invoice_number}</td>
                      <td className="py-2">{new Date(row.created_at).toLocaleString("ar")}</td>
                      <td className="py-2">
                        {row.items.map((item) => `${item.name} (${formatQty(item.qty_milli)} / ${formatMinor(cartLineTotal(item))})`).join("، ")}
                      </td>
                      <td className="py-2 tabular-nums">{formatMinor(row.total_minor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
      {kind === "expenses" ? (
        <section className="mt-4 rounded-2xl border border-zinc-200 bg-white p-4">
          <h2 className="text-base font-semibold">تقرير المصروفات</h2>
          {rangedExpenses.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-600">لا توجد مصروفات في هذه الفترة.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[36rem] text-start text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-600">
                    <th className="py-2 text-start font-medium">العنوان</th>
                    <th className="py-2 text-start font-medium">الفئة</th>
                    <th className="py-2 text-start font-medium">التاريخ</th>
                    <th className="py-2 text-start font-medium">المبلغ</th>
                  </tr>
                </thead>
                <tbody>
                  {rangedExpenses.map((row) => (
                    <tr key={row.id} className="border-b border-zinc-100">
                      <td className="py-2">{row.title}</td>
                      <td className="py-2">{row.category}</td>
                      <td className="py-2">{row.occurred_on}</td>
                      <td className="py-2 tabular-nums">{formatMinor(row.amount_minor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
      {kind === "profit" ? (
        <section className="mt-4 rounded-2xl border border-zinc-200 bg-white p-4">
          <h2 className="text-base font-semibold">تقرير الأرباح وحركة المنتجات</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <li className="rounded-2xl border border-zinc-200 p-4">
              <p className="text-sm text-zinc-600">المبيعات</p>
              <p className="mt-2 font-semibold tabular-nums">{formatMinor(totals.sales_minor)}</p>
            </li>
            <li className="rounded-2xl border border-zinc-200 p-4">
              <p className="text-sm text-zinc-600">المرتجعات</p>
              <p className="mt-2 font-semibold tabular-nums">{formatMinor(totals.returns_minor)}</p>
            </li>
            <li className="rounded-2xl border border-zinc-200 p-4">
              <p className="text-sm text-zinc-600">تكلفة الجملة</p>
              <p className="mt-2 font-semibold tabular-nums">{formatMinor(totals.wholesale_minor)}</p>
            </li>
            <li className="rounded-2xl border border-zinc-200 p-4">
              <p className="text-sm text-zinc-600">المصروفات</p>
              <p className="mt-2 font-semibold tabular-nums">{formatMinor(totals.expenses_minor)}</p>
            </li>
            <li className="rounded-2xl border border-zinc-200 p-4">
              <p className="text-sm text-zinc-600">صافي الأرباح</p>
              <p className="mt-2 font-semibold tabular-nums">{formatMinor(totals.profit_minor)}</p>
            </li>
          </ul>
          {movement.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-600">لا توجد حركة أصناف في هذه الفترة.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[36rem] text-start text-sm">
                <thead>
                  <tr className="border-b border-zinc-200 text-zinc-600">
                    <th className="py-2 text-start font-medium">الصنف</th>
                    <th className="py-2 text-start font-medium">المباع</th>
                    <th className="py-2 text-start font-medium">المرتجع</th>
                    <th className="py-2 text-start font-medium">المتبقي</th>
                  </tr>
                </thead>
                <tbody>
                  {movement.map((row) => (
                    <tr key={row.product_id} className="border-b border-zinc-100">
                      <td className="py-2">{row.name}</td>
                      <td className="py-2 tabular-nums">{formatQty(row.sold_milli)}</td>
                      <td className="py-2 tabular-nums">{formatQty(row.returned_milli)}</td>
                      <td className="py-2 tabular-nums">{formatQty(row.remaining_milli)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </AppShell>
  );
}
