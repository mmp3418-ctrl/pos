import { reportConnectivity } from "@/lib/offline/connectivity";
import { isNetworkCheckoutFailure } from "@/lib/pos/checkout-network";

export type RemoteError = { code?: string; message?: string; details?: string | null };
export type RemoteResponse<T = unknown> = { data: T | null; error: RemoteError | null; status: number };

const TIMEOUT_MS = 15_000;

/** AbortSignal.timeout is missing before Safari 16. */
export function timeoutSignal(ms: number): AbortSignal {
  if (typeof AbortSignal.timeout === "function") {
    return AbortSignal.timeout(ms);
  }
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}

export const deadline = () => timeoutSignal(TIMEOUT_MS);

// Serialization failures, deadlocks and lock timeouts.
const ROLLED_BACK = ["40001", "40P01", "55P03", "57014"];

export function isTransient({ error, status }: RemoteResponse): boolean {
  if (!error) {
    return false;
  }
  if (status === 0 || status === 408 || status === 425 || status === 429 || status >= 500) {
    return true;
  }
  const code = error.code ?? "";
  return ROLLED_BACK.includes(code) || code.startsWith("08") || ["53300", "57P01", "57P02", "57P03", "PGRST000", "PGRST001", "PGRST002", "PGRST003"].includes(code) ||
    (!code && (isNetworkCheckoutFailure(error.message) || /abort|load failed|network connection was lost|internet connection appears|bad gateway|gateway time|service unavailable|internal server error|unexpected token|not valid json|did not match the expected pattern/i.test(error.message ?? "")));
}

export const SESSION_EXPIRED = "انتهت الجلسة. سجّل الدخول مجددًا لإكمال المزامنة.";

/** Session or permission failures must pause the outbox until the next sign-in. */
export function isAuthFailure(response: { status?: number; error?: { code?: string; message?: string } | null }): boolean {
  const status = response.status ?? 0;
  const code = response.error?.code ?? "";
  const message = response.error?.message ?? "";
  return status === 401 || status === 403 || code === "28000" || code === "PGRST301" || code === "PGRST303" || code === "42501" || /session expired|jwt expired|invalid jwt|انتهت الجلسة/i.test(message);
}

export function isAuthErrorText(error: string | null | undefined): boolean {
  return Boolean(error && /انتهت الجلسة|session expired|jwt expired|ليست لديك صلاحية/i.test(error));
}

/** Whether the database may have applied a request that ended this way. */
export function mayHaveApplied(response: RemoteResponse): boolean {
  return isTransient(response) && response.status !== 429 && !ROLLED_BACK.includes(response.error?.code ?? "");
}

export function isMissingFunction({ error }: RemoteResponse): boolean {
  return error?.code === "PGRST202";
}

export function isMissingTable({ error, status }: { error?: { code?: string } | null; status?: number }): boolean {
  return status === 404 || error?.code === "PGRST205" || error?.code === "42P01";
}

const OPTIONAL_READ_TABLES = new Set(["sale_refunds", "sale_refund_items", "document_store_snapshots"]);

/** Optional catalog tables may be absent on older live schemas. */
export function isOptionalReadMiss(table: string, response: { status?: number; error?: { code?: string } | null }): boolean {
  return OPTIONAL_READ_TABLES.has(table) && isMissingTable(response);
}

/** Logs a remaining HTTP 400 with the database code, message, and details. */
export function logHttp400(scope: string, response: { status?: number; error?: { code?: string; message?: string; details?: string | null } | null }): void {
  if (response.status !== 400 || !response.error) {
    return;
  }
  console.error("sync request failed", {
    scope,
    status: 400,
    code: response.error.code ?? null,
    message: response.error.message ?? "",
    details: response.error.details ?? null,
  });
}

export function observe<T extends RemoteResponse>(response: T): T {
  if (response.error && response.status === 0) {
    reportConnectivity(false);
  } else if (response.status > 0 && response.status < 500) {
    reportConnectivity(true);
  }
  return response;
}

/** Logs the RPC name, HTTP status, and error text without request payloads. */
export function logRpcFailure(name: string, response: { status?: number; error?: { code?: string; message?: string; details?: string | null } | null }): void {
  if (!response.error) {
    return;
  }
  console.error("sync RPC failed", {
    rpc: name,
    status: response.status ?? 0,
    code: response.error.code ?? null,
    message: response.error.message ?? "",
    details: response.error.details ?? null,
  });
  logHttp400(name, response);
}

/** A message safe to show; business rules in the database raise Arabic text. */
export function describeRemoteError(error: RemoteError | null, fallback: string): string {
  const message = (error?.message ?? "").replace(/^.*ERROR:\s*/i, "").trim();
  if (/[\u0600-\u06FF]/.test(message)) {
    return message;
  }
  switch (error?.code) {
    case "23505":
      if (/sku/i.test(`${message} ${error?.details ?? ""}`)) {
        return "رمز الصنف (SKU) مستخدم لصنف آخر.";
      }
      return /barcode/i.test(`${message} ${error?.details ?? ""}`) ? "هذا الباركود مستخدم لصنف آخر." : "السجل موجود مسبقًا في قاعدة البيانات.";
    case "23503":
      return "سجل مرتبط بهذه العملية غير موجود في قاعدة البيانات.";
    case "23514":
    case "23502":
    case "22P02":
      return "بيانات العملية لا تطابق قواعد قاعدة البيانات.";
    case "42501":
      return "ليست لديك صلاحية تنفيذ هذه العملية في قاعدة البيانات.";
    case "42703":
    case "42883":
    case "PGRST202":
      return "هذه العملية غير متاحة في قاعدة البيانات. يلزم تحديث قاعدة البيانات.";
    default:
      return fallback;
  }
}
