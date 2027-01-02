import { createClient } from "@/lib/supabase/client";

const TABLES = ["products", "sales", "held_invoices", "returns", "expenses", "store_settings"] as const;
const DEBOUNCE_MS = 280;

export function subscribePosRealtime(
  onChange: (table: (typeof TABLES)[number]) => void,
  source = `src-${Math.random().toString(36).slice(2)}`,
): () => void {
  const supabase = createClient();
  const timers = new Map<string, number>();
  const channels = TABLES.map((table) => {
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
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("pos realtime unavailable", table);
      }
    });
    return channel;
  });

  return () => {
    for (const timer of timers.values()) {
      window.clearTimeout(timer);
    }
    timers.clear();
    for (const channel of channels) {
      void supabase.removeChannel(channel);
    }
  };
}
