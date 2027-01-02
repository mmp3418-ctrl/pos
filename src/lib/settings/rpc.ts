import { createClient } from "@/lib/supabase/client";
import { invokePayloadRpc } from "@/lib/ops/rpc";
import { rpcErrorMessage, rpcSucceeded, unwrapRpc } from "@/lib/auth/rpc-envelope";
import { mapStoreSettingsRow, settingsPayload } from "@/lib/settings/map";
import { readStoreSettings, writeStoreSettings } from "@/lib/settings/storage";
import type { StoreSettings } from "@/lib/settings/types";
import { bumpLastSyncedAt, readLastSyncedAt } from "@/lib/sync/cursor";
import { withOutbox } from "@/lib/sync/track";

function isMissingRpc(error: { message?: string; code?: string } | null, functionName: string): boolean {
  if (!error) {
    return false;
  }
  if (error.code === "PGRST202") {
    return true;
  }
  const message = error.message?.toLowerCase() ?? "";
  return message.includes("could not find the function") && message.includes(functionName.toLowerCase());
}

export async function pullStoreSettings(): Promise<StoreSettings> {
  const local = readStoreSettings();
  try {
    const client = createClient();
    const since = readLastSyncedAt("store_settings");
    let query = client.from("store_settings").select("*").limit(1);
    if (since) {
      query = query.gt("updated_at", since);
    }
    let result = await query.maybeSingle();
    if (result.error && since) {
      result = await client.from("store_settings").select("*").limit(1).maybeSingle();
    }
    if (result.error) {
      return local;
    }
    if (!result.data) {
      bumpLastSyncedAt("store_settings", [new Date().toISOString()]);
      return local;
    }
    const remote = mapStoreSettingsRow(result.data, local);
    const localTime = Date.parse(local.updated_at);
    const remoteTime = Date.parse(remote.updated_at);
    if (Number.isFinite(localTime) && Number.isFinite(remoteTime) && localTime > remoteTime) {
      bumpLastSyncedAt("store_settings", [local.updated_at]);
      return local;
    }
    const saved = writeStoreSettings(remote);
    bumpLastSyncedAt("store_settings", [saved.updated_at]);
    return saved;
  } catch (error) {
    console.warn("store settings pull failed", error);
    return local;
  }
}

function cafeUsbPayload(settings: StoreSettings) {
  const scanner = settings.hardware.barcode_scanner;
  return {
    device: scanner,
    scanner: scanner,
    scanner_mode: settings.hardware.scanner_mode,
    name: scanner.name,
    model: scanner.usb.productName || scanner.name,
    transport: scanner.transport,
    usb: scanner.usb,
    enabled: scanner.enabled,
  };
}

let cafeUsbRpcMissing = false;

async function registerCafeUsbHardware(settings: StoreSettings): Promise<{ ok: true } | { skipped: true } | { error: string }> {
  if (cafeUsbRpcMissing) {
    return { skipped: true };
  }
  const payload = cafeUsbPayload(settings);
  try {
    const result = await invokePayloadRpc("cafe_register_usb_hardware", payload, {
      p_payload: payload,
      p_device: payload.device,
      p_scanner: payload.scanner,
      p_scanner_mode: payload.scanner_mode,
      p_name: payload.name,
      p_transport: payload.transport,
    });
    if (result.error) {
      if (isMissingRpc(result.error, "cafe_register_usb_hardware")) {
        cafeUsbRpcMissing = true;
        return { skipped: true };
      }
      return { error: result.error.message || "تعذر تسجيل جهاز USB." };
    }
    const body = unwrapRpc(result.data);
    if (body && !rpcSucceeded(body)) {
      return { error: rpcErrorMessage(body, "تعذر تسجيل جهاز USB.") };
    }
    return { ok: true };
  } catch (error) {
    console.warn("cafe usb hardware register failed", error instanceof Error ? error.name : "unknown");
    return { error: "تعذر تسجيل جهاز USB. ستتم إعادة المحاولة تلقائياً." };
  }
}

export async function saveStoreSettings(next: StoreSettings, bumpTimestamp = true): Promise<{ settings: StoreSettings } | { error: string }> {
  const settings = writeStoreSettings(bumpTimestamp ? { ...next, updated_at: new Date().toISOString() } : next);
  const queuedPayload = settingsPayload(settings) as Record<string, unknown>;
  return withOutbox(
    "settings",
    "store",
    async () => {
      const payload = queuedPayload;
      try {
        const cafe = await registerCafeUsbHardware(settings);
        if ("error" in cafe) {
          return { error: cafe.error };
        }
        const result = await invokePayloadRpc("pos_save_settings", payload, {
          p_payload: payload,
          p_store_name: payload.store_name,
          p_phone: payload.phone,
          p_address: payload.address,
          p_tax_number: payload.tax_number,
          p_currency: payload.currency,
        });
        if (result.error) {
          if (isMissingRpc(result.error, "pos_save_settings")) {
            return { settings };
          }
          return { error: result.error.message || "تعذر مزامنة الإعدادات مع السحابة." };
        }
        const body = unwrapRpc(result.data);
        if (body && !rpcSucceeded(body)) {
          return { error: rpcErrorMessage(body, "تعذر حفظ الإعدادات.") };
        }
        return { settings: writeStoreSettings(mapStoreSettingsRow(body ?? payload, settings)) };
      } catch (error) {
        console.warn("store settings save failed", error instanceof Error ? error.name : "unknown");
        return { error: "تعذر حفظ الإعدادات. ستتم إعادة المحاولة تلقائياً." };
      }
    },
    (row) => !("error" in row),
    undefined,
    { operation: "upsert", payload: queuedPayload },
  );
}

let flushing = false;

export async function flushStoreSettings(): Promise<StoreSettings> {
  if (flushing) {
    return readStoreSettings();
  }
  flushing = true;
  try {
    const local = readStoreSettings();
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return local;
    }
    if (Date.parse(local.updated_at) <= 0) {
      return local;
    }
    const saved = await saveStoreSettings(local, false);
    if ("error" in saved) {
      return local;
    }
    return saved.settings;
  } finally {
    flushing = false;
  }
}

export function subscribeStoreSettingsRealtime(onChange: () => void): () => void {
  const supabase = createClient();
  const channel = supabase.channel("pos-live-store-settings");
  channel.on("postgres_changes", { event: "*", schema: "public", table: "store_settings" }, () => onChange());
  channel.subscribe((status) => {
    if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
      console.warn("store settings realtime unavailable");
    }
  });
  return () => {
    void supabase.removeChannel(channel);
  };
}
