import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";

import { PwaRegister } from "@/components/pwa/PwaRegister";
import { SyncRuntime } from "@/components/sync/SyncRuntime";
import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";

import "./globals.css";

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex-arabic",
  display: "swap",
});

const APP_NAME = "POS 1 - محل احمد لمواد التنظيف";

export const metadata: Metadata = {
  title: DEFAULT_STORE_NAME,
  description: "نقطة بيع محل احمد لمواد التنظيف",
  applicationName: APP_NAME,
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: APP_NAME,
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  themeColor: "#141517",
  colorScheme: "light",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ar" dir="rtl" className={`${ibmPlexArabic.variable} ${ibmPlexArabic.className} min-h-dvh antialiased`}>
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
      </head>
      <body className="min-h-dvh bg-[var(--shell)] font-sans text-sm text-[var(--ink)]">
        <PwaRegister />
        <SyncRuntime />
        {children}
      </body>
    </html>
  );
}
