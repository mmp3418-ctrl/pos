import { redirect } from "next/navigation";

import { getHomePathForRole } from "@/lib/auth/login-identifier";
import { loadStoreSettings } from "@/lib/data/settings";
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
  const settings = await loadStoreSettings(await createClient());
  return {
    store_name: settings.store_name || DEFAULT_STORE.store_name,
    logo_url: settings.logo_url,
    currency_code: settings.currency_code || DEFAULT_STORE.currency_code,
  };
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
