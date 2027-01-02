import type { CartItem, PosInvoice } from "../pos/types";
import type { SaleReturn, StoreExpense } from "./types";

const QTY_UNIT = 1000;

function divRoundHalfUp(numerator: number, denominator: number): number {
  const sign = numerator < 0 ? -1 : 1;
  const absolute = Math.abs(numerator);
  return sign * Math.trunc((absolute + Math.trunc(denominator / 2)) / denominator);
}

export function lineCostMinor(unitMinor: number, qtyMilli: number): number {
  return divRoundHalfUp(unitMinor * qtyMilli, QTY_UNIT);
}

export function remainingReturnable(soldMilli: number, returnedMilli: number): number {
  return Math.max(0, soldMilli - returnedMilli);
}

export function returnedQtyByProduct(returns: SaleReturn[], saleId: string): Map<string, number> {
  const qty = new Map<string, number>();
  for (const entry of returns) {
    if (entry.sale_id !== saleId) {
      continue;
    }
    for (const item of entry.items) {
      qty.set(item.product_id, (qty.get(item.product_id) ?? 0) + item.qty_milli);
    }
  }
  return qty;
}

export function wholesaleOfItems(items: CartItem[], catalogWholesale: Map<string, number>): number {
  return items.reduce((sum, item) => {
    const snapshot = item.wholesale_price_minor ?? 0;
    const unit = snapshot > 0 ? snapshot : catalogWholesale.get(item.product_id) ?? 0;
    return sum + lineCostMinor(unit, item.qty_milli);
  }, 0);
}

export function financeTotals(
  sales: PosInvoice[],
  returns: SaleReturn[],
  expenses: StoreExpense[],
  catalogWholesale: Map<string, number>,
): {
  sales_minor: number;
  returns_minor: number;
  wholesale_minor: number;
  expenses_minor: number;
  profit_minor: number;
} {
  const sales_minor = sales.reduce((sum, sale) => sum + sale.total_minor, 0);
  const returns_minor = returns.reduce((sum, entry) => sum + entry.total_minor, 0);
  const soldWholesale = sales.reduce((sum, sale) => sum + wholesaleOfItems(sale.items, catalogWholesale), 0);
  const returnedWholesale = returns.reduce((sum, entry) => sum + wholesaleOfItems(entry.items, catalogWholesale), 0);
  const wholesale_minor = Math.max(0, soldWholesale - returnedWholesale);
  const expenses_minor = expenses.reduce((sum, row) => sum + row.amount_minor, 0);
  return {
    sales_minor,
    returns_minor,
    wholesale_minor,
    expenses_minor,
    profit_minor: sales_minor - returns_minor - wholesale_minor - expenses_minor,
  };
}

export function salesByPayment(sales: PosInvoice[]): Record<"cash" | "card" | "transfer" | "mixed", number> {
  const totals = { cash: 0, card: 0, transfer: 0, mixed: 0 };
  for (const sale of sales) {
    totals[sale.payment_method] += sale.total_minor;
  }
  return totals;
}

export function productMovement(
  sales: PosInvoice[],
  returns: SaleReturn[],
  remainingMilli: Map<string, number>,
): Array<{ product_id: string; name: string; sold_milli: number; returned_milli: number; remaining_milli: number }> {
  const sold = new Map<string, { name: string; qty: number }>();
  const returned = new Map<string, number>();
  for (const sale of sales) {
    for (const item of sale.items) {
      const current = sold.get(item.product_id) ?? { name: item.name, qty: 0 };
      current.qty += item.qty_milli;
      current.name = item.name || current.name;
      sold.set(item.product_id, current);
    }
  }
  for (const entry of returns) {
    for (const item of entry.items) {
      returned.set(item.product_id, (returned.get(item.product_id) ?? 0) + item.qty_milli);
      if (!sold.has(item.product_id)) {
        sold.set(item.product_id, { name: item.name, qty: 0 });
      }
    }
  }
  return [...sold.entries()]
    .map(([product_id, row]) => ({
      product_id,
      name: row.name,
      sold_milli: row.qty,
      returned_milli: returned.get(product_id) ?? 0,
      remaining_milli: remainingMilli.get(product_id) ?? 0,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "ar"));
}
