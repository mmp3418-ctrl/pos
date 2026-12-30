import { NextResponse } from "next/server";

import { requireAdminActor } from "@/lib/auth/require-admin";
import { normalizeLoginIdentifier } from "@/lib/auth/login-identifier";
import { createServiceClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import type { Json, UserRole } from "@/types/database";

const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;

function asRole(value: unknown): UserRole | null {
  return value === "admin" || value === "cashier" ? value : null;
}

function asPermissions(value: unknown): Json | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }

  return value as Json;
}

const MAX_BODY_BYTES = 16_384;

async function readJsonBody(
  request: Request,
): Promise<{ body: Record<string, unknown> } | { error: NextResponse }> {
  const length = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
    return {
      error: NextResponse.json({ error: "حجم الطلب أكبر من المسموح." }, { status: 413 }),
    };
  }

  try {
    const body = (await request.json()) as Record<string, unknown>;
    return { body };
  } catch {
    return {
      error: NextResponse.json({ error: "تعذر قراءة بيانات الطلب." }, { status: 400 }),
    };
  }
}

export async function POST(request: Request) {
  const actor = await requireAdminActor();
  if (!actor.ok) {
    return NextResponse.json({ error: actor.error }, { status: actor.status });
  }

  const parsed = await readJsonBody(request);
  if ("error" in parsed) {
    return parsed.error;
  }
  const body = parsed.body;

  const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
  const fullName = typeof body.fullName === "string" ? body.fullName.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const role = asRole(body.role) ?? "cashier";

  if (!USERNAME_PATTERN.test(username)) {
    return NextResponse.json(
      { error: "اسم المستخدم يجب أن يكون 3 إلى 32 حرفًا لاتينيًا أو رقمًا." },
      { status: 400 },
    );
  }

  if (!fullName) {
    return NextResponse.json({ error: "أدخل الاسم الظاهر." }, { status: 400 });
  }

  if (password.length < 6) {
    return NextResponse.json({ error: "كلمة المرور يجب ألا تقل عن 6 أحرف." }, { status: 400 });
  }

  const email = normalizeLoginIdentifier(username);
  const service = createServiceClient();

  if (service) {
    const created = await service.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
      app_metadata: { role },
    });

    if (created.error || !created.data.user) {
      return NextResponse.json(
        {
          error: created.error?.message?.includes("already")
            ? "اسم المستخدم مستخدم مسبقًا."
            : "تعذر إنشاء المستخدم.",
        },
        { status: 400 },
      );
    }

    const { error: profileError } = await service
      .from("profiles")
      .update({
        full_name: fullName,
        username,
        role,
        is_active: true,
      })
      .eq("id", created.data.user.id);

    if (profileError) {
      return NextResponse.json(
        { error: "تم إنشاء الحساب لكن تعذر حفظ بيانات الملف." },
        { status: 500 },
      );
    }

    return NextResponse.json({ ok: true });
  }

  const supabase = await createClient();
  const { createClient: createSupabaseClient } = await import("@supabase/supabase-js");
  const { requireSupabasePublicConfig } = await import("@/lib/env");
  const { url, anonKey } = requireSupabasePublicConfig();
  const isolated = createSupabaseClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  const signedUp = await isolated.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName } },
  });

  if (signedUp.error || !signedUp.data.user) {
    return NextResponse.json(
      {
        error: signedUp.error?.message?.includes("already")
          ? "اسم المستخدم مستخدم مسبقًا."
          : "تعذر إنشاء المستخدم. إن لزم تأكيد البريد أضف SUPABASE_SERVICE_ROLE_KEY على الخادم.",
      },
      { status: 400 },
    );
  }

  const { error: profileError } = await supabase
    .from("profiles")
    .update({
      full_name: fullName,
      username,
      role,
      is_active: true,
    })
    .eq("id", signedUp.data.user.id);

  if (profileError) {
    return NextResponse.json(
      { error: "تم إنشاء الحساب لكن تعذر تعيين الدور." },
      { status: 500 },
    );
  }

  return NextResponse.json({ ok: true });
}

export async function PATCH(request: Request) {
  const actor = await requireAdminActor();
  if (!actor.ok) {
    return NextResponse.json({ error: actor.error }, { status: actor.status });
  }

  const parsed = await readJsonBody(request);
  if ("error" in parsed) {
    return parsed.error;
  }
  const body = parsed.body;

  const userId = typeof body.userId === "string" ? body.userId : "";
  if (!userId) {
    return NextResponse.json({ error: "حدد المستخدم." }, { status: 400 });
  }

  if (userId === actor.userId && body.isActive === false) {
    return NextResponse.json({ error: "لا يمكن تعطيل حسابك الحالي." }, { status: 400 });
  }

  const supabase = await createClient();
  const { data: users, error: listError } = await supabase
    .from("profiles")
    .select("id, role, is_active");

  if (listError || !users) {
    return NextResponse.json({ error: "تعذر قراءة المستخدمين." }, { status: 500 });
  }

  const target = users.find((user) => user.id === userId);
  if (!target) {
    return NextResponse.json({ error: "المستخدم غير موجود." }, { status: 404 });
  }

  const nextRole = asRole(body.role) ?? target.role;
  const nextActive = typeof body.isActive === "boolean" ? body.isActive : target.is_active;
  const remainingAdmins = users.filter(
    (user) => user.id !== userId && user.role === "admin" && user.is_active,
  ).length;

  if (
    target.role === "admin" &&
    target.is_active &&
    (nextRole !== "admin" || !nextActive) &&
    remainingAdmins === 0
  ) {
    return NextResponse.json(
      { error: "يجب الإبقاء على مدير نشط واحد على الأقل." },
      { status: 400 },
    );
  }

  const fullName =
    typeof body.fullName === "string" ? body.fullName.trim() : undefined;
  const username =
    typeof body.username === "string" ? body.username.trim().toLowerCase() : undefined;
  const permissions = asPermissions(body.permissions);

  if (username !== undefined && username !== "" && !USERNAME_PATTERN.test(username)) {
    return NextResponse.json(
      { error: "اسم المستخدم يجب أن يكون 3 إلى 32 حرفًا لاتينيًا أو رقمًا." },
      { status: 400 },
    );
  }

  const updatePayload: Record<string, unknown> = {
    role: nextRole,
    is_active: nextActive,
  };
  if (fullName !== undefined) updatePayload.full_name = fullName;
  if (username) updatePayload.username = username;
  if (permissions) updatePayload.permissions = permissions;

  const { error } = await supabase.from("profiles").update(updatePayload as never).eq("id", userId);
  if (error) {
    return NextResponse.json({ error: "تعذر تحديث المستخدم." }, { status: 500 });
  }

  if (username) {
    const service = createServiceClient();
    if (service) {
      const { error: authError } = await service.auth.admin.updateUserById(userId, {
        email: normalizeLoginIdentifier(username),
      });
      if (authError) {
        return NextResponse.json(
          { error: "تم حفظ الملف لكن تعذر تحديث اسم الدخول." },
          { status: 500 },
        );
      }
    }
  }

  return NextResponse.json({ ok: true });
}
