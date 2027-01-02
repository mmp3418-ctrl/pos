export const PRODUCTS_CHANGED = "manzuma.products-changed";

function channel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  try {
    return new BroadcastChannel(PRODUCTS_CHANGED);
  } catch (error) {
    console.warn("product broadcast unavailable", error);
    return null;
  }
}

export function notifyProductsChanged(): void {
  if (typeof window === "undefined") {
    return;
  }
  window.dispatchEvent(new Event(PRODUCTS_CHANGED));
  const bus = channel();
  if (!bus) {
    return;
  }
  try {
    bus.postMessage({ type: PRODUCTS_CHANGED, at: Date.now() });
  } catch (error) {
    console.warn("product broadcast failed", error);
  } finally {
    bus.close();
  }
}

export function subscribeProductsChanged(onChange: () => void): () => void {
  if (typeof window === "undefined") {
    return () => undefined;
  }
  const bus = channel();
  const handle = () => onChange();
  window.addEventListener(PRODUCTS_CHANGED, handle);
  bus?.addEventListener("message", handle);
  return () => {
    window.removeEventListener(PRODUCTS_CHANGED, handle);
    bus?.removeEventListener("message", handle);
    bus?.close();
  };
}
