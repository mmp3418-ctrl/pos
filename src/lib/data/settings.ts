import type { AppDb } from "@/lib/data/db";
import { afterSuccessfulMutation } from "@/lib/data/mutate";
import {
  DEFAULT_ENABLED_ROUTES,
  resolveEnabledRoutes,
  type EnabledRoutes,
} from "@/lib/settings/enabled-routes";
import {
  DEFAULT_STORE_OPTIONS,
  OPTION_COLUMN_ALIASES,
  STORE_OPTION_KEYS,
  loadLocalOverrides,
  normalizeStoreOptions,
  saveLocalOverrides,
  validateStoreOptions,
  withOptionAliases,
  type LocalStoreOptions,
  type StoreOptions,
} from "@/lib/settings/options";
import {
  loadLocalSetupFlag,
  parseSetupFlag,
  resolveSetupCompleted,
  resolveUntrackedSetup,
} from "@/lib/setup/state";
import {
  DEFAULT_COLOR_MODE,
  DEFAULT_STORE_THEME,
  isAccentHex,
  isColorMode,
  type ColorMode,
  isThemePalette,
  parseStoreTheme,
  resolveStoreTheme,
  type ThemePalette,
} from "@/lib/settings/theme";

export type DiscountMode = "percent" | "amount";

export type LiveStoreSettings = StoreOptions & {
  setup_completed: boolean;
  setup_tracked: boolean;
  color_mode: ColorMode;
  id: string | boolean;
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
  auto_print_receipt: boolean;
  default_discount_type: DiscountMode;
  low_stock_threshold: number;
  barcode_prefix: string;
  invoice_prefix: string;
  invoice_header: string | null;
  invoice_footer: string | null;
  show_discount_on_invoice: boolean;
  show_tax_on_invoice: boolean;
  session_lock_minutes: number;
  enabled_routes: EnabledRoutes;
  theme_palette: ThemePalette;
  theme_accent: string;
};

export const DEFAULT_STORE_SETTINGS: LiveStoreSettings = {
  ...DEFAULT_STORE_OPTIONS,
  setup_completed: true,
  setup_tracked: false,
  color_mode: DEFAULT_COLOR_MODE,
  id: true,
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
  auto_print_receipt: true,
  default_discount_type: "amount",
  low_stock_threshold: 5,
  barcode_prefix: "200",
  invoice_prefix: "INV-",
  invoice_header: null,
  invoice_footer: null,
  show_discount_on_invoice: true,
  show_tax_on_invoice: false,
  session_lock_minutes: 0,
  enabled_routes: DEFAULT_ENABLED_ROUTES,
  theme_palette: DEFAULT_STORE_THEME.theme_palette,
  theme_accent: DEFAULT_STORE_THEME.theme_accent,
};

function asString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function asNumber(value: unknown, fallback: number): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  return fallback;
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asDiscountMode(value: unknown): DiscountMode {
  return value === "percent" || value === "percentage" ? "percent" : "amount";
}

/** Fills fields that older cached settings do not carry. */
export function withSettingsDefaults(settings: LiveStoreSettings): LiveStoreSettings {
  return {
    ...DEFAULT_STORE_SETTINGS,
    ...settings,
    ...normalizeStoreOptions(settings),
    color_mode: isColorMode(settings.color_mode) ? settings.color_mode : DEFAULT_COLOR_MODE,
  };
}

