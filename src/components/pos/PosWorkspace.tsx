"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { AppFrame } from "@/components/shell/AppFrame";
import { useShell } from "@/components/shell/ShellProvider";
import { flushAllPending } from "@/lib/sync/engine";
import { bumpLastSyncedAt, shouldWipeMissing } from "@/lib/sync/cursor";
import { hasPendingKind, pendingOutboxCount } from "@/lib/sync/outbox";
import { subscribeOperationalReset } from "@/lib/sync/reset-local";
import { idbDeleteMissing, POS_PRODUCTS } from "@/lib/pos/idb";

import { subscribeScan } from "@/lib/hardware/scan-bus";
import { CartPanel } from "@/components/pos/CartPanel";
import { HeldDrawer } from "@/components/pos/HeldDrawer";
import { PinnedStrip } from "@/components/pos/PinnedStrip";
import { ProductGrid } from "@/components/pos/ProductGrid";
import { SplitPaymentDrawer } from "@/components/pos/SplitPaymentDrawer";
import { computeCartTotals } from "@/lib/pos/money";
import { createHeldInvoice, loadHeldInvoices, pullHeldInvoices, removeHeldInvoice, saveHeldLocal, syncHeldInvoice } from "@/lib/pos/held";
import { persistPinnedFlag, readPinnedIds, writePinnedIds } from "@/lib/pos/pinned";
import {
  applySaleStockOnce,
  fetchCloudProducts,
  loadLocalProducts,
  mergeProducts,
  saveLocalProducts,
} from "@/lib/pos/products";
import { defaultCartAddMilli } from "@/lib/products/units";
import { subscribeProductsChanged } from "@/lib/products/bus";
import { subscribePosRealtime } from "@/lib/pos/realtime";
import { buildInvoice, pendingInvoices, saveInvoice, syncInvoice } from "@/lib/pos/sales";
import { clearCart, readCart, writeCart } from "@/lib/pos/cart";
import type { CartItem, HeldInvoice, PaymentMethod, PosProduct, SplitTender } from "@/lib/pos/types";

const FLUSH_MS = 2_500;
const STOCK_HOLD_MS = 60_000;

