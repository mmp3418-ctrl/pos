"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { PageHeader } from "@/components/ui/PageHeader";
import { BarcodeField } from "@/components/pos/BarcodeField";
import { CameraScanSheet } from "@/components/pos/CameraScanSheet";
import { CartPanel } from "@/components/pos/CartPanel";
import { ProductCatalog } from "@/components/pos/ProductCatalog";
import { ShiftGate, type OpenShift } from "@/components/pos/ShiftGate";
import { ThermalReceipt } from "@/components/pos/ThermalReceipt";
import { formatCurrency } from "@/lib/format";
import { startHidScannerListener, startSerialScanner } from "@/lib/hardware/barcodeScanner";
import { openCashDrawer } from "@/lib/hardware/cashDrawer";
import {
  getCurrencyScale,
  majorToMinor,
  minorToDecimalString,
  parseMoneyInput,
} from "@/lib/money";
import { validateCheckoutTotals } from "@/lib/math";
import { computeCartTotals, customerRequired, sumCartSubtotal } from "@/lib/pos/cart-math";
import { completeSale, loadPosCatalog } from "@/lib/data/pos";
import {
  HELD_CARTS_EVENT,
  loadHeldCarts,
  saveHeldCarts,
} from "@/lib/pos/held-carts";
import type {
  CartItem,
  CompletedReceipt,
  HeldCart,
  PosCategory,
  PosCustomer,
  PosProduct,
  PosStore,
} from "@/lib/pos/types";
import { createClient } from "@/lib/supabase/client";
import { normalizeBarcodeInput } from "@/lib/utils";
import { useAppSync, useDomainSync } from "@/providers/AppSyncProvider";
import { useHardware } from "@/providers/HardwareProvider";
import type { PaymentMethod } from "@/types/database";

type PosWorkspaceProps = {
  userId: string;
  cashierName: string;
  initialShift: OpenShift | null;
  store: PosStore;
  categories: PosCategory[];
  initialProducts: PosProduct[];
  customers: PosCustomer[];
};

function matchesProductCode(product: PosProduct, code: string): boolean {
  const barcode = product.barcode ? normalizeBarcodeInput(product.barcode) : "";
  const sku = product.sku ? normalizeBarcodeInput(product.sku) : "";
  return barcode === code || sku === code;
}

function focusBarcodeField() {
  window.requestAnimationFrame(() => {
    document.getElementById("pos-barcode")?.focus();
  });
}

function subscribeHeldCarts(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(HELD_CARTS_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(HELD_CARTS_EVENT, onStoreChange);
  };
}

function getHeldCartsSnapshot() {
  return JSON.stringify(loadHeldCarts());
}

function getHeldCartsServerSnapshot() {
  return "[]";
}

