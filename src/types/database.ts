export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = "admin" | "cashier";
export type PaymentMethod = "cash" | "card" | "transfer" | "credit";
export type DocumentStatus =
  | "draft"
  | "issued"
  | "paid"
  | "partially_paid"
  | "void"
  | "refunded";
export type ShiftStatus = "open" | "closed";
export type StockMovementType =
  | "sale"
  | "purchase"
  | "adjustment"
  | "sale_return"
  | "purchase_return";
export type PaymentDirection = "in" | "out";

export type StoreSettings = {
  id: boolean;
  store_name: string;
  phone: string | null;
  address: string | null;
  currency_code: string;
  locale: string;
  timezone: string;
  tax_rate: number;
  receipt_header: string | null;
  receipt_footer: string | null;
  created_at: string;
  updated_at: string;
};

export type Profile = {
  id: string;
  full_name: string | null;
  role: UserRole;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type Category = {
  id: string;
  name: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type Product = {
  id: string;
  category_id: string | null;
  name: string;
  barcode: string | null;
  sku: string | null;
  cost_price: number;
  sale_price: number;
  stock_qty: number;
  min_stock_alert: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type Customer = {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  balance: number;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type Supplier = {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  balance: number;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type Shift = {
  id: string;
  cashier_id: string;
  status: ShiftStatus;
  opening_cash: number;
  closing_cash: number | null;
  expected_cash: number | null;
  opened_at: string;
  closed_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type Sale = {
  id: string;
  invoice_number: string;
  customer_id: string | null;
  shift_id: string;
  cashier_id: string;
  subtotal: number;
  discount: number;
  total: number;
  paid_amount: number;
  remaining_amount: number;
  payment_method: PaymentMethod;
  status: DocumentStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type SaleItem = {
  id: string;
  sale_id: string;
  product_id: string;
  qty: number;
  unit_price: number;
  unit_cost: number;
  line_total: number;
  created_at: string;
};

export type Purchase = {
  id: string;
  invoice_number: string;
  supplier_id: string | null;
  created_by: string;
  subtotal: number;
  discount: number;
  total: number;
  paid_amount: number;
  remaining_amount: number;
  payment_method: PaymentMethod;
  status: DocumentStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

export type PurchaseItem = {
  id: string;
  purchase_id: string;
  product_id: string;
  qty: number;
  unit_cost: number;
  line_total: number;
  created_at: string;
};

export type Expense = {
  id: string;
  shift_id: string | null;
  created_by: string;
  category: string;
  amount: number;
  notes: string | null;
  created_at: string;
};

export type Payment = {
  id: string;
  sale_id: string | null;
  purchase_id: string | null;
  customer_id: string | null;
  supplier_id: string | null;
  amount: number;
  payment_method: PaymentMethod;
  direction: PaymentDirection;
  created_by: string;
  notes: string | null;
  created_at: string;
};

export type StockMovement = {
  id: string;
  product_id: string;
  movement_type: StockMovementType;
  qty: number;
  qty_before: number;
  qty_after: number;
  reference_type: string | null;
  reference_id: string | null;
  notes: string | null;
  created_by: string | null;
  created_at: string;
};

export type CompleteSaleItemInput = {
  product_id: string;
  qty: number;
  unit_price: number;
};

export type CompleteSaleArgs = {
  p_customer_id: string | null;
  p_shift_id: string;
  p_discount: number;
  p_paid_amount: number;
  p_payment_method: PaymentMethod;
  p_items: CompleteSaleItemInput[];
};

export type CompleteSaleResult = {
  sale_id: string;
  invoice_number: string;
  subtotal: number;
  discount: number;
  total: number;
  paid_amount: number;
  remaining_amount: number;
  status: DocumentStatus;
  payment_method: PaymentMethod;
};

type TableDefinition<Row, Insert, Update> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      store_settings: TableDefinition<
        StoreSettings,
        Partial<StoreSettings> & Pick<StoreSettings, "store_name">,
        Partial<StoreSettings>
      >;
      profiles: TableDefinition<
        Profile,
        Pick<Profile, "id"> & Partial<Omit<Profile, "id">>,
        Partial<Omit<Profile, "id">>
      >;
      categories: TableDefinition<
        Category,
        Pick<Category, "name"> & Partial<Omit<Category, "name">>,
        Partial<Omit<Category, "id">>
      >;
      products: TableDefinition<
        Product,
        Pick<Product, "name"> & Partial<Omit<Product, "name">>,
        Partial<Omit<Product, "id">>
      >;
      customers: TableDefinition<
        Customer,
        Pick<Customer, "name"> & Partial<Omit<Customer, "name">>,
        Partial<Omit<Customer, "id">>
      >;
      suppliers: TableDefinition<
        Supplier,
        Pick<Supplier, "name"> & Partial<Omit<Supplier, "name">>,
        Partial<Omit<Supplier, "id">>
      >;
      shifts: TableDefinition<
        Shift,
        Pick<Shift, "cashier_id"> & Partial<Omit<Shift, "cashier_id">>,
        Partial<Omit<Shift, "id">>
      >;
      sales: TableDefinition<
        Sale,
        Pick<
          Sale,
          | "invoice_number"
          | "shift_id"
          | "cashier_id"
          | "subtotal"
          | "total"
          | "payment_method"
        > &
          Partial<Sale>,
        Partial<Omit<Sale, "id">>
      >;
      sale_items: TableDefinition<
        SaleItem,
        Pick<
          SaleItem,
          "sale_id" | "product_id" | "qty" | "unit_price" | "unit_cost" | "line_total"
        > &
          Partial<SaleItem>,
        Partial<Omit<SaleItem, "id">>
      >;
      purchases: TableDefinition<
        Purchase,
        Pick<Purchase, "invoice_number" | "created_by"> & Partial<Purchase>,
        Partial<Omit<Purchase, "id">>
      >;
      purchase_items: TableDefinition<
        PurchaseItem,
        Pick<
          PurchaseItem,
          "purchase_id" | "product_id" | "qty" | "unit_cost" | "line_total"
        > &
          Partial<PurchaseItem>,
        Partial<Omit<PurchaseItem, "id">>
      >;
      expenses: TableDefinition<
        Expense,
        Pick<Expense, "created_by" | "category" | "amount"> & Partial<Expense>,
        Partial<Omit<Expense, "id">>
      >;
      payments: TableDefinition<
        Payment,
        Pick<Payment, "amount" | "payment_method" | "created_by"> & Partial<Payment>,
        Partial<Omit<Payment, "id">>
      >;
      stock_movements: TableDefinition<
        StockMovement,
        Pick<
          StockMovement,
          "product_id" | "movement_type" | "qty" | "qty_before" | "qty_after"
        > &
          Partial<StockMovement>,
        Partial<Omit<StockMovement, "id">>
      >;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      complete_sale: {
        Args: CompleteSaleArgs;
        Returns: CompleteSaleResult;
      };
      is_admin: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      is_staff: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
    };
    Enums: {
      user_role: UserRole;
      payment_method: PaymentMethod;
      document_status: DocumentStatus;
      shift_status: ShiftStatus;
      stock_movement_type: StockMovementType;
      payment_direction: PaymentDirection;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};
