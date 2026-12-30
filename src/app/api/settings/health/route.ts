import { NextResponse } from "next/server";

import { requireAdminActor } from "@/lib/auth/require-admin";
import { getSupabasePublicConfig } from "@/lib/env";
import { getServiceRoleKey } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const actor = await requireAdminActor();
  if (!actor.ok) {
    return NextResponse.json({ error: actor.error }, { status: actor.status });
  }

  const publicConfig = getSupabasePublicConfig();
  let bucketReady = false;
  let bucketMessage = "تعذر التحقق من حاوية الشعار.";

  if (publicConfig) {
    try {
      const supabase = await createClient();
      const listed = await supabase.storage.from("store-assets").list("", { limit: 1 });
      if (listed.error) {
        bucketMessage = "حاوية store-assets غير متاحة أو بلا صلاحية قراءة.";
      } else {
        bucketReady = true;
        bucketMessage = "حاوية store-assets متاحة.";
      }
    } catch {
      bucketMessage = "تعذر الاتصال بتخزين الشعار.";
    }
  }

  return NextResponse.json({
    supabaseReady: Boolean(publicConfig),
    serviceRoleConfigured: Boolean(getServiceRoleKey()),
    bucketReady,
    bucketMessage,
  });
}
