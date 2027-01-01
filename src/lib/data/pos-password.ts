import { validatePassword } from "@/lib/auth/pos-user";
import { describeAuthError } from "@/lib/auth/rpc-envelope";
import { isMissingFunction } from "@/lib/data/pos-users";
import { createSyncClient } from "@/lib/supabase/client";

const RPC_TIMEOUT_MS = 10_000;
const PASSWORD_FUNCTIONS = [
  "change_pos_user_password",
  "reset_pos_user_password",
  "set_pos_user_password",
  "update_pos_user_password",
] as const;

type RpcError = { code?: string; message?: string };

function realError(error: RpcError, fallback: string): string {
  const message = error.message?.trim();
  if (message) {
    return describeAuthError(message, message);
  }
  return fallback;
}

function argSets(userId: string, actorId: string, password: string): Array<Record<string, string>> {
  return [
    { p_user_id: userId, p_new_password: password, p_actor_id: actorId },
    { p_target_id: userId, p_new_password: password, p_actor_id: actorId },
    { p_user_id: userId, p_password: password },
    { p_id: userId, p_new_password: password },
  ];
}

/** Changes a POS password through the first installed function, and reports the database error. */
export async function changePosUserPassword(
  input: { userId: string; actorId: string; newPassword: string },
): Promise<{ ok: true } | { ok: false; error: string; missing?: boolean }> {
  const db = createSyncClient();
  const invalid = validatePassword(input.newPassword);
  if (invalid) {
    return { ok: false, error: invalid };
  }

  let lastMissing = "دالة تغيير كلمة المرور غير مثبتة في قاعدة البيانات.";
  for (const name of PASSWORD_FUNCTIONS) {
    for (const args of argSets(input.userId, input.actorId, input.newPassword)) {
      const result = await db.rpc(name, args).abortSignal(AbortSignal.timeout(RPC_TIMEOUT_MS));
      if (!result.error) {
        const body = result.data as { ok?: unknown; error?: unknown } | null;
        if (body && typeof body === "object" && (body.ok === false || body.error)) {
          return { ok: false, error: describeAuthError(body.error, "تعذر تغيير كلمة المرور.") };
        }
        return { ok: true };
      }
      if (isMissingFunction(result.error)) {
        lastMissing = result.error.message?.trim() || lastMissing;
        break;
      }
      // Wrong argument names for an installed function: try the next shape.
      if (result.error.code === "PGRST202" || result.error.message?.includes("Could not find the function")) {
        lastMissing = result.error.message?.trim() || lastMissing;
        continue;
      }
      if (/argument|parameter|named/i.test(result.error.message ?? "")) {
        continue;
      }
      return { ok: false, error: realError(result.error, "تعذر تغيير كلمة المرور.") };
    }
  }
  return { ok: false, error: lastMissing, missing: true };
}
