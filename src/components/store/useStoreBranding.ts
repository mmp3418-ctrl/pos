"use client";

import { useEffect, useState } from "react";

import { BRANDING_EVENT, readBranding, type StoreBranding } from "@/lib/branding";

export function useStoreBranding(): StoreBranding {
  const [branding, setBranding] = useState<StoreBranding>(readBranding);

  useEffect(() => {
    const sync = () => setBranding(readBranding());
    sync();
    window.addEventListener(BRANDING_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(BRANDING_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return branding;
}
