import { HardwareSettingsTab } from "@/components/settings/HardwareSettingsTab";
import { PageHeader } from "@/components/ui/PageHeader";

export const metadata = {
  title: "الأجهزة | منظومة المتجر",
};

export default function HardwarePage() {
  return (
    <div className="space-y-4">
      <PageHeader title="الأجهزة" />
      <HardwareSettingsTab />
    </div>
  );
}
