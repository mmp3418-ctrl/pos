"use client";

import { useEffect, useState } from "react";

import { pendingOutboxCount } from "@/lib/sync/outbox";
import { isSyncFlushing, subscribeSyncStatus, syncChipLabel } from "@/lib/sync/status";

export function ConnectionPill() {
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [flushing, setFlushing] = useState(false);

  useEffect(() => {
    function syncOnline() {
      setOnline(navigator.onLine !== false);
    }
    async function syncQueue() {
      try {
        setPending(await pendingOutboxCount());
        setFlushing(isSyncFlushing());
      } catch (error) {
        console.warn("connection pill queue read failed", error instanceof Error ? error.name : "unknown");
      }
    }
    syncOnline();
    void syncQueue();
    const stopStatus = subscribeSyncStatus(() => {
      void syncQueue();
    });
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    window.addEventListener("focus", syncQueue);
    document.addEventListener("visibilitychange", syncQueue);
    const timer = window.setInterval(() => {
      void syncQueue();
    }, 2_500);
    return () => {
      stopStatus();
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
      window.removeEventListener("focus", syncQueue);
      document.removeEventListener("visibilitychange", syncQueue);
      window.clearInterval(timer);
    };
  }, []);

  const chip = syncChipLabel(online, pending, flushing);
  if (!chip) {
    return null;
  }

  return (
    <span className={`connection-chip ${chip.tone}`} role="status">
      {chip.label}
    </span>
  );
}
