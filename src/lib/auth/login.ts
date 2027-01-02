import {
  ensureDefaultCredentials,
  localCredentialsMatch,
  normalizeUsername,
  saveLocalCredentials,
  validatePassword,
  validateUsername,
} from "@/lib/auth/credentials";
import { rpcErrorMessage, rpcSession, unwrapRpc } from "@/lib/auth/rpc-envelope";
import { saveSession, type PosSession } from "@/lib/auth/session";
import { hydrateBranding } from "@/lib/branding";
import { ALL_PAGE_KEYS } from "@/lib/settings/permissions";
import { createClient, resetClient } from "@/lib/supabase/client";

function localAdminSession(username: string): PosSession {
  return {
    user: {
      id: "admin-local",
      username,
      full_name: null,
      role: "admin",
      permissions: [...ALL_PAGE_KEYS],
    },
    token: null,
    signed_in_at: new Date().toISOString(),
  };
}

function isMissingRpc(error: { message?: string; code?: string } | null, functionName: string): boolean {
  if (!error) {
    return false;
  }
  if (error.code === "PGRST202") {
    return true;
  }
  const message = error.message?.toLowerCase() ?? "";
  return message.includes("could not find the function") && message.includes(functionName.toLowerCase());
}

function isCredentialRejection(error: { message?: string; code?: string } | null): boolean {
  const message = error?.message?.toLowerCase() ?? "";
  return /invalid|incorrect|unauthorized|permission denied|كلمة المرور|اسم المستخدم/.test(message);
}

function publicLoginError(error: { message?: string; code?: string } | null): string {
  if (isCredentialRejection(error)) {
    return "اسم المستخدم أو كلمة المرور غير صحيحة.";
  }
  return "تعذر التحقق من الدخول على الخادم. أعد المحاولة بعد قليل.";
}

function isOnline(): boolean {
  return typeof navigator === "undefined" || navigator.onLine !== false;
}

async function invokeLogin(username: string, password: string) {
  const client = createClient();
  const primary = await client.rpc("pos_verify_login", {
    p_username: username,
    p_password: password,
  });
  if (!primary.error || !isMissingRpc(primary.error, "pos_verify_login")) {
    return primary;
  }
  return client.rpc("authenticate_pos_user", {
    p_username: username,
    p_password: password,
  });
}

async function finishLocal(session: PosSession): Promise<{ session: PosSession }> {
  saveSession(session);
  resetClient();
  await hydrateBranding();
  return { session };
}

async function tryCloudSession(username: string, password: string): Promise<PosSession | null> {
  if (!isOnline()) {
    return null;
  }
  try {
    const result = await invokeLogin(username, password);
    if (result.error) {
      return null;
    }
    const session = rpcSession(result.data, username);
    if (!session) {
      return null;
    }
    await saveLocalCredentials(username, password);
    return session;
  } catch (error) {
    console.warn("cloud login skipped", error instanceof Error ? error.name : "unknown");
    return null;
  }
}

export async function signIn(usernameInput: string, password: string): Promise<{ session: PosSession } | { error: string }> {
  const username = normalizeUsername(usernameInput);
  const usernameError = validateUsername(username);
  if (usernameError) {
    return { error: usernameError };
  }
  const passwordError = validatePassword(password);
  if (passwordError) {
    return { error: passwordError };
  }

  await ensureDefaultCredentials();

  if (await localCredentialsMatch(username, password)) {
    const cloud = await tryCloudSession(username, password);
    return finishLocal(cloud ?? localAdminSession(username));
  }

  try {
    const result = await invokeLogin(username, password);
    if (!result.error) {
      const session = rpcSession(result.data, username);
      if (session) {
        await saveLocalCredentials(username, password);
        return finishLocal(session);
      }
      return { error: rpcErrorMessage(unwrapRpc(result.data), "تعذر التحقق من بيانات الدخول.") };
    }

    if (await localCredentialsMatch(username, password)) {
      return finishLocal(localAdminSession(username));
    }

    console.warn("login rpc failed", result.error.code ?? "unknown");
    return { error: publicLoginError(result.error) };
  } catch (error) {
    console.warn("login failed", error instanceof Error ? error.name : "unknown");
    if (await localCredentialsMatch(username, password)) {
      return finishLocal(localAdminSession(username));
    }
    return { error: "تعذر الاتصال للتحقق من الدخول. تحقق من الشبكة ثم أعد المحاولة." };
  }
}