function mapSettingsRow(row: Record<string, unknown>): LiveStoreSettings {
  // Only migration 018 adds this column, together with the setup functions.
  const tracked =
    parseSetupFlag(row.setup_completed) !== null && "setup_recreate_admin" in row;
  const overrides = tracked ? {} : loadLocalOverrides();
  const rawTaxRate = asNumber(row.tax_rate, 0);
  const storedTaxRate = rawTaxRate > 1 ? rawTaxRate / 100 : rawTaxRate;
  const taxRate = asNumber(overrides.options?.tax_rate, storedTaxRate);
  const showTax = asBoolean(
    overrides.options?.show_tax_on_invoice,
    asBoolean(row.show_tax_on_invoice, false),
  );
  // Local overrides hold only the values the database refused to store.
  const options = normalizeStoreOptions(
    overrides.options,
    normalizeStoreOptions(withOptionAliases(row), {
      ...DEFAULT_STORE_OPTIONS,
      tax_enabled: taxRate > 0 && showTax,
    }),
  );

  return {
    ...options,
    setup_completed: tracked
      ? resolveSetupCompleted(row.setup_completed, null)
      : resolveUntrackedSetup(row.setup_completed, loadLocalSetupFlag()),
    setup_tracked: tracked,
    color_mode: isColorMode(row.color_mode) ? row.color_mode : DEFAULT_COLOR_MODE,
    id: typeof row.id === "string" || typeof row.id === "boolean" ? row.id : true,
    store_name:
      asString(row.store_name)?.trim() ||
      asString(row.name)?.trim() ||
      DEFAULT_STORE_SETTINGS.store_name,
    logo_url: asString(row.logo_url),
    currency_code:
      asString(row.currency_code)?.trim() ||
      asString(row.currency)?.trim() ||
      DEFAULT_STORE_SETTINGS.currency_code,
    locale: asString(row.locale)?.trim() || DEFAULT_STORE_SETTINGS.locale,
    timezone: asString(row.timezone)?.trim() || DEFAULT_STORE_SETTINGS.timezone,
    phone: asString(row.phone),
    address: asString(row.address),
    tax_rate: taxRate,
    receipt_header: asString(row.receipt_header),
    receipt_footer: asString(row.receipt_footer),
    auto_print_receipt: asBoolean(row.auto_print_receipt, true),
    default_discount_type: asDiscountMode(row.default_discount_type),
    low_stock_threshold: asNumber(row.low_stock_threshold, 5),
    barcode_prefix: asString(row.barcode_prefix)?.trim() || "200",
    invoice_prefix: asString(row.invoice_prefix)?.trim() || "INV-",
    invoice_header: asString(row.invoice_header),
    invoice_footer: asString(row.invoice_footer),
    show_discount_on_invoice: asBoolean(row.show_discount_on_invoice, true),
    show_tax_on_invoice: showTax,
    session_lock_minutes: Math.max(0, Math.floor(asNumber(row.session_lock_minutes, 0))),
    enabled_routes: resolveEnabledRoutes(row.enabled_routes),
    ...resolveStoreTheme(row.theme_palette, row.theme_accent),
    ...overrides.identity,
  };
}

export async function loadStoreSettings(db: AppDb): Promise<LiveStoreSettings> {
  const result = await db.from("store_settings").select("*").limit(1).maybeSingle();

  if (!result.error && result.data) {
    return mapSettingsRow(result.data as unknown as Record<string, unknown>);
  }

  const overrides = loadLocalOverrides();
  return {
    ...DEFAULT_STORE_SETTINGS,
    ...normalizeStoreOptions(overrides.options),
    ...overrides.identity,
    tax_rate: asNumber(overrides.options?.tax_rate, 0),
    show_tax_on_invoice: asBoolean(overrides.options?.show_tax_on_invoice, false),
    setup_completed: resolveSetupCompleted(undefined, loadLocalSetupFlag()),
    enabled_routes: resolveEnabledRoutes(undefined),
    ...resolveStoreTheme(undefined, undefined),
  };
}

type Row = Record<string, unknown>;

async function readSettingsRow(db: AppDb): Promise<Row | null> {
  const result = await db.from("store_settings").select("*").limit(1).maybeSingle();
  return result.error || !result.data ? null : (result.data as unknown as Row);
}

/** Returns null when the database cannot be read. */
export async function loadFreshStoreSettings(db: AppDb): Promise<LiveStoreSettings | null> {
  const row = await readSettingsRow(db);
  return row ? mapSettingsRow(row) : null;
}

/** Writes only columns that exist and reports whether a row actually changed. */
export async function writeSettingsColumns(db: AppDb, values: Row): Promise<string[]> {
  const row = await readSettingsRow(db);
  if (!row) {
    return [];
  }

  const payload: Row = {};
  const keys: string[] = [];
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) {
      continue;
    }
    const column: string | undefined = key in row ? key : OPTION_COLUMN_ALIASES[key];
    if (column && column in row) {
      payload[column] = column === "business_category" ? (value ?? "") : value;
      keys.push(key);
    }
  }
  if (typeof values.store_name === "string" && "name" in row) {
    payload.name = values.store_name;
    keys.push("name");
  }
  if (typeof values.currency_code === "string" && "currency" in row) {
    payload.currency = values.currency_code;
    keys.push("currency");
  }

  if (keys.length === 0) {
    return [];
  }

  const { data, error } = await db
    .from("store_settings")
    .update(payload as never)
    .eq("id", row.id as string)
    .select("id");

  if (error) {
    console.warn("store settings update rejected", error.code);
    return [];
  }
  return data && data.length > 0 ? keys : [];
}

