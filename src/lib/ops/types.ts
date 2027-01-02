import type { CartItem, PaymentMethod } from "@/lib/pos/types";

export type { PaymentMethod };

export type SyncFlag = "pending" | "syncing" | "synced" | "failed";

export type SaleReturn = {
  id: string;
  idempotency_key: string;
  sale_id: string;
  invoice_number: string;
  created_at: string;
  items: CartItem[];
  total_minor: number;
  sync_status: SyncFlag;
  last_error: string | null;
};

export type StoreExpense = {
  id: string;
  idempotency_key: string;
  title: string;
  category: string;
  amount_minor: number;
  occurred_on: string;
  notes: string;
  created_at: string;
  sync_status: SyncFlag;
  last_error: string | null;
};

export type DatePreset = "today" | "7d" | "month" | "custom";

export type ReportKind = "sales" | "returns" | "expenses" | "profit";

export const EXPENSE_CATEGORIES = ["إيجار", "رواتب", "مشتريات", "نقل", "فواتير", "صيانة", "أخرى"] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: "نقداً",
  card: "بطاقة",
  transfer: "تحويل",
  mixed: "تقسيم",
};
