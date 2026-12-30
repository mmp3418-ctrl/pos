import { createClient } from "@/lib/supabase/server";
import type { UserRole } from "@/types/database";

export async function requireAdminActor(): Promise<
  | { ok: true; userId: string; role: UserRole }
  | { ok: false; status: 401 | 403; error: string }
> {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;

  if (!userId || typeof userId !== "string") {
    return { ok: false, status: 401, error: "يجب تسجيل الدخول." };
  }

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("id, role, is_active")
    .eq("id", userId)
    .maybeSingle();

  if (error || !profile || !profile.is_active) {
    return { ok: false, status: 403, error: "الحساب غير مصرح له." };
  }

  if (profile.role !== "admin") {
    return { ok: false, status: 403, error: "هذه العملية متاحة للمدير فقط." };
  }

  return { ok: true, userId: profile.id, role: profile.role };
}
