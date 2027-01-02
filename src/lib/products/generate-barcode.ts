import { createClient } from "@/lib/supabase/client";
import { extractGeneratedBarcode, generateLocalEan13, normalizeBarcode } from "@/lib/products/barcode";

function isMissingRpc(error: { message?: string; code?: string } | null): boolean {
  if (!error) {
    return false;
  }
  if (error.code === "PGRST202") {
    return true;
  }
  const message = error.message?.toLowerCase() ?? "";
  return message.includes("could not find the function") && message.includes("pos_generate_barcode");
}

async function invokeGenerate(): Promise<string> {
  const client = createClient();
  const named = await client.rpc("pos_generate_barcode");
  if (!named.error) {
    return extractGeneratedBarcode(named.data);
  }
  const withPayload = await client.rpc("pos_generate_barcode", { p_payload: {} });
  if (!withPayload.error) {
    return extractGeneratedBarcode(withPayload.data);
  }
  if (isMissingRpc(named.error) || isMissingRpc(withPayload.error)) {
    return "";
  }
  const payload = await client.rpc("pos_generate_barcode", { payload: {} });
  if (payload.error) {
    if (isMissingRpc(payload.error)) {
      return "";
    }
    throw new Error(payload.error.message || "تعذر توليد الباركود.");
  }
  return extractGeneratedBarcode(payload.data);
}

export async function generateProductBarcode(used: Iterable<string> = []): Promise<{ code: string; via: "rpc" | "local" }> {
  const taken = new Set([...used].map(normalizeBarcode).filter(Boolean));
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  if (!offline) {
    try {
      const code = await Promise.race([
        invokeGenerate(),
        new Promise<string>((_, reject) => {
          const timer = typeof window === "undefined" ? setTimeout : window.setTimeout;
          timer(() => reject(new Error("timeout")), 2_000);
        }),
      ]);
      const generated = normalizeBarcode(code);
      if (generated && !taken.has(generated)) {
        return { code: generated, via: "rpc" };
      }
    } catch (error) {
      console.warn("pos_generate_barcode unavailable", error instanceof Error ? error.name : "unknown");
    }
  }
  return { code: generateLocalEan13(taken), via: "local" };
}
