"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";

import { AppShell } from "@/components/nav/AppShell";
import { useOpsLive } from "@/components/ops/useOpsLive";
import { createExpense } from "@/lib/ops/expenses";
import { financeTotals } from "@/lib/ops/metrics";
import { toDateInput } from "@/lib/ops/dates";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/ops/types";
import { formatMinor } from "@/lib/pos/money";

function formatWhen(iso: string): string {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? new Date(time).toLocaleString("ar") : iso;
}

export function FinanceWorkspace() {
  const { sales, returns, expenses, products, loading, error, refreshExpenses } = useOpsLive();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("أخرى");
  const [amount, setAmount] = useState("");
  const [occurredOn, setOccurredOn] = useState(() => toDateInput(new Date()));
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const catalogWholesale = useMemo(
    () => new Map(products.map((product) => [product.id, product.wholesale_price_minor ?? 0])),
    [products],
  );
  const totals = useMemo(
    () => financeTotals(sales, returns, expenses, catalogWholesale),
    [sales, returns, expenses, catalogWholesale],
  );

  const cards = [
    { label: "إجمالي المبيعات", value: totals.sales_minor },
    { label: "إجمالي المرتجعات", value: totals.returns_minor },
    { label: "تكلفة الجملة للمباع", value: totals.wholesale_minor },
    { label: "إجمالي المصروفات", value: totals.expenses_minor },
    { label: "صافي الأرباح", value: totals.profit_minor },
  ];

  async function submitExpense(event: FormEvent) {
    event.preventDefault();
    if (lock.current || busy) {
      return;
    }
    lock.current = true;
    setBusy(true);
    setFormError(null);
    setNotice(null);
    try {
      const result = await createExpense({
        title,
        category,
        amount_major: amount,
        occurred_on: occurredOn,
        notes,
      });
      if ("error" in result) {
        setFormError(result.error);
        return;
      }
      setTitle("");
      setAmount("");
      setNotes("");
      setCategory("أخرى");
      setOccurredOn(toDateInput(new Date()));
      setNotice("حُفظ المصروف محلياً وستتم مزامنته تلقائياً.");
      await refreshExpenses();
    } catch (cause) {
      console.warn("create expense failed", cause);
      setFormError("تعذر حفظ المصروف. أُعيدت المحاولة تلقائياً عند عودة الاتصال.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return (
    <AppShell title="صفحة المالية">
      {error ? (
        <p role="alert" className="mb-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </p>
      ) : null}
      {loading && sales.length === 0 && expenses.length === 0 ? (
        <p className="mb-4 text-sm text-zinc-600">جارٍ تحميل الملخص المالي...</p>
      ) : null}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((card) => (
          <article key={card.label} className="rounded-2xl border border-zinc-200 bg-white p-4">
            <h2 className="text-sm font-medium text-zinc-600">{card.label}</h2>
            <p className="mt-2 text-xl font-semibold tabular-nums">{formatMinor(card.value)}</p>
          </article>
        ))}
      </section>
      <p className="mt-3 text-sm leading-6 text-zinc-600">
        صافي الأرباح = المبيعات − المرتجعات − تكلفة الجملة الصافية − المصروفات. تكلفة الجملة تُحسب من سعر الجملة للصنف بعد خصم المرتجع.
      </p>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <form onSubmit={(event) => void submitExpense(event)} className="rounded-2xl border border-zinc-200 bg-white p-4">
          <h2 className="text-base font-semibold">إضافة مصروف</h2>
          <label className="mt-4 block text-sm font-medium">
            العنوان
            <input
              required
              name="title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5"
              placeholder="مثل فاتورة الكهرباء"
            />
          </label>
          <label className="mt-3 block text-sm font-medium">
            الفئة
            <select
              name="category"
              value={category}
              onChange={(event) => setCategory(event.target.value as ExpenseCategory)}
              className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5"
            >
              {EXPENSE_CATEGORIES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
          <label className="mt-3 block text-sm font-medium">
            المبلغ
            <input
              required
              name="amount"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5 tabular-nums"
              placeholder="0.000"
            />
          </label>
          <label className="mt-3 block text-sm font-medium">
            التاريخ
            <input
              required
              type="date"
              name="occurred_on"
              value={occurredOn}
              onChange={(event) => setOccurredOn(event.target.value)}
              className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5"
            />
          </label>
          <label className="mt-3 block text-sm font-medium">
            ملاحظات
            <textarea
              name="notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              className="mt-1 w-full rounded-xl border border-zinc-300 bg-white px-3 py-2.5"
              placeholder="اختياري"
            />
          </label>
          {formError ? (
            <p role="alert" className="mt-3 text-sm text-red-700">
              {formError}
            </p>
          ) : null}
          {notice ? (
            <p role="status" className="mt-3 text-sm text-zinc-700">
              {notice}
            </p>
          ) : null}
          <button type="submit" className="btn-pos-primary mt-4 w-full" disabled={busy}>
            {busy ? "جارٍ الحفظ..." : "حفظ المصروف"}
          </button>
        </form>
        <section className="rounded-2xl border border-zinc-200 bg-white p-4">
          <h2 className="text-base font-semibold">سجل المصروفات</h2>
          {expenses.length === 0 ? (
            <p className="mt-4 text-sm text-zinc-600">لا توجد مصروفات بعد.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {expenses.map((row) => (
                <li key={row.id} className="rounded-2xl border border-zinc-200 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{row.title}</p>
                      <p className="mt-1 text-sm text-zinc-600">
                        {row.category} · {row.occurred_on}
                      </p>
                    </div>
                    <p className="text-base font-semibold tabular-nums">{formatMinor(row.amount_minor)}</p>
                  </div>
                  {row.notes ? <p className="mt-2 text-sm text-zinc-700">{row.notes}</p> : null}
                  <p className="mt-2 text-xs text-zinc-500">
                    {row.sync_status === "synced" ? "متزامن" : row.last_error || "محفوظ محلياً وستتم المزامنة تلقائياً"}
                    {row.created_at ? ` · ${formatWhen(row.created_at)}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </AppShell>
  );
}