export async function saveStoreOptions(
  db: AppDb,
  options: LocalStoreOptions,
): Promise<{ error: string | null; storedLocally: boolean }> {
  const invalid = validateStoreOptions(options);
  if (invalid) {
    return { error: invalid, storedLocally: false };
  }
  if (
    options.tax_rate !== undefined &&
    (!Number.isFinite(options.tax_rate) || options.tax_rate < 0 || options.tax_rate > 1)
  ) {
    return { error: "نسبة الضريبة يجب أن تكون بين 0 و 100%.", storedLocally: false };
  }

  const values = { ...options };
  if (values.business_activity !== undefined) {
    values.business_activity = values.business_activity?.trim() || null;
  }

  let written = await writeSettingsColumns(db, values);
  if (written.length === 0 && Object.keys(values).length > 1) {
    // One rejected column must not push every other option to local storage.
    const row = await readSettingsRow(db);
    const known = Object.entries(values).filter(
      ([key]) => row && (key in row || OPTION_COLUMN_ALIASES[key] in row),
    );
    if (known.length > 1 && known.length < Object.keys(values).length) {
      for (const [key, value] of known) {
        written = [...written, ...(await writeSettingsColumns(db, { [key]: value }))];
      }
    }
  }
  const missing = Object.fromEntries(
    Object.entries(values).filter(([key]) => !written.includes(key)),
  );
  const remaining: Row = { ...loadLocalOverrides().options };
  for (const key of written) {
    delete remaining[key];
  }
  Object.assign(remaining, missing);

  const storedLocally = Object.keys(missing).length > 0;
  const saved = saveLocalOverrides({
    options: Object.keys(remaining).length > 0 ? remaining : undefined,
  });
  if (storedLocally && !saved) {
    return { error: "تعذر حفظ الخيارات على هذا الجهاز.", storedLocally };
  }

  await afterSuccessfulMutation("update_settings");
  return { error: null, storedLocally };
}

export function pickStoreOptions(settings: StoreOptions): StoreOptions {
  return Object.fromEntries(STORE_OPTION_KEYS.map((key) => [key, settings[key]])) as StoreOptions;
}

