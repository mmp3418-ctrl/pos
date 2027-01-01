import { readPosSession } from "@/lib/auth/pos-session";
import { instanceScoped } from "@/lib/instance";

const PAUSE_KEY = instanceScoped("manzuma.sync-auth-pause.v1");

type AuthPause = { token: string | null; pausedAt: string };

let memory: AuthPause | null = null;

function readPause(): AuthPause | null {
  if (memory) {
    return memory;
  }
  if (typeof window === "undefined") {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(PAUSE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as AuthPause;
    memory = parsed && typeof parsed === "object" ? parsed : null;
    return memory;
  } catch (error) {
    console.warn("auth pause unreadable", error);
    return null;
  }
}

/** True while automatic outbox retries must wait for a new sign-in. */
export function isAuthSyncPaused(): boolean {
  const paused = readPause();
  if (!paused) {
    return false;
  }
  const token = readPosSession()?.token ?? null;
  return !token || paused.token === token;
}

export function pauseAuthSync(): void {
  memory = { token: typeof window === "undefined" ? null : (readPosSession()?.token ?? null), pausedAt: new Date().toISOString() };
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(PAUSE_KEY, JSON.stringify(memory));
  } catch (error) {
    console.warn("auth pause could not be saved", error);
  }
}

export function clearAuthSyncPause(): void {
  memory = null;
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.removeItem(PAUSE_KEY);
  } catch (error) {
    console.warn("auth pause could not be cleared", error);
  }
}
