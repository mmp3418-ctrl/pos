"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, Store, X } from "lucide-react";
import { useState } from "react";

import { NAV_ITEMS } from "@/components/layout/nav-items";
import { SignOutButton } from "@/components/layout/sign-out-button";
import { cn } from "@/lib/utils";

export function DashboardShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [isMobileNavOpen, setIsMobileNavOpen] = useState(false);

  return (
    <div className="flex min-h-full flex-col bg-background text-foreground lg:flex-row">
      <header className="app-header no-print flex items-center justify-between border-b border-border bg-surface px-4 py-3 lg:hidden">
        <div className="flex items-center gap-2">
          <Store className="size-5 text-primary" aria-hidden="true" />
          <span className="font-semibold">منظومة المتجر</span>
        </div>
        <button
          type="button"
          className="inline-flex size-11 items-center justify-center rounded-md border border-border bg-surface-raised"
          aria-expanded={isMobileNavOpen}
          aria-controls="dashboard-nav"
          onClick={() => setIsMobileNavOpen((open) => !open)}
        >
          {isMobileNavOpen ? (
            <X className="size-5" aria-hidden="true" />
          ) : (
            <Menu className="size-5" aria-hidden="true" />
          )}
          <span className="sr-only">
            {isMobileNavOpen ? "إغلاق القائمة" : "فتح القائمة"}
          </span>
        </button>
      </header>

      <aside
        id="dashboard-nav"
        className={cn(
          "no-print w-full border-border bg-surface lg:flex lg:w-72 lg:flex-col lg:border-e",
          isMobileNavOpen ? "block border-b" : "hidden lg:flex",
        )}
      >
        <div className="hidden items-center gap-2 border-b border-border px-5 py-5 lg:flex">
          <Store className="size-5 text-primary" aria-hidden="true" />
          <div>
            <p className="font-semibold">منظومة المتجر</p>
            <p className="text-sm text-muted">نقاط البيع والإدارة</p>
          </div>
        </div>

        <nav className="flex flex-1 flex-col gap-1 p-3" aria-label="التنقل الرئيسي">
          {NAV_ITEMS.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setIsMobileNavOpen(false)}
                className={cn(
                  "flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "text-foreground hover:bg-surface-raised",
                )}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-border p-3">
          <SignOutButton />
        </div>
      </aside>

      <main className="min-w-0 flex-1 p-4 sm:p-6">{children}</main>
    </div>
  );
}
