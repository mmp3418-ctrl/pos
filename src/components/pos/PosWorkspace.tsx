"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { PageHeader } from "@/components/ui/PageHeader";
import { BarcodeField } from "@/components/pos/BarcodeField";
import { CartPanel } from "@/components/pos/CartPanel";
import { ProductCatalog } from "@/components/pos/ProductCatalog";
import { ShiftGate, type OpenShift } from "@/components/pos/ShiftGate";
import { SplitBillSheet } from "@/components/pos/SplitBillSheet";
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
import { computeCartTotals, sumCartSubtotal } from "@/lib/pos/cart-math";
import { completeSaleInstant, loadPosCatalog } from "@/lib/data/pos";
import { snapshotFromStore } from "@/lib/data/invoice-snapshot";
import { playBarcodeBeep, unlockBarcodeAudio } from "@/lib/pos/barcode-beep";
import { isNetworkCheckoutFailure } from "@/lib/pos/checkout-network";
import { resolveDiscountMinor, type DiscountMode } from "@/lib/pos/discount";
import {
  enqueueOfflineSale,
  hydrateOfflineSales,
  OFFLINE_QUEUE_EVENT,
  pendingOfflineSales,
  removeOfflineSale,
  updateOfflineSale,
} from "@/lib/pos/offline-queue";
import {
  collectPriceFloorWarnings,
  formatPriceFloorWarning,
} from "@/lib/pos/price-floor";
import {
  HELD_CARTS_EVENT,
  hydrateHeldCarts,
  loadHeldCarts,
  saveHeldCarts,
} from "@/lib/pos/held-carts";
import {
  hydrateLastReceipt,
  loadLastReceipt,
  saveLastReceipt,
} from "@/lib/pos/last-receipt";
import { idbGet } from "@/lib/cache/idb";
import { readModuleCache, writeModuleCache } from "@/lib/cache/session-cache";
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

function subscribeOfflineQueue(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(OFFLINE_QUEUE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(OFFLINE_QUEUE_EVENT, onStoreChange);
  };
}

function getOfflineQueueCount() {
  return pendingOfflineSales().length;
}

function getOfflineQueueServerCount() {
  return 0;
}

