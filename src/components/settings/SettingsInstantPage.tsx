"use client";

import { SettingsWorkspace } from "@/components/settings/SettingsWorkspace";
import { useAppSync } from "@/providers/AppSyncProvider";

export function SettingsInstantPage() {
  const { storeSettings } = useAppSync();
  return <SettingsWorkspace initial={storeSettings} />;
}
