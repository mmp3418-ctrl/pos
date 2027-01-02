import { RoleGuard } from "@/components/auth/RoleGuard";
import { ReportsInstantPage } from "@/components/reports/ReportsInstantPage";

export const metadata = {
  title: "التقارير | منظومة المتجر",
};

export default function ReportsPage() {
  return (
    <RoleGuard allow={["admin"]}>
      <ReportsInstantPage />
    </RoleGuard>
  );
}
