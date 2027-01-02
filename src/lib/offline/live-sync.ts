import { pullFromCloud } from "@/lib/offline/cloud-pull";
import { createSyncClient } from "@/lib/supabase/client";
import { emitSyncEvent } from "@/lib/sync/bus";

const LIVE_GROUPS: ReadonlyArray<readonly string[]> = [
  ["products", "sales"],
  ["sale_items"],
  ["sale_refunds", "sale_refund_items"],
  ["shifts", "expenses"],
  ["customers", "payments"],
  ["returns"],
  ["debts"],
];

const PULL_GAP_MS = 400;
const POLL_MS = 12_000;

/** Subscribes to store tables so Device B sees Device A changes without a button. */
export function subscribeLiveTables(): () => void {
  const supabase = createSyncClient();
  const channels: Array<ReturnType<typeof supabase.channel>> = [];
  let timer: number | null = null;
  let poll: number | null = null;
  let stopped = false;
  let pulling = false;

  const refresh = () => {
    if (stopped || pulling) {
      return;
    }
    if (timer) {
      window.clearTimeout(timer);
    }
    timer = window.setTimeout(() => {
      timer = null;
      pulling = true;
      emitSyncEvent("all");
      void pullFromCloud()
        .catch((error: unknown) => console.warn("live cloud pull failed", error))
        .finally(() => {
          pulling = false;
        });
    }, PULL_GAP_MS);
  };

  LIVE_GROUPS.forEach((tables, index) => {
    const channel = supabase.channel(`pos1-live-${index}-${Date.now()}`);
    for (const table of tables) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
    }
    channel.subscribe((status) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
        console.warn("live sync channel unavailable", tables.join(","));
      }
    });
    channels.push(channel);
  });

  poll = window.setInterval(refresh, POLL_MS);

  return () => {
    stopped = true;
    if (timer) {
      window.clearTimeout(timer);
    }
    if (poll) {
      window.clearInterval(poll);
    }
    for (const channel of channels) {
      void supabase.removeChannel(channel);
    }
  };
}
