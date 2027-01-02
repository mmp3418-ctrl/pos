import type { Metadata } from "next";

import { AuthGate } from "@/components/auth/AuthGate";
import { PosWorkspace } from "@/components/pos/PosWorkspace";
import { DEFAULT_STORE_NAME } from "@/lib/store-defaults";

export const metadata: Metadata = {
  title: `نقطة البيع | ${DEFAULT_STORE_NAME}`,
  description: "بيع الأصناف وحفظ الفواتير محلياً ومزامنتها مع السحابة",
};

export default function PosPage() {
  return (
    <AuthGate page="pos">
      <PosWorkspace />
    </AuthGate>
  );
}
