export const STORE_LOCAL_EMAIL_DOMAIN = "store.local";

export function normalizeLoginIdentifier(raw: string): string {
  const value = raw.trim().toLowerCase();

  if (!value) {
    return "";
  }

  if (value.includes("@")) {
    return value;
  }

  return `${value}@${STORE_LOCAL_EMAIL_DOMAIN}`;
}

export function getHomePathForRole(role: "admin" | "cashier"): string {
  return role === "cashier" ? "/pos" : "/";
}

export function getRoleLabel(role: "admin" | "cashier"): string {
  return role === "admin" ? "مدير" : "كاشير";
}
