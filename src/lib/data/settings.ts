import type { AppDb } from "@/lib/data/db";
import { afterSuccessfulMutation } from "@/lib/data/mutate";
import type { StoreSettings } from "@/types/database";

export type LiveStoreSettings = {
  store_name: string;
  logo_url: string | null;
  currency_code: string;
  locale: string;
  timezone: string;
  phone: string | null;
  address: string | null;
  tax_rate: number;
  receipt_header: string | null;
  receipt_footer: string | null;
};

export const DEFAULT_STORE_SETTINGS: LiveStoreSettings = {
  store_name: "متجر المنظومة",
  logo_url: null,
  currency_code: "LYD",
  locale: "ar-LY",
  timezone: "Africa/Tripoli",
  phone: null,
  address: null,
  tax_rate: 0,
  receipt_header: null,
  receipt_footer: null,
};

function asTaxRate(value: string | number | null | undefined): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }

  return 0;
}

export async function loadStoreSettings(db: AppDb): Promise<LiveStoreSettings> {
  const full = await db
    .from("store_settings")
    .select(
      "store_name, logo_url, currency_code, locale, timezone, phone, address, tax_rate, receipt_header, receipt_footer",
    )
    .eq("id", true)
    .maybeSingle();

  if (!full.error && full.data) {
    return {
      store_name: full.data.store_name || DEFAULT_STORE_SETTINGS.store_name,
      logo_url: full.data.logo_url,
      currency_code: full.data.currency_code || DEFAULT_STORE_SETTINGS.currency_code,
      locale: full.data.locale || DEFAULT_STORE_SETTINGS.locale,
      timezone: full.data.timezone || DEFAULT_STORE_SETTINGS.timezone,
      phone: full.data.phone,
      address: full.data.address,
      tax_rate: asTaxRate(full.data.tax_rate),
      receipt_header: full.data.receipt_header,
      receipt_footer: full.data.receipt_footer,
    };
  }

  const fallback = await db
    .from("store_settings")
    .select("store_name, currency_code, locale, timezone, phone, address, receipt_footer")
    .eq("id", true)
    .maybeSingle();

  if (!fallback.error && fallback.data) {
    return {
      ...DEFAULT_STORE_SETTINGS,
      store_name: fallback.data.store_name || DEFAULT_STORE_SETTINGS.store_name,
      currency_code:
        fallback.data.currency_code || DEFAULT_STORE_SETTINGS.currency_code,
      locale: fallback.data.locale || DEFAULT_STORE_SETTINGS.locale,
      timezone: fallback.data.timezone || DEFAULT_STORE_SETTINGS.timezone,
      phone: fallback.data.phone,
      address: fallback.data.address,
      receipt_footer: fallback.data.receipt_footer,
    };
  }

  return DEFAULT_STORE_SETTINGS;
}

export type StoreSettingsUpdate = Partial<
  Pick<
    StoreSettings,
    | "store_name"
    | "logo_url"
    | "phone"
    | "address"
    | "currency_code"
    | "locale"
    | "timezone"
    | "tax_rate"
    | "receipt_header"
    | "receipt_footer"
  >
>;

export async function updateStoreSettings(
  db: AppDb,
  payload: StoreSettingsUpdate,
): Promise<{ error: string | null }> {
  const name = payload.store_name?.trim();
  if (payload.store_name !== undefined && !name) {
    return { error: "أدخل اسم المتجر." };
  }

  if (
    payload.currency_code !== undefined &&
    !/^[A-Z]{3}$/.test(payload.currency_code)
  ) {
    return { error: "رمز العملة يجب أن يكون ثلاثة أحرف لاتينية." };
  }

  if (
    payload.tax_rate !== undefined &&
    (!Number.isFinite(payload.tax_rate) || payload.tax_rate < 0 || payload.tax_rate > 1)
  ) {
    return { error: "نسبة الضريبة يجب أن تكون بين 0 و 1." };
  }

  const { error } = await db
    .from("store_settings")
    .update({
      ...payload,
      store_name: name ?? payload.store_name,
    })
    .eq("id", true);

  if (error) {
    return { error: "تعذر حفظ إعدادات المتجر." };
  }

  await afterSuccessfulMutation("update_settings");
  return { error: null };
}
