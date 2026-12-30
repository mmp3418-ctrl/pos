import { RoleGuard } from "@/components/auth/RoleGuard";
import { SettingsInstantPage } from "@/components/settings/SettingsInstantPage";

export const metadata = {
  title: "الإعدادات | منظومة المتجر",
};

export default function SettingsPage() {
  return (
    <RoleGuard allow={["admin"]}>
      <SettingsInstantPage />
    </RoleGuard>
  );
}
