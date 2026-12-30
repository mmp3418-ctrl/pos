"use client";

import { useCallback, useMemo, useRef, useState } from "react";

import { PageHeader } from "@/components/ui/PageHeader";
import { BarcodeLabelsModal } from "@/components/products/BarcodeLabelsModal";
import { CategoriesModal } from "@/components/products/CategoriesModal";
import { ProductFormModal } from "@/components/products/ProductFormModal";
import { StockAdjustmentModal } from "@/components/products/StockAdjustmentModal";
import { loadProductsModule, setProductActive } from "@/lib/data/inventory";
import { formatCurrency, normalizeBarcodeInput } from "@/lib/format";
import { getCurrencyScale, minorToDecimalString } from "@/lib/money";
import { catalogToCsv } from "@/lib/products/csv";
import { importCatalogFile } from "@/lib/products/import-catalog";
import type { CatalogCategory, CatalogProduct, CatalogStore } from "@/lib/products/types";
import { formatQty, milliToQtyString, qtyToMilli } from "@/lib/qty";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import { useAppSync, useDomainSync } from "@/providers/AppSyncProvider";
import type { UserRole } from "@/types/database";

const PAGE_SIZE = 20;

type ProductsWorkspaceProps = {
  role: UserRole;
  userId: string;
  store: CatalogStore;
  categories: CatalogCategory[];
  products: CatalogProduct[];
  initialSearch?: string;
};

