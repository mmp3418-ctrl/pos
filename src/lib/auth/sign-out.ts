import { clearSession } from "@/lib/auth/session";
import { resetClient } from "@/lib/supabase/client";

export function signOut(): void {
  clearSession();
  resetClient();
}
