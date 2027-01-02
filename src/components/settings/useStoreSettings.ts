"use client";

import { useCallback, useEffect, useState } from "react";

import { flushStoreSettings, pullStoreSettings, saveStoreSettings } from "@/lib/settings/rpc";
import { readStoreSettings, SETTINGS_EVENT } from "@/lib/settings/storage";
import type { StoreSettings } from "@/lib/settings/types";

const FLUSH_MS = 8_000;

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
        if (alive) {
          setError("تعذر تحميل الإعدادات من السحابة. تُعرض النسخة المحلية.");
        }
      })
      .finally(() => {
        if (alive) {
          setLoading(false);
        }
      });
    const onLocal = () => setSettings(readStoreSettings());
    window.addEventListener(SETTINGS_EVENT, onLocal);
    const timer = window.setInterval(() => {
      if (navigator.onLine !== false) {
        void flushStoreSettings();
      }
    }, FLUSH_MS);
    const onOnline = () => {
      void flushStoreSettings().then(setSettings);
    };
    window.addEventListener("online", onOnline);
    return () => {
      alive = false;
      window.removeEventListener(SETTINGS_EVENT, onLocal);
      window.removeEventListener("online", onOnline);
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
    setNotice("حُفظت الإعدادات محلياً وستتم مزامنتها تلقائياً.");
    return true;
  }, []);

  return { settings, loading, error, notice, setError, setNotice, save, refresh };
}
