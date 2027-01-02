import { createClient } from "@/lib/supabase/client";

const TABLES = ["products", "sales", "held_invoices", "returns", "expenses", "store_settings", "pos_users"] as const;
const DEBOUNCE_MS = 280;

const channelState: Record<string, string> = {};

export function getRealtimeChannelState(): Record<string, string> {
  const paused = typeof navigator !== "undefined" && navigator.onLine === false;
  return Object.fromEntries(
    TABLES.map((table) => [table, paused ? channelState[table] || "paused-offline" : channelState[table] || "idle"]),
  );
}

export function subscribePosRealtime(
  onChange: (table: (typeof TABLES)[number]) => void,
  source = `src-${Math.random().toString(36).slice(2)}`,
): () => void {
  const supabase = createClient();
  const timers = new Map<string, number>();
  let channels: ReturnType<typeof supabase.channel>[] = [];
  let stopped = false;

  function clearTimers() {
    for (const timer of timers.values()) {
      window.clearTimeout(timer);
    }
    timers.clear();
  }

  function dropChannels() {
    for (const channel of channels) {
      void supabase.removeChannel(channel);
    }
    channels = [];
  }

  function attach() {
    if (stopped || (typeof navigator !== "undefined" && navigator.onLine === false)) {
      return;
    }
    dropChannels();
    channels = TABLES.map((table) => {
      const channel = supabase.channel(`pos-live-${source}-${table}`);
      channel.on("postgres_changes", { event: "*", schema: "public", table }, () => {
        const current = timers.get(table);
        if (current) {
          window.clearTimeout(current);
        }
        timers.set(
          table,
          window.setTimeout(() => {
            timers.delete(table);
            onChange(table);
          }, DEBOUNCE_MS),
        );
      });
      channel.subscribe((status) => {
        channelState[table] = status;
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.warn("pos realtime unavailable", table);
        }
      });
      return channel;
    });
  }

  function onOnline() {
    attach();
  }

  function onOffline() {
    for (const table of TABLES) {
      channelState[table] = "paused-offline";
    }
    clearTimers();
    dropChannels();
  }

  attach();
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);

  return () => {
    stopped = true;
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
    clearTimers();
    dropChannels();
  };
}
