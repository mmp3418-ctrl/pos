import type { AppDb } from "@/lib/data/db";
import { afterSuccessfulMutation } from "@/lib/data/mutate";
import { loadProductsModule } from "@/lib/products/catalog";
import { getProductErrorMessage } from "@/lib/products/errors";
import type { AdjustStockArgs, UserRole } from "@/types/database";

export { loadProductsModule };

export type ProductWritePayload = {
  name: string;
  category_id: string | null;
  barcode: string | null;
  cost_price: string;
  sale_price: string;
  min_stock_alert: string;
  is_active: boolean;
};

export async function saveProduct(
  db: AppDb,
  input: {
    productId: string | null;
    userId: string;
    payload: ProductWritePayload;
    openingStock?: string;
  },
): Promise<{ error: string | null }> {
  if (input.productId) {
    const { error } = await db
      .from("products")
      .update(input.payload)
      .eq("id", input.productId);

    if (error) {
      return { error: getProductErrorMessage(error, "تعذر حفظ الصنف.") };
    }

    await afterSuccessfulMutation("save_product");
    return { error: null };
  }

  const { data, error } = await db
    .from("products")
    .insert({
      ...input.payload,
      stock_qty: input.openingStock ?? "0",
    })
    .select("id")
    .single();

  if (error || !data) {
    return { error: getProductErrorMessage(error, "تعذر إنشاء الصنف.") };
  }

  if (input.openingStock && Number(input.openingStock) > 0) {
    const { error: movementError } = await db.from("stock_movements").insert({
      product_id: data.id,
      movement_type: "adjustment",
      qty: input.openingStock,
      qty_before: "0",
      qty_after: input.openingStock,
      notes: "رصيد افتتاحي عند إنشاء الصنف",
      created_by: input.userId,
    });

    if (movementError) {
      await afterSuccessfulMutation("save_product");
      return { error: "تم إنشاء الصنف، لكن تعذر تسجيل حركة المخزون الافتتاحية." };
    }
  }

  await afterSuccessfulMutation("save_product");
  return { error: null };
}

export async function setProductActive(
  db: AppDb,
  productId: string,
  isActive: boolean,
): Promise<{ error: string | null }> {
  const { error } = await db
    .from("products")
    .update({ is_active: isActive })
    .eq("id", productId);

  if (error) {
    return { error: getProductErrorMessage(error, "تعذر تغيير حالة الصنف.") };
  }

  await afterSuccessfulMutation("save_product");
  return { error: null };
}

export async function adjustStock(
  db: AppDb,
  args: AdjustStockArgs,
): Promise<{ error: string | null }> {
  const { error } = await db.rpc("adjust_stock", args);

  if (error) {
    return { error: getProductErrorMessage(error, "تعذر تعديل المخزون.") };
  }

  await afterSuccessfulMutation("adjust_stock");
  return { error: null };
}

export async function createCategory(
  db: AppDb,
  name: string,
): Promise<{ error: string | null }> {
  const { error } = await db.from("categories").insert({ name, is_active: true });

  if (error) {
    return { error: getProductErrorMessage(error, "تعذر إنشاء التصنيف.") };
  }

  await afterSuccessfulMutation("save_category");
  return { error: null };
}

export async function renameCategory(
  db: AppDb,
  categoryId: string,
  name: string,
): Promise<{ error: string | null }> {
  const { error } = await db.from("categories").update({ name }).eq("id", categoryId);

  if (error) {
    return { error: getProductErrorMessage(error, "تعذر تعديل التصنيف.") };
  }

  await afterSuccessfulMutation("save_category");
  return { error: null };
}

export async function deleteCategory(
  db: AppDb,
  categoryId: string,
): Promise<{ error: string | null }> {
  const { error } = await db.from("categories").delete().eq("id", categoryId);

  if (error) {
    return { error: getProductErrorMessage(error, "تعذر حذف التصنيف.") };
  }

  await afterSuccessfulMutation("save_category");
  return { error: null };
}

export async function loadProductsForRole(db: AppDb, role: UserRole) {
  return loadProductsModule(db, role);
}
