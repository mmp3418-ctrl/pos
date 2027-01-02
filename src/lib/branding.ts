import { createClient } from "@/lib/supabase/client";
import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";

export { DEFAULT_STORE_NAME };
export const BRANDING_STORAGE_KEY = "manzuma.store-branding.v1";
export const SETUP_STORAGE_KEY = "manzuma.setup-status.v1";
export const BRANDING_EVENT = "manzuma.branding-changed";

export type StoreBranding = {
  store_name: string;
  setup_completed: boolean;
};

const PLACEHOLDER_STORE_NAMES = new Set(["متجر المنظومة", "منظومة المتجر", "المتجر", ""]);

const DEFAULT_BRANDING: StoreBranding = {
  store_name: DEFAULT_STORE_NAME,
  setup_completed: true,
};

export function resolveStoreName(value: string | null | undefined): string {
  const name = asText(value);
  return !name || PLACEHOLDER_STORE_NAMES.has(name) ? DEFAULT_STORE_NAME : name;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asCompleted(value: unknown): boolean | null {
  if (value === true || value === "true" || value === "t" || value === 1 || value === "1") {
    return true;
  }
  if (value === false || value === "false" || value === "f" || value === 0 || value === "0") {
    return false;
  }
  return null;
}

export function readBranding(): StoreBranding {
  if (typeof window === "undefined") {
    return DEFAULT_BRANDING;
  }
  try {
    const raw = window.localStorage.getItem(BRANDING_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<StoreBranding>) : null;
    return {
      store_name: resolveStoreName(parsed?.store_name),
      setup_completed: true,
    };
  } catch (error) {
    console.warn("store branding could not be read", error);
    return DEFAULT_BRANDING;
  }
}

export function writeBranding(next: Partial<StoreBranding>): StoreBranding {
  const current = readBranding();
  const branding: StoreBranding = {
    store_name: resolveStoreName(next.store_name || current.store_name),
    setup_completed: true,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(BRANDING_STORAGE_KEY, JSON.stringify(branding));
      window.localStorage.setItem(SETUP_STORAGE_KEY, JSON.stringify({ setup_completed: branding.setup_completed }));
      window.dispatchEvent(new Event(BRANDING_EVENT));
    } catch (error) {
      console.warn("store branding could not be saved", error);
    }
  }
  return branding;
}

export function isSetupCompleted(branding: StoreBranding = readBranding()): boolean {
  return branding.setup_completed === true;
}

export async function hydrateBranding(): Promise<StoreBranding> {
  const local = writeBranding(readBranding());
  try {
    const client = createClient();
    const result = await client
      .from("store_settings")
      .select("store_name, name, setup_completed")
      .limit(1)
      .maybeSingle();
    if (result.error) {
      const fallback = await client.from("store_settings").select("store_name, setup_completed").limit(1).maybeSingle();
      if (fallback.error || !fallback.data) {
        return local;
      }
      const completed = asCompleted((fallback.data as Record<string, unknown>).setup_completed);
      const name = resolveStoreName((fallback.data as Record<string, unknown>).store_name as string | undefined) || local.store_name;
      return writeBranding({
        store_name: name,
        setup_completed: completed === true || local.setup_completed || completed !== false,
      });
    }
    const row = (result.data ?? {}) as Record<string, unknown>;
    const completed = asCompleted(row.setup_completed);
    const name = resolveStoreName(asText(row.store_name) || asText(row.name)) || local.store_name;
    return writeBranding({
      store_name: name,
      setup_completed: completed === true || local.setup_completed || completed !== false,
    });
  } catch (error) {
    console.warn("store branding hydration failed", error);
    return local;
  }
}
