"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { usePosSession } from "@/components/auth/usePosSession";
import { canAccessPage, PAGE_ITEMS } from "@/lib/settings/permissions";

export function AppNav() {
  const pathname = usePathname();
  const session = usePosSession();
  const role = session?.user.role ?? "cashier";
  const permissions = session?.user.permissions;
  const links = PAGE_ITEMS.filter((link) => canAccessPage(permissions, link.key, role));

  return (
    <nav aria-label="التنقل الرئيسي" className="flex flex-wrap items-center gap-1">
      {links.map((link) => {
        const active = pathname === link.href;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={active ? "btn-pos-primary min-h-10 px-3 text-sm" : "btn-pos min-h-10 px-3 text-sm"}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
