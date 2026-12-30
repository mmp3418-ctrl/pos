"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Store, X } from "lucide-react";

import { getNavItemsForRole } from "@/components/layout/nav-items";
import { cn } from "@/lib/utils";
import type { StoreBranding } from "@/lib/auth/session";
import { useAppSync } from "@/providers/AppSyncProvider";
import type { UserRole } from "@/types/database";

type SidebarProps = {
  role: UserRole;
  store: StoreBranding;
  isMobileOpen: boolean;
  onClose: () => void;
};

function StoreMark({ store }: { store: StoreBranding }) {
  if (store.logo_url) {
    return (
      // External store logos are user-configured URLs, so a plain img is used.
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={store.logo_url}
        alt={store.store_name}
        width={36}
        height={36}
        className="size-9 rounded-lg object-cover"
      />
    );
  }

  return <Store className="size-5 text-sidebar-foreground" aria-hidden="true" />;
}

export function Sidebar({ role, store, isMobileOpen, onClose }: SidebarProps) {
  const pathname = usePathname();
  const { storeSettings, profile } = useAppSync();
  const liveStore = {
    store_name: storeSettings.store_name,
    logo_url: storeSettings.logo_url,
    currency_code: storeSettings.currency_code,
  };
  const items = getNavItemsForRole(profile.role || role);
  const branding = liveStore.store_name ? liveStore : store;

  return (
    <>
      <button
        type="button"
        aria-label="إغلاق القائمة"
        className={cn(
          "fixed inset-0 z-30 bg-black/40 lg:hidden",
          isMobileOpen ? "block" : "hidden",
        )}
        onClick={onClose}
      />

      <aside
        id="dashboard-nav"
        className={cn(
          "no-print fixed inset-y-0 start-0 z-40 flex w-72 max-w-[85vw] flex-col bg-sidebar pt-[env(safe-area-inset-top)] text-sidebar-foreground transition-transform duration-200 lg:static lg:max-w-none lg:translate-x-0",
          isMobileOpen
            ? "translate-x-0"
            : "translate-x-full lg:translate-x-0",
        )}
      >
        <div className="flex items-center justify-between gap-3 px-5 py-5">
          <div className="flex min-w-0 items-center gap-3">
            <StoreMark store={branding} />
            <div className="min-w-0">
              <p className="truncate font-semibold">{branding.store_name}</p>
            </div>
          </div>
          <button
            type="button"
            className="inline-flex size-11 items-center justify-center rounded-lg border border-white/15 lg:hidden"
            onClick={onClose}
          >
            <X className="size-5" aria-hidden="true" />
            <span className="sr-only">إغلاق القائمة</span>
          </button>
        </div>

        <nav className="flex flex-1 flex-col gap-1 overflow-y-auto p-3" aria-label="التنقل الرئيسي">
          {items.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={true}
                onClick={onClose}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-sidebar-active text-sidebar-foreground"
                    : "text-sidebar-muted hover:bg-sidebar-active hover:text-sidebar-foreground",
                )}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
