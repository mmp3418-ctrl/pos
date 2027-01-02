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
    void import("@/lib/sync/engine").then((mod) => mod.flushAllPending());
  };
  if (delayMs <= 0) {
    run();
    return;
  }
  timer = window.setTimeout(run, delayMs);
}
