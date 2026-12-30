import { signIn, signOut } from "@/lib/auth/pos-auth";
import { readPosSession, restorePosSession } from "@/lib/auth/pos-session";
import { wipeSessionCache } from "@/lib/cache/session-cache";
import type { AppDb } from "@/lib/data/db";
import { createPosUser, hasActiveAdmin, isMissingFunction, listPosUsers } from "@/lib/data/pos-users";
import { loadFreshStoreSettings, writeSettingsColumns } from "@/lib/data/settings";
import { clearOfflineDb } from "@/lib/offline-db";
import { loadLocalOverrides, saveLocalOverrides } from "@/lib/settings/options";
import { resolveSetupAccess } from "@/lib/setup/access";
import type { ResetResponse, SetupResult, SetupStatus } from "@/lib/setup/contract";
import {
  SETUP_PATH,
  hydrateLocalSetupFlag,
  markLocalSetupFlag,
  parseSetupFlag,
  resolveSetupCompleted,
  saveLocalSetupFlag,
} from "@/lib/setup/state";
import {
  RESET_CONFIRMATION,
  isResetConfirmed,
  type AdminSetupValues,
  type StoreSetupValues,
} from "@/lib/setup/validation";
import { createClient } from "@/lib/supabase/client";
import { uploadStoreLogo } from "@/lib/uploads/upload-logo";

async function readSetupCompleted(db: AppDb): Promise<boolean> {
  const local = await hydrateLocalSetupFlag();
  const status = await db.rpc("get_setup_status").abortSignal(AbortSignal.timeout(10_000));
  const tracked = status.error ? null : parseSetupFlag(status.data?.setup_completed);
  if (tracked !== null) {
    return tracked;
  }
  const settings = await loadFreshStoreSettings(db);
  return settings?.setup_completed ?? resolveSetupCompleted(undefined, local);
}

export async function fetchSetupStatus(): Promise<SetupStatus> {
  const db = createClient();
  const stored = await restorePosSession();
  const listed = await listPosUsers(db);
  if (!listed.ok) {
    throw new Error(listed.error);
  }

  const hasAdmin = hasActiveAdmin(listed.users);
  const actor = listed.users.find((user) => user.id === stored?.user.id && user.is_active) ?? null;
  if (stored && !actor) {
    await signOut();
  }

  const access = resolveSetupAccess({
    hasAdmin,
    completed: hasAdmin ? await readSetupCompleted(db) : false,
    actorRole: actor?.role ?? null,
  });
  return { access, username: actor?.username ?? null };
}

/** Returns false when the database refused the store details. */
async function saveStoreDetails(
  db: AppDb,
  adminId: string,
  values: StoreSetupValues,
  logoUrl: string | null,
): Promise<boolean> {
  const { business_activity, ...details } = values;
  const identity = { ...details, logo_url: logoUrl };

  const current = await loadFreshStoreSettings(db);
  if (current?.setup_tracked) {
    const { error } = await db.rpc("complete_store_setup", {
      p_admin_id: adminId,
      p_values: { ...identity, business_activity },
    });
    if (!error) {
      saveLocalOverrides({ identity: undefined });
      return true;
    }
    console.warn("complete_store_setup failed", error.code);
    throw new Error("تعذر حفظ بيانات المحل في قاعدة البيانات. أعد المحاولة.");
  }

  const written = await writeSettingsColumns(db, {
    ...identity,
    business_activity,
    setup_completed: true,
  });
  const stored = written.includes("store_name") || written.includes("name");
  const options = { ...loadLocalOverrides().options };
  if (written.includes("business_activity")) {
    delete options.business_activity;
  } else {
    options.business_activity = business_activity;
  }

  const saved = saveLocalOverrides({
    options: Object.keys(options).length > 0 ? options : undefined,
    identity: stored ? undefined : identity,
  });
  if (!saved && !stored) {
    throw new Error("تعذر حفظ الإعداد على هذا الجهاز.");
  }
  return stored;
}

