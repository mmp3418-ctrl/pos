import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";

import { POS_SESSION_COOKIE, decodePosSession } from "@/lib/auth/pos-user";
import { hasActiveAdmin, listPosUsers } from "@/lib/data/pos-users";
import { getSupabasePublicConfig } from "@/lib/env";
import { SETUP_COOKIE, SETUP_PATH, parseSetupFlag } from "@/lib/setup/state";
import type { Database } from "@/types/database";

const LOGIN_PATH = "/login";
const SETUP_CACHE_MS = 15_000;
let setupCache: { completed: boolean | null; expiresAt: number } | null = null;

/** Returns null when the database does not track setup or cannot be reached. */
async function readSetupCompleted(db: SupabaseClient<Database>): Promise<boolean | null> {
  if (setupCache && setupCache.expiresAt > Date.now()) {
    return setupCache.completed;
  }

  try {
    const [status, users] = await Promise.all([
      db.rpc("get_setup_status").abortSignal(AbortSignal.timeout(3000)),
      Promise.race([
        listPosUsers(db),
        new Promise<{ ok: false }>((resolve) => setTimeout(() => resolve({ ok: false }), 3000)),
      ]),
    ]);
    const completed =
      users.ok && !hasActiveAdmin(users.users)
        ? false
        : status.error
          ? null
          : parseSetupFlag(status.data?.setup_completed);
    // A pending setup is never cached, so finishing it takes effect at once.
    setupCache = completed === false ? null : { completed, expiresAt: Date.now() + SETUP_CACHE_MS };
    return completed;
  } catch (error) {
    console.warn("setup status unavailable", error instanceof Error ? error.name : "unknown");
    return null;
  }
}

function isPublicPath(pathname: string): boolean {
  return (
    pathname === LOGIN_PATH ||
    pathname.startsWith(`${LOGIN_PATH}/`) ||
    pathname === "/sw.js" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/manifest.json" ||
    pathname.startsWith("/icons/")
  );
}

function redirectTo(request: NextRequest, pathname: string): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  return NextResponse.redirect(url);
}

export async function updateSession(request: NextRequest) {
  const config = getSupabasePublicConfig();
  const pathname = request.nextUrl.pathname;

  if (!config) {
    return isPublicPath(pathname) ? NextResponse.next() : redirectTo(request, LOGIN_PATH);
  }

  if (pathname === SETUP_PATH || pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  const localFlag = parseSetupFlag(request.cookies.get(SETUP_COOKIE)?.value);
  if (localFlag === false) {
    setupCache = null;
  }
  const supabase = createClient<Database>(config.url, config.anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const tracked = await readSetupCompleted(supabase);
  if ((tracked ?? localFlag) === false) {
    return redirectTo(request, SETUP_PATH);
  }

  // /login stays reachable with a session so the page can drop a stale one.
  const session = decodePosSession(request.cookies.get(POS_SESSION_COOKIE)?.value);
  if (!session?.user.is_active && !isPublicPath(pathname)) {
    return redirectTo(request, LOGIN_PATH);
  }

  return NextResponse.next();
}
