import { localCredentialsMatch, normalizeUsername, validatePassword, validateUsername } from "@/lib/auth/credentials";
import { rpcErrorMessage, rpcSession, unwrapRpc } from "@/lib/auth/rpc-envelope";
import { saveSession, type PosSession } from "@/lib/auth/session";
import { hydrateBranding } from "@/lib/branding";
import { createClient, resetClient } from "@/lib/supabase/client";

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

  try {
    const result = await invokeLogin(username, password);
    if (!result.error) {
      const session = rpcSession(result.data, username);
      if (session) {
        saveSession(session);
        resetClient();
        await hydrateBranding();
        return { session };
      }
      return { error: rpcErrorMessage(unwrapRpc(result.data), "تعذر التحقق من بيانات الدخول.") };
    }

    if (await localCredentialsMatch(username, password)) {
      saveSession({
        user: {
          id: "admin-local",
          username,
          full_name: null,
          role: "admin",
        },
        token: null,
        signed_in_at: new Date().toISOString(),
      });
      resetClient();
      await hydrateBranding();
      return {
        session: {
          user: { id: "admin-local", username, full_name: null, role: "admin" },
          token: null,
          signed_in_at: new Date().toISOString(),
        },
      };
    }

    console.warn("login rpc failed", result.error.code ?? "unknown");
    return { error: publicLoginError(result.error) };
  } catch (error) {
    console.warn("login failed", error instanceof Error ? error.name : "unknown");
    if (await localCredentialsMatch(username, password)) {
      saveSession({
        user: { id: "admin-local", username, full_name: null, role: "admin" },
        token: null,
        signed_in_at: new Date().toISOString(),
      });
      resetClient();
      await hydrateBranding();
      return {
        session: {
          user: { id: "admin-local", username, full_name: null, role: "admin" },
          token: null,
          signed_in_at: new Date().toISOString(),
        },
      };
    }
    return { error: "تعذر الاتصال للتحقق من الدخول. تحقق من الشبكة ثم أعد المحاولة." };
  }
}
