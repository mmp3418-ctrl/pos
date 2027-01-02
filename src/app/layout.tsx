import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";

import { SyncRuntime } from "@/components/sync/SyncRuntime";
import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";

import "./globals.css";

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex-arabic",
  display: "swap",
});

export const metadata: Metadata = {
  title: DEFAULT_STORE_NAME,
  description: "نقطة بيع محل احمد لمواد التنظيف",
  applicationName: DEFAULT_STORE_NAME,
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl" className={`${ibmPlexArabic.variable} ${ibmPlexArabic.className} min-h-dvh antialiased`}>
      <body className="min-h-dvh bg-[var(--surface)] font-sans text-sm text-[var(--ink)]">
        <SyncRuntime />
        {children}
      </body>
    </html>
  );
}