export function ProductsWorkspace({
  role,
  userId,
  store,
  categories,
  products,
  initialSearch = "",
}: ProductsWorkspaceProps) {
  const { storeSettings, profile } = useAppSync();
  const isAdmin = (profile.role || role) === "admin";
  const liveStore = useMemo(
    () => ({
      ...store,
      store_name: storeSettings.store_name,
      logo_url: storeSettings.logo_url,
      currency_code: storeSettings.currency_code,
      locale: storeSettings.locale,
    }),
    [store, storeSettings],
  );
  const [liveCategories, setLiveCategories] = useState(categories);
  const [liveProducts, setLiveProducts] = useState(products);
  const [search, setSearch] = useState(initialSearch);
  const [categoryId, setCategoryId] = useState("all");
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">(
    "all",
  );
  const [page, setPage] = useState(1);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [labelsOpen, setLabelsOpen] = useState(false);
  const [labelProductIds, setLabelProductIds] = useState<string[]>([]);
  const [formProduct, setFormProduct] = useState<CatalogProduct | null | undefined>(
    undefined,
  );
  const [adjustProduct, setAdjustProduct] = useState<CatalogProduct | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [importPending, setImportPending] = useState(false);
  const importInputRef = useRef<HTMLInputElement>(null);
  const lowStockMilli = qtyToMilli(storeSettings.low_stock_threshold);

  const categoryNameById = useMemo(() => {
    return Object.fromEntries(liveCategories.map((category) => [category.id, category.name]));
  }, [liveCategories]);

  const filtered = useMemo(() => {
    const query = search.trim();
    const normalizedQuery = normalizeBarcodeInput(query);

    return liveProducts.filter((product) => {
      if (categoryId !== "all" && product.category_id !== categoryId) {
        return false;
      }

      if (lowStockOnly && product.stock_qty_milli > lowStockMilli) {
        return false;
      }

      if (statusFilter === "active" && !product.is_active) {
        return false;
      }

      if (statusFilter === "inactive" && product.is_active) {
        return false;
      }

      if (!query) {
        return true;
      }

      const nameMatch = product.name.toLowerCase().includes(query.toLowerCase());
      const barcodeMatch = product.barcode
        ? normalizeBarcodeInput(product.barcode).includes(normalizedQuery)
        : false;
      return nameMatch || barcodeMatch;
    });
  }, [categoryId, liveProducts, lowStockMilli, lowStockOnly, search, statusFilter]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = filtered.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const refresh = useCallback(async () => {
    try {
      const catalog = await loadProductsModule(createClient(), role);
      setLiveCategories(catalog.categories);
      setLiveProducts(catalog.products);
    } catch {
      setActionError("تعذر تحديث قائمة الأصناف.");
    }
  }, [role]);

  useDomainSync(["products", "categories", "settings"], refresh);

  async function toggleActive(product: CatalogProduct) {
    if (!isAdmin) {
      return;
    }

    setActionError(null);
    const { error } = await setProductActive(
      createClient(),
      product.id,
      !product.is_active,
    );

    if (error) {
      setActionError(error);
      return;
    }

    await refresh();
  }

  function downloadCatalog() {
    const scale = getCurrencyScale(liveStore.currency_code, liveStore.locale);
    const csv = catalogToCsv(
      liveProducts.map((product) => ({
        name: product.name,
        price: minorToDecimalString(product.sale_price_minor, scale),
        wholesale_price: minorToDecimalString(product.wholesale_price_minor, scale),
        barcode: product.barcode ?? "",
        stock_qty: milliToQtyString(product.stock_qty_milli),
      })),
    );
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "catalog.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  async function handleImport(file: File | undefined) {
    if (!file || importPending || !isAdmin) {
      return;
    }

    setImportPending(true);
    setActionError(null);
    setImportMessage(null);

    try {
      const result = await importCatalogFile(file, {
        userId,
        currency: liveStore.currency_code,
        locale: liveStore.locale,
        barcodePrefix: storeSettings.barcode_prefix,
        defaultMinStock: String(storeSettings.low_stock_threshold),
      });
      await refresh();
      setImportMessage(
        result.errors.length === 0
          ? `تم استيراد ${result.created} صنف.`
          : `تم استيراد ${result.created} صنف. ${result.errors.slice(0, 4).join(" ")}`,
      );
      if (result.created === 0 && result.errors.length > 0) {
        setActionError(result.errors[0] ?? "تعذر استيراد الملف.");
      }
    } catch (error: unknown) {
      setActionError(error instanceof Error ? error.message : "تعذر قراءة ملف الاستيراد.");
    } finally {
      setImportPending(false);
    }
  }

  return (
    <div className="products-workspace space-y-4">
      <PageHeader
        title="المنتجات"
        action={
          <div className="flex flex-wrap gap-2">
          {isAdmin ? (
            <>
              <button
                type="button"
                onClick={() => setFormProduct(null)}
                className="min-h-11 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground"
              >
                إضافة منتج
              </button>
              <button
                type="button"
                onClick={() => setCategoriesOpen(true)}
                className="min-h-11 rounded-md border border-border px-3 text-sm font-medium"
              >
                التصنيفات
              </button>
              <button
                type="button"
                disabled={importPending}
                onClick={() => importInputRef.current?.click()}
                className="min-h-11 rounded-md border border-border px-3 text-sm font-medium disabled:opacity-60"
              >
                {importPending ? "جارٍ الاستيراد..." : "استيراد"}
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="sr-only"
                onChange={(event) => {
                  void handleImport(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </>
          ) : null}
          <button
            type="button"
            onClick={downloadCatalog}
            className="min-h-11 rounded-md border border-border px-3 text-sm font-medium"
          >
            تصدير
          </button>
          <button
            type="button"
            onClick={() => {
              setLabelProductIds([]);
              setLabelsOpen(true);
            }}
            className="min-h-11 rounded-lg border border-border px-3 text-sm font-medium"
          >
            طباعة الملصقات
          </button>
          </div>
        }
      />

      <section className="grid gap-3 app-card md:grid-cols-2 xl:grid-cols-4">
        <label className="space-y-2 text-sm">
          <span className="font-medium">بحث بالاسم أو الباركود</span>
          <input
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            className="app-field"
          />
        </label>
        <label className="space-y-2 text-sm">
          <span className="font-medium">التصنيف</span>
          <select
            value={categoryId}
            onChange={(event) => {
              setCategoryId(event.target.value);
              setPage(1);
            }}
            className="app-field"
          >
            <option value="all">كل التصنيفات</option>
            {liveCategories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        {isAdmin ? (
          <label className="space-y-2 text-sm">
            <span className="font-medium">الحالة</span>
            <select
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as "all" | "active" | "inactive");
                setPage(1);
              }}
              className="app-field"
            >
              <option value="all">الكل</option>
              <option value="active">نشط</option>
              <option value="inactive">غير نشط</option>
            </select>
          </label>
        ) : null}
        <label className="flex min-h-11 items-center gap-2 self-end text-sm">
          <input
            type="checkbox"
            checked={lowStockOnly}
            onChange={(event) => {
              setLowStockOnly(event.target.checked);
              setPage(1);
            }}
          />
          منخفض المخزون
        </label>
      </section>

      {actionError ? (
        <p role="alert" className="text-sm text-foreground font-medium">
          {actionError}
        </p>
      ) : null}
      {importMessage ? (
        <p role="status" className="text-sm text-foreground">
          {importMessage}
        </p>
      ) : null}

      {pageItems.length === 0 ? (
        <div className="app-empty space-y-3">
          <p>لا توجد أصناف مطابقة لعوامل التصفية الحالية.</p>
          {isAdmin ? (
            <button
              type="button"
              onClick={() => setFormProduct(null)}
              className="inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground"
            >
              إضافة منتج
            </button>
          ) : null}
        </div>
      ) : (
        <div className="app-panel table-scroll">
          <table className="min-w-full text-sm">
            <thead className="bg-surface-raised text-muted">
              <tr>
                <th className="px-3 py-3 text-start font-medium">الصنف</th>
                <th className="px-3 py-3 text-start font-medium">الباركود</th>
                <th className="px-3 py-3 text-start font-medium">التصنيف</th>
                {isAdmin ? (
                  <th className="px-3 py-3 text-end font-medium">التكلفة</th>
                ) : null}
                <th className="px-3 py-3 text-end font-medium">سعر البيع</th>
                <th className="px-3 py-3 text-end font-medium">سعر الجملة</th>
                <th className="px-3 py-3 text-end font-medium">المخزون</th>
                <th className="px-3 py-3 text-start font-medium">الحالة</th>
                <th className="px-3 py-3 text-start font-medium">إجراءات</th>
              </tr>
            </thead>
            <tbody>
              {pageItems.map((product) => {
                const lowStock = product.stock_qty_milli <= lowStockMilli;

                return (
                  <tr key={product.id} className="border-t border-border">
                    <td className="px-3 py-3 font-medium">{product.name}</td>
                    <td dir="ltr" className="px-3 py-3 text-sm">
                      {product.barcode ?? "—"}
                    </td>
                    <td className="px-3 py-3">
                      {product.category_id
                        ? (categoryNameById[product.category_id] ?? "—")
                        : "—"}
                    </td>
                    {isAdmin ? (
                      <td className="px-3 py-3 text-end tabular-nums">
                        {formatCurrency(
                          product.cost_price_minor,
                          liveStore.currency_code,
                          liveStore.locale,
                        )}
                      </td>
                    ) : null}
                    <td className="px-3 py-3 text-end tabular-nums">
                      {formatCurrency(
                        product.sale_price_minor,
                        liveStore.currency_code,
                        liveStore.locale,
                      )}
                    </td>
                    <td className="px-3 py-3 text-end tabular-nums">
                      {formatCurrency(
                        product.wholesale_price_minor,
                        liveStore.currency_code,
                        liveStore.locale,
                      )}
                    </td>
                    <td className="px-3 py-3 text-end">
                      <span
                        className={cn(
                          "tabular-nums",
                          lowStock ? "font-semibold text-foreground" : "text-foreground",
                        )}
                      >
                        {formatQty(product.stock_qty_milli)}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {product.is_active ? "نشط" : "غير نشط"}
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex flex-wrap gap-2">
                        {isAdmin ? (
                          <>
                            <button
                              type="button"
                              onClick={() => setFormProduct(product)}
                              className="min-h-11 rounded-md border border-border px-3"
                            >
                              تعديل
                            </button>
                            <button
                              type="button"
                              onClick={() => setAdjustProduct(product)}
                              className="min-h-11 rounded-md border border-border px-3"
                            >
                              تسوية
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setLabelProductIds([product.id]);
                                setLabelsOpen(true);
                              }}
                              className="min-h-11 rounded-md border border-border px-3"
                            >
                              ملصق
                            </button>
                            <button
                              type="button"
                              onClick={() => void toggleActive(product)}
                              className="min-h-11 rounded-md border border-border px-3"
                            >
                              {product.is_active ? "إيقاف" : "تفعيل"}
                            </button>
                          </>
                        ) : (
                          <span className="text-muted">عرض فقط</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          {filtered.length} صنف · صفحة {currentPage} من {pageCount}
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
            className="min-h-11 rounded-md border border-border px-3 text-sm disabled:opacity-60"
          >
            السابق
          </button>
          <button
            type="button"
            disabled={currentPage >= pageCount}
            onClick={() => setPage((value) => value + 1)}
            className="min-h-11 rounded-md border border-border px-3 text-sm disabled:opacity-60"
          >
            التالي
          </button>
        </div>
      </div>

      {isAdmin ? (
        <>
          <CategoriesModal
            open={categoriesOpen}
            categories={liveCategories}
            onClose={() => setCategoriesOpen(false)}
            onChanged={refresh}
          />
          <ProductFormModal
            key={formProduct === undefined ? "closed" : (formProduct?.id ?? "new")}
            open={formProduct !== undefined}
            store={liveStore}
            categories={liveCategories}
            product={formProduct ?? null}
            userId={userId}
            barcodePrefix={storeSettings.barcode_prefix}
            defaultMinStock={String(storeSettings.low_stock_threshold)}
            onClose={() => setFormProduct(undefined)}
            onSaved={refresh}
          />
          <StockAdjustmentModal
            key={adjustProduct?.id ?? "adjust"}
            open={Boolean(adjustProduct)}
            product={adjustProduct}
            onClose={() => setAdjustProduct(null)}
            onSaved={refresh}
          />
        </>
      ) : null}

      <BarcodeLabelsModal
        key={labelProductIds.join("-") || "all-labels"}
        open={labelsOpen}
        store={liveStore}
        products={liveProducts}
        initialSelectedIds={labelProductIds}
        onClose={() => setLabelsOpen(false)}
      />
    </div>
  );
}
