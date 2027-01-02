import { normalizeUsername, saveLocalCredentials, validatePassword, validateUsername } from "@/lib/auth/credentials";
import { rpcErrorMessage, rpcSucceeded, unwrapRpc } from "@/lib/auth/rpc-envelope";
import { patchSessionUser, readSession } from "@/lib/auth/session";
import { hydrateBranding, writeBranding } from "@/lib/branding";
import { createClient, resetClient } from "@/lib/supabase/client";

export type AdminCredentialInput = {
  currentPassword: string;
  newUsername: string;
  newPassword: string;
  newStoreName: string;
};

export async function updateAdminCredentials(
  input: AdminCredentialInput,
): Promise<{ ok: true; message: string } | { ok: false; error: string }> {
  const session = readSession();
  if (!session) {
    return { ok: false, error: "يجب تسجيل الدخول أولاً." };
  }

  const currentPassword = input.currentPassword;
  if (!currentPassword) {
    return { ok: false, error: "أدخل كلمة المرور الحالية لتأكيد التغيير." };
  }

  const newUsername = normalizeUsername(input.newUsername || session.user.username);
  const usernameError = validateUsername(newUsername);
  if (usernameError) {
    return { ok: false, error: usernameError };
  }

  const newPassword = input.newPassword.trim();
  if (newPassword) {
    const passwordError = validatePassword(newPassword);
    if (passwordError) {
      return { ok: false, error: passwordError };
    }
  }

  const storeName = input.newStoreName.trim();
  if (!storeName) {
    return { ok: false, error: "اسم المحل مطلوب." };
  }

  try {
    const client = createClient();
    const result = await client.rpc("pos_update_admin_credentials", {
      p_new_username: newUsername,
      p_new_password: newPassword || null,
      p_new_store_name: storeName,
      p_current_password: currentPassword,
    });

    if (result.error) {
      return { ok: false, error: "تعذر حفظ بيانات الحساب. تحقق من كلمة المرور الحالية ثم أعد المحاولة." };
    }

    const body = unwrapRpc(result.data);
    if (!rpcSucceeded(body)) {
      return { ok: false, error: rpcErrorMessage(body, "تعذر حفظ بيانات الحساب.") };
    }

    patchSessionUser({ username: newUsername });
    writeBranding({ store_name: storeName, setup_completed: true });
    const usernameChanged = newUsername !== normalizeUsername(session.user.username);
    if (usernameChanged || newPassword) {
      await saveLocalCredentials(newUsername, newPassword || currentPassword);
    }
    resetClient();
    await hydrateBranding();
    return { ok: true, message: "تم حفظ بيانات المدير واسم المحل بنجاح." };
  } catch (error) {
    console.warn("admin credentials update failed", error instanceof Error ? error.name : "unknown");
    return { ok: false, error: "تعذر حفظ بيانات الحساب. حاول مرة أخرى." };
  }
}
