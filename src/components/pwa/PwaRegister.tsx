"use client";

import { useEffect } from "react";

const SHELL_URLS = ["/", "/pos", "/login", "/products", "/sales", "/finance", "/reports", "/settings", "/manifest.webmanifest"];

function warmCache(worker: ServiceWorker | null | undefined) {
  if (!worker) {
    return;
  }
  const urls = Array.from(new Set([...SHELL_URLS, window.location.pathname, window.location.href]));
  worker.postMessage({ type: "CACHE_URLS", urls });
}

export function PwaRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) {
      return;
    }
    function register() {
      void navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((registration) => {
          void registration.update();
          warmCache(registration.active);
          void navigator.serviceWorker.ready.then((ready) => {
            warmCache(ready.active);
          });
        })
        .catch((error) => {
          console.warn("service worker register failed", error);
        });
    }
    const onController = () => {
      warmCache(navigator.serviceWorker.controller);
    };
    navigator.serviceWorker.addEventListener("controllerchange", onController);
    if (document.readyState === "complete") {
      register();
    } else {
      window.addEventListener("load", register, { once: true });
    }
    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onController);
      window.removeEventListener("load", register);
    };
  }, []);
  return null;
}
