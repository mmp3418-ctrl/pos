import { ExpensesWorkspace } from "@/components/expenses/ExpensesWorkspace";
import { getDashboardSession } from "@/lib/auth/session";
import { loadExpensesModule } from "@/lib/data/expenses";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "المصروفات والورديات | منظومة المتجر",
};

export default async function ExpensesPage() {
  const session = await getDashboardSession();
  let catalog: Awaited<ReturnType<typeof loadExpensesModule>> | null = null;
  let loadError: string | null = null;

  try {
    catalog = await loadExpensesModule(await createClient(), session.profile.id);
  } catch (error) {
    loadError =
      error instanceof Error ? error.message : "تعذر تحميل المصروفات.";
  }

  if (loadError || !catalog) {
    return (
      <section className="app-card">
        <h1 className="text-2xl font-semibold text-foreground">المصروفات والورديات</h1>
        <p role="alert" className="mt-3 text-sm text-foreground font-medium">
          {loadError ?? "تعذر تحميل المصروفات."}
        </p>
      </section>
    );
  }

  return (
    <ExpensesWorkspace
      userId={session.profile.id}
      initialShift={catalog.shift}
      initialExpenses={catalog.expenses}
      currency={catalog.currency_code}
      locale={catalog.locale}
      timezone={catalog.timezone}
    />
  );
}