export type StoreSettingsUpdate = {
  store_name?: string;
  logo_url?: string | null;
  phone?: string | null;
  address?: string | null;
  currency_code?: string;
  locale?: string;
  timezone?: string;
  tax_rate?: number;
  receipt_header?: string | null;
  receipt_footer?: string | null;
  auto_print_receipt?: boolean;
  default_discount_type?: DiscountMode;
  low_stock_threshold?: number;
  barcode_prefix?: string;
  invoice_prefix?: string;
  invoice_header?: string | null;
  invoice_footer?: string | null;
  show_discount_on_invoice?: boolean;
  show_tax_on_invoice?: boolean;
  session_lock_minutes?: number;
  enabled_routes?: EnabledRoutes;
  theme_palette?: ThemePalette;
  theme_accent?: string;
};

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

  if (
    payload.low_stock_threshold !== undefined &&
    (!Number.isFinite(payload.low_stock_threshold) || payload.low_stock_threshold < 0)
  ) {
    return { error: "حد المخزون المنخفض يجب أن يكون صفرًا أو أكثر." };
  }

  if (
    payload.barcode_prefix !== undefined &&
    !/^[0-9A-Z]{1,8}$/.test(payload.barcode_prefix)
  ) {
    return { error: "بادئة الباركود يجب أن تكون أرقامًا أو حروفًا لاتينية قصيرة." };
  }

  if (
    payload.invoice_prefix !== undefined &&
    !/^[A-Z0-9-]{1,12}$/.test(payload.invoice_prefix)
  ) {
    return { error: "بادئة رقم الفاتورة يجب أن تكون حروفًا أو أرقامًا قصيرة." };
  }

  if (
    payload.session_lock_minutes !== undefined &&
    (!Number.isFinite(payload.session_lock_minutes) ||
      payload.session_lock_minutes < 0 ||
      payload.session_lock_minutes > 240)
  ) {
    return { error: "مهلة قفل الشاشة يجب أن تكون بين 0 و 240 دقيقة." };
  }

  if (payload.theme_palette !== undefined && !isThemePalette(payload.theme_palette)) {
    return { error: "اختر لون واجهة صالحًا." };
  }

  if (
    payload.theme_palette === "custom" &&
    payload.theme_accent !== undefined &&
    !isAccentHex(payload.theme_accent)
  ) {
    return { error: "أدخل لونًا مخصصًا بصيغة #RRGGBB." };
  }

  const current = await loadStoreSettings(db);

  if (payload.theme_palette !== undefined || payload.theme_accent !== undefined) {
    const theme = parseStoreTheme(
      payload.theme_palette ?? current.theme_palette,
      payload.theme_accent ?? current.theme_accent,
    );
    const written = await writeSettingsColumns(db, theme);
    if (written.length === 0) {
      return { error: "تعذر حفظ لون الواجهة في القاعدة." };
    }
    await afterSuccessfulMutation("update_settings");
    return { error: null };
  }

  const livePayload: Record<string, unknown> = {};

  if (name) {
    livePayload.name = name;
    livePayload.store_name = name;
  }
  if (payload.logo_url !== undefined) livePayload.logo_url = payload.logo_url;
  if (payload.phone !== undefined) livePayload.phone = payload.phone;
  if (payload.address !== undefined) livePayload.address = payload.address;
  if (payload.currency_code) {
    livePayload.currency = payload.currency_code;
    livePayload.currency_code = payload.currency_code;
  }
  if (payload.locale !== undefined) livePayload.locale = payload.locale;
  if (payload.timezone !== undefined) livePayload.timezone = payload.timezone;
  if (payload.tax_rate !== undefined) livePayload.tax_rate = payload.tax_rate;
  if (payload.receipt_header !== undefined) {
    livePayload.receipt_header = payload.receipt_header;
  }
  if (payload.receipt_footer !== undefined) {
    livePayload.receipt_footer = payload.receipt_footer;
  }
  if (payload.auto_print_receipt !== undefined) {
    livePayload.auto_print_receipt = payload.auto_print_receipt;
  }
  if (payload.default_discount_type !== undefined) {
    livePayload.default_discount_type = payload.default_discount_type;
  }
  if (payload.low_stock_threshold !== undefined) {
    livePayload.low_stock_threshold = payload.low_stock_threshold;
  }
  if (payload.barcode_prefix !== undefined) {
    livePayload.barcode_prefix = payload.barcode_prefix;
  }
  if (payload.invoice_prefix !== undefined) {
    livePayload.invoice_prefix = payload.invoice_prefix;
  }
  if (payload.invoice_header !== undefined) {
    livePayload.invoice_header = payload.invoice_header;
  }
  if (payload.invoice_footer !== undefined) {
    livePayload.invoice_footer = payload.invoice_footer;
  }
  if (payload.show_discount_on_invoice !== undefined) {
    livePayload.show_discount_on_invoice = payload.show_discount_on_invoice;
  }
  if (payload.show_tax_on_invoice !== undefined) {
    livePayload.show_tax_on_invoice = payload.show_tax_on_invoice;
  }
  if (payload.session_lock_minutes !== undefined) {
    livePayload.session_lock_minutes = payload.session_lock_minutes;
  }
  if (payload.enabled_routes !== undefined) {
    livePayload.enabled_routes = payload.enabled_routes;
  }

  const attempts: Array<Record<string, unknown>> = [
    livePayload,
    Object.fromEntries(
      Object.entries(livePayload).filter(([key]) => key !== "name" && key !== "currency"),
    ),
    {
      name: name ?? current.store_name,
      logo_url: payload.logo_url ?? current.logo_url,
      phone: payload.phone ?? current.phone,
      address: payload.address ?? current.address,
      currency: payload.currency_code ?? current.currency_code,
      receipt_footer: payload.receipt_footer ?? current.receipt_footer,
      auto_print_receipt:
        payload.auto_print_receipt ?? current.auto_print_receipt,
      default_discount_type:
        payload.default_discount_type ?? current.default_discount_type,
      low_stock_threshold:
        payload.low_stock_threshold ?? current.low_stock_threshold,
      barcode_prefix: payload.barcode_prefix ?? current.barcode_prefix,
      invoice_prefix: payload.invoice_prefix ?? current.invoice_prefix,
      invoice_footer: payload.invoice_footer ?? current.invoice_footer,
      show_discount_on_invoice:
        payload.show_discount_on_invoice ?? current.show_discount_on_invoice,
      show_tax_on_invoice:
        payload.show_tax_on_invoice ?? current.show_tax_on_invoice,
    },
    {
      store_name: name ?? current.store_name,
      logo_url: payload.logo_url ?? current.logo_url,
      phone: payload.phone ?? current.phone,
      address: payload.address ?? current.address,
      currency_code: payload.currency_code ?? current.currency_code,
      locale: payload.locale ?? current.locale,
      timezone: payload.timezone ?? current.timezone,
      tax_rate: payload.tax_rate ?? current.tax_rate,
      receipt_header: payload.receipt_header ?? current.receipt_header,
      receipt_footer: payload.receipt_footer ?? current.receipt_footer,
    },
  ];

  let lastError: string | null = "تعذر حفظ إعدادات المتجر.";

  for (const attempt of attempts) {
    const query = db.from("store_settings").update(attempt as never);
    const { error } =
      typeof current.id === "string"
        ? await query.eq("id", current.id)
        : await query.eq("id", true);

    if (!error) {
      await afterSuccessfulMutation("update_settings");
      return { error: null };
    }

    lastError = error.message.includes("column")
      ? lastError
      : "تعذر حفظ إعدادات المتجر.";
  }

  return { error: lastError };
}
