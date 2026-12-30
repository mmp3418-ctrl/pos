"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useState } from "react";

import { Sparkline } from "@/components/dashboard/Sparkline";
import { PageHeader } from "@/components/ui/PageHeader";
import { printLargeDocument } from "@/lib/hardware/printerManager";
import { loadStoreKpis, type StoreKpis } from "@/lib/data/reports";
import { formatCurrency } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import { useAppSync, useDomainSync } from "@/providers/AppSyncProvider";

const RevenueChart = dynamic(
  () =>
    import("@/components/dashboard/RevenueChart").then((mod) => mod.RevenueChart),
  {
    loading: () => <div className="h-[220px] rounded-lg bg-surface-raised" />,
  },
);

const CategoryDonut = dynamic(
  () =>
    import("@/components/dashboard/CategoryDonut").then((mod) => mod.CategoryDonut),
  {
    loading: () => <div className="mx-auto size-36 rounded-full bg-surface-raised" />,
  },
);

export function DashboardWorkspace({
  initialKpis,
  title = "لوحة المبيعات",
  description,
}: {
  initialKpis: StoreKpis;
  title?: string;
  description?: string;
}) {
  const { storeSettings } = useAppSync();
  const [kpis, setKpis] = useState(initialKpis);
  const [error, setError] = useState<string | null>(null);
  const currency = storeSettings.currency_code || kpis.currency_code;
  const locale = storeSettings.locale || kpis.locale;
  const sparkValues = kpis.revenue_series.map((point) => point.total_minor);

  const refresh = useCallback(async () => {
    try {
      setKpis(await loadStoreKpis(createClient()));
      setError(null);
    } catch {
      setError("تعذر تحديث مؤشرات لوحة التحكم.");
    }
  }, []);

  useDomainSync(["all", "reports", "sales", "customers", "products", "expenses"], refresh);

  const cards = [
    {
      label: "إجمالي المبيعات",
      value: formatCurrency(kpis.sales_total_minor, currency, locale),
      dark: true,
    },
    { label: "عدد الفواتير", value: String(kpis.sales_count), dark: false },
    { label: "العملاء", value: String(kpis.customers_count), dark: false },
    {
      label: "الصافي التقديري",
      value: formatCurrency(kpis.net_profit_minor, currency, locale),
      dark: false,
    },
  ];

  return (
    <div className="report-print space-y-4">
      <PageHeader
        title={title}
        description={description}
        action={
          <button
            type="button"
            onClick={() => {
              void printLargeDocument();
            }}
            className="no-print inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground"
          >
            طباعة التقرير
          </button>
        }
      />
      {error ? (
        <p role="alert" className="text-sm font-medium text-foreground">
          {error}
        </p>
      ) : null}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <article
            key={card.label}
            className={card.dark ? "app-card-dark" : "app-card"}
          >
            <div className="flex items-start justify-between gap-3">
              <p className={card.dark ? "text-sm text-sidebar-muted" : "text-sm text-muted"}>
                {card.label}
              </p>
              <Sparkline values={sparkValues} dark={card.dark} />
            </div>
            <p className="mt-3 text-2xl font-semibold tabular-nums">{card.value}</p>
          </article>
        ))}
      </section>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(18rem,0.8fr)]">
        <article className="app-card">
          <h2 className="text-lg font-semibold">نظرة الإيراد</h2>
          <div className="mt-4">
            <RevenueChart series={kpis.revenue_series} currency={currency} locale={locale} />
          </div>
        </article>
        <article className="app-card">
          <h2 className="text-lg font-semibold">المبيعات حسب التصنيف</h2>
          <div className="mt-4">
            <CategoryDonut slices={kpis.category_sales} currency={currency} locale={locale} />
          </div>
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-3">
        <article className="app-card">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">الأصناف الأكثر مبيعًا</h2>
            <Link href="/products" prefetch={true} className="text-sm text-muted">
              عرض الكل
            </Link>
          </div>
          {kpis.top_products.length === 0 ? (
            <p className="text-sm text-muted">لا توجد مبيعات أصناف بعد.</p>
          ) : (
            <div className="table-scroll">
              <table className="min-w-full text-sm">
                <thead className="text-muted">
                  <tr>
                    <th className="py-2 text-start font-medium">الصنف</th>
                    <th className="py-2 text-end font-medium">الكمية</th>
                    <th className="py-2 text-end font-medium">الإيراد</th>
                  </tr>
                </thead>
                <tbody>
                  {kpis.top_products.map((product) => (
                    <tr key={product.name} className="border-t border-border">
                      <td className="py-2">{product.name}</td>
                      <td className="py-2 text-end tabular-nums">{product.qty}</td>
                      <td className="py-2 text-end tabular-nums">
                        {formatCurrency(product.revenue_minor, currency, locale)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="app-card">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold">أحدث الفواتير</h2>
            <Link href="/sales" prefetch={true} className="text-sm text-muted">
              عرض الكل
            </Link>
          </div>
          {kpis.recent_orders.length === 0 ? (
            <p className="text-sm text-muted">لا توجد فواتير بعد.</p>
          ) : (
            <ul className="space-y-3">
              {kpis.recent_orders.map((order) => (
                <li key={order.invoice_number} className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-medium">{order.customer_name}</p>
                    <p className="text-sm text-muted" dir="ltr">
                      {order.invoice_number}
                    </p>
                  </div>
                  <div className="text-end">
                    <p className="tabular-nums">
                      {formatCurrency(order.total_minor, currency, locale)}
                    </p>
                    <p className="text-sm text-muted">{order.status_label}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </article>

        <article className="app-card">
          <h2 className="text-lg font-semibold">العملاء حسب العنوان</h2>
          {kpis.customer_locations.length === 0 ? (
            <p className="mt-4 text-sm text-muted">لا يوجد عملاء بعد.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {kpis.customer_locations.map((location) => (
                <li key={location.name} className="flex items-center justify-between gap-3 text-sm">
                  <span className="truncate">{location.name}</span>
                  <span className="tabular-nums text-muted">{location.count}</span>
                </li>
              ))}
            </ul>
          )}
        </article>
      </section>
    </div>
  );
}
