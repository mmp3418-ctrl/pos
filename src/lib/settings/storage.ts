import { writeBranding } from "@/lib/branding";
import { defaultStoreSettings } from "@/lib/settings/defaults";
import { mapStoreSettingsRow, mergeSettings } from "@/lib/settings/map";
import type { StoreSettings } from "@/lib/settings/types";

export const SETTINGS_STORAGE_KEY = "manzuma.store-settings.v1";
export const SETTINGS_EVENT = "manzuma.store-settings-changed";

export function readStoreSettings(): StoreSettings {
  if (typeof window === "undefined") {
    return defaultStoreSettings();
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return defaultStoreSettings();
    }
    return mapStoreSettingsRow(JSON.parse(raw), defaultStoreSettings());
  } catch (error) {
    console.warn("store settings could not be read", error);
    return defaultStoreSettings();
  }
}

export function writeStoreSettings(next: StoreSettings): StoreSettings {
  const settings = mergeSettings(defaultStoreSettings(), { ...next, updated_at: next.updated_at || new Date().toISOString() });
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
      window.dispatchEvent(new Event(SETTINGS_EVENT));
    } catch (error) {
      console.warn("store settings could not be saved", error);
    }
  }
  writeBranding({ store_name: settings.organization.store_name, setup_completed: true });
  return settings;
}
