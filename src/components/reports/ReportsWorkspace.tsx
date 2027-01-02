"use client";

import { useCallback, useState } from "react";
import { Printer } from "lucide-react";

import { PageHeader } from "@/components/ui/PageHeader";
import { Icon } from "@/components/ui/Icon";
import { loadStoreKpis, type StoreKpis } from "@/lib/data/reports";
import { downloadFile } from "@/lib/download";
import { formatCurrency, getPaymentMethodLabel } from "@/lib/format";
import { printLargeDocument } from "@/lib/hardware/printerManager";
import { isDateRangeInvalid } from "@/lib/sales/dates";
import { createClient } from "@/lib/supabase/client";
import { useAppSync, useDomainSync } from "@/providers/AppSyncProvider";
import type { PaymentMethod } from "@/types/database";

function csvCell(value: string): string {
  const escaped = value.replaceAll('"', '""');
  return `"${escaped}"`;
}

export function ReportsWorkspace({ initialKpis }: { initialKpis: StoreKpis }) {
  const { storeSettings } = useAppSync();
  const [kpis, setKpis] = useState(initialKpis);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const currency = storeSettings.currency_code || kpis.currency_code;
  const locale = storeSettings.locale || kpis.locale;
  const dateRangeInvalid = isDateRangeInvalid(fromDate, toDate);

  const refresh = useCallback(async () => {
    if (dateRangeInvalid) {
      return;
    }
    setPending(true);
    try {
      setKpis(
        await loadStoreKpis(createClient(), {
          from: fromDate || undefined,
          to: toDate || undefined,
        }),
      );
      setError(null);
    } catch (cause) {
      console.warn("refreshing reports failed", cause);
      setError("تعذر تحديث التقارير.");
    } finally {
      setPending(false);
    }
  }, [dateRangeInvalid, fromDate, toDate]);

  useDomainSync(["all", "reports", "sales", "customers", "products", "expenses"], refresh);

  function exportCsv() {
    const rows = [
      ["المؤشر", "القيمة"],
      ["إجمالي المبيعات", formatCurrency(kpis.sales_total_minor, currency, locale)],
      ["المرتجعات", formatCurrency(kpis.refunds_total_minor, currency, locale)],
      ["الخصومات", formatCurrency(kpis.discounts_total_minor, currency, locale)],
      ["الضريبة المشمولة", formatCurrency(kpis.tax_total_minor, currency, locale)],
      ["تكلفة البضاعة", formatCurrency(kpis.cogs_total_minor, currency, locale)],
      ["مجمل الربح", formatCurrency(kpis.gross_profit_minor, currency, locale)],
      ["المصروفات", formatCurrency(kpis.expenses_total_minor, currency, locale)],
      ["صافي الربح", formatCurrency(kpis.net_profit_minor, currency, locale)],
      ["الذمم المدينة", formatCurrency(kpis.receivables_minor, currency, locale)],
      ["الذمم الدائنة", formatCurrency(kpis.payables_minor, currency, locale)],
      ...kpis.payment_breakdown.map((row) => [
        `دفع ${row.method === "other" ? "أخرى" : getPaymentMethodLabel(row.method as PaymentMethod)}`,
        formatCurrency(row.total_minor, currency, locale),
      ]),
    ];
    const content = `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\n")}`;
    downloadFile("reports.csv", content, "text/csv;charset=utf-8");
  }

  const cards = [
    ["إجمالي المبيعات", formatCurrency(kpis.sales_total_minor, currency, locale)],
    ["المرتجعات", formatCurrency(kpis.refunds_total_minor, currency, locale)],
    ["الخصومات", formatCurrency(kpis.discounts_total_minor, currency, locale)],
    ["تكلفة البضاعة", formatCurrency(kpis.cogs_total_minor, currency, locale)],
    ["مجمل الربح", formatCurrency(kpis.gross_profit_minor, currency, locale)],
    ["المصروفات", formatCurrency(kpis.expenses_total_minor, currency, locale)],
    ["صافي الربح", formatCurrency(kpis.net_profit_minor, currency, locale)],
    ["الضريبة المشمولة", formatCurrency(kpis.tax_total_minor, currency, locale)],
    ["الذمم المدينة", formatCurrency(kpis.receivables_minor, currency, locale)],
    ["الذمم الدائنة", formatCurrency(kpis.payables_minor, currency, locale)],
    ["أصناف منخفضة المخزون", String(kpis.low_stock_count)],
  ] as const;

  return (
    <div className="report-print space-y-6">
      <PageHeader
        title="التقارير"
        description="مؤشرات موحدة للمبيعات والمرتجعات والتكلفة والمصروفات حسب فترة المتجر."
        action={
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportCsv} className="no-print btn-secondary">
              تصدير CSV
            </button>
            <button
              type="button"
              onClick={() => {
                void printLargeDocument();
              }}
              className="no-print btn-secondary"
            >
              <Icon icon={Printer} />
              طباعة التقرير
            </button>
          </div>
        }
      />

      <section className="no-print grid gap-3 app-card md:grid-cols-[1fr_1fr_auto]">
        <label className="space-y-2 text-sm">
          <span className="font-medium">من تاريخ</span>
          <input
            type="date"
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
            className="app-field"
          />
        </label>
        <label className="space-y-2 text-sm">
          <span className="font-medium">إلى تاريخ</span>
          <input
            type="date"
            value={toDate}
            onChange={(event) => setToDate(event.target.value)}
            className="app-field"
          />
        </label>
        <button
          type="button"
          disabled={pending || dateRangeInvalid}
          onClick={() => void refresh()}
          className="btn-primary self-end"
        >
          {pending ? "جارٍ التحديث..." : "تطبيق الفترة"}
        </button>
      </section>

      {dateRangeInvalid ? (
        <p role="alert" className="text-sm font-medium">
          تاريخ البداية يجب أن يسبق تاريخ النهاية أو يساويه.
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm font-medium">
          {error}
        </p>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map(([label, value]) => (
          <article key={label} className="app-card min-w-0">
            <p className="text-sm text-muted">{label}</p>
            <p className="mt-3 text-2xl font-semibold tabular-nums text-foreground">{value}</p>
          </article>
        ))}
      </section>

      <section className="app-card">
        <h2 className="mb-4 text-base font-semibold">توزيع طرق الدفع</h2>
        {kpis.payment_breakdown.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">لا توجد مبيعات في هذه الفترة.</p>
        ) : (
          <div className="table-scroll">
            <table className="min-w-full text-sm">
              <thead className="text-muted">
                <tr>
                  <th className="pb-3 text-start font-medium">الطريقة</th>
                  <th className="px-3 pb-3 text-end font-medium">الفواتير</th>
                  <th className="pb-3 text-end font-medium">الإجمالي</th>
                </tr>
              </thead>
              <tbody>
                {kpis.payment_breakdown.map((row) => (
                  <tr key={row.method} className="border-t border-zinc-100">
                    <td className="py-3">
                      {row.method === "other" ? "أخرى" : getPaymentMethodLabel(row.method)}
                    </td>
                    <td className="px-3 py-3 text-end tabular-nums">{row.count}</td>
                    <td className="py-3 text-end tabular-nums font-medium">
                      {formatCurrency(row.total_minor, currency, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
