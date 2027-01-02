import { createClient } from "@/lib/supabase/client";

export async function invokePayloadRpc(name: string, payload: Record<string, unknown>, named?: Record<string, unknown>) {
  const client = createClient();
  if (named) {
    const first = await client.rpc(name, named);
    if (!first.error) {
      return first;
    }
  }
  const withPayload = await client.rpc(name, { p_payload: payload });
  if (!withPayload.error) {
    return withPayload;
  }
  return client.rpc(name, { payload });
}
