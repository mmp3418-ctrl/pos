import type { AppDb } from "@/lib/data/db";
import { loadLiveShift, type LiveShift } from "@/lib/data/shifts";
import {
  loadStoreSettings,
  type LiveStoreSettings,
} from "@/lib/data/settings";
import type { UserRole } from "@/types/database";

export type LiveProfile = {
  id: string;
  full_name: string | null;
  username: string;
  email: string | null;
  role: UserRole;
  is_active: boolean;
};

export async function loadLiveProfile(
  db: AppDb,
  userId: string,
  email?: string | null,
): Promise<LiveProfile | null> {
  const { data, error } = await db
    .from("profiles")
    .select("id, full_name, role, is_active")
    .eq("id", userId)
    .maybeSingle();

  if (error || !data) {
    return null;
  }

  const username = email?.split("@")[0]?.trim() || data.full_name?.trim() || "user";

  return {
    id: data.id,
    full_name: data.full_name,
    username,
    email: email?.trim() || null,
    role: data.role,
    is_active: data.is_active,
  };
}

export async function loadLiveShellState(
  db: AppDb,
  userId: string,
  email?: string | null,
): Promise<{
  profile: LiveProfile | null;
  storeSettings: LiveStoreSettings;
  activeShift: LiveShift | null;
}> {
  const [profile, storeSettings] = await Promise.all([
    loadLiveProfile(db, userId, email),
    loadStoreSettings(db),
  ]);

  const activeShift = profile
    ? await loadLiveShift(
        db,
        profile.id,
        storeSettings.currency_code,
        storeSettings.locale,
      )
    : null;

  return { profile, storeSettings, activeShift };
}
