"use client";

import { useEffect } from "react";

import { DASHBOARD_ROUTES } from "@/lib/navigation/routes";

const SHELL_URLS = [
  "/",
  "/login",
  ...DASHBOARD_ROUTES,
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
];

async function warmAppShell(): Promise<void> {
  const registration = await navigator.serviceWorker.ready;
  const worker = registration.active ?? navigator.serviceWorker.controller;
  worker?.postMessage({ type: "CACHE_SHELLS", urls: SHELL_URLS });
}

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) {
      return;
    }

    void navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then(() => warmAppShell())
      .catch(() => {
        // Installation remains optional if the browser blocks service workers.
      });

    function onControllerChange() {
      void warmAppShell();
    }

    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    return () => {
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        onControllerChange,
      );
    };
  }, []);

  return null;
}
