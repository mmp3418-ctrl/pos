"use client";

import { useEffect, useState } from "react";

import { pendingOutboxCount } from "@/lib/sync/outbox";

export function ConnectionPill() {
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    function syncOnline() {
      setOnline(navigator.onLine !== false);
    }
    async function syncQueue() {
      try {
        setPending(await pendingOutboxCount());
      } catch (error) {
        console.warn("connection pill queue read failed", error instanceof Error ? error.name : "unknown");
      }
    }
    syncOnline();
    void syncQueue();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    window.addEventListener("focus", syncQueue);
    const timer = window.setInterval(() => {
      void syncQueue();
    }, 4_000);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
      window.removeEventListener("focus", syncQueue);
      window.clearInterval(timer);
    };
  }, []);

  const label = !online ? "دون اتصال" : pending > 0 ? `مزامنة ${pending}` : "متصل · مباشر";
  const tone = !online ? "badge-danger" : pending > 0 ? "badge-warning" : "badge-success";

  return (
    <span className={`status-badge ${tone}`} role="status">
      {label}
    </span>
  );
}
