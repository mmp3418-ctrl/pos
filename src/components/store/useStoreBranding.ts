"use client";

import { useEffect, useState } from "react";

import { BRANDING_EVENT, readBranding, type StoreBranding } from "@/lib/branding";
import { pullStoreSettings, subscribeStoreSettingsRealtime } from "@/lib/settings/rpc";
import { SETTINGS_EVENT } from "@/lib/settings/storage";

export function useStoreBranding(): StoreBranding {
  const [branding, setBranding] = useState<StoreBranding>(readBranding);

  useEffect(() => {
    const sync = () => setBranding(readBranding());
    sync();
    const ignore = (job: Promise<unknown>) => {
      void job.catch((cause) => {
        console.warn("branding settings pull failed", cause instanceof Error ? cause.name : "unknown");
      });
    };
    ignore(pullStoreSettings().then(sync));
    const stopLive = subscribeStoreSettingsRealtime(() => {
      ignore(pullStoreSettings().then(sync));
    });
    window.addEventListener(BRANDING_EVENT, sync);
    window.addEventListener(SETTINGS_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      stopLive();
      window.removeEventListener(BRANDING_EVENT, sync);
      window.removeEventListener(SETTINGS_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return branding;
}
