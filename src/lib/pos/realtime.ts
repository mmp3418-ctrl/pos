import { createClient } from "@/lib/supabase/client";

const TABLES = ["products", "sales", "held_invoices", "returns", "expenses", "store_settings"] as const;

export function subscribePosRealtime(
  onChange: (table: (typeof TABLES)[number]) => void,
  source = `src-${Math.random().toString(36).slice(2)}`,
): () => void {
  const supabase = createClient();
  const channels = TABLES.map((table) => {
    const channel = supabase.channel(`pos-live-${source}-${table}`);
    channel.on("postgres_changes", { event: "*", schema: "public", table }, () => onChange(table));
    channel.subscribe((status) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("pos realtime unavailable", table);
      }
    });
    return channel;
  });

  return () => {
    for (const channel of channels) {
      void supabase.removeChannel(channel);
    }
  };
}