export function PosWorkspace({
  userId,
  cashierName,
  initialShift,
  store,
  categories,
  initialProducts,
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
  const [discountMode, setDiscountMode] = useState<DiscountMode>(
    storeSettings.default_discount_type,
  );
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutPending, setCheckoutPending] = useState(false);
  const [receipt, setReceipt] = useState<CompletedReceipt | null>(null);
  const [lastReceiptReady, setLastReceiptReady] = useState(false);
  const [reprintLast, setReprintLast] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [splitOpen, setSplitOpen] = useState(false);
  const [hardwareMessage, setHardwareMessage] = useState<string | null>(null);
  const [offlineMessage, setOfflineMessage] = useState<string | null>(null);
  const syncingQueueRef = useRef(false);
  const offlineCount = useSyncExternalStore(
    subscribeOfflineQueue,
    getOfflineQueueCount,
    getOfflineQueueServerCount,
  );

  const stockByProductId = useMemo(() => {
    return Object.fromEntries(products.map((product) => [product.id, product.stock_qty]));
  }, [products]);

  const subtotalMinor = useMemo(() => sumCartSubtotal(items), [items]);
  const discountResolved = useMemo(
    () =>
      resolveDiscountMinor({
        mode: discountMode,
        raw: discountInput,
        subtotalMinor,
        parseAmount: (value) => parseMoneyInput(value, scale),
      }),
    [discountInput, discountMode, scale, subtotalMinor],
  );

  const totalsResult = useMemo(() => {
    if (!discountResolved.ok) {
      return { ok: false as const, error: discountResolved.error };
    }

    const totalMinor = Math.max(0, subtotalMinor - discountResolved.discountMinor);
    return computeCartTotals({
      items,
      discountMinor: discountResolved.discountMinor,
      tenderedMinor: totalMinor,
    });
  }, [discountResolved, items, subtotalMinor]);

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

  const priceWarning = formatPriceFloorWarning(
    collectPriceFloorWarnings(
      items,
      products,
      totals.discountMinor,
      totals.subtotalMinor,
    ),
  );
  const identitySnapshot = snapshotFromStore({
    store_name: liveStore.store_name,
    logo_url: liveStore.logo_url,
    phone: liveStore.phone,
    address: liveStore.address,
    invoice_footer: storeSettings.invoice_footer,
    receipt_footer: liveStore.receipt_footer,
  });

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

  const resetSaleFields = useCallback(() => {
    setItems([]);
    setDiscountInput("0");
    setDiscountMode(storeSettings.default_discount_type);
    setCheckoutError(null);
    setBarcode("");
    setBarcodeFeedback(null);
    setCartOpen(false);
    setSplitOpen(false);
  }, [storeSettings.default_discount_type]);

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

    playBarcodeBeep();
    addProduct(product);
  }

  const handleScanRef = useRef(handleScan);

  useEffect(() => {
    handleScanRef.current = handleScan;
  });

  useEffect(() => {
    function unlock() {
      unlockBarcodeAudio();
    }

    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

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
      customer_id: null,
      payment_method: "cash",
      paid_input: minorToDecimalString(totals.totalMinor, scale),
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
      writeModuleCache("pos", catalog);
    } catch {
      const cached =
        readModuleCache<{
          products: PosProduct[];
          categories: PosCategory[];
        }>("pos") ??
        (await idbGet<{
          products: PosProduct[];
          categories: PosCategory[];
        }>("module.pos"));
      if (cached?.products) {
        setProducts(cached.products);
        setLiveCategories(cached.categories ?? []);
      }
    }
  }, [setLiveCategories, setProducts]);

  useDomainSync(["products", "categories", "customers", "settings"], refreshCatalog);

  function openDrawer() {
    void openCashDrawer().then((result) => {
      setHardwareMessage(result.message);
    });
  }

  const syncOfflineQueue = useCallback(async () => {
    if (syncingQueueRef.current || (typeof navigator !== "undefined" && !navigator.onLine)) {
      return;
    }

    const queued = pendingOfflineSales();
    if (queued.length === 0) {
      return;
    }

    syncingQueueRef.current = true;
    setOfflineMessage("جارٍ مزامنة الفواتير المحفوظة محليًا.");

    for (const sale of queued) {
      updateOfflineSale(sale.id, { status: "syncing", error: null });
      try {
        const { data, error } = await completeSaleInstant(
          createClient(),
          {
            p_shift_id: sale.shift_id,
            p_discount: sale.discount,
            p_payment_method: sale.payment_method,
            p_items: sale.items,
            p_customer_id: null,
          },
          {
            p_customer_id: null,
            p_shift_id: sale.shift_id,
            p_discount: sale.discount,
            p_paid_amount: sale.paid_amount,
            p_payment_method: sale.payment_method,
            p_items: sale.items,
          },
          { idempotencyKey: sale.id, snapshot: sale.snapshot },
        );

        if (error || !data) {
          if (isNetworkCheckoutFailure(error)) {
            updateOfflineSale(sale.id, { status: "pending", error: error ?? null });
            break;
          }

          updateOfflineSale(sale.id, {
            status: "failed",
            error: error ?? "تعذر مزامنة الفاتورة.",
          });
          continue;
        }

        removeOfflineSale(sale.id);
      } catch (syncError: unknown) {
        const message =
          syncError instanceof Error ? syncError.message : "تعذر مزامنة الفاتورة.";
        updateOfflineSale(sale.id, {
          status: isNetworkCheckoutFailure(message) ? "pending" : "failed",
          error: message,
        });
        if (isNetworkCheckoutFailure(message)) {
          break;
        }
      }
    }

    syncingQueueRef.current = false;
    const remaining = pendingOfflineSales();
    setOfflineMessage(
      remaining.length === 0
        ? null
        : remaining.some((sale) => sale.status === "failed")
          ? remaining.find((sale) => sale.status === "failed")?.error ??
            "تعذر مزامنة بعض الفواتير."
          : "توجد فواتير بانتظار عودة الاتصال.",
    );
    await refreshCatalog();
  }, [refreshCatalog]);

  useEffect(() => {
    void hydrateHeldCarts();
    void hydrateOfflineSales().then(() => {
      setLastReceiptReady(Boolean(loadLastReceipt()));
    });
    void hydrateLastReceipt().then((record) => {
      setLastReceiptReady(Boolean(record));
    });
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void syncOfflineQueue();
    }, 0);

    function onOnline() {
      void syncOfflineQueue();
    }

    window.addEventListener("online", onOnline);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", onOnline);
    };
  }, [syncOfflineQueue]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "F2") {
        event.preventDefault();
        focusBarcodeField();
        return;
      }

      if (event.key === "F3") {
        event.preventDefault();
        document.getElementById("pos-search")?.focus();
        return;
      }

      if (event.key === "F4") {
        event.preventDefault();
        if (items.length > 0) {
          resetSaleFields();
          focusBarcodeField();
        }
        return;
      }

      const target = event.target;
      const typingInField =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if (typingInField && event.key !== "F2" && event.key !== "F3" && event.key !== "F4" && event.key !== "F6") {
        return;
      }

      if (event.key === "F6") {
        event.preventDefault();
        setDiscountMode((current) => (current === "percent" ? "amount" : "percent"));
        setDiscountInput("0");
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [items.length, resetSaleFields]);

  async function handleInstantCheckout(
    paymentMethod: Extract<PaymentMethod, "cash" | "card" | "transfer" | "mixed">,
    openDrawerAfter = true,
  ) {
    if (checkoutPending) {
      return;
    }

    if (!shift) {
      setCheckoutError("افتح وردية قبل إتمام البيع.");
      return;
    }

    const shiftId = shift.id;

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
      tenderedMinor: checkoutTotals.totalMinor,
      submittedPaidMinor: checkoutTotals.totalMinor,
    });

    if (!integrity.ok) {
      setCheckoutError(integrity.error);
      return;
    }

    setCheckoutPending(true);
    setCheckoutError(null);

    const discountDecimal = minorToDecimalString(checkoutTotals.discountMinor, scale);
    const paidDecimal = minorToDecimalString(checkoutTotals.totalMinor, scale);
    const saleItems = items.map((item) => ({
      product_id: item.product_id,
      qty: item.qty,
      unit_price: minorToDecimalString(item.unit_price_minor, scale),
    }));
    const idempotencyKey = crypto.randomUUID();
    const localReceipt: CompletedReceipt = {
      invoice_number: `محلي-${idempotencyKey.slice(0, 8)}`,
      created_at: new Date().toISOString(),
      cashier_name: liveCashierName,
      customer_name: null,
      items,
      subtotal_minor: checkoutTotals.subtotalMinor,
      discount_minor: checkoutTotals.discountMinor,
      total_minor: checkoutTotals.totalMinor,
      paid_minor: checkoutTotals.totalMinor,
      tendered_minor: checkoutTotals.totalMinor,
      change_minor: 0,
      remaining_minor: 0,
      payment_method: paymentMethod,
      store_snapshot: identitySnapshot,
      pending_sync: true,
    };

    function queueLocalSale(message: string | null) {
      const queued = enqueueOfflineSale({
        id: idempotencyKey,
        queued_at: new Date().toISOString(),
        status: "pending",
        error: message,
        shift_id: shiftId,
        discount: discountDecimal,
        paid_amount: paidDecimal,
        payment_method: paymentMethod,
        items: saleItems,
        cart_items: items,
        receipt: localReceipt,
        snapshot: identitySnapshot,
      });

      if (!queued) {
        setCheckoutError("تعذر حفظ الفاتورة محليًا بعد انقطاع الاتصال.");
        return;
      }

      setReceipt(localReceipt);
      saveLastReceipt({ receipt: localReceipt, store: liveStore });
      setLastReceiptReady(true);
      setProducts((current) =>
        current.map((product) => {
          const sold = items.find((item) => item.product_id === product.id);
          return sold
            ? { ...product, stock_qty: Math.max(0, product.stock_qty - sold.qty) }
            : product;
        }),
      );
      if (openDrawerAfter) {
        openDrawer();
      }
      resetSaleFields();
      setOfflineMessage("انقطع الاتصال. حُفظت الفاتورة محليًا وستُزامن عند عودة الشبكة.");
    }

    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      queueLocalSale(null);
      setCheckoutPending(false);
      return;
    }

    try {
      const { data: sale, error } = await completeSaleInstant(
        createClient(),
        {
          p_shift_id: shiftId,
          p_discount: discountDecimal,
          p_payment_method: paymentMethod,
          p_items: saleItems,
          p_customer_id: null,
        },
        {
          p_customer_id: null,
          p_shift_id: shiftId,
          p_discount: discountDecimal,
          p_paid_amount: paidDecimal,
          p_payment_method: paymentMethod,
          p_items: saleItems,
        },
        { idempotencyKey, snapshot: identitySnapshot },
      );

      if (error || !sale) {
        if (isNetworkCheckoutFailure(error)) {
          queueLocalSale(error);
          return;
        }

        setCheckoutError(error ?? "تعذر إتمام البيع. حاول مرة أخرى.");
        await refreshCatalog();
        return;
      }

      const completed: CompletedReceipt = {
        invoice_number: sale.invoice_number,
        created_at: new Date().toISOString(),
        cashier_name: liveCashierName,
        customer_name: null,
        items,
        subtotal_minor: majorToMinor(sale.subtotal, scale),
        discount_minor: majorToMinor(sale.discount, scale),
        total_minor: majorToMinor(sale.total, scale),
        paid_minor: majorToMinor(sale.paid_amount, scale),
        tendered_minor: checkoutTotals.totalMinor,
        change_minor: 0,
        remaining_minor: majorToMinor(sale.remaining_amount, scale),
        payment_method: sale.payment_method,
        store_snapshot: identitySnapshot,
      };
      setReceipt(completed);
      saveLastReceipt({ receipt: completed, store: liveStore });
      setLastReceiptReady(true);

      if (openDrawerAfter) {
        openDrawer();
      }

      resetSaleFields();
      await refreshCatalog();
    } catch (checkoutFailure: unknown) {
      const message =
        checkoutFailure instanceof Error
          ? checkoutFailure.message
          : "تعذر إتمام البيع. حاول مرة أخرى.";
      if (isNetworkCheckoutFailure(message)) {
        queueLocalSale(message);
        return;
      }
      setCheckoutError("تعذر إتمام البيع. حاول مرة أخرى.");
    } finally {
      setCheckoutPending(false);
    }
  }

  const cartPanel = (
    <CartPanel
      items={items}
      heldCarts={heldCarts}
      discountInput={discountInput}
      discountMode={discountMode}
      subtotalMinor={totals.subtotalMinor}
      discountMinor={totals.discountMinor}
      totalMinor={totals.totalMinor}
      currency={liveStore.currency_code}
      locale={liveStore.locale}
      disabled={checkoutDisabled}
      checkoutPending={checkoutPending}
      error={checkoutError ?? (totalsResult.ok ? null : totalsResult.error)}
      priceWarning={priceWarning}
      stockByProductId={stockByProductId}
      hasLastReceipt={lastReceiptReady}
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
      onDiscountModeChange={(mode) => {
        setDiscountMode(mode);
        setDiscountInput("0");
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
      onRecall={() => {
        const selected = heldCarts[0];
        if (!selected) {
          return;
        }

        const current = snapshotCurrentCart();
        const remaining = heldCarts.filter((cart) => cart.id !== selected.id);
        persistHeldCarts(current ? [current, ...remaining] : remaining);
        restoreCart(selected);
      }}
      onLastInvoice={() => {
        const last = loadLastReceipt();
        if (!last) {
          setCheckoutError("لا توجد فاتورة سابقة لإعادة الطباعة.");
          return;
        }
        setReceipt(last.receipt);
        setReprintLast(true);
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
      onPay={(method) => {
        void handleInstantCheckout(method);
      }}
      onSplit={() => {
        if (!totalsResult.ok) {
          setCheckoutError(totalsResult.error);
          return;
        }
        setSplitOpen(true);
      }}
      onCancel={() => {
        resetSaleFields();
        focusBarcodeField();
      }}
      onOpenDrawer={openDrawer}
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
          description={shift ? undefined : shiftReady ? "افتح وردية للمتابعة." : undefined}
        />

        <BarcodeField
          value={barcode}
          disabled={workspaceDisabled}
          feedback={barcodeFeedback}
          onChange={setBarcode}
          onScan={handleScan}
        />
        {hardwareMessage ? (
          <p role="status" className="text-sm text-muted">
            {hardwareMessage}
          </p>
        ) : null}
        {offlineCount > 0 || offlineMessage ? (
          <div className="flex flex-wrap items-center gap-3">
            <p role="status" className="text-sm text-foreground">
              {offlineMessage ?? `فواتير بانتظار المزامنة: ${offlineCount}`}
            </p>
            {offlineCount > 0 ? (
              <button
                type="button"
                onClick={() => {
                  void syncOfflineQueue();
                }}
                className="inline-flex min-h-11 items-center rounded-md border border-border px-3 text-sm font-medium"
              >
                إعادة المزامنة
              </button>
            ) : null}
          </div>
        ) : null}

        <div className="grid gap-4 lg:grid-cols-[minmax(0,0.85fr)_minmax(28rem,1.2fr)]">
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
          <div className="absolute inset-x-0 bottom-0 max-h-[92dvh] overflow-y-auto rounded-t-lg bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:inset-y-0 md:start-auto md:end-0 md:h-full md:max-h-none md:w-[min(32rem,92vw)] md:rounded-none md:p-4">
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

      <SplitBillSheet
        key={splitOpen ? `split-${totals.totalMinor}` : "split-closed"}
        open={splitOpen}
        totalMinor={totals.totalMinor}
        currency={liveStore.currency_code}
        locale={liveStore.locale}
        pending={checkoutPending}
        onClose={() => setSplitOpen(false)}
        onConfirm={() => {
          void handleInstantCheckout("mixed", true);
        }}
      />

      {receipt ? (
        <ThermalReceipt
          store={liveStore}
          receipt={receipt}
          autoPrint={storeSettings.auto_print_receipt || reprintLast}
          onNewSale={() => {
            setReceipt(null);
            setReprintLast(false);
            resetSaleFields();
            focusBarcodeField();
          }}
        />
      ) : null}
    </div>
  );
}
