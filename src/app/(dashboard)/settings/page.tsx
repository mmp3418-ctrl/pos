import { RoleGuard } from "@/components/auth/RoleGuard";
import { SettingsWorkspace } from "@/components/settings/SettingsWorkspace";
import { loadStoreSettings } from "@/lib/data/settings";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "الإعدادات | منظومة المتجر",
};

export default async function SettingsPage() {
  return (
    <RoleGuard allow={["admin"]}>
      <SettingsLoader />
    </RoleGuard>
  );
}

async function SettingsLoader() {
  const settings = await loadStoreSettings(await createClient());
  return <SettingsWorkspace initial={settings} />;
}
