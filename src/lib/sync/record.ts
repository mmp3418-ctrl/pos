import { invokePayloadRpc } from "@/lib/ops/rpc";
import { readDeviceId } from "@/lib/sync/device";
import { KIND_TABLE, defaultOperation } from "@/lib/sync/kind";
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
  const payload = op.payload ?? {
    id: op.entity_id,
    kind: op.kind,
    op_key: op.op_key,
  };
  const body = {
    client_op_id: op.client_op_id || op.op_key,
    table_name: op.table_name || KIND_TABLE[op.kind],
    operation: op.operation || defaultOperation(op.kind),
    payload,
    device_id: op.device_id || readDeviceId(),
    op_key: op.op_key,
    kind: op.kind,
    entity_id: op.entity_id,
  };
  try {
    const result = await invokePayloadRpc("pos_record_sync_op", body, {
      p_client_op_id: body.client_op_id,
      p_table_name: body.table_name,
      p_operation: body.operation,
      p_payload: payload,
      p_device_id: body.device_id,
      p_op_key: body.op_key,
      p_kind: body.kind,
      p_entity_id: body.entity_id,
    });
    if (result.error && !isMissingRpc(result.error)) {
      console.warn("pos_record_sync_op failed", result.error.code ?? "unknown");
    }
  } catch (error) {
    console.warn("pos_record_sync_op unavailable", error instanceof Error ? error.name : "unknown");
  }
}
