import type { Metadata } from "next";
import { IBM_Plex_Sans_Arabic } from "next/font/google";

import "./globals.css";

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-plex-arabic",
  display: "swap",
});

export const metadata: Metadata = {
  title: "منظومة المتجر",
  description: "نظام نقاط البيع وإدارة المتجر",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className={`${ibmPlexArabic.variable} ${ibmPlexArabic.className} min-h-dvh antialiased`}
    >
      <body className="min-h-dvh overflow-x-hidden bg-background text-foreground">
        {children}
      </body>
    </html>
  );
}
