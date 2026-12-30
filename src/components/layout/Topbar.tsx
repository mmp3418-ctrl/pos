"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Menu, Search } from "lucide-react";

import { SignOutButton } from "@/components/layout/sign-out-button";
import { SyncStatusBar } from "@/components/offline/SyncStatusBar";
import type { DashboardSession } from "@/lib/auth/session";
import { useAppSync } from "@/providers/AppSyncProvider";

type TopbarProps = {
  session: DashboardSession;
  onOpenMenu: () => void;
};

export function Topbar({ session, onOpenMenu }: TopbarProps) {
  const router = useRouter();
  const { storeSettings, profile } = useAppSync();
  const [query, setQuery] = useState("");
  const displayName =
    profile.full_name?.trim() ||
    session.profile.full_name?.trim() ||
    profile.username ||
    "";

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = query.trim();
    const href = value ? `/products?q=${encodeURIComponent(value)}` : "/products";
    router.prefetch(href, { kind: "full" });
    router.push(href);
  }

  return (
    <header className="app-header no-print flex flex-wrap items-center justify-between gap-4 border-b border-border bg-surface px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <div className="flex min-w-0 flex-1 basis-full items-center gap-3 sm:basis-auto">
        <button
          type="button"
          className="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-surface-raised lg:hidden"
          aria-controls="dashboard-nav"
          onClick={onOpenMenu}
        >
          <Menu className="size-5" aria-hidden="true" />
          <span className="sr-only">فتح القائمة</span>
        </button>
        <form className="relative min-w-0 flex-1 sm:max-w-xl" onSubmit={handleSearch}>
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="ابحث عن صنف أو باركود"
            className="min-h-11 w-full rounded-lg border border-border bg-background pe-3 ps-10 text-sm"
            aria-label="بحث"
          />
        </form>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex min-w-0 items-center gap-2">
          {storeSettings.logo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={storeSettings.logo_url}
              alt=""
              width={28}
              height={28}
              className="size-7 object-contain"
            />
          ) : null}
          <p className="truncate text-sm text-muted">{storeSettings.store_name}</p>
        </div>
        <p className="max-w-36 truncate text-sm font-medium text-foreground">{displayName}</p>
        <SyncStatusBar compact />
        <SignOutButton />
      </div>
    </header>
  );
}
