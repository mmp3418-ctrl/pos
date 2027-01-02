"use client";

import { useCallback, useEffect, useState } from "react";

import { flushStoreSettings, pullStoreSettings, saveStoreSettings } from "@/lib/settings/rpc";
import { readStoreSettings, SETTINGS_EVENT } from "@/lib/settings/storage";
import type { StoreSettings } from "@/lib/settings/types";

const FLUSH_MS = 2_500;

export function useStoreSettings() {
  const [settings, setSettings] = useState<StoreSettings>(readStoreSettings);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setSettings(readStoreSettings());
    const pulled = await pullStoreSettings();
    setSettings(pulled);
  }, []);

  useEffect(() => {
    let alive = true;
    void refresh()
      .catch((cause) => {
        console.warn("settings refresh failed", cause);
      })
      .finally(() => {
        if (alive) {
          setLoading(false);
        }
      });
    const onLocal = () => setSettings(readStoreSettings());
    window.addEventListener(SETTINGS_EVENT, onLocal);
    const ignore = (job: Promise<unknown>) => {
      void job.catch((cause) => {
        console.warn("settings background sync failed", cause instanceof Error ? cause.name : "unknown");
      });
    };
    const timer = window.setInterval(() => {
      if (navigator.onLine !== false) {
        ignore(flushStoreSettings());
      }
    }, FLUSH_MS);
    const onOnline = () => {
      ignore(flushStoreSettings().then(setSettings));
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        ignore(flushStoreSettings());
      }
    };
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      window.removeEventListener(SETTINGS_EVENT, onLocal);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, [refresh]);

  const save = useCallback(async (next: StoreSettings) => {
    setNotice(null);
    setError(null);
    const result = await saveStoreSettings(next);
    if ("error" in result) {
      setError(result.error);
      setSettings(readStoreSettings());
      return false;
    }
    setSettings(result.settings);
    const message = "حُفظت الإعدادات.";
    setNotice(message);
    window.setTimeout(() => {
      setNotice((current) => (current === message ? null : current));
    }, 2_500);
    return true;
  }, []);

  return { settings, loading, error, notice, setError, setNotice, save, refresh };
}
