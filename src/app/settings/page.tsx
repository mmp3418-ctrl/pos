import type { Metadata } from "next";

import { SettingsScreen } from "@/components/settings/SettingsScreen";
import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";

export const metadata: Metadata = {
  title: `الإعدادات | ${DEFAULT_STORE_NAME}`,
  description: "إعدادات المنشأة والطابعات والفواتير والمستخدمين والصلاحيات",
};

export default function SettingsPage() {
  return <SettingsScreen />;
}