export function PosWorkspace({
  userId,
  cashierName,
  initialShift,
  store,
  categories,
  initialProducts,
  customers,
}: PosWorkspaceProps) {
  const { storeSettings, profile } = useAppSync();
  const { registry } = useHardware();
  const liveStore = useMemo(
    () => ({
      ...store,
      store_name: storeSettings.store_name,
      logo_url: storeSettings.logo_url,
      currency_code: storeSettings.currency_code,
      locale: storeSettings.locale,
      timezone: storeSettings.timezone,
      phone: storeSettings.phone,
      address: storeSettings.address,
      receipt_header: storeSettings.receipt_header,
      receipt_footer: storeSettings.receipt_footer,
    }),
    [store, storeSettings],
  );
  const liveCashierName = profile.full_name?.trim() || cashierName;
  const scale = getCurrencyScale(liveStore.currency_code, liveStore.locale);
  const [shift, setShift] = useState<OpenShift | null>(initialShift);
  const [shiftReady, setShiftReady] = useState(false);
  const [products, setProducts] = useState(initialProducts);
  const [liveCategories, setLiveCategories] = useState(categories);
  const [liveCustomers, setLiveCustomers] = useState(customers);
  const [items, setItems] = useState<CartItem[]>([]);
  const heldCartsJson = useSyncExternalStore(
    subscribeHeldCarts,
    getHeldCartsSnapshot,
    getHeldCartsServerSnapshot,
  );
  const heldCarts = useMemo(
    () => JSON.parse(heldCartsJson) as HeldCart[],
    [heldCartsJson],
  );
  const [categoryId, setCategoryId] = useState<string | "all">("all");
  const [search, setSearch] = useState("");
  const [barcode, setBarcode] = useState("");
  const [barcodeFeedback, setBarcodeFeedback] = useState<string | null>(null);
  const [discountInput, setDiscountInput] = useState("0");
  const [paidInput, setPaidInput] = useState("0");
  const [paidTouched, setPaidTouched] = useState(false);
  const [customerId, setCustomerId] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutPending, setCheckoutPending] = useState(false);
  const [receipt, setReceipt] = useState<CompletedReceipt | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [hardwareMessage, setHardwareMessage] = useState<string | null>(null);

  const stockByProductId = useMemo(() => {
    return Object.fromEntries(products.map((product) => [product.id, product.stock_qty]));
  }, [products]);

  const subtotalMinor = useMemo(() => sumCartSubtotal(items), [items]);
  const discountMinor = parseMoneyInput(discountInput, scale);
  const autoPaidMinor =
    paymentMethod === "credit"
      ? 0
      : Math.max(0, subtotalMinor - (discountMinor ?? 0));
  const paidValue = paidTouched
    ? paidInput
    : minorToDecimalString(autoPaidMinor, scale);

  const totalsResult = useMemo(() => {
    return computeCartTotals({
      items,
      discountMinor: parseMoneyInput(discountInput, scale),
      tenderedMinor: parseMoneyInput(paidValue, scale),
    });
  }, [discountInput, items, paidValue, scale]);

  const totals = totalsResult.ok
    ? totalsResult.totals
    : {
        subtotalMinor: 0,
        discountMinor: 0,
        totalMinor: 0,
        tenderedMinor: 0,
        paidMinor: 0,
        changeMinor: 0,
        remainingMinor: 0,
      };

  const filteredProducts = useMemo(() => {
    const query = search.trim();
    const normalizedQuery = normalizeBarcodeInput(query);

    return products.filter((product) => {
      if (categoryId !== "all" && product.category_id !== categoryId) {
        return false;
      }

      if (!query) {
        return true;
      }

      const nameMatch = product.name.toLowerCase().includes(query.toLowerCase());
      const barcodeMatch = product.barcode
        ? normalizeBarcodeInput(product.barcode).includes(normalizedQuery)
        : false;
      const skuMatch = product.sku
        ? normalizeBarcodeInput(product.sku).includes(normalizedQuery)
        : false;

      return nameMatch || barcodeMatch || skuMatch;
    });
  }, [categoryId, products, search]);

  const workspaceDisabled = !shiftReady || !shift || Boolean(receipt);
  const checkoutDisabled = workspaceDisabled || checkoutPending;

  const handleShiftChange = useCallback((nextShift: OpenShift | null) => {
    setShift(nextShift);
  }, [setShift]);

  const handleShiftReady = useCallback((ready: boolean) => {
    setShiftReady(ready);
  }, [setShiftReady]);

  function persistHeldCarts(next: HeldCart[]) {
    if (!saveHeldCarts(next)) {
      setCheckoutError("تعذر حفظ السلة المعلّقة على هذا الجهاز.");
    }
  }

  function resetSaleFields() {
    setItems([]);
    setDiscountInput("0");
    setPaidInput("0");
    setPaidTouched(false);
    setCustomerId(null);
    setPaymentMethod("cash");
    setCheckoutError(null);
    setBarcode("");
    setBarcodeFeedback(null);
    setCartOpen(false);
  }

  function addProduct(product: PosProduct) {
    if (workspaceDisabled) {
      return;
    }

    if (product.stock_qty <= 0) {
      setBarcodeFeedback(`الصنف غير متوفر في المخزون: ${product.name}`);
      return;
    }

    setItems((current) => {
      const existing = current.find((item) => item.product_id === product.id);
      if (existing) {
        if (existing.qty + 1 > product.stock_qty) {
          setBarcodeFeedback(`الكمية المطلوبة تتجاوز المخزون المتاح: ${product.name}`);
          return current;
        }

        setBarcodeFeedback(null);
        return current.map((item) =>
          item.product_id === product.id ? { ...item, qty: item.qty + 1 } : item,
        );
      }

      setBarcodeFeedback(null);
      return [
        ...current,
        {
          product_id: product.id,
          name: product.name,
          barcode: product.barcode,
          unit_price_minor: product.sale_price_minor,
          qty: 1,
        },
      ];
    });
  }

  function handleScan(code: string) {
    const product = products.find((entry) => matchesProductCode(entry, code));
    if (!product) {
      setBarcodeFeedback("لم يتم العثور على صنف بهذا الباركود.");
      return;
    }

    addProduct(product);
  }

  const handleScanRef = useRef(handleScan);

  useEffect(() => {
    handleScanRef.current = handleScan;
  });

  useEffect(() => {
    if (workspaceDisabled) {
      return;
    }

    return startHidScannerListener((code) => handleScanRef.current(code));
  }, [workspaceDisabled]);

  useEffect(() => {
    if (workspaceDisabled || registry.barcode_scanner.transport !== "serial") {
      return;
    }

    let stop: (() => Promise<void>) | undefined;
    void startSerialScanner((code) => handleScanRef.current(code)).then((session) => {
      stop = session.stop;
      if (!session.result.ok) {
        setHardwareMessage(session.result.message);
      }
    });

    return () => {
      void stop?.();
    };
  }, [registry.barcode_scanner.transport, workspaceDisabled]);

  function snapshotCurrentCart(): HeldCart | null {
    if (items.length === 0) {
      return null;
    }

    return {
      id: crypto.randomUUID(),
      held_at: new Date().toISOString(),
      items,
      discount_input: discountInput,
      customer_id: customerId,
      payment_method: paymentMethod,
      paid_input: paidValue,
    };
  }

  function restoreCart(cart: HeldCart) {
    const restoredItems: CartItem[] = [];

    for (const item of cart.items) {
      const product = products.find((entry) => entry.id === item.product_id);
      if (!product || product.stock_qty <= 0) {
        continue;
      }

      restoredItems.push({
        product_id: product.id,
        name: product.name,
        barcode: product.barcode,
        unit_price_minor: product.sale_price_minor,
        qty: Math.min(item.qty, Math.floor(product.stock_qty)),
      });
    }

    setItems(restoredItems.filter((item) => item.qty > 0));
    setDiscountInput(cart.discount_input);
    setPaidInput(cart.paid_input);
    setPaidTouched(true);
    setCustomerId(cart.customer_id);
    setPaymentMethod(cart.payment_method);
    setCheckoutError(
      restoredItems.length === cart.items.length
        ? null
        : "بعض أصناف السلة المعلّقة لم تعد متاحة وتم تعديلها حسب المخزون الحالي.",
    );
  }

  const refreshCatalog = useCallback(async () => {
    try {
      const catalog = await loadPosCatalog(createClient());
      setProducts(catalog.products);
      setLiveCategories(catalog.categories);
      setLiveCustomers(catalog.customers);
    } catch {
      // Keep the last successful catalog if a background refresh fails.
    }
  }, [setLiveCategories, setLiveCustomers, setProducts]);

  useDomainSync(["products", "categories", "customers", "settings"], refreshCatalog);

  async function handleCheckout() {
    if (checkoutPending) {
      return;
    }

    if (!shift) {
      setCheckoutError("افتح وردية قبل إتمام البيع.");
      return;
    }

    if (items.length === 0) {
      setCheckoutError("أضف صنفًا واحدًا على الأقل.");
      return;
    }

    if (!totalsResult.ok) {
      setCheckoutError(totalsResult.error);
      return;
    }

    const checkoutTotals = totalsResult.totals;
    const integrity = validateCheckoutTotals({
      items,
      discountMinor: checkoutTotals.discountMinor,
      tenderedMinor: checkoutTotals.tenderedMinor,
      submittedPaidMinor: checkoutTotals.paidMinor,
    });

    if (!integrity.ok) {
      setCheckoutError(integrity.error);
      return;
    }

    if (customerRequired(paymentMethod, checkoutTotals.remainingMinor) && !customerId) {
      setCheckoutError("البيع الآجل أو الجزئي يتطلب تحديد عميل.");
      return;
    }

    setCheckoutPending(true);
    setCheckoutError(null);

    try {
      const { data: sale, error } = await completeSale(createClient(), {
        p_customer_id: customerId,
        p_shift_id: shift.id,
        p_discount: minorToDecimalString(checkoutTotals.discountMinor, scale),
        p_paid_amount: minorToDecimalString(checkoutTotals.paidMinor, scale),
        p_payment_method: paymentMethod,
        p_items: items.map((item) => ({
          product_id: item.product_id,
          qty: item.qty,
          unit_price: minorToDecimalString(item.unit_price_minor, scale),
        })),
      });

      if (error || !sale) {
        setCheckoutError(error ?? "تعذر إتمام البيع. حاول مرة أخرى.");
        await refreshCatalog();
        return;
      }

      const customerName =
        liveCustomers.find((customer) => customer.id === customerId)?.name ?? null;

      setReceipt({
        invoice_number: sale.invoice_number,
        created_at: new Date().toISOString(),
        cashier_name: liveCashierName,
        customer_name: customerName,
        items,
        subtotal_minor: majorToMinor(sale.subtotal, scale),
        discount_minor: majorToMinor(sale.discount, scale),
        total_minor: majorToMinor(sale.total, scale),
        paid_minor: majorToMinor(sale.paid_amount, scale),
        tendered_minor: checkoutTotals.tenderedMinor,
        change_minor: checkoutTotals.changeMinor,
        remaining_minor: majorToMinor(sale.remaining_amount, scale),
        payment_method: sale.payment_method,
      });

      if (paymentMethod === "cash" || paymentMethod === "mixed") {
        void openCashDrawer().then((result) => {
          if (result.usedFallback) {
            setHardwareMessage(result.message);
          }
        });
      }

      resetSaleFields();
      await refreshCatalog();
    } catch {
      setCheckoutError("تعذر إتمام البيع. حاول مرة أخرى.");
    } finally {
      setCheckoutPending(false);
    }
  }

  const cartPanel = (
    <CartPanel
      items={items}
      customers={liveCustomers}
      heldCarts={heldCarts}
      discountInput={discountInput}
      paidInput={paidValue}
      customerId={customerId}
      paymentMethod={paymentMethod}
      subtotalMinor={totals.subtotalMinor}
      discountMinor={totals.discountMinor}
      totalMinor={totals.totalMinor}
      tenderedMinor={totals.tenderedMinor}
      paidMinor={totals.paidMinor}
      changeMinor={totals.changeMinor}
      remainingMinor={totals.remainingMinor}
      currency={liveStore.currency_code}
      locale={liveStore.locale}
      disabled={checkoutDisabled}
      checkoutPending={checkoutPending}
      error={checkoutError ?? (totalsResult.ok ? null : totalsResult.error)}
      stockByProductId={stockByProductId}
      onIncrease={(productId) => {
        const product = products.find((entry) => entry.id === productId);
        if (product) {
          addProduct(product);
        }
      }}
      onDecrease={(productId) => {
        setItems((current) =>
          current
            .map((item) =>
              item.product_id === productId ? { ...item, qty: item.qty - 1 } : item,
            )
            .filter((item) => item.qty > 0),
        );
      }}
      onRemove={(productId) => {
        setItems((current) => current.filter((item) => item.product_id !== productId));
      }}
      onDiscountChange={setDiscountInput}
      onPaidChange={(value) => {
        setPaidTouched(true);
        setPaidInput(value);
      }}
      onCustomerChange={setCustomerId}
      onPaymentMethodChange={(value) => {
        setPaymentMethod(value);
        setPaidTouched(false);
      }}
      onHold={() => {
        const held = snapshotCurrentCart();
        if (!held) {
          return;
        }

        persistHeldCarts([held, ...heldCarts]);
        resetSaleFields();
        focusBarcodeField();
      }}
      onResume={(cartId) => {
        const selected = heldCarts.find((cart) => cart.id === cartId);
        if (!selected) {
          return;
        }

        const current = snapshotCurrentCart();
        const remaining = heldCarts.filter((cart) => cart.id !== cartId);
        persistHeldCarts(current ? [current, ...remaining] : remaining);
        restoreCart(selected);
      }}
      onCheckout={() => {
        void handleCheckout();
      }}
    />
  );

  return (
    <div className="space-y-4 pb-24 lg:pb-4">
      <ShiftGate
        userId={userId}
        currencyScale={scale}
        initialShift={initialShift}
        onShiftChange={handleShiftChange}
        onReadyChange={handleShiftReady}
      />

      <div className="pos-workspace space-y-4">
        <PageHeader
          title="نقطة البيع"
          description={
            shift
              ? "الوردية مفتوحة ويمكن إتمام البيع."
              : shiftReady
                ? "افتح وردية للمتابعة."
                : "جارٍ التحقق من حالة الوردية..."
          }
        />

        <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
          <BarcodeField
            value={barcode}
            disabled={workspaceDisabled}
            feedback={barcodeFeedback}
            onChange={setBarcode}
            onScan={handleScan}
          />
          <div className="flex items-end gap-2">
            <button
              type="button"
              disabled={workspaceDisabled}
              onClick={() => setCameraOpen(true)}
              className="inline-flex min-h-12 flex-1 items-center justify-center rounded-md border border-border bg-surface px-4 text-sm font-semibold disabled:opacity-60 md:flex-none"
            >
              مسح بالكاميرا
            </button>
            <button
              type="button"
              onClick={() => {
                void openCashDrawer().then((result) => setHardwareMessage(result.message));
              }}
              className="inline-flex min-h-12 items-center justify-center rounded-md border border-border bg-surface px-4 text-sm font-semibold"
            >
              فتح الدرج
            </button>
          </div>
        </div>
        {hardwareMessage ? (
          <p role="status" className="text-sm text-muted">
            {hardwareMessage}
          </p>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(22rem,0.9fr)]">
          <ProductCatalog
            categories={liveCategories}
            products={filteredProducts}
            selectedCategoryId={categoryId}
            search={search}
            currency={liveStore.currency_code}
            locale={liveStore.locale}
            disabled={workspaceDisabled}
            onCategoryChange={setCategoryId}
            onSearchChange={setSearch}
            onAddProduct={addProduct}
          />
          <div className="hidden lg:block">{cartPanel}</div>
          <div className="hidden md:block lg:hidden">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="inline-flex min-h-11 w-full items-center justify-between rounded-md border border-border bg-surface px-3 text-sm font-semibold"
            >
              <span>فتح السلة ({items.length})</span>
              <span className="tabular-nums">
                {formatCurrency(totals.totalMinor, liveStore.currency_code, liveStore.locale)}
              </span>
            </button>
          </div>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:hidden">
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          className="inline-flex min-h-12 w-full items-center justify-between rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground"
        >
          <span>السلة · {items.length} أصناف</span>
          <span className="tabular-nums">
            {formatCurrency(totals.totalMinor, liveStore.currency_code, liveStore.locale)}
          </span>
        </button>
      </div>

      {cartOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="إغلاق السلة"
            className="absolute inset-0 bg-black/50"
            onClick={() => setCartOpen(false)}
          />
          <div className="absolute inset-x-0 bottom-0 max-h-[92dvh] overflow-y-auto rounded-t-lg bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:inset-y-0 md:start-auto md:end-0 md:h-full md:max-h-none md:w-[min(26rem,92vw)] md:rounded-none md:p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">السلة</h2>
              <button
                type="button"
                onClick={() => setCartOpen(false)}
                className="inline-flex min-h-11 items-center rounded-md border border-border px-3 text-sm"
              >
                إغلاق
              </button>
            </div>
            {cartPanel}
          </div>
        </div>
      ) : null}

      <CameraScanSheet
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onScan={(code) => {
          handleScan(code);
          setCameraOpen(false);
        }}
      />

      {receipt ? (
        <ThermalReceipt
          store={liveStore}
          receipt={receipt}
          onNewSale={() => {
            setReceipt(null);
            resetSaleFields();
            focusBarcodeField();
          }}
        />
      ) : null}
    </div>
  );
}
