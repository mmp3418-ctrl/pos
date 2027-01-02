"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  LayoutDashboard,
  Menu,
  Package,
  ReceiptText,
  Settings,
  ShoppingCart,
  Wallet,
  X,
} from "lucide-react";

import { AuthGate } from "@/components/auth/AuthGate";
import { BarcodeCapture } from "@/components/hardware/BarcodeCapture";
import { usePosSession } from "@/components/auth/usePosSession";
import { ConnectionPill } from "@/components/shell/ConnectionPill";
import { ShellProvider, useShell } from "@/components/shell/ShellProvider";
import { useStoreBranding } from "@/components/store/useStoreBranding";
import { signOut } from "@/lib/auth/sign-out";
import { canAccessPage, DASHBOARD_HREF, DASHBOARD_LABEL, PAGE_ITEMS, type PageKey } from "@/lib/settings/permissions";

const ICONS = {
  dashboard: LayoutDashboard,
  pos: ShoppingCart,
  products: Package,
  sales: ReceiptText,
  finance: Wallet,
  reports: BarChart3,
  settings: Settings,
} as const;

const PRESETS = [
  { id: "today" as const, label: "اليوم" },
  { id: "7d" as const, label: "7 أيام" },
  { id: "month" as const, label: "هذا الشهر" },
  { id: "custom" as const, label: "مخصص" },
];

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const branding = useStoreBranding();
  const session = usePosSession();
  const role = session?.user.role ?? "cashier";
  const permissions = session?.user.permissions;
  const links = [
    { key: "dashboard" as const, href: DASHBOARD_HREF, label: DASHBOARD_LABEL, icon: "dashboard" as const },
    ...PAGE_ITEMS.map((item) => ({ ...item, icon: item.key })),
  ].filter((item) => item.key === "dashboard" || canAccessPage(permissions, item.key, role));

  return (
    <div className="flex h-full flex-col p-4">
      <p className="px-2 text-xs font-medium text-[var(--shell-muted)]">منظومة البيع</p>
      <p className="mt-1 truncate px-2 text-base font-semibold leading-7">{branding.store_name}</p>
      <nav aria-label="التنقل الرئيسي" className="mt-6 grid gap-1">
        {links.map((link) => {
          const Icon = ICONS[link.icon];
          const active = link.href === DASHBOARD_HREF ? pathname === "/" : pathname === link.href;
          return (
            <Link key={link.href} href={link.href} className={active ? "nav-item active" : "nav-item"} aria-current={active ? "page" : undefined} onClick={onNavigate}>
              <Icon size={18} aria-hidden="true" />
              <span className="min-w-0 truncate">{link.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

const SEARCH_PAGES = new Set<PageKey | "dashboard">(["pos", "products", "sales"]);
const DATE_PAGES = new Set<PageKey | "dashboard">(["dashboard", "sales", "finance", "reports"]);

function searchPlaceholder(page?: PageKey | "dashboard"): string {
  if (page === "pos") {
    return "بحث عن صنف...";
  }
  if (page === "sales") {
    return "بحث في الفواتير...";
  }
  return "بحث في الأصناف...";
}

function TopBar({ page, title }: { page?: PageKey | "dashboard"; title: string }) {
  const shell = useShell();
  const session = usePosSession();
  const router = useRouter();
  const showSearch = page ? SEARCH_PAGES.has(page) : false;
  const showDates = page ? DATE_PAGES.has(page) : false;

  return (
    <header className="app-topbar print:hidden">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <h1 className="shrink-0 text-base font-semibold leading-7">{title}</h1>
        {showSearch ? (
          <label className="relative min-w-0 max-w-md flex-1">
            <span className="sr-only">بحث</span>
            <input
              value={shell.query}
              onChange={(event) => shell.setQuery(event.target.value)}
              placeholder={searchPlaceholder(page)}
              className="input-app input-app-dark w-full pe-4 ps-4"
            />
          </label>
        ) : (
          <span className="min-w-0 flex-1" />
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {showDates ? (
          <div className="flex flex-wrap items-center gap-1 rounded-full border border-[var(--shell-border)] bg-[#181a1d] p-1" role="group" aria-label="الفترة">
            {PRESETS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={
                  shell.preset === item.id
                    ? "min-h-8 rounded-full bg-[var(--accent)] px-3 text-xs font-semibold text-[var(--accent-ink)]"
                    : "min-h-8 rounded-full px-3 text-xs font-semibold text-[var(--shell-muted)]"
                }
                onClick={() => shell.setPreset(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        ) : null}
        {showDates && shell.preset === "custom" ? (
          <div className="flex items-center gap-2">
            <input type="date" value={shell.customFrom} onChange={(event) => shell.setCustomFrom(event.target.value)} className="input-app-dark min-h-9 px-2 text-xs" />
            <input type="date" value={shell.customTo} onChange={(event) => shell.setCustomTo(event.target.value)} className="input-app-dark min-h-9 px-2 text-xs" />
          </div>
        ) : null}
        <span className="text-sm font-medium text-[var(--shell-ink)]">{session?.user.username ?? "admin"}</span>
        <ConnectionPill />
        <button
          type="button"
          className="min-h-9 rounded-full border border-[var(--shell-border)] px-3 text-xs font-semibold text-[var(--shell-ink)]"
          onClick={() => {
            signOut();
            router.replace("/login");
          }}
        >
          خروج
        </button>
      </div>
    </header>
  );
}

function FrameInner({
  title,
  page,
  actions,
  fill,
  children,
}: {
  title: string;
  page?: PageKey | "dashboard";
  actions?: ReactNode;
  fill?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className={fill ? "app-frame fill" : "app-frame"}>
      <BarcodeCapture page={page} />
      {open ? (
        <button type="button" className="fixed inset-0 z-30 bg-black/40 lg:hidden" aria-label="إغلاق القائمة" onClick={() => setOpen(false)} />
      ) : null}
      <aside className={`app-rail print:hidden ${open ? "fixed inset-y-0 z-40 w-72" : "hidden lg:block"}`} style={open ? { insetInlineStart: 0 } : undefined}>
        <div className="flex justify-end p-3 lg:hidden">
          <button type="button" className="grid size-10 place-items-center rounded-xl text-[var(--shell-ink)]" aria-label="إغلاق القائمة" onClick={() => setOpen(false)}>
            <X size={20} />
          </button>
        </div>
        <Sidebar onNavigate={() => setOpen(false)} />
      </aside>
      <div className="app-main">
        <div className="flex items-center gap-2 bg-[var(--shell-2)] px-3 lg:hidden print:hidden">
          <button type="button" className="grid size-11 place-items-center rounded-xl text-[var(--shell-ink)]" aria-label="فتح القائمة" onClick={() => setOpen(true)}>
            <Menu size={22} />
          </button>
        </div>
        <TopBar page={page} title={title} />
        <div className={fill ? "app-body flex flex-col overflow-hidden" : "app-body overflow-auto"}>
          {fill ? (
            children
          ) : (
            <div className="mx-auto w-full max-w-6xl px-4 py-5">
              {actions ? <div className="mb-4 flex flex-wrap items-center justify-end gap-3">{actions}</div> : null}
              {children}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function AppFrame({
  title,
  page,
  actions,
  fill,
  children,
}: {
  title: string;
  page?: PageKey | "dashboard";
  actions?: ReactNode;
  fill?: boolean;
  children: ReactNode;
}) {
  return (
    <AuthGate page={page === "dashboard" ? undefined : page}>
      <ShellProvider>
        <FrameInner title={title} page={page} actions={actions} fill={fill}>
          {children}
        </FrameInner>
      </ShellProvider>
    </AuthGate>
  );
}
