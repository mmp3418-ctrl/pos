let timer: number | null = null;

export function scheduleFlush(delayMs = 0): void {
  if (typeof window === "undefined" || navigator.onLine === false) {
    return;
  }
  if (timer) {
    window.clearTimeout(timer);
    timer = null;
  }
  const run = () => {
    timer = null;
    void import("@/lib/sync/engine")
      .then((mod) => mod.flushAllPending())
      .catch((error) => {
        console.warn("scheduled flush failed", error instanceof Error ? error.name : "unknown");
      });
  };
  if (delayMs <= 0) {
    run();
    return;
  }
  timer = window.setTimeout(run, delayMs);
}