function PosBody() {
  const shell = useShell();
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [cart, setCart] = useState<CartItem[]>(() => readCart());
  const [held, setHeld] = useState<HeldInvoice[]>([]);
  const search = shell.query;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(0);
  const [splitOpen, setSplitOpen] = useState(false);
  const [heldOpen, setHeldOpen] = useState(false);
  const lock = useRef(false);
  const stockHold = useRef(new Map<string, { qty: number; until: number }>());

  const totals = useMemo(() => computeCartTotals(cart), [cart]);
  const pinnedIds = useMemo(() => new Set(products.filter((product) => product.is_pinned).map((product) => product.id)), [products]);
  const pinnedProducts = useMemo(() => products.filter((product) => product.is_pinned), [products]);
  const visibleProducts = useMemo(() => {
    const query = search.trim().toLowerCase();
    return products.filter((product) => {
      if (!product.is_active) {
        return false;
      }
      if (!query) {
        return true;
      }
      return [product.name, product.barcode ?? "", product.sku ?? "", product.unit].some((value) => value.toLowerCase().includes(query));
    });
  }, [products, search]);

  const rememberStock = useCallback((next: PosProduct[]) => {
    const until = Date.now() + STOCK_HOLD_MS;
    for (const product of next) {
      stockHold.current.set(product.id, { qty: product.stock_milli, until });
    }
  }, []);

  const refreshPending = useCallback(async () => {
    const queued = await pendingOutboxCount();
    const invoices = queued > 0 ? queued : (await pendingInvoices()).length;
    setPending(invoices);
  }, []);

  const applyProducts = useCallback(async (next: PosProduct[]) => {
    setProducts(next);
    await saveLocalProducts(next);
  }, []);

  const refreshCatalog = useCallback(async () => {
    const pins = new Set(readPinnedIds());
    const local = await loadLocalProducts();
    setProducts(local.map((product) => ({ ...product, is_pinned: pins.has(product.id) || product.is_pinned })));
    try {
      const pulled = await fetchCloudProducts(pins);
      const holds = new Map<string, number>();
      const now = Date.now();
      for (const [id, hold] of stockHold.current) {
        if (now > hold.until) {
          stockHold.current.delete(id);
          continue;
        }
        holds.set(id, hold.qty);
      }
      const wipeMissing = shouldWipeMissing(pulled.incremental, await hasPendingKind("product"));
      const merged = mergeProducts(local, pulled.rows, holds, wipeMissing).map((product) => ({
        ...product,
        is_pinned: pins.has(product.id) || product.is_pinned,
      }));
      await applyProducts(merged);
      if (wipeMissing) {
        await idbDeleteMissing(POS_PRODUCTS, new Set(merged.map((product) => product.id)));
      }
      bumpLastSyncedAt(
        "products",
        merged.map((product) => product.updated_at),
      );
      setError(null);
    } catch (cause) {
      console.warn("cloud product refresh failed", cause);
    }
  }, [applyProducts]);

  const refreshHeld = useCallback(async () => {
    const local = await loadHeldInvoices();
    setHeld(local);
    try {
      setHeld(await pullHeldInvoices());
    } catch (cause) {
      console.warn("held invoices pull failed", cause);
    }
  }, []);

  const flush = useCallback(async () => {
    await flushAllPending();
    await refreshPending();
  }, [refreshPending]);

  useEffect(() => {
    writeCart(cart);
  }, [cart]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setSplitOpen(false);
        setHeldOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    let alive = true;
    const ignore = (job: Promise<unknown>) => {
      void job.catch((cause) => {
        console.warn("pos background sync failed", cause instanceof Error ? cause.name : "unknown");
      });
    };
    void (async () => {
      try {
        await refreshCatalog();
        await refreshHeld();
        await flush();
      } catch (cause) {
        console.warn("pos hydrate failed", cause instanceof Error ? cause.name : "unknown");
      } finally {
        if (alive) {
          setLoading(false);
        }
      }
    })();
    const stopLive = subscribePosRealtime((table) => {
      if (table === "held_invoices") {
        ignore(refreshHeld());
        return;
      }
      if (table === "products") {
        ignore(refreshCatalog());
        return;
      }
      if (table === "sales") {
        ignore(flush());
        return;
      }
      if (table === "returns") {
        ignore(refreshCatalog());
      }
    }, "pos");
    const stopLocal = subscribeProductsChanged(() => {
      ignore(
        loadLocalProducts().then((rows) => {
          const pins = new Set(readPinnedIds());
          setProducts(rows.map((product) => ({ ...product, is_pinned: pins.has(product.id) || product.is_pinned })));
        }),
      );
    });
    const stopReset = subscribeOperationalReset(() => {
      setCart([]);
      setHeld([]);
      setProducts([]);
      setPending(0);
      ignore(refreshCatalog());
      ignore(refreshHeld());
      ignore(refreshPending());
    });
    const onOnline = () => {
      ignore(flush());
      ignore(refreshCatalog());
      ignore(refreshHeld());
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        ignore(flush());
      }
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(() => {
      if (navigator.onLine !== false) {
        ignore(flush());
      }
    }, FLUSH_MS);
    return () => {
      alive = false;
      stopLive();
      stopLocal();
      stopReset();
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [flush, refreshCatalog, refreshHeld, refreshPending]);

  const setQueryRef = useRef(shell.setQuery);
  setQueryRef.current = shell.setQuery;

  const addProduct = useCallback((product: PosProduct) => {
    if (busy || !product.is_active) {
      return;
    }
    setCart((current) => {
      const inCart = current.find((item) => item.product_id === product.id)?.qty_milli ?? 0;
      const addQty = defaultCartAddMilli(product.stock_milli - inCart, product.unit);
      if (addQty <= 0) {
        setNotice("المخزون غير كافٍ لهذا الصنف.");
        return current;
      }
      setNotice(null);
      const existing = current.find((item) => item.product_id === product.id);
      if (!existing) {
        return [
          ...current,
          {
            product_id: product.id,
            name: product.name,
            unit: product.unit,
            unit_price_minor: product.sale_price_minor,
            qty_milli: addQty,
            wholesale_price_minor: product.wholesale_price_minor ?? 0,
          },
        ];
      }
      return current.map((item) =>
        item.product_id === product.id
          ? {
              ...item,
              qty_milli: item.qty_milli + addQty,
              name: product.name,
              unit: product.unit,
              unit_price_minor: product.sale_price_minor,
              wholesale_price_minor: product.wholesale_price_minor ?? item.wholesale_price_minor ?? 0,
            }
          : item,
      );
    });
  }, [busy]);

  useEffect(() => {
    return subscribeScan((entry) => {
      const needle = entry.code.trim().toLowerCase();
      if (!needle) {
        return;
      }
      const exact = products.find(
        (product) =>
          product.is_active &&
          ((product.barcode ?? "").trim().toLowerCase() === needle || (product.sku ?? "").trim().toLowerCase() === needle),
      );
      const match =
        exact ??
        products.find(
          (product) =>
            product.is_active &&
            ((product.barcode ?? "").trim().toLowerCase().includes(needle) ||
              (product.sku ?? "").trim().toLowerCase().includes(needle) ||
              product.name.trim().toLowerCase() === needle),
        );
      if (match) {
        addProduct(match);
        setQueryRef.current("");
        return;
      }
      setQueryRef.current(entry.code);
      setNotice("لم يُعثر على صنف بهذا الباركود.");
    });
  }, [addProduct, products]);

  function patchQty(productId: string, next: (qty: number) => number) {
    const product = products.find((row) => row.id === productId);
    setCart((current) =>
      current.flatMap((item) => {
        if (item.product_id !== productId) {
          return [item];
        }
        const nextQty = next(item.qty_milli);
        if (nextQty <= 0) {
          return [];
        }
        if (product && nextQty > product.stock_milli) {
          setNotice("المخزون غير كافٍ لهذا الصنف.");
          return [item];
        }
        setNotice(null);
        return [{ ...item, qty_milli: nextQty, unit: product?.unit || item.unit }];
      }),
    );
  }

  function applyQty(productId: string, nextQty: number) {
    patchQty(productId, () => nextQty);
  }

  function changeQty(productId: string, deltaMilli: number) {
    patchQty(productId, (qty) => qty + deltaMilli);
  }

  async function togglePin(product: PosProduct) {
    const nextPinned = !product.is_pinned;
    const ids = writePinnedIds(nextPinned ? [...pinnedIds, product.id] : [...pinnedIds].filter((id) => id !== product.id));
    const next = products.map((row) => ({ ...row, is_pinned: ids.includes(row.id) }));
    await applyProducts(next);
    void persistPinnedFlag(product.id, nextPinned);
  }

  async function checkout(method: PaymentMethod, split?: SplitTender) {
    if (lock.current || busy || cart.length === 0) {
      return;
    }
    for (const item of cart) {
      const product = products.find((row) => row.id === item.product_id);
      if (!product || product.stock_milli < item.qty_milli) {
        setNotice(`المخزون غير كافٍ: ${item.name}`);
        return;
      }
    }
    lock.current = true;
    setBusy(true);
    setNotice(null);
    const items = cart.map((item) => {
      const product = products.find((row) => row.id === item.product_id);
      return { ...item, wholesale_price_minor: product?.wholesale_price_minor ?? item.wholesale_price_minor ?? 0 };
    });
    const invoice = buildInvoice({ items, payment_method: method, split });
    try {
      await saveInvoice(invoice);
      const nextProducts = await applySaleStockOnce(invoice.idempotency_key, products, items);
      rememberStock(nextProducts);
      setProducts(nextProducts);
      setCart([]);
      clearCart();
      setSplitOpen(false);
      try {
        const synced = await syncInvoice(invoice);
        setNotice(synced.sync_status === "synced" ? `تم البيع ${synced.invoice_number}.` : `حُفظت الفاتورة محلياً ${synced.invoice_number}.`);
      } catch (cause) {
        console.warn("checkout sync deferred", cause);
        setNotice(`حُفظت الفاتورة محلياً ${invoice.invoice_number}. ستتم المزامنة تلقائياً.`);
      }
      await refreshPending();
    } catch (cause) {
      console.warn("checkout failed", cause);
      setNotice("تعذر حفظ البيع على هذا الجهاز.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function holdCart() {
    if (lock.current || busy || cart.length === 0) {
      return;
    }
    lock.current = true;
    setBusy(true);
    try {
      const invoice = createHeldInvoice(cart);
      await saveHeldLocal(invoice);
      setCart([]);
      clearCart();
      try {
        const synced = await syncHeldInvoice(invoice);
        setHeld((current) => [synced, ...current.filter((row) => row.id !== synced.id)]);
      } catch (cause) {
        console.warn("holding invoice sync deferred", cause);
        setHeld((current) => [invoice, ...current.filter((row) => row.id !== invoice.id)]);
      }
      setNotice("عُلّقت الفاتورة.");
    } catch (cause) {
      console.warn("holding invoice failed", cause);
      setNotice("تعذر تعليق الفاتورة على هذا الجهاز.");
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function resumeHeld(invoice: HeldInvoice) {
    setCart(invoice.items);
    setHeld((current) => current.filter((row) => row.id !== invoice.id));
    setHeldOpen(false);
    await removeHeldInvoice(invoice.id);
  }

  async function discardHeld(id: string) {
    setHeld((current) => current.filter((row) => row.id !== id));
    await removeHeldInvoice(id);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[var(--workspace)] text-[var(--ink)]">
      {pending > 0 ? (
        <p className="sr-only" role="status">
          {pending} بانتظار المزامنة
        </p>
      ) : null}
      <PinnedStrip products={pinnedProducts} disabled={busy} onAdd={addProduct} onUnpin={(id) => {
        const product = products.find((row) => row.id === id);
        if (product) {
          void togglePin(product);
        }
      }} />
      <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(24rem,44%)]">
        <ProductGrid
          products={visibleProducts}
          search={search}
          disabled={busy}
          loading={loading}
          error={error}
          onAdd={addProduct}
          onTogglePin={(product) => void togglePin(product)}
        />
        <div className="min-h-[50vh] md:min-h-0">
          <CartPanel
            items={cart}
            totals={totals}
            busy={busy}
            heldCount={held.length}
            notice={notice}
            onQty={changeQty}
            onSetQty={applyQty}
            onRemove={(id) => setCart((current) => current.filter((item) => item.product_id !== id))}
            onCash={() => void checkout("cash")}
            onCard={() => void checkout("card")}
            onTransfer={() => void checkout("transfer")}
            onSplit={() => setSplitOpen(true)}
            onClear={() => {
              setCart([]);
              setNotice(null);
            }}
            onHold={() => void holdCart()}
            onOpenHeld={() => setHeldOpen(true)}
          />
        </div>
      </div>
      <SplitPaymentDrawer
        open={splitOpen}
        totalMinor={totals.totalMinor}
        pending={busy}
        onClose={() => setSplitOpen(false)}
        onConfirm={(split) => void checkout("mixed", split)}
      />
      <HeldDrawer
        open={heldOpen}
        invoices={held}
        onClose={() => setHeldOpen(false)}
        onResume={(invoice) => void resumeHeld(invoice)}
        onDiscard={(id) => void discardHeld(id)}
      />
    </div>
  );
}

export function PosWorkspace() {
  return (
    <AppFrame title="نقطة البيع" page="pos" fill>
      <PosBody />
    </AppFrame>
  );
}
