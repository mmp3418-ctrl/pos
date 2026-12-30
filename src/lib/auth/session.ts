import { redirect } from "next/navigation";

import { getHomePathForRole } from "@/lib/auth/login-identifier";
import { loadOpenShift } from "@/lib/pos/shifts";
import { createClient } from "@/lib/supabase/server";
import type { Profile, Shift, StoreSettings, UserRole } from "@/types/database";

export type SessionProfile = Pick<
  Profile,
  "id" | "full_name" | "role" | "is_active"
>;

export type StoreBranding = Pick<
  StoreSettings,
  "store_name" | "logo_url" | "currency_code"
>;

export type DashboardSession = {
  profile: SessionProfile;
  store: StoreBranding;
  activeShift: Pick<Shift, "id" | "opened_at" | "status"> | null;
};

const DEFAULT_STORE: StoreBranding = {
  store_name: "متجر المنظومة",
  logo_url: null,
  currency_code: "LYD",
};

export async function getAuthenticatedProfile(): Promise<SessionProfile | null> {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (!userId || typeof userId !== "string") {
    return null;
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, full_name, role, is_active")
    .eq("id", userId)
    .maybeSingle();

  if (error || !profile) {
    return null;
  }

  return profile;
}

export async function requireAuthenticatedProfile(): Promise<SessionProfile> {
  const profile = await getAuthenticatedProfile();

  if (!profile) {
    redirect("/login");
  }

  if (!profile.is_active) {
    const supabase = await createClient();
    await supabase.auth.signOut();
    redirect("/login");
  }

  return profile;
}

export async function requireRole(allowed: UserRole[]): Promise<SessionProfile> {
  const profile = await requireAuthenticatedProfile();

  if (!allowed.includes(profile.role)) {
    redirect(getHomePathForRole(profile.role));
  }

  return profile;
}

async function getStoreBranding(): Promise<StoreBranding> {
  const supabase = await createClient();
  const withLogo = await supabase
    .from("store_settings")
    .select("store_name, logo_url, currency_code")
    .eq("id", true)
    .maybeSingle();

  if (!withLogo.error && withLogo.data) {
    return {
      store_name: withLogo.data.store_name,
      logo_url: withLogo.data.logo_url,
      currency_code: withLogo.data.currency_code,
    };
  }

  const fallback = await supabase
    .from("store_settings")
    .select("store_name, currency_code")
    .eq("id", true)
    .maybeSingle();

  if (!fallback.error && fallback.data) {
    return {
      store_name: fallback.data.store_name,
      logo_url: null,
      currency_code: fallback.data.currency_code,
    };
  }

  return DEFAULT_STORE;
}

async function getActiveShift(
  userId: string,
): Promise<DashboardSession["activeShift"]> {
  const supabase = await createClient();
  const { shift } = await loadOpenShift(supabase, userId);
  return shift;
}

export async function getDashboardSession(): Promise<DashboardSession> {
  const profile = await requireAuthenticatedProfile();
  const [store, activeShift] = await Promise.all([
    getStoreBranding(),
    getActiveShift(profile.id),
  ]);

  return { profile, store, activeShift };
}