export async function submitSetup(
  values: StoreSetupValues,
  admin: AdminSetupValues | null,
  logo: File | null,
): Promise<SetupResult> {
  const db = createClient();
  let adminCreated = false;
  const fail = (error: string, step: "logo" | "account" | null = null): SetupResult => ({
    ok: false,
    error,
    step,
    adminCreated,
  });

  try {
    if (admin) {
      const listed = await listPosUsers(db);
      if (!listed.ok) {
        return fail(listed.error);
      }
      if (hasActiveAdmin(listed.users)) {
        return fail("يوجد حساب مدير بالفعل. أعد تحميل الصفحة وسجّل الدخول به.");
      }

      const created = await createPosUser(db, {
        username: admin.username,
        password: admin.password,
        fullName: admin.full_name,
        role: "admin",
        permissions: null,
      });
      if (!created.ok) {
        return fail(created.error, "account");
      }

      const signedIn = await signIn(admin.username, admin.password);
      if (!signedIn.ok) {
        await saveLocalSetupFlag(false);
        return {
          ok: true,
          warning: "أُنشئ حساب المدير. سجّل الدخول به لإكمال حفظ بيانات المحل.",
          next: "/login",
        };
      }
      // Keeps this device in setup until the store details are saved.
      await saveLocalSetupFlag(false);
      adminCreated = true;
    }

    const user = readPosSession()?.user;
    if (user?.role !== "admin") {
      return fail("إعداد المنظومة متاح لحساب المدير فقط.");
    }

    let logoUrl: string | null = null;
    if (logo) {
      const uploaded = await uploadStoreLogo(db, logo);
      if (!uploaded.ok) {
        return fail(`${uploaded.error} يمكنك أيضًا إزالة الشعار والمتابعة.`, "logo");
      }
      logoUrl = uploaded.url;
    }

    const stored = await saveStoreDetails(db, user.id, values, logoUrl);
    await saveLocalSetupFlag(true);
    return {
      ok: true,
      warning: stored
        ? null
        : "حساب المدير جاهز، لكن قاعدة البيانات لم تقبل حفظ بيانات المحل فحُفظت على هذا الجهاز فقط.",
      next: "/",
    };
  } catch (cause) {
    console.warn("setup submit failed", cause);
    return fail(
      cause instanceof Error && cause.name === "Error"
        ? cause.message
        : "تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.",
    );
  }
}

export async function requestSystemReset(
  confirmation: string,
  keepProfiles: boolean,
): Promise<ResetResponse> {
  if (!isResetConfirmed(confirmation)) {
    return { ok: false, error: `اكتب «${RESET_CONFIRMATION}» للتأكيد.` };
  }
  if (readPosSession()?.user.role !== "admin") {
    return { ok: false, error: "هذه العملية متاحة للمدير فقط." };
  }

  const { error } = await createClient()
    .rpc("reset_system", { p_confirmation: RESET_CONFIRMATION, p_keep_profiles: keepProfiles })
    .abortSignal(AbortSignal.timeout(60_000));
  if (!error) {
    return { ok: true };
  }
  if (isMissingFunction(error)) {
    return {
      ok: false,
      error: "دالة التصفير غير مثبتة في قاعدة البيانات. نفّذ الترحيل 018.",
      code: "migration_missing",
    };
  }
  if (!error.code) {
    throw new Error("reset request interrupted");
  }
  console.warn("reset_system failed", error.code);
  return { ok: false, error: "تعذر تصفير قاعدة البيانات ولم يُحذف أي شيء." };
}

export async function clearDeviceDataAndRestart(): Promise<void> {
  await signOut();
  wipeSessionCache();
  await clearOfflineDb();
  window.localStorage.clear();
  if ("caches" in window) {
    const keys = await caches.keys();
    await Promise.all(keys.map((key) => caches.delete(key)));
  }
  markLocalSetupFlag(false);
  window.location.replace(SETUP_PATH);
}
