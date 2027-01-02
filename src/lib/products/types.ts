export type ProductSyncStatus = "pending" | "syncing" | "synced" | "failed";

export type CatalogProduct = {
  id: string;
  name: string;
  price_minor: number;
  wholesale_price_minor: number;
  stock_milli: number;
  sync_status: ProductSyncStatus;
  last_error: string | null;
  updated_at: string;
};

export type ProductDraft = {
  name: string;
  price: string;
  wholesale_price: string;
  stock: string;
};

export type ProductFieldErrors = Partial<Record<keyof ProductDraft, string>>;
