"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";

import { clearSessionCache } from "@/lib/cache/session-cache";
import { getSupabasePublicConfig } from "@/lib/env";
import { createClient } from "@/lib/supabase/client";

export function SignOutButton() {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSignOut() {
    if (isPending) {
      return;
    }

    setError(null);
    setIsPending(true);

    try {
      if (!getSupabasePublicConfig()) {
        clearSessionCache();
        router.replace("/login");
        return;
      }

      const supabase = createClient();
      const { error: signOutError } = await supabase.auth.signOut();

      if (signOutError) {
        setError("تعذر تسجيل الخروج. حاول مرة أخرى.");
        return;
      }

      clearSessionCache();
      router.replace("/login");
    } catch {
      setError("تعذر تسجيل الخروج. حاول مرة أخرى.");
    } finally {
      setIsPending(false);
    }
  }

  return (
    <div className="flex flex-col items-stretch gap-2">
      <button
        type="button"
        onClick={handleSignOut}
        disabled={isPending}
        className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border bg-surface px-3 text-sm font-medium text-foreground disabled:cursor-not-allowed disabled:opacity-60"
      >
        <LogOut className="size-4" aria-hidden="true" />
        {isPending ? "جارٍ الخروج..." : "تسجيل الخروج"}
      </button>
      {error ? (
        <p role="alert" className="text-sm text-foreground">
          {error}
        </p>
      ) : null}
    </div>
  );
}
