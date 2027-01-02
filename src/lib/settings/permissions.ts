export const PAGE_KEYS = ["pos", "products", "sales", "finance", "reports", "settings"] as const;

export type PageKey = (typeof PAGE_KEYS)[number];

export const PAGE_ITEMS: Array<{ key: PageKey; href: string; label: string }> = [
  { key: "pos", href: "/pos", label: "نقطة البيع" },
  { key: "products", href: "/products", label: "الأصناف والمخزون" },
  { key: "sales", href: "/sales", label: "المبيعات والمرتجعات" },
  { key: "finance", href: "/finance", label: "المصروفات" },
  { key: "reports", href: "/reports", label: "التقارير المالية" },
  { key: "settings", href: "/settings", label: "الإعدادات" },
];

export const DASHBOARD_HREF = "/";
export const DASHBOARD_LABEL = "لوحة التحكم";

export const ALL_PAGE_KEYS: PageKey[] = [...PAGE_KEYS];

export type StaffRole = "admin" | "cashier";

export function isPageKey(value: unknown): value is PageKey {
  return value === "pos" || value === "products" || value === "sales" || value === "finance" || value === "reports" || value === "settings";
}

export function defaultPermissionsForRole(role: StaffRole): PageKey[] {
  return role === "admin" ? [...ALL_PAGE_KEYS] : ["pos"];
}

export function normalizePermissions(value: unknown, role: StaffRole = "cashier"): PageKey[] {
  const collected = new Set<PageKey>();
  if (Array.isArray(value)) {
    for (const item of value) {
      if (isPageKey(item)) {
        collected.add(item);
      }
    }
  } else if (value && typeof value === "object") {
    for (const [key, enabled] of Object.entries(value as Record<string, unknown>)) {
      if (isPageKey(key) && enabled !== false && enabled !== 0 && enabled !== "false") {
        collected.add(key);
      }
    }
  }
  if (collected.size === 0) {
    return defaultPermissionsForRole(role);
  }
  return PAGE_KEYS.filter((key) => collected.has(key));
}

export function permissionMap(keys: readonly PageKey[]): Record<PageKey, boolean> {
  return {
    pos: keys.includes("pos"),
    products: keys.includes("products"),
    sales: keys.includes("sales"),
    finance: keys.includes("finance"),
    reports: keys.includes("reports"),
    settings: keys.includes("settings"),
  };
}

export function canAccessPage(permissions: readonly PageKey[] | null | undefined, page: PageKey, role: StaffRole = "cashier"): boolean {
  const allowed = permissions && permissions.length > 0 ? permissions : defaultPermissionsForRole(role);
  return allowed.includes(page);
}

export function firstAllowedHref(permissions: readonly PageKey[] | null | undefined, role: StaffRole = "cashier"): string {
  const allowed = permissions && permissions.length > 0 ? permissions : defaultPermissionsForRole(role);
  const match = PAGE_ITEMS.find((item) => allowed.includes(item.key));
  return match?.href ?? "/login";
}

export function hrefToPage(pathname: string): PageKey | null {
  const match = PAGE_ITEMS.find((item) => item.href === pathname);
  return match?.key ?? null;
}
