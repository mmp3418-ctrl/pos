"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { HardwareStatusStrip } from "@/components/hardware/HardwareStatusStrip";
import { AppNav } from "@/components/nav/AppNav";
import { useStoreBranding } from "@/components/store/useStoreBranding";
import { flushAllPending } from "@/lib/sync/engine";
import { pendingOutboxCount } from "@/lib/sync/outbox";

import { CartPanel } from "@/components/pos/CartPanel";
import { HeldDrawer } from "@/components/pos/HeldDrawer";
import { PinnedStrip } from "@/components/pos/PinnedStrip";
import { ProductGrid } from "@/components/pos/ProductGrid";
import { SplitPaymentDrawer } from "@/components/pos/SplitPaymentDrawer";
import { computeCartTotals } from "@/lib/pos/money";
import { createHeldInvoice, loadHeldInvoices, pullHeldInvoices, removeHeldInvoice, saveHeldLocal, syncHeldInvoice } from "@/lib/pos/held";
import { QTY_UNIT } from "@/lib/pos/money";
import { persistPinnedFlag, readPinnedIds, writePinnedIds } from "@/lib/pos/pinned";
import {
  applySaleStockOnce,
  fetchCloudProducts,
  loadLocalProducts,
  mergeProducts,
  saveLocalProducts,
} from "@/lib/pos/products";
import { subscribeProductsChanged } from "@/lib/products/bus";
import { subscribePosRealtime } from "@/lib/pos/realtime";
import { buildInvoice, pendingInvoices, saveInvoice, syncInvoice } from "@/lib/pos/sales";
import type { CartItem, HeldInvoice, PaymentMethod, PosProduct, SplitTender } from "@/lib/pos/types";

const FLUSH_MS = 8_000;
const STOCK_HOLD_MS = 60_000;

export function PosWorkspace() {
  const branding = useStoreBranding();
  const [products, setProducts] = useState<PosProduct[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [held, setHeld] = useState<HeldInvoice[]>([]);
  const [search, setSearch] = useState("");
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
      return [product.name, product.barcode ?? "", product.sku ?? ""].some((value) => value.toLowerCase().includes(query));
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
    if (local.length > 0) {
      setProducts(local.map((product) => ({ ...product, is_pinned: pins.has(product.id) || product.is_pinned })));
    }
    try {
      const remote = await fetchCloudProducts(pins);
      const holds = new Map<string, number>();
      const now = Date.now();
      for (const [id, hold] of stockHold.current) {
        if (now > hold.until) {
          stockHold.current.delete(id);
          continue;
        }
        holds.set(id, hold.qty);
      }
      const merged = mergeProducts(local, remote, holds).map((product) => ({
        ...product,
        is_pinned: pins.has(product.id) || product.is_pinned,
      }));
      await applyProducts(merged);
      setError(null);
    } catch (cause) {
      console.warn("cloud product refresh failed", cause);
      if (local.length === 0) {
        setError(cause instanceof Error ? cause.message : "تعذر تحميل المنتجات. تُعرض النسخة المحلية عند توفرها.");
      }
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
    void (async () => {
      await refreshCatalog();
      await refreshHeld();
      await flush();
      if (alive) {
        setLoading(false);
      }
    })();
    const stopLive = subscribePosRealtime((table) => {
      if (table === "held_invoices") {
        void refreshHeld();
        return;
      }
      if (table === "products") {
        void refreshCatalog();
        return;
      }
      if (table === "sales") {
        void flush();
        return;
      }
      if (table === "returns") {
        void refreshCatalog();
      }
    }, "pos");
    const stopLocal = subscribeProductsChanged(() => {
      void loadLocalProducts().then((rows) => {
        const pins = new Set(readPinnedIds());
        setProducts(rows.map((product) => ({ ...product, is_pinned: pins.has(product.id) || product.is_pinned })));
      });
    });
    const onOnline = () => {
      void flush();
      void refreshCatalog();
      void refreshHeld();
    };
    window.addEventListener("online", onOnline);
    const timer = window.setInterval(() => {
      if (navigator.onLine !== false) {
        void flush();
      }
    }, FLUSH_MS);
    return () => {
      alive = false;
      stopLive();
      stopLocal();
      window.removeEventListener("online", onOnline);
      window.clearInterval(timer);
    };
  }, [flush, refreshCatalog, refreshHeld]);

  function addProduct(product: PosProduct) {
    if (busy || !product.is_active) {
      return;
    }
    const inCart = cart.find((item) => item.product_id === product.id)?.qty_milli ?? 0;
    if (product.stock_milli < inCart + QTY_UNIT) {
      setNotice("المخزون غير كافٍ لهذا الصنف.");
      return;
    }
    setNotice(null);
    setCart((current) => {
      const existing = current.find((item) => item.product_id === product.id);
      if (!existing) {
        return [
          ...current,
          {
            product_id: product.id,
            name: product.name,
            unit_price_minor: product.sale_price_minor,
            qty_milli: QTY_UNIT,
            wholesale_price_minor: product.wholesale_price_minor ?? 0,
          },
        ];
      }
      return current.map((item) =>
        item.product_id === product.id
          ? {
              ...item,
              qty_milli: item.qty_milli + QTY_UNIT,
              name: product.name,
              unit_price_minor: product.sale_price_minor,
              wholesale_price_minor: product.wholesale_price_minor ?? item.wholesale_price_minor ?? 0,
            }
          : item,
      );
    });
  }

  function changeQty(productId: string, deltaMilli: number) {
    const product = products.find((row) => row.id === productId);
    setCart((current) =>
      current.flatMap((item) => {
        if (item.product_id !== productId) {
          return [item];
        }
        const nextQty = item.qty_milli + deltaMilli;
        if (nextQty <= 0) {
          return [];
        }
        if (product && nextQty > product.stock_milli) {
          setNotice("المخزون غير كافٍ لهذا الصنف.");
          return [item];
        }
        return [{ ...item, qty_milli: nextQty }];
      }),
    );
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
      setSplitOpen(false);
      const synced = await syncInvoice(invoice);
      setNotice(synced.sync_status === "synced" ? `تم البيع ${synced.invoice_number}.` : `حُفظت الفاتورة محلياً ${synced.invoice_number}.`);
      await refreshPending();
    } catch (cause) {
      console.warn("checkout failed", cause);
      setNotice("تعذر إتمام البيع. أُعيدت المحاولة تلقائياً عند عودة الاتصال.");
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
      const synced = await syncHeldInvoice(invoice);
      setHeld((current) => [synced, ...current.filter((row) => row.id !== synced.id)]);
      setCart([]);
      setNotice("عُلّقت الفاتورة.");
    } catch (cause) {
      console.warn("holding invoice failed", cause);
      setNotice("حُفظ التعليق على هذا الجهاز. ستتم المزامنة تلقائياً.");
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
    <div className="flex h-dvh min-h-0 flex-col bg-[var(--surface)] text-[var(--ink)]">
      <header className="nav-glass flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--muted)]">{branding.store_name}</p>
          <h1 className="text-lg font-semibold leading-7">نقطة البيع</h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <HardwareStatusStrip compact />
          <p role="status" className="text-sm tabular-nums text-[var(--muted)]">
            {pending > 0 ? `${pending} بانتظار المزامنة` : "متزامن"}
          </p>
          <AppNav />
        </div>
      </header>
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
          onSearch={setSearch}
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
