export type PaymentMethod = "cash" | "card" | "transfer" | "mixed";

export type PosProduct = {
  id: string;
  name: string;
  barcode: string | null;
  sku: string | null;
  unit: string;
  sale_price_minor: number;
  wholesale_price_minor?: number;
  stock_milli: number;
  min_stock_milli: number;
  is_pinned: boolean;
  is_active: boolean;
  updated_at?: string;
  stock_updated_at?: string;
};

export type CartItem = {
  product_id: string;
  name: string;
  unit: string;
  unit_price_minor: number;
  qty_milli: number;
  wholesale_price_minor?: number;
};

export type SplitTender = {
  cash_minor: number;
  card_minor: number;
  transfer_minor: number;
};

export type PosInvoice = {
  id: string;
  idempotency_key: string;
  invoice_number: string;
  created_at: string;
  payment_method: PaymentMethod;
  items: CartItem[];
  subtotal_minor: number;
  total_minor: number;
  paid_minor: number;
  split: SplitTender | null;
  sync_status: "pending" | "syncing" | "synced" | "failed";
  last_error: string | null;
};

export type HeldInvoice = {
  id: string;
  created_at: string;
  updated_at: string;
  items: CartItem[];
  subtotal_minor: number;
  total_minor: number;
  sync_status: "pending" | "synced" | "failed";
  discarded?: boolean;
};

export type CartTotals = {
  subtotalMinor: number;
  totalMinor: number;
};
