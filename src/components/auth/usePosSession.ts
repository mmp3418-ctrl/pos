"use client";

import { useEffect, useState } from "react";

import { readSession, SESSION_EVENT, type PosSession } from "@/lib/auth/session";

export function usePosSession(): PosSession | null {
  const [session, setSession] = useState<PosSession | null>(() => (typeof window === "undefined" ? null : readSession()));

  useEffect(() => {
    function sync() {
      setSession(readSession());
    }
    sync();
    window.addEventListener(SESSION_EVENT, sync);
    return () => window.removeEventListener(SESSION_EVENT, sync);
  }, []);

  return session;
}
