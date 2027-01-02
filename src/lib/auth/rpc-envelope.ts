import { parseSession, type PosSession, type PosUser } from "@/lib/auth/session";
import { defaultPermissionsForRole } from "@/lib/settings/permissions";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function unwrapRpc(value: unknown): Record<string, unknown> | null {
  if (value === true || value === "ok" || value === "success") {
    return { ok: true };
  }
  if (value === false) {
    return { ok: false };
  }
  if (Array.isArray(value)) {
    return unwrapRpc(value[0]);
  }
  const body = asRecord(value);
  if (!body) {
    return null;
  }
  if (body.data && typeof body.data === "object") {
    const nested = unwrapRpc(body.data);
    if (nested) {
      return nested;
    }
  }
  return body;
}

export function rpcErrorMessage(value: unknown, fallback: string): string {
  const body = unwrapRpc(value);
  const message =
    asText(body?.error) ||
    asText(body?.message) ||
    asText(body?.error_message) ||
    asText(asRecord(body?.error)?.message);
  return message || fallback;
}

export function rpcSucceeded(value: unknown): boolean {
  const body = unwrapRpc(value);
  if (!body) {
    return false;
  }
  if (body.ok === false || body.success === false) {
    return false;
  }
  if (asText(body.error) || asText(asRecord(body.error)?.message)) {
    return false;
  }
  return true;
}

export function rpcSession(value: unknown, username: string): PosSession | null {
  const body = unwrapRpc(value);
  if (!body || !rpcSucceeded(body)) {
    return null;
  }
  const parsed = parseSession(body) ?? parseSession({ ...body, user: body.user ?? body });
  if (parsed) {
    return parsed;
  }
  const token = asText(body.token) || asText(body.session_token) || asText(asRecord(body.session)?.token);
  const userBody = asRecord(body.user) ?? body;
  const role = userBody.role === "cashier" ? "cashier" : "admin";
  const user: PosUser = {
    id: asText(userBody.id) || asText(body.user_id) || "admin-local",
    username: asText(userBody.username) || username,
    full_name: asText(userBody.full_name) || null,
    role,
    permissions: parseSession({ ...body, user: { ...userBody, id: asText(userBody.id) || "admin-local", username: asText(userBody.username) || username } })?.user.permissions ?? defaultPermissionsForRole(role),
  };
  if (!user.username) {
    return null;
  }
  return {
    user,
    token: token || null,
    signed_in_at: new Date().toISOString(),
  };
}
