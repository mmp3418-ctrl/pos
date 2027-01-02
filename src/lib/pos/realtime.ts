import { createClient } from "@/lib/supabase/client";

const TABLES = ["products", "sales", "held_invoices", "returns", "expenses"] as const;

export function subscribePosRealtime(onChange: (table: (typeof TABLES)[number]) => void): () => void {
  const supabase = createClient();
  const channels = TABLES.map((table) => {
    const channel = supabase.channel(`pos-live-${table}`);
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
