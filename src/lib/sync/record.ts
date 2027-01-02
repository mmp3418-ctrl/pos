import { invokePayloadRpc } from "@/lib/ops/rpc";
import type { OutboxOp } from "@/lib/sync/types";

function isMissingRpc(error: { message?: string; code?: string } | null): boolean {
  if (!error) {
    return false;
  }
  if (error.code === "PGRST202") {
    return true;
  }
  const message = error.message?.toLowerCase() ?? "";
  return message.includes("could not find the function") && message.includes("pos_record_sync_op");
}

export async function recordSyncOp(op: OutboxOp): Promise<void> {
  const payload = {
    op_key: op.op_key,
    kind: op.kind,
    entity_id: op.entity_id,
    created_at: op.created_at,
  };
  try {
    const result = await invokePayloadRpc("pos_record_sync_op", payload, {
      p_op_key: payload.op_key,
      p_kind: payload.kind,
      p_entity_id: payload.entity_id,
      p_payload: payload,
    });
    if (result.error && !isMissingRpc(result.error)) {
      console.warn("pos_record_sync_op failed", result.error.code ?? "unknown");
    }
  } catch (error) {
    console.warn("pos_record_sync_op unavailable", error instanceof Error ? error.name : "unknown");
  }
}
