"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/pos", label: "نقطة البيع" },
  { href: "/products", label: "المنتجات" },
  { href: "/sales", label: "المبيعات" },
  { href: "/finance", label: "المالية" },
  { href: "/reports", label: "التقارير" },
  { href: "/settings", label: "الإعدادات" },
] as const;

export function AppNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="التنقل الرئيسي" className="flex flex-wrap items-center gap-1">
      {LINKS.map((link) => {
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
