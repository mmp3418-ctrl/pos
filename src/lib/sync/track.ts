import { completeOp, enqueueOp, saveOutboxOp } from "@/lib/sync/outbox";
import type { SyncOperation } from "@/lib/sync/kind";
import { recordSyncOp } from "@/lib/sync/record";
import { scheduleFlush } from "@/lib/sync/schedule";
import type { SyncKind } from "@/lib/sync/types";

const inflight = new Map<string, Promise<unknown>>();

export function isOpInflight(opKey: string): boolean {
  return inflight.has(opKey);
}

export async function withOutbox<T>(
  kind: SyncKind,
  entityId: string,
  run: () => Promise<T>,
  ok: (result: T) => boolean,
  opKey?: string,
  meta?: { payload?: Record<string, unknown> | null; operation?: SyncOperation },
): Promise<T> {
  const op = await enqueueOp(kind, entityId, opKey, meta);
  const current = inflight.get(op.op_key) as Promise<T> | undefined;
  if (current) {
    return current;
  }
  const job = (async () => {
    try {
      const result = await run();
      if (ok(result)) {
        await completeOp(op.op_key);
        await recordSyncOp(op);
        return result;
      }
      await saveOutboxOp({
        ...op,
        attempts: op.attempts + 1,
        status: "failed",
        last_error: "تعذر الدفع إلى السحابة. ستتم إعادة المحاولة تلقائياً.",
      });
      scheduleFlush(1_200);
      return result;
    } catch (error) {
      console.warn("outbox run failed", error instanceof Error ? error.name : "unknown");
      await saveOutboxOp({
        ...op,
        attempts: op.attempts + 1,
        status: "failed",
        last_error: "تعذر الدفع إلى السحابة. ستتم إعادة المحاولة تلقائياً.",
      });
      scheduleFlush(1_200);
      throw error;
    }
  })();
  inflight.set(op.op_key, job);
  try {
    return await job;
  } finally {
    inflight.delete(op.op_key);
  }
}
