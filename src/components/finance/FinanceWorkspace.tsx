"use client";

import { useMemo, useRef, useState, type FormEvent } from "react";

import { AppShell } from "@/components/nav/AppShell";
import { useOpsLive } from "@/components/ops/useOpsLive";
import { KpiCard } from "@/components/shell/KpiCard";
import { useShell } from "@/components/shell/ShellProvider";
import { inRange, occurredOnInRange, toDateInput } from "@/lib/ops/dates";
import { createExpense } from "@/lib/ops/expenses";
import { financeTotals } from "@/lib/ops/metrics";
import { EXPENSE_CATEGORIES, type ExpenseCategory } from "@/lib/ops/types";
import { DecimalInput } from "@/components/forms/DecimalInput";
import { formatMinor } from "@/lib/pos/money";

function formatWhen(iso: string): string {
  const time = Date.parse(iso);
  return Number.isFinite(time) ? new Date(time).toLocaleString("ar") : iso;
}

function FinanceBody() {
  const { sales, returns, expenses, products, loading, error, refreshExpenses } = useOpsLive();
  const shell = useShell();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("أخرى");
  const [amount, setAmount] = useState("");
  const [occurredOn, setOccurredOn] = useState(() => toDateInput(new Date()));
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expenseQuery, setExpenseQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  const catalogWholesale = useMemo(
    () => new Map(products.map((product) => [product.id, product.wholesale_price_minor ?? 0])),
    [products],
  );
  const rangedSales = useMemo(() => sales.filter((row) => inRange(row.created_at, shell.range.from, shell.range.to)), [sales, shell.range]);
  const rangedReturns = useMemo(() => returns.filter((row) => inRange(row.created_at, shell.range.from, shell.range.to)), [returns, shell.range]);
  const rangedExpenses = useMemo(
    () => expenses.filter((row) => occurredOnInRange(row.occurred_on, shell.range.from, shell.range.to)),
    [expenses, shell.range],
  );
  const totals = useMemo(
    () => financeTotals(rangedSales, rangedReturns, rangedExpenses, catalogWholesale),
    [rangedSales, rangedReturns, rangedExpenses, catalogWholesale],
  );
  const visibleExpenses = useMemo(() => {
    const query = expenseQuery.trim();
    return rangedExpenses.filter((row) => !query || row.title.includes(query) || row.category.includes(query));
  }, [rangedExpenses, expenseQuery]);

  const cards = [
    { label: "إجمالي المبيعات", value: totals.sales_minor, highlight: true },
    { label: "إجمالي المرتجعات", value: totals.returns_minor, highlight: false },
    { label: "تكلفة الجملة للمباع", value: totals.wholesale_minor, highlight: false },
    { label: "إجمالي المصروفات", value: totals.expenses_minor, highlight: false },
    { label: "صافي الأرباح", value: totals.profit_minor, highlight: false },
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
    <>
      {error ? (
        <p role="alert" className="mb-4 rounded-2xl bg-[var(--danger-bg)] px-4 py-3 text-sm text-[var(--danger)]">
          {error}
        </p>
      ) : null}
      {loading && sales.length === 0 && expenses.length === 0 ? (
        <p className="mb-4 text-sm text-[var(--muted)]">جارٍ تحميل الملخص المالي...</p>
      ) : null}
      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {cards.map((card) => (
          <KpiCard key={card.label} label={card.label} value={formatMinor(card.value)} highlight={card.highlight} />
        ))}
      </section>
      <p className="mt-3 text-sm leading-6 text-[var(--muted)]">
        صافي الأرباح = المبيعات − المرتجعات − تكلفة الجملة الصافية − المصروفات. تكلفة الجملة تُحسب من سعر الجملة للصنف بعد خصم المرتجع.
      </p>
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <form onSubmit={(event) => void submitExpense(event)} className="surface-card p-4">
          <h2 className="text-base font-semibold">إضافة مصروف</h2>
          <label className="mt-4 block text-sm font-medium">
            العنوان
            <input
              required
              name="title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="input-app mt-1"
              placeholder="مثل فاتورة الكهرباء"
            />
          </label>
          <label className="mt-3 block text-sm font-medium">
            الفئة
            <select
              name="category"
              value={category}
              onChange={(event) => setCategory(event.target.value as ExpenseCategory)}
              className="input-app mt-1"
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
            <DecimalInput
              required
              name="amount"
              step="0.01"
              scale={3}
              value={amount}
              onChange={setAmount}
              className="input-app mt-1 tabular-nums"
              placeholder="0.00"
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
              className="input-app mt-1"
            />
          </label>
          <label className="mt-3 block text-sm font-medium">
            ملاحظات
            <textarea
              name="notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              rows={3}
              className="input-app mt-1"
              placeholder="اختياري"
            />
          </label>
          {formError ? (
            <p role="alert" className="mt-3 text-sm text-[var(--danger)]">
              {formError}
            </p>
          ) : null}
          {notice ? (
            <p role="status" className="mt-3 text-sm text-[var(--muted)]">
              {notice}
            </p>
          ) : null}
          <button type="submit" className="btn-pos-primary mt-4 w-full" disabled={busy}>
            {busy ? "جارٍ الحفظ..." : "حفظ المصروف"}
          </button>
        </form>
        <section className="surface-card p-4">
          <h2 className="text-base font-semibold">سجل المصروفات</h2>
          <label className="mt-3 block text-sm font-medium">
            بحث
            <input
              value={expenseQuery}
              onChange={(event) => setExpenseQuery(event.target.value)}
              className="input-app mt-1"
              placeholder="عنوان أو فئة"
            />
          </label>
          {visibleExpenses.length === 0 ? (
            <p className="mt-4 text-sm text-[var(--muted)]">لا توجد مصروفات بعد.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {visibleExpenses.map((row) => (
                <li key={row.id} className="rounded-2xl border border-[var(--border)] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{row.title}</p>
                      <p className="mt-1 text-sm text-[var(--muted)]">
                        {row.category} · {row.occurred_on}
                      </p>
                    </div>
                    <p className="text-base font-semibold tabular-nums">{formatMinor(row.amount_minor)}</p>
                  </div>
                  {row.notes ? <p className="mt-2 text-sm text-[var(--muted)]">{row.notes}</p> : null}
                  <p className="mt-2 text-xs text-[var(--muted)]">
                    {row.sync_status !== "synced" ? `${row.last_error || "محفوظ محلياً"} · ` : ""}
                    {row.created_at ? formatWhen(row.created_at) : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

export function FinanceWorkspace() {
  return (
    <AppShell title="المصروفات" page="finance">
      <FinanceBody />
    </AppShell>
  );
}
